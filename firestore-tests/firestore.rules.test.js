// Firestore security rules tests. Run with `npm test` (starts the emulator).
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { addDoc, collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';

const T = 'sunrise';
let env;
const as = (uid, token) => env.authenticatedContext(uid, token).firestore();

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-efundahr',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});
after(async () => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const m = (t, uid, roles, extra = {}) => setDoc(doc(db, `tenants/${t}/members/${uid}`), { uid, roles, status: 'active', displayName: uid, ...extra });
    await setDoc(doc(db, `tenants/${T}`), { name: 'Sunrise', status: 'active' });
    await setDoc(doc(db, 'tenants/other'), { name: 'Other', status: 'active' });
    await m(T, 'hr', ['admin']);
    await m(T, 'pay', ['payroll']);
    await m(T, 'approver', ['approver']);
    await m(T, 'viewer', ['viewer']);
    await m(T, 'limpho', ['employee'], { employeeId: 'e1' });
    await m(T, 'gone', ['admin'], { status: 'suspended' });
    await m('other', 'outsider', ['admin']);
    for (const e of ['e1', 'e2']) {
      await setDoc(doc(db, `tenants/${T}/employees/${e}`), { firstName: e, status: 'active' });
      await setDoc(doc(db, `tenants/${T}/employeePrivate/${e}`), { idNumber: 'secret' });
      await setDoc(doc(db, `tenants/${T}/bankAccounts/${e}`), { account: 'secret' });
      await setDoc(doc(db, `tenants/${T}/payDetails/${e}`), { amountCents: 1 });
      await setDoc(doc(db, `tenants/${T}/payRuns/r1/lines/${e}`), { name: e });
      await setDoc(doc(db, `tenants/${T}/payslips/r1_${e}`), { employeeId: e, netCents: 1 });
      await setDoc(doc(db, `tenants/${T}/yearTotals/2026-2027_${e}`), { employeeId: e });
    }
    await setDoc(doc(db, `tenants/${T}/payRuns/r1`), { status: 'draft' });
    await setDoc(doc(db, `tenants/${T}/payRuns/r1/bankFiles/1`), { count: 1 });
    await setDoc(doc(db, `tenants/${T}/emp201/2026-12`), { payeCents: 1 });
    await setDoc(doc(db, `tenants/${T}/system/payingAccount`), { account: 'secret' });
    await setDoc(doc(db, `tenants/${T}/auditLog/a1`), { action: 'x', actorUid: 'hr' });
    await setDoc(doc(db, `tenants/${T}/apiKeys/k1`), { name: 'Ilapha' });
    for (const c of ['times', 'shifts', 'workDone']) for (const e of ['e1', 'e2']) await setDoc(doc(db, `tenants/${T}/${c}/${e}`), { employeeId: e, week: '2026-11-02' });
    await setDoc(doc(db, 'publicJobs/j1'), { title: 'Teacher', closes: '2027-01-31' });
    await setDoc(doc(db, `tenants/${T}/jobs/j1`), { title: 'Teacher', panel: ['pay'] });
    await setDoc(doc(db, `tenants/${T}/jobs/j1/reviews/limpho_pay`), { scores: [5] });
    for (const u of ['limpho', 'outsider']) await setDoc(doc(db, `applications/j1_${u}`), { uid: u, tenantId: T, jobId: 'j1' });
    for (const [t, access] of [['t1', 'open'], ['t2', 'invited']]) {
      await setDoc(doc(db, `publicTenders/${t}`), { title: 'Paint', access, closesAt: 1 });
      await setDoc(doc(db, `publicTenders/${t}/questions/q1`), { question: 'Q', answer: 'A' });
      await setDoc(doc(db, `tenants/${T}/tenders/${t}`), { title: 'Paint', panel: ['pay'] });
      await setDoc(doc(db, `tenants/${T}/tenders/${t}/reviews/pay`), { bids: {} });
      await setDoc(doc(db, `bids/${t}_limpho`), { uid: 'limpho', tenantId: T, priceCents: 1 });
    }
    await setDoc(doc(db, 'tenderInvites/t2_limpho@x.test'), { email: 'limpho@x.test', tenderId: 't2' });
    await setDoc(doc(db, `tenants/${T}/payees/s1`), { name: 'Ben' });
    await setDoc(doc(db, `tenants/${T}/payeeBanks/s1`), { account: 'secret' });
    for (const c of ['payments', 'paymentFiles', 'contracts', 'work']) await setDoc(doc(db, `tenants/${T}/${c}/p1`), { amountCents: 1 });
    for (const c of ['drivers', 'vehicles', 'trips', 'pickups']) await setDoc(doc(db, `tenants/${T}/${c}/x1`), { email: 'limpho@x.test', riderIds: ['e1'] });
    await m(T, 'buyer', ['buyer']);
    await setDoc(doc(db, `tenants/${T}/quotes/q1`), { title: 'Gate' });
    await setDoc(doc(db, `tenants/${T}/quotes/q1/answers/a1`), { priceCents: 1 });
    await setDoc(doc(db, 'quoteLinks/h1'), { tenantId: T, quoteId: 'q1', key: 'a1' });
    await setDoc(doc(db, 'payLinks/h1'), { tenantId: T, payeeId: 's1' });
    await setDoc(doc(db, `tenants/${T}/invoices/EF1`), { totalCents: 1 });
    for (const p of ['platform/prices', 'platform/seller', 'platform/counters', 'feePayments/x']) await setDoc(doc(db, p), { a: 1 });
    await setDoc(doc(db, 'people/limpho'), { firstName: 'Limpho' });
    await setDoc(doc(db, 'inviteLinks/h1'), { tenantId: T, employeeId: 'e1' });
    await setDoc(doc(db, 'chats/c1'), { members: ['limpho', 'hr'], context: { kind: 'business', id: T } });
    await setDoc(doc(db, 'chats/c1/messages/m1'), { from: 'hr', text: 'Hello', removed: false });
    for (const u of ['limpho', 'hr']) await setDoc(doc(db, `chats/c1/members/${u}`), { uid: u, chat: true, muted: false, unread: 1 });
    await setDoc(doc(db, 'chatReports/x1'), { note: 'secret' });
    await setDoc(doc(db, 'chatEvidence/c1_m1'), { sealed: 'secret' });
    await setDoc(doc(db, 'apiKeyHashes/k1'), { hash: 'secret' });
    await setDoc(doc(db, 'appLogs/l1'), { level: 'error', message: 'x' });
  });
});

const employees = (db, t = T) => collection(db, `tenants/${t}/employees`);

test('administrators and payroll list employees; other roles do not', async () => {
  await assertSucceeds(getDocs(employees(as('hr'))));
  await assertSucceeds(getDocs(employees(as('pay'))));
  for (const u of ['approver', 'viewer', 'limpho', 'gone', 'outsider']) await assertFails(getDocs(employees(as(u))));
  await assertFails(getDocs(employees(env.unauthenticatedContext().firestore())));
});

test('an employee opens only their own record', async () => {
  await assertSucceeds(getDoc(doc(as('limpho'), `tenants/${T}/employees/e1`)));
  await assertFails(getDoc(doc(as('limpho'), `tenants/${T}/employees/e2`)));
});

test('salaries and pay runs: only for the roles that work with them, and nobody writes', async () => {
  const [salary, run, line] = [`tenants/${T}/payDetails/e1`, `tenants/${T}/payRuns/r1`, `tenants/${T}/payRuns/r1/lines/e1`];
  for (const u of ['hr', 'pay']) await assertSucceeds(getDoc(doc(as(u), salary)));
  for (const u of ['approver', 'viewer', 'limpho', 'gone', 'outsider']) await assertFails(getDoc(doc(as(u), salary)));
  for (const u of ['hr', 'pay', 'approver']) {
    await assertSucceeds(getDocs(collection(as(u), `tenants/${T}/payRuns`)));
    await assertSucceeds(getDocs(collection(as(u), `${run}/lines`)));
  }
  for (const u of ['viewer', 'limpho', 'gone', 'outsider']) for (const p of [run, line]) await assertFails(getDoc(doc(as(u), p)));
  for (const p of [salary, run, line]) await assertFails(updateDoc(doc(as('hr'), p), { status: 'approved' }));
});

test('payslips and year totals: your own, or as payroll; nobody writes', async () => {
  for (const c of ['payslips', 'yearTotals']) {
    const of = (u, e) => getDocs(query(collection(as(u), `tenants/${T}/${c}`), where('employeeId', '==', e)));
    for (const u of ['hr', 'pay', 'limpho']) await assertSucceeds(of(u, 'e1'));
    await assertFails(of('limpho', 'e2'));
    await assertFails(getDocs(collection(as('limpho'), `tenants/${T}/${c}`)));
    for (const u of ['approver', 'viewer', 'gone', 'outsider']) await assertFails(of(u, 'e1'));
  }
  await assertFails(updateDoc(doc(as('hr'), `tenants/${T}/payslips/r1_e1`), { netCents: 2 }));
  await assertFails(updateDoc(doc(as('hr'), `tenants/${T}/yearTotals/2026-2027_e1`), { settledIn: null }));
});

test('bank files show no account, and the paying account is for the server only', async () => {
  const files = (u) => getDocs(collection(as(u), `tenants/${T}/payRuns/r1/bankFiles`));
  for (const u of ['hr', 'pay', 'approver']) await assertSucceeds(files(u));
  for (const u of ['viewer', 'limpho', 'outsider']) await assertFails(files(u));
  for (const u of ['hr', 'pay']) await assertFails(getDoc(doc(as(u), `tenants/${T}/system/payingAccount`)));
  await assertFails(setDoc(doc(as('pay'), `tenants/${T}/payRuns/r1/bankFiles/2`), { count: 0 }));
});

test('declarations to SARS: also for the accountant, not for employees, and nobody writes', async () => {
  const all = (u) => getDocs(collection(as(u), `tenants/${T}/emp201`));
  for (const u of ['hr', 'pay', 'approver', 'viewer']) await assertSucceeds(all(u));
  for (const u of ['limpho', 'gone', 'outsider']) await assertFails(all(u));
  await assertFails(updateDoc(doc(as('hr'), `tenants/${T}/emp201/2026-12`), { status: 'paid' }));
});

test('nobody reads ID numbers, bank details or key hashes directly', async () => {
  for (const u of ['hr', 'pay', 'limpho']) {
    await assertFails(getDoc(doc(as(u), `tenants/${T}/employeePrivate/e1`)));
    await assertFails(getDoc(doc(as(u), `tenants/${T}/bankAccounts/e1`)));
    await assertFails(getDoc(doc(as(u), 'apiKeyHashes/k1')));
  }
});

test('eFundaHR staff see businesses but not their people', async () => {
  const staff = as('staff', { platformAdmin: true });
  await assertSucceeds(getDocs(collection(staff, 'tenants')));
  await assertFails(getDocs(employees(staff)));
  await assertFails(getDocs(collection(staff, `tenants/${T}/auditLog`)));
  await assertFails(getDocs(collection(as('hr'), 'tenants')));
});

test('the app cannot change anything directly, not even an administrator', async () => {
  const db = as('hr');
  await assertFails(updateDoc(doc(db, `tenants/${T}`), { name: 'x' }));
  await assertFails(updateDoc(doc(db, `tenants/${T}/members/hr`), { roles: ['admin', 'approver'] }));
  await assertFails(updateDoc(doc(db, `tenants/${T}/employees/e1`), { status: 'left' }));
  await assertFails(addDoc(collection(db, `tenants/${T}/auditLog`), { action: 'fake' }));
  await assertFails(deleteDoc(doc(db, `tenants/${T}/auditLog/a1`)));
});

test('only administrators read the audit log and key names', async () => {
  await assertSucceeds(getDocs(collection(as('hr'), `tenants/${T}/auditLog`)));
  await assertSucceeds(getDocs(collection(as('hr'), `tenants/${T}/apiKeys`)));
  await assertFails(getDocs(collection(as('pay'), `tenants/${T}/auditLog`)));
  await assertFails(getDocs(collection(as('pay'), `tenants/${T}/apiKeys`)));
});

test('a person finds their own businesses and nobody else\'s', async () => {
  const mine = (db, uid) => getDocs(query(collectionGroup(db, 'members'), where('uid', '==', uid)));
  await assertSucceeds(mine(as('pay'), 'pay'));
  await assertFails(mine(as('pay'), 'hr'));
});

test('hours: only your own, nobody changes them, and links are for the server', async () => {
  for (const c of ['times', 'shifts', 'workDone']) {
    const own = (db, e) => getDocs(query(collection(db, `tenants/${T}/${c}`), where('employeeId', '==', e), where('week', 'in', ['2026-11-02', '2026-11-09'])));
    await assertSucceeds(own(as('limpho'), 'e1'));
    await assertFails(own(as('limpho'), 'e2'));
    await assertFails(own(as('outsider'), 'e1'));
    await assertFails(getDocs(collection(as('limpho'), `tenants/${T}/${c}`)));
    await assertFails(updateDoc(doc(as('limpho'), `tenants/${T}/${c}/e1`), { minutes: 600 }));
    await assertFails(updateDoc(doc(as('hr'), `tenants/${T}/${c}/e1`), { minutes: 600 }));
  }
  await assertFails(getDoc(doc(as('hr'), 'inviteLinks/h1')));
});

test('jobs: adverts for everybody, an application only for the applicant, scores for nobody', async () => {
  const visitor = env.unauthenticatedContext().firestore();
  await assertSucceeds(getDocs(collection(visitor, 'publicJobs')));
  await assertFails(setDoc(doc(as('hr'), 'publicJobs/j2'), { title: 'Fake' }));
  await assertSucceeds(getDocs(query(collection(as('limpho'), 'applications'), where('uid', '==', 'limpho'))));
  await assertFails(getDocs(collection(as('hr'), 'applications')));
  for (const u of ['hr', 'pay', 'limpho']) await assertFails(getDoc(doc(as(u), 'applications/j1_outsider')));
  await assertFails(updateDoc(doc(as('limpho'), 'applications/j1_limpho'), { status: 'hired' }));
  await assertSucceeds(getDocs(collection(as('hr'), `tenants/${T}/jobs`)));
  await assertSucceeds(getDocs(query(collection(as('pay'), `tenants/${T}/jobs`), where('panel', 'array-contains', 'pay'))));
  for (const u of ['approver', 'limpho', 'outsider']) await assertFails(getDoc(doc(as(u), `tenants/${T}/jobs/j1`)));
  for (const u of ['hr', 'pay', 'limpho']) await assertFails(getDoc(doc(as(u), `tenants/${T}/jobs/j1/reviews/limpho_pay`)));
  await assertSucceeds(getDoc(doc(as('limpho'), 'people/limpho')));
  await assertFails(getDoc(doc(as('hr'), 'people/limpho')));
});

test('tenders: open ones for everybody, the others only for a proven email address that was invited', async () => {
  const visitor = env.unauthenticatedContext().firestore();
  await assertSucceeds(getDocs(query(collection(visitor, 'publicTenders'), where('access', '==', 'open'))));
  await assertFails(getDocs(collection(visitor, 'publicTenders')));
  await assertSucceeds(getDoc(doc(visitor, 'publicTenders/t1/questions/q1')));
  const invited = as('limpho', { email: 'limpho@x.test', email_verified: true });
  for (const p of ['publicTenders/t2', 'publicTenders/t2/questions/q1', 'tenderInvites/t2_limpho@x.test']) {
    await assertSucceeds(getDoc(doc(invited, p)));
    for (const db of [visitor, as('limpho', { email: 'limpho@x.test', email_verified: false }), as('pay', { email: 'pay@x.test', email_verified: true })]) await assertFails(getDoc(doc(db, p)));
  }
  await assertSucceeds(getDocs(query(collection(invited, 'tenderInvites'), where('email', '==', 'limpho@x.test'))));
});

test('bids: only the bidder; tenders and scores only through the server', async () => {
  await assertSucceeds(getDocs(query(collection(as('limpho'), 'bids'), where('uid', '==', 'limpho'))));
  for (const u of ['hr', 'pay', 'outsider']) await assertFails(getDoc(doc(as(u), 'bids/t1_limpho')));
  await assertFails(getDocs(query(collection(as('hr'), 'bids'), where('tenantId', '==', T))));
  await assertFails(updateDoc(doc(as('limpho'), 'bids/t1_limpho'), { priceCents: 2 }));
  for (const u of ['hr', 'pay']) for (const p of ['', '/reviews/pay']) await assertFails(getDoc(doc(as(u), `tenants/${T}/tenders/t1${p}`)));
});

test('suppliers and payments: only the roles that work with them, account numbers for nobody, and nobody writes', async () => {
  for (const u of ['hr', 'pay']) await assertSucceeds(getDocs(collection(as(u), `tenants/${T}/payees`)));
  for (const u of ['approver', 'viewer', 'limpho', 'outsider']) await assertFails(getDoc(doc(as(u), `tenants/${T}/payees/s1`)));
  for (const c of ['payments', 'paymentFiles', 'contracts', 'work']) {
    for (const u of ['hr', 'pay', 'approver']) await assertSucceeds(getDocs(collection(as(u), `tenants/${T}/${c}`)));
    for (const u of ['viewer', 'limpho', 'outsider']) await assertFails(getDoc(doc(as(u), `tenants/${T}/${c}/p1`)));
    await assertFails(updateDoc(doc(as('hr'), `tenants/${T}/${c}/p1`), { amountCents: 2 }));
  }
  for (const p of [`tenants/${T}/payeeBanks/s1`, 'payLinks/h1']) await assertFails(getDoc(doc(as('hr'), p)));
});

test('quick quotes: administrators and procurement see the request, nobody a price or a link', async () => {
  for (const u of ['hr', 'buyer']) {
    await assertSucceeds(getDocs(collection(as(u), `tenants/${T}/quotes`)));
    await assertFails(getDoc(doc(as(u), `tenants/${T}/quotes/q1/answers/a1`)));
    await assertFails(getDocs(collection(as(u), `tenants/${T}/quotes/q1/answers`)));
    await assertFails(getDoc(doc(as(u), 'quoteLinks/h1')));
  }
  for (const u of ['approver', 'pay', 'viewer', 'limpho', 'outsider']) await assertFails(getDoc(doc(as(u), `tenants/${T}/quotes/q1`)));
  await assertFails(updateDoc(doc(as('buyer'), `tenants/${T}/quotes/q1`), { status: 'chosen' }));
});

test('transport: who plans it sees the trips, procurement only drivers and vehicles, and a pick-up place is for nobody', async () => {
  const get = (u, c) => getDoc(doc(as(u, { email: `${u}@x.test`, email_verified: true }), `tenants/${T}/${c}/x1`));
  for (const c of ['drivers', 'vehicles', 'trips']) {
    for (const u of ['hr', 'approver']) await assertSucceeds(get(u, c));
    for (const u of ['pay', 'viewer', 'limpho', 'outsider']) await assertFails(get(u, c));
    await assertFails(updateDoc(doc(as('hr'), `tenants/${T}/${c}/x1`), { status: 'done' }));
  }
  for (const c of ['drivers', 'vehicles']) await assertSucceeds(get('buyer', c));
  await assertFails(get('buyer', 'trips'));
  for (const u of ['hr', 'limpho']) await assertFails(get(u, 'pickups'));
});

test('our own prices and invoices: prices for everybody, an invoice for the business and staff, and nobody writes', async () => {
  const [visitor, staff] = [env.unauthenticatedContext().firestore(), as('staff', { platformAdmin: true })];
  await assertSucceeds(getDoc(doc(visitor, 'platform/prices')));
  await assertFails(getDoc(doc(as('hr'), 'platform/seller')));
  await assertSucceeds(getDoc(doc(staff, 'platform/seller')));
  for (const p of ['platform/counters', 'feePayments/x']) await assertFails(getDoc(doc(staff, p)));
  for (const db of [as('hr'), as('viewer'), staff]) await assertSucceeds(getDocs(collection(db, `tenants/${T}/invoices`)));
  for (const u of ['pay', 'limpho', 'outsider']) await assertFails(getDoc(doc(as(u), `tenants/${T}/invoices/EF1`)));
  for (const p of ['platform/prices', `tenants/${T}/invoices/EF1`]) await assertFails(updateDoc(doc(staff, p), { a: 2 }));
});

test('chats: only the people in one read it, not other administrators or staff, and nobody writes a message', async () => {
  const messages = (db) => getDocs(query(collection(db, 'chats/c1/messages'), where('removed', '==', false)));
  for (const u of ['limpho', 'hr']) await assertSucceeds(messages(as(u)));
  for (const u of ['pay', 'approver', 'outsider']) await assertFails(messages(as(u)));
  await assertFails(messages(as('staff', { platformAdmin: true })));
  await assertFails(setDoc(doc(as('limpho'), 'chats/c1/messages/m2'), { from: 'hr', text: 'fake', removed: false }));
  await assertFails(updateDoc(doc(as('limpho'), 'chats/c1'), { members: ['limpho', 'pay'] }));
  await assertSucceeds(updateDoc(doc(as('limpho'), 'chats/c1/members/limpho'), { unread: 0 }));
  await assertFails(updateDoc(doc(as('limpho'), 'chats/c1/members/hr'), { unread: 0 }));
  for (const p of ['chatReports/x1', 'chatEvidence/c1_m1']) await assertFails(getDoc(doc(as('hr'), p)));
});

test('a chat record is never access to a business', async () => {
  await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'chats/c1/members/stranger'), { uid: 'stranger', chat: true, status: 'active', roles: ['admin'] }));
  await assertFails(getDoc(doc(as('stranger'), `tenants/${T}`)));
  await assertFails(getDocs(employees(as('stranger'))));
});

test('error logs: signed-in people add with fixed fields, only staff read and clear', async () => {
  const log = { level: 'error', message: 'Boom', userId: 'pay', at: serverTimestamp() };
  await assertSucceeds(addDoc(collection(as('pay'), 'appLogs'), log));
  await assertFails(addDoc(collection(as('pay'), 'appLogs'), { ...log, userId: 'hr' }));
  await assertFails(addDoc(collection(as('pay'), 'appLogs'), { ...log, idNumber: '1' }));
  await assertFails(getDocs(collection(as('hr'), 'appLogs')));
  await assertSucceeds(getDocs(collection(as('staff', { platformAdmin: true }), 'appLogs')));
  await assertSucceeds(deleteDoc(doc(as('staff', { platformAdmin: true }), 'appLogs/l1')));
});

test('a session of a partner app opens one business, until its time is over', async () => {
  await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'tenants/other/members/hr'), { uid: 'hr', roles: ['admin'], status: 'active' }));
  const until = Date.now() + 3_600_000;
  const db = as('hr', { partner: 'ilapha', only: T, until });
  await assertSucceeds(getDoc(doc(db, `tenants/${T}/employees/e1`)));
  await assertFails(getDoc(doc(db, 'tenants/other')));
  await assertSucceeds(getDoc(doc(as('hr'), 'tenants/other')));
  await assertFails(getDoc(doc(as('hr', { partner: 'ilapha', only: T, until: Date.now() - 1000 }), `tenants/${T}/employees/e1`)));
  for (const p of ['partners/ilapha', 'partnerEmployers/x', 'partnerPeople/x', 'ssoUsed/x', 'ssoPending/x']) await assertFails(getDoc(doc(as('hr'), p)));
});
