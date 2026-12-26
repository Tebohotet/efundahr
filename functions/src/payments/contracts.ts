// What was agreed with a supplier, and the work that was done for it. The supplier says that work is done, somebody of the
// business confirms it, and only then there is a payment, which somebody else approves (payments.ts).
import { FieldValue, type Transaction } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { tellBidder, tellContract, tellPayment } from '../chat/notices';
import { addDays } from '../hours/time';
import { audit, auditIn } from '../lib/audit';
import { db } from '../lib/db';
import { checkUpload, readFile } from '../lib/files';
import { requireAuth, requireEditor, requireMember, requireOpenTenant } from '../lib/guards';
import { requireModule } from '../lib/modules';
import { assertNotInvolved } from '../lib/ownWork';
import { todaySA } from '../lib/time';
import { id, ok, oneOf, optDate, optStr, str } from '../lib/validate';
import { moneyFrom } from '../payroll/money';
import { changeProblem, type StatusOf } from '../status/statuses';
import { begin, nextNumber, payeeRef, type Params, type PayeeDoc, type StoredFile } from './payees';
import { lookAt, othersOf, payments, type PaymentDoc } from './payments';
import { amountOf, quantityFrom, remindOn, supplierUid, UNITS, workProblem, type Unit } from './rules';

export interface ContractDoc {
  number: string;
  payeeId: string;
  payeeName: string;
  /** The tender it comes from, like T0001. */
  tender: string | null;
  title: string;
  what: string;
  startsOn: string;
  endsOn: string;
  unit: Unit;
  /** For one month, one trip or the whole job, with VAT. */
  priceCents: number;
  /** The most that it may cost together, or null. */
  limitCents: number | null;
  status: StatusOf<'contract'>;
  preparedBy: string[];
  approvedBy: string | null;
  note: string | null;
  files: StoredFile[];
  /** The next day that the nightly job has to do something. */
  wakeOn: string | null;
  reminded: boolean;
}
export interface WorkDoc {
  contractId: string;
  contract: string;
  title: string;
  payeeId: string;
  payeeName: string;
  unit: Unit;
  from: string;
  to: string;
  quantity: number;
  amountCents: number;
  invoiceNo: string;
  note: string | null;
  files: StoredFile[];
  status: StatusOf<'work'>;
  by: string;
  bySupplier: boolean;
  /** Why it was not accepted. */
  reason: string | null;
  paymentId: string | null;
}
const contracts = (t: string) => db.collection(`tenants/${t}/contracts`);
const workOf = (t: string) => db.collection(`tenants/${t}/work`);
const rand = (cents: number) => `R${(cents / 100).toFixed(2)}`;
const SEES = ['admin', 'buyer', 'approver', 'payroll'] as const;
/** Work can be sent this many days after the end. */
const LATE_DAYS = 60;

/** To the supplier, when they have a login. */
async function tellSupplier(tenantId: string, payeeId: string, by: string, text: string, status: string): Promise<void> {
  const bidId = ((await payeeRef(tenantId, payeeId).get()).data() as PayeeDoc | undefined)?.bidId;
  if (bidId) await tellBidder(tenantId, bidId, by, text, status);
}

// ---- The contract ----

export const saveContract = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, ['admin', 'buyer']);
  const unit = oneOf(p.unit, 'The price is for', Object.keys(UNITS) as Unit[]);
  const priceCents = moneyFrom(p.price);
  if (!priceCents) throw new HttpsError('invalid-argument', 'The price looks like 12500 or 12500.50.');
  const limit = optStr(p.limit, 'The most it may cost', 20);
  const limitCents = unit === 'job' ? priceCents : limit === null ? null : moneyFrom(limit);
  if (limitCents === 0 || (limit !== null && moneyFrom(limit) === null)) throw new HttpsError('invalid-argument', 'The most it may cost looks like 150000. Leave it empty when there is no limit.');
  if (limitCents !== null && limitCents < priceCents) throw new HttpsError('invalid-argument', 'The most it may cost is less than the price.');
  const [startsOn, endsOn] = [optDate(p.startsOn, 'The first day'), optDate(p.endsOn, 'The last day')];
  if (!startsOn || !endsOn || endsOn < startsOn) throw new HttpsError('invalid-argument', 'Give the first and the last day. The last day comes after the first.');
  if (endsOn > addDays(startsOn, 5 * 366)) throw new HttpsError('invalid-argument', 'A contract is for 5 years at most.');
  const fields = {
    payeeId: id(p.payeeId, 'payeeId'), title: str(p.title, 'What it is about', 3, 100), what: str(p.what, 'What was agreed', 10, 3000),
    tender: optStr(p.tender, 'The tender', 20), startsOn, endsOn, unit, priceCents, limitCents,
  };
  if (!p.contractId) await requireModule(tenantId, 'payments');
  const ref = p.contractId ? contracts(tenantId).doc(id(p.contractId, 'contractId')) : contracts(tenantId).doc();
  await db.runTransaction(async (tx) => {
    const old = (await tx.get(ref)).data() as ContractDoc | undefined;
    const payee = (await tx.get(payeeRef(tenantId, fields.payeeId))).data() as PayeeDoc | undefined;
    if (p.contractId && !old) throw new HttpsError('not-found', 'This contract does not exist.');
    if (!payee || payee.status !== 'active') throw new HttpsError('failed-precondition', 'This supplier does not exist, or is blocked.');
    if (old && old.status !== 'draft') throw new HttpsError('failed-precondition', 'This contract was sent for approval, so it cannot change. Stop it, and make a new one.');
    if (old) {
      tx.update(ref, { ...fields, payeeName: payee.name, preparedBy: [...new Set([...old.preparedBy, by])] });
    } else {
      const n = await nextNumber(tx, tenantId, 'contracts', 'C');
      n.save();
      const doc: ContractDoc = { ...fields, number: n.number, payeeName: payee.name, status: 'draft', preparedBy: [by], approvedBy: null, note: null, files: [], wakeOn: null, reminded: false };
      tx.create(ref, { ...doc, createdAt: FieldValue.serverTimestamp() });
    }
    auditIn(tx, tenantId, { action: 'contract.save', actorUid: by, targetId: ref.id, details: { payee: payee.name, priceCents, unit, new: !old } });
  });
  return { contractId: ref.id };
});

/** Send for approval, approve, send back or stop. */
export const setContract = onCall(async (req) => {
  const p = (req.data ?? {}) as Params;
  const to = oneOf(p.to, 'to', ['submitted', 'active', 'draft', 'stopped']);
  const { by, tenantId } = await begin(req, to === 'submitted' ? ['admin', 'buyer'] : ['admin']);
  const ref = contracts(tenantId).doc(id(p.contractId, 'contractId'));
  const note = to === 'draft' ? str(p.note, 'What must change', 3, 500) : to === 'stopped' ? str(p.note, 'The reason', 3, 500) : null;
  const seen = (await ref.get()).data() as ContractDoc | undefined;
  if (!seen) throw new HttpsError('not-found', 'This contract does not exist.');
  const own = [...seen.preparedBy, ...(supplierUid(seen.payeeId) ? [supplierUid(seen.payeeId)!] : [])];
  const { override } = to === 'active' ? await assertNotInvolved(tenantId, by, own, p.override, ['admin']) : { override: false };
  const c = await db.runTransaction(async (tx) => {
    const now = (await tx.get(ref)).data() as ContractDoc;
    const problem = changeProblem('contract', now.status, to);
    if (problem) throw new HttpsError('failed-precondition', problem);
    // What was on the screen is what is approved.
    if (to === 'active' && (now.priceCents !== p.priceCents || now.endsOn !== p.endsOn || now.payeeId !== seen.payeeId || now.preparedBy.length !== seen.preparedBy.length)) throw new HttpsError('aborted', 'The contract changed. Look at it again.');
    if (to === 'active' && now.endsOn < todaySA()) throw new HttpsError('failed-precondition', 'The last day is over already.');
    tx.update(ref, { status: to, note, wakeOn: to === 'active' ? remindOn(now.startsOn, now.endsOn) : null, ...(to === 'active' ? { approvedBy: by, reminded: false } : {}), ...(to === 'stopped' ? { stoppedOn: todaySA() } : {}) });
    auditIn(tx, tenantId, { action: 'contract.status', actorUid: by, targetId: ref.id, details: { from: now.status, to, ...(note ? { note } : {}), ...(override ? { soleAdminOverride: true } : {}) } });
    return now;
  });
  await tellContract(tenantId, ref.id, by, to === 'submitted' ? 'This contract waits for approval.' : to === 'active' ? 'This contract was approved.' : to === 'draft' ? `Sent back: ${note}` : `This contract was stopped: ${note}`, to === 'submitted' ? 'Approve' : to === 'active' ? 'Approved' : to === 'draft' ? 'Sent back' : 'Stopped');
  if (to === 'active') await tellSupplier(tenantId, c.payeeId, by, `Your contract ${c.number} is ready: ${c.title}, from ${c.startsOn} to ${c.endsOn}. Is work done? Send it under My bids, Contracts and money.`, 'Contract');
  if (to === 'stopped' && c.status === 'active') await tellSupplier(tenantId, c.payeeId, by, `The business stopped contract ${c.number}: ${note}`, 'Stopped');
  return { ok: true };
});

/** Every night: warn before the end, and close what is over. */
export async function runContracts(today: string): Promise<{ warned: number; ended: number }> {
  let [warned, ended] = [0, 0];
  for (const d of (await db.collectionGroup('contracts').where('wakeOn', '<=', today).limit(500).get()).docs) {
    const tenantId = d.ref.path.split('/')[1];
    const over = await db.runTransaction(async (tx) => {
      const c = (await tx.get(d.ref)).data() as ContractDoc;
      if (c.status !== 'active' || !c.wakeOn || c.wakeOn > today) return null;
      const end = c.endsOn < today;
      tx.update(d.ref, end ? { status: 'ended', wakeOn: null } : { reminded: true, wakeOn: addDays(c.endsOn, 1) });
      if (end) auditIn(tx, tenantId, { action: 'contract.status', actorUid: 'system', targetId: d.id, details: { from: 'active', to: 'ended' } });
      return { end, on: c.endsOn };
    });
    if (!over) continue;
    if (over.end) ended += 1;
    else warned += 1;
    await tellContract(tenantId, d.id, 'system', over.end ? 'This contract ended. Work that was done before the end can still be sent and paid.' : `This contract ends on ${over.on}. Does the work go on? Then make a new contract, or a new tender, in time.`, over.end ? 'Ended' : 'Ends soon');
  }
  return { warned, ended };
}
export const contractsNightly = onSchedule({ schedule: 'every day 05:30', timeZone: 'Africa/Johannesburg', region: 'europe-west1', timeoutSeconds: 540 }, async () => {
  await runContracts(todaySA());
});

// ---- Finished work ----

/** The supplier of this contract, or somebody of the business who writes it down for a supplier without a login. */
async function writer(tenantId: string, payeeId: string, uid: string): Promise<{ bySupplier: boolean }> {
  if (supplierUid(payeeId) === uid) {
    await requireOpenTenant(tenantId);
    return { bySupplier: true };
  }
  await requireEditor(tenantId, uid, ['admin', 'buyer']);
  return { bySupplier: false };
}

export const saveWork = onCall(async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const [tenantId, contractId] = [id(p.tenantId, 'tenantId'), id(p.contractId, 'contractId')];
  const cRef = contracts(tenantId).doc(contractId);
  const seen = (await cRef.get()).data() as ContractDoc | undefined;
  // The same answer for a stranger, whether the contract exists or not.
  if (!seen) throw new HttpsError('permission-denied', 'You do not have permission to do this in this business.');
  const { bySupplier } = await writer(tenantId, seen.payeeId, by);
  const [from, to] = [optDate(p.from, 'The first day'), optDate(p.to, 'The last day')];
  if (!from || !to) throw new HttpsError('invalid-argument', 'Give the first and the last day of the work.');
  const today = todaySA();
  if (to > today) throw new HttpsError('invalid-argument', 'Send the work when it is done: the last day is in the future.');
  const [invoiceNo, note] = [str(p.invoiceNo, 'The invoice number', 1, 40), optStr(p.note, 'What was done', 1000)];
  const ref = workOf(tenantId).doc();
  const w = await db.runTransaction(async (tx) => {
    const c = (await tx.get(cRef)).data() as ContractDoc & { stoppedOn?: string };
    const until = c.status === 'stopped' ? c.stoppedOn : c.endsOn;
    if (!c.approvedBy || !['active', 'ended', 'stopped'].includes(c.status) || !until || today > addDays(until, LATE_DAYS)) throw new HttpsError('failed-precondition', 'No work can be sent for this contract.');
    const quantity = ok(quantityFrom(p.quantity, c.unit));
    const done = { from, to, quantity, amountCents: amountOf(c.unit, c.priceCents, quantity) };
    const others = (await tx.get(workOf(tenantId).where('contractId', '==', contractId))).docs.map((d) => d.data() as WorkDoc).filter((x) => x.status !== 'rejected');
    const problem = workProblem({ ...c, endsOn: until < c.endsOn ? until : c.endsOn }, done, others);
    if (problem) throw new HttpsError('failed-precondition', problem);
    if (others.some((o) => o.invoiceNo.toLowerCase() === invoiceNo.toLowerCase())) throw new HttpsError('already-exists', `Invoice ${invoiceNo} was sent already.`);
    const doc: WorkDoc = { ...done, contractId, contract: c.number, title: c.title, payeeId: c.payeeId, payeeName: c.payeeName, unit: c.unit, invoiceNo, note, files: [], status: 'waiting', by, bySupplier, reason: null, paymentId: null };
    tx.create(ref, { ...doc, createdAt: FieldValue.serverTimestamp() });
    auditIn(tx, tenantId, { action: 'work.save', actorUid: by, targetId: ref.id, details: { contract: c.number, amountCents: done.amountCents, from, to, bySupplier } });
    return doc;
  });
  await tellContract(tenantId, contractId, by, `Work from ${from} to ${to} is done, says ${bySupplier ? w.payeeName : 'the business'}: ${rand(w.amountCents)}. Somebody must confirm it.`, 'Confirm');
  return { workId: ref.id };
});

export const addWorkFile = onCall(async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const [tenantId, workId] = [id(p.tenantId, 'tenantId'), id(p.workId, 'workId')];
  const ref = workOf(tenantId).doc(workId);
  const seen = (await ref.get()).data() as WorkDoc | undefined;
  if (!seen) throw new HttpsError('permission-denied', 'You do not have permission to do this in this business.');
  await writer(tenantId, seen.payeeId, by);
  const path = str(p.path, 'path', 1, 500);
  const folder = `tenants/${tenantId}/contracts/${seen.contractId}/${by}/`;
  if (!path.startsWith(folder) || !/^file-\d{10,16}\.(pdf|jpg|png)$/.test(path.slice(folder.length))) throw new HttpsError('invalid-argument', 'The file is not in the right folder.');
  const file: StoredFile = { path, name: str(p.name, 'File name', 1, 200), type: await checkUpload(path) };
  await db.runTransaction(async (tx) => {
    const w = (await tx.get(ref)).data() as WorkDoc;
    // What somebody confirmed must stay what they saw.
    if (w.status !== 'waiting') throw new HttpsError('failed-precondition', 'This work was looked at already, so nothing can be added.');
    if (w.files.length >= 10) throw new HttpsError('failed-precondition', 'At most 10 files.');
    if (w.files.some((f) => f.path === path)) return;
    tx.update(ref, { files: [...w.files, file] });
    auditIn(tx, tenantId, { action: 'work.file', actorUid: by, targetId: workId, details: { name: file.name } });
  });
  return { ok: true };
});

export const openWorkFile = onCall({ memory: '512MiB' }, async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const [tenantId, workId] = [id(p.tenantId, 'tenantId'), id(p.workId, 'workId')];
  const w = (await workOf(tenantId).doc(workId).get()).data() as WorkDoc | undefined;
  if (!w || supplierUid(w.payeeId) !== by) await requireMember(tenantId, by, [...SEES]);
  const f = w?.files[Number(p.index)];
  if (!f) throw new HttpsError('not-found', 'This file does not exist.');
  await audit(tenantId, { action: 'work.view', actorUid: by, targetId: workId, details: { name: f.name } });
  return { name: f.name, type: f.type, data: await readFile(f.path) };
});

/** "Yes, this was done": makes the payment, which somebody else approves. Or no, with a reason. */
export const decideWork = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, ['admin', 'buyer']);
  const ref = workOf(tenantId).doc(id(p.workId, 'workId'));
  const yes = p.confirm === true;
  const reason = yes ? null : str(p.reason, 'The reason', 5, 500);
  const seen = (await ref.get()).data() as WorkDoc | undefined;
  if (!seen) throw new HttpsError('not-found', 'This work does not exist.');
  const { override } = yes ? await assertNotInvolved(tenantId, by, [seen.by, supplierUid(seen.payeeId) ?? ''], p.override, ['admin', 'buyer']) : { override: false };
  const payRef = payments(tenantId).doc();
  await db.runTransaction(async (tx) => {
    const w = (await tx.get(ref)).data() as WorkDoc;
    const problem = changeProblem('work', w.status, yes ? 'confirmed' : 'rejected');
    if (problem) throw new HttpsError('failed-precondition', problem);
    // A file can be added until this moment. What was on the screen is what is confirmed.
    if (yes && w.files.length !== p.files) throw new HttpsError('aborted', 'A document was added. Look at it again.');
    if (yes) await pay(tx, tenantId, payRef.id, ref.id, w, by);
    tx.update(ref, { status: yes ? 'confirmed' : 'rejected', reason, decidedBy: by, decidedAt: FieldValue.serverTimestamp(), paymentId: yes ? payRef.id : null });
    auditIn(tx, tenantId, { action: 'work.decide', actorUid: by, targetId: ref.id, details: { confirmed: yes, contract: w.contract, amountCents: w.amountCents, ...(reason ? { reason } : {}), ...(override ? { soleAdminOverride: true } : {}) } });
  });
  const dates = `${seen.from} to ${seen.to}`;
  if (yes) await tellPayment(tenantId, payRef.id, by, `The work of ${seen.payeeName} from ${dates} was confirmed. ${rand(seen.amountCents)} waits for approval.`, 'Approve');
  await tellSupplier(tenantId, seen.payeeId, by, yes ? `Your work from ${dates} was confirmed. The payment of ${rand(seen.amountCents)} now waits for approval.` : `Your work from ${dates} was not confirmed: ${reason}`, yes ? 'Confirmed' : 'Not confirmed');
  return yes ? { paymentId: payRef.id } : { ok: true };
});

async function pay(tx: Transaction, tenantId: string, paymentId: string, workId: string, w: WorkDoc, by: string): Promise<void> {
  const payee = (await tx.get(payeeRef(tenantId, w.payeeId))).data() as PayeeDoc;
  if (payee.status !== 'active') throw new HttpsError('failed-precondition', 'This supplier is blocked.');
  const x = { kind: 'supplier' as const, amountCents: w.amountCents, reference: w.invoiceNo, workId };
  const warnings = lookAt(x, await othersOf(tx, tenantId, w.payeeId, paymentId), payee, w.files.length > 0);
  const n = await nextNumber(tx, tenantId, 'payments', 'P');
  n.save();
  const doc: PaymentDoc = {
    ...x, number: n.number, payeeId: w.payeeId, payeeName: payee.name, reason: `${w.contract} ${w.title}, ${w.from} to ${w.to}`, dueDate: null, files: w.files, status: 'submitted',
    preparedBy: [...new Set([by, ...(w.bySupplier ? [] : [w.by])])], warnings, note: null, fileId: null, paidOn: null, source: null, contractId: w.contractId, contract: w.contract,
  };
  tx.create(payments(tenantId).doc(paymentId), { ...doc, createdAt: FieldValue.serverTimestamp() });
}

// ---- For the supplier ----

/** Contracts, work and payments of the supplier who asks, at every business. Only what a supplier may know. */
export const myContracts = onCall(async (req) => {
  const uid = requireAuth(req);
  const won = (await db.collection('bids').where('uid', '==', uid).get()).docs.map((d) => d.data()).filter((b) => b.status === 'awarded');
  const names = new Map(won.map((b) => [b.tenantId as string, b.business as string]));
  const businesses = [];
  for (const [tenantId, business] of names) {
    const own = async (c: FirebaseFirestore.CollectionReference) => (await c.where('payeeId', '==', `b_${uid}`).get()).docs;
    const [cs, ws, ps] = await Promise.all([own(contracts(tenantId)), own(workOf(tenantId)), own(payments(tenantId))]);
    businesses.push({
      tenantId, business,
      contracts: cs.map((d) => ({ id: d.id, ...(d.data() as ContractDoc) })).filter((c) => c.approvedBy && c.status !== 'draft' && c.status !== 'submitted').sort((a, b) => b.startsOn.localeCompare(a.startsOn))
        .map((c) => ({ id: c.id, number: c.number, title: c.title, what: c.what, startsOn: c.startsOn, endsOn: c.endsOn, unit: c.unit, priceCents: c.priceCents, limitCents: c.limitCents, status: c.status })),
      work: ws.map((d) => ({ id: d.id, ...(d.data() as WorkDoc) })).sort((a, b) => b.to.localeCompare(a.to))
        .map((w) => ({ id: w.id, contractId: w.contractId, from: w.from, to: w.to, unit: w.unit, quantity: w.quantity, amountCents: w.amountCents, invoiceNo: w.invoiceNo, status: w.status, reason: w.reason, files: w.files.map((f) => ({ name: f.name })), payeeId: w.payeeId })),
      // Drafts, warnings and notes are of the business.
      payments: ps.map((d) => ({ id: d.id, ...(d.data() as PaymentDoc) })).filter((x) => x.status === 'approved' || x.status === 'paid').sort((a, b) => b.number.localeCompare(a.number))
        .map((x) => ({ id: x.id, reference: x.reference, amountCents: x.amountCents, status: x.status, paidOn: x.paidOn, proofs: (x.proofs ?? []).map((f) => ({ name: f.name })) })),
    });
  }
  return { businesses };
});
