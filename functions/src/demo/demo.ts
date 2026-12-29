// demo: "Try as ..." without an account, on made-up data that is wiped and made again every night. Only in efundahr-demo:
// every function here checks that first. The past pay runs are made by the real functions, so the figures are right.
import { createHash, randomBytes } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { logger } from 'firebase-functions/v2';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { formatKey, hashSecret } from '../api/keys';
import { adminAuth, db } from '../lib/db';
import { DEMO_STARTS, demoCount, demoLimit, isDemo } from '../lib/demoMode';
import { requireAuth, type MemberDoc } from '../lib/guards';
import type { Role } from '../lib/roles';
import { todaySA } from '../lib/time';
import { id, oneOf, str } from '../lib/validate';
import { declareEmp201, payEmp201 } from '../payroll/declarations';
import { createPayRun, decidePayRun, submitPayRun } from '../payroll/payRuns';
import { createEmployeeIn } from '../people/createEmployee';
import { paperLabel } from '../rules/papers';
import { DEMO_AS, DEMO_BUSINESSES, lastDay, pastMonths, samplePdf, type DemoBusiness, type DemoPerson } from './data';

const onlyDemo = () => {
  if (!isDemo()) throw new HttpsError('failed-precondition', 'This only works in the demo.');
};
/** Stays when everything else is wiped, so the keys never change. No rule in firestore.rules, so no app can read it. */
const KEYS = 'demoKeys';
const NO_BANK = { status: 'missing' };
const at = () => FieldValue.serverTimestamp();

// ---- Visitors ----

const ROLES_OF: Record<'employer' | 'payroll' | 'accountant', { name: string; roles: Role[] }> = {
  employer: { name: 'Demo employer', roles: ['admin', 'approver'] },
  payroll: { name: 'Demo payroll officer', roles: ['payroll', 'buyer'] },
  accountant: { name: 'Demo accountant', roles: ['viewer'] },
};

/** Gives a visitor, who signed in without a name, one place in one business. To be somebody else, they start again. */
export const demoStart = onCall(async (req) => {
  onlyDemo();
  const uid = requireAuth(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const as = oneOf(p.as, 'as', DEMO_AS);
  const tenantId = id(p.tenantId ?? 'demo-cabs', 'tenantId');
  const business = DEMO_BUSINESSES.find((b) => b.id === tenantId);
  if (!business) throw new HttpsError('not-found', 'This is not a business of the demo.');
  if (!(await db.doc(`tenants/${tenantId}`).get()).exists) throw new HttpsError('unavailable', 'The demo is being cleaned. Try again in 5 minutes.');
  const visitor = db.doc(`demoVisitors/${uid}`);
  if ((await visitor.get()).exists) throw new HttpsError('failed-precondition', 'You already started. Choose Log out to start again as somebody else.');
  // The last address is the one that Google saw. The ones before it can be made up.
  const ip = String(req.rawRequest?.headers?.['x-forwarded-for'] ?? '').split(',').at(-1)!.trim();
  await demoCount(createHash('sha256').update(`${ip}|${todaySA()}`).digest('hex').slice(0, 32), 'starts', DEMO_STARTS);

  const t = db.doc(`tenants/${tenantId}`);
  const number = 1000 + (parseInt(createHash('sha256').update(uid).digest('hex').slice(0, 6), 16) % 9000);
  let member: Pick<MemberDoc, 'displayName' | 'roles' | 'employeeId'>;
  if (as === 'newcomer') {
    const employeeId = await db.runTransaction(async (tx) => {
      const fields = { firstName: 'Visitor', lastName: String(number), workerType: 'employee' as const, email: `visitor${number}@example.com`, phone: null, occupation: 'New colleague', department: null, startDate: todaySA() };
      const { ref } = await createEmployeeIn(tx, tenantId, fields, { app: 'manual', externalRef: null }, uid);
      return ref.id;
    });
    await t.collection('employees').doc(employeeId).update({ status: 'onboarding', loginUid: uid });
    member = { displayName: `Visitor ${number}`, roles: ['employee'], employeeId };
  } else if (as === 'employee' || as === 'person') {
    // "person" is what the link in the API opens: somebody that another app sent.
    const employeeId = as === 'employee' ? business.people.find((x) => x.stage === 'active')!.id : id(p.employeeId, 'employeeId');
    const e = (await t.collection('employees').doc(employeeId).get()).data();
    if (!e) throw new HttpsError('not-found', 'This person is not in the demo any more. Everything is wiped every night.');
    member = { displayName: `${e.firstName} ${e.lastName}`, roles: ['employee'], employeeId };
  } else {
    member = { displayName: `${ROLES_OF[as].name} ${number}`, roles: ROLES_OF[as].roles };
  }
  const batch = db.batch();
  batch.set(visitor, { as, tenantId, at: at() });
  batch.set(t.collection('members').doc(uid), { uid, email: `visitor${number}@example.com`, status: 'active', addedBy: 'seed_demo', addedAt: at(), ...member });
  await batch.commit();
  if (as === 'employer' || as === 'payroll') await topUp(business);
  return { tenantId, name: member.displayName };
});

/** Somebody else may have approved everything today. So there is always a payment that waits. */
async function topUp(b: DemoBusiness): Promise<void> {
  const payments = db.collection(`tenants/${b.id}/payments`);
  if (!(await payments.where('status', '==', 'submitted').get()).empty) return;
  const n = randomBytes(3).toString('hex').toUpperCase();
  await payments.doc().set(payment(b, 0, { ...b.bills[0], reference: `DEMO-${n}`, stage: 'submitted' }, `PX${n}`));
}

/** In the demo nobody uploads a file. This puts a made-up page where the upload would have gone. */
export const demoFile = onCall(async (req) => {
  onlyDemo();
  const uid = requireAuth(req);
  const path = str((req.data as Record<string, unknown> | undefined)?.path, 'path', 1, 300);
  const m = /^tenants\/([\w-]{1,60})\/(employees|payees|payments|contracts|quotes)\/([\w-]{1,60})\/(?:documents\/)?([A-Za-z]{2,20})-\d{10,16}\.pdf$/.exec(path);
  if (!m) throw new HttpsError('failed-precondition', 'You cannot add a file here in the demo.');
  const me = (await db.doc(`tenants/${m[1]}/members/${uid}`).get()).data() as MemberDoc | undefined;
  if (!me || !(me.roles.includes('admin') || (m[2] === 'employees' ? me.employeeId === m[3] : me.roles.includes('buyer')))) throw new HttpsError('permission-denied', 'You do not have permission to do this in this business.');
  await demoLimit(uid, 'changes');
  const file = getStorage().bucket().file(path);
  if ((await file.exists())[0]) throw new HttpsError('already-exists', 'This file is there already.');
  await file.save(await samplePdf(paperLabel(m[4])), { contentType: 'application/pdf' });
  return { name: 'Demo paper.pdf' };
});

// ---- The starting data ----

const T0 = '0000000000';
const payment = (b: DemoBusiness, i: number, x: DemoBusiness['bills'][number], number: string) => ({
  number, kind: x.refund ? 'refund' : 'supplier', payeeId: `${b.id}-s${i}`, payeeName: x.name, amountCents: x.cents, reference: x.reference, reason: x.what, dueDate: null, files: [],
  status: x.stage, preparedBy: ['seed_payroll'], warnings: [], note: null, fileId: null, paidOn: null as string | null,
  source: x.refund ? { app: 'ilapha', externalRef: `refund/${b.id}-${i}` } : null, createdAt: at(),
});

/** Every record of a business that needs no calculation: path below the business → data. */
function recordsOf(b: DemoBusiness, today: string, keyId: string, secret: string): [string, Record<string, unknown>][] {
  const started = `${pastMonths(today)[0]}-01`;
  const out: [string, Record<string, unknown>][] = [];
  const members: [string, string, Role[]][] = [['seed_owner', 'Nomsa Demo', ['admin']], ['seed_boss', 'Musa Demo', ['admin', 'approver']], ['seed_payroll', 'Zanele Demo', ['payroll', 'buyer']]];
  for (const [uid, displayName, roles] of members) out.push([`members/${uid}`, { uid, email: `${uid.slice(5)}@example.com`, displayName, roles, status: 'active', addedAt: at() }]);
  b.people.forEach((x: DemoPerson, i) => {
    const sent = x.stage !== 'papers';
    const check = x.stage === 'checking' ? 'pending' : 'verified';
    const account = `000000${String(DEMO_BUSINESSES.indexOf(b) + 1)}${String(i + 1).padStart(3, '0')}`;
    const kinds = ['id', 'contract', 'bankLetter'];
    out.push([`employees/${x.id}`, {
      employeeNumber: `E${String(i + 1).padStart(4, '0')}`, firstName: x.first, lastName: x.last, email: `${x.id}@example.com`, phone: null, occupation: x.job, department: null, startDate: started, workerType: 'employee',
      status: x.stage === 'active' || x.stage === 'ended' ? 'active' : 'onboarding', source: { app: 'ilapha', externalRef: x.id }, loginUid: `seed_${x.id}`, hasTaxNumber: sent, ...(sent ? { idType: 'sa_id' } : {}),
      bank: sent ? { status: check, name: 'Other bank', last4: account.slice(-4) } : NO_BANK,
      checks: sent ? Object.fromEntries(kinds.map((k) => [k, check])) : {}, checkExpires: {}, checkNotes: {},
      docs: sent ? Object.fromEntries(kinds.map((k) => [k, { path: SAMPLE(k), name: 'Demo paper.pdf', type: 'application/pdf', by: `seed_${x.id}`, at: at() }])) : {},
      ...(x.stage === 'ended' ? { roleEnded: { app: 'ilapha', role: x.job, on: today } } : {}), createdAt: at(), updatedAt: at(),
    }]);
    out.push([`externalRefs/ilapha_${createHash('sha256').update(x.id).digest('hex')}`, { employeeId: x.id, at: at() }]);
    if (!sent) return;
    out.push([`employeePrivate/${x.id}`, { idType: 'sa_id', idNumber: `90052000${i + 1}${DEMO_BUSINESSES.indexOf(b)}990`, idCountry: null, taxNumber: T0, birthDate: '1990-05-20' }]);
    out.push([`bankAccounts/${x.id}`, { holder: `${x.first} ${x.last}`, bank: 'Other bank', branchCode: '000000', account, type: 'cheque', status: check, savedBy: `seed_${x.id}`, savedAt: at() }]);
    out.push([`payDetails/${x.id}`, {
      payType: 'salary', frequency: 'monthly', amountCents: x.cents, hoursPerWeek: 40, allowanceCents: 0, travelCents: 0, travelKind: 'travel', taxMethod: 'tables', directiveBps: null, uifExempt: false,
      retirementEmployeeCents: 0, retirementEmployerCents: 0, medicalPeople: 0, medicalEmployeeCents: 0, medicalEmployerCents: 0,
    }]);
  });
  b.bills.forEach((x, i) => {
    const payeeId = `${b.id}-s${i}`;
    const account = `000009${String(i + 1).padStart(4, '0')}`;
    const known = !x.refund;
    out.push([`payees/${payeeId}`, {
      number: `S${String(i + 1).padStart(4, '0')}`, type: x.refund ? 'person' : 'supplier', name: x.name, regNo: null, vatNo: null, contact: null, email: null, phone: null, address: null, status: 'active',
      bank: known ? { status: 'verified', name: 'Other bank', last4: account.slice(-4), note: null } : NO_BANK, files: [], chosenBy: [], awards: [], bidId: null, createdAt: at(),
    }]);
    if (known) out.push([`payeeBanks/${payeeId}`, { holder: x.name, bank: 'Other bank', branchCode: '000000', account, type: 'cheque', status: 'verified', savedBy: 'seed_payroll' }]);
    const doc = payment(b, i, x, `P${String(i + 1).padStart(4, '0')}`);
    if (x.stage !== 'submitted') Object.assign(doc, { approvedBy: 'seed_boss', approvedAt: at() });
    if (x.stage === 'paid') Object.assign(doc, { paidOn: lastDay(pastMonths(today)[2]), paidTo: { bank: 'Other bank', last4: account.slice(-4) } });
    out.push([`payments/pay${i + 1}`, doc]);
    if (x.refund) out.push([`externalRefs/ilapha_${createHash('sha256').update(`payment:refund/${b.id}-${i}`).digest('hex')}`, { paymentId: `pay${i + 1}`, at: at() }]);
  });
  const layout = { columns: ['name', 'bank', 'branch', 'account', 'type', 'amount', 'theirRef', 'ownRef', 'date'], headings: true, file: 'csv', separator: ',', date: 'YYYY-MM-DD' };
  out.push(['system/payingAccount', { holder: b.legalName, bank: 'Other bank', branchCode: '000000', account: '0000000001', type: 'cheque', layoutId: 'general', layout }]);
  out.push(['system/counters', { employees: b.people.length, payees: b.bills.length, payments: b.bills.length }]);
  out.push([`apiKeys/${keyId}`, { name: 'iLapha demo', app: 'ilapha', active: true, last4: secret.slice(-4), createdBy: 'seed_owner', createdAt: at() }]);
  return out;
}
const SAMPLE = (kind: string) => `demo/${kind}.pdf`;

/** The key of a business. Made once, and then always the same. */
async function keyOf(b: DemoBusiness): Promise<{ keyId: string; secret: string }> {
  const ref = db.doc(`${KEYS}/${b.id}`);
  const old = (await ref.get()).data();
  if (old) return { keyId: old.keyId, secret: old.secret };
  const made = { keyId: randomBytes(10).toString('hex'), secret: randomBytes(32).toString('base64url') };
  await ref.create({ ...made, business: b.name, app: 'ilapha', key: formatKey(made.keyId, made.secret) });
  return made;
}

/** Runs one of our own functions, as somebody of the starting data. */
const as = async (uid: string, fn: { run: (r: never) => unknown }, data: Record<string, unknown>) => (await fn.run({ auth: { uid, token: {} }, data, rawRequest: {} } as never)) as Record<string, unknown>;

async function payMonth(tenantId: string, month: string, approve: boolean): Promise<void> {
  const { runId } = await as('seed_payroll', createPayRun, { tenantId, frequency: 'monthly', periodStart: `${month}-01`, periodEnd: lastDay(month), payDate: `${month}-25` });
  await as('seed_payroll', submitPayRun, { tenantId, runId });
  if (!approve) return;
  const { version } = (await db.doc(`tenants/${tenantId}/payRuns/${runId}`).get()).data()!;
  await as('seed_boss', decidePayRun, { tenantId, runId, status: 'approved', version });
}

/** Three months of pay, two of them sent and paid to SARS, and this month waiting for somebody who approves it. */
async function history(tenantId: string, today: string): Promise<void> {
  const [first, second, third] = pastMonths(today);
  for (const month of [first, second, third]) {
    await payMonth(tenantId, month, true);
    if (month === third) continue;
    const doc = db.doc(`tenants/${tenantId}/emp201/${month}`);
    const versionOf = async () => (await doc.get()).data()!.version as number;
    await as('seed_payroll', declareEmp201, { tenantId, month, version: await versionOf(), reference: `DEMO ${month}` });
    await as('seed_payroll', payEmp201, { tenantId, month, version: await versionOf(), paidOn: `${month === first ? second : third}-05` });
  }
  await payMonth(tenantId, today.slice(0, 7), false);
}

export async function seedDemo(today = todaySA()): Promise<void> {
  onlyDemo();
  for (const kind of ['id', 'contract', 'bankLetter']) await getStorage().bucket().file(SAMPLE(kind)).save(await samplePdf(paperLabel(kind)), { contentType: 'application/pdf' });
  for (const b of DEMO_BUSINESSES) {
    const { keyId, secret } = await keyOf(b);
    const batch = db.batch();
    const t = db.doc(`tenants/${b.id}`);
    batch.set(t, {
      name: b.name, legalName: b.legalName, address: b.address, status: 'active', modules: ['hr', 'payments'], sdlLiable: true, regNo: null, vatNo: null, payeRef: '7000000000', uifRef: 'U000000000', sdlRef: 'L000000000',
      payingAccount: { bank: 'Other bank', last4: '0001', layout: 'general' }, createdAt: at(),
    });
    for (const [path, data] of recordsOf(b, today, keyId, secret)) batch.set(db.doc(`tenants/${b.id}/${path}`), data);
    batch.set(db.doc(`apiKeyHashes/${keyId}`), { tenantId: b.id, app: 'ilapha', active: true, hash: hashSecret(secret) });
    await batch.commit();
    // Without the history the demo still works, for example when the tax tables of a new year are not in yet.
    await history(b.id, today).catch((e: unknown) => logger.error('demo history', { business: b.id, error: String(e) }));
  }
}

/** Deletes every account, file and record, except the keys. */
export async function wipeDemo(): Promise<void> {
  onlyDemo();
  for (;;) {
    const { users } = await adminAuth.listUsers(1000);
    if (!users.length) break;
    const r = await adminAuth.deleteUsers(users.map((u) => u.uid));
    if (!r.successCount) throw new Error('The accounts could not be deleted.');
  }
  for (const c of await db.listCollections()) if (c.id !== KEYS) await db.recursiveDelete(c);
  await getStorage().bucket().deleteFiles({ force: true });
}

/** 15 minutes after the demo of iLapha, which sends its people here. Deployed everywhere, and does nothing outside the demo. */
export const demoNightly = onSchedule({ schedule: '15 3 * * *', timeZone: 'Africa/Johannesburg', region: 'europe-west1', timeoutSeconds: 540, memory: '512MiB' }, async () => {
  if (!isDemo()) return;
  await wipeDemo();
  await seedDemo();
  logger.info('The demo is ready.');
});
