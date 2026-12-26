// Suppliers, payments and refunds. Runs the real functions in memory.
process.env.GCLOUD_PROJECT ??= 'demo-efundahr';
process.env.FIREBASE_CONFIG ??= JSON.stringify({ projectId: 'demo-efundahr', storageBucket: 'demo-efundahr.appspot.com' });
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import * as f from '../index';
import { route } from '../api/api';
import { momentOf } from '../hours/time';
import { call, files, list, notices, read, reset, seed, useFakes } from '../testing/fakeDb';

const T = 't1';
const code = (c: string) => (e: { code?: string }) => e.code === c;
const as = (uid: string | null, fn: unknown, data = {}) => call(fn, uid, { tenantId: T, ...data }, uid ? { email: `${uid}@x.test`, email_verified: true } : {});
const member = (uid: string, roles: string[], extra = {}) => seed(`tenants/${T}/members/${uid}`, { uid, displayName: `${uid} Demo`, roles, status: 'active', ...extra });
const BANK = { holder: 'Ben Painters', bank: 'FNB', branchCode: '250655', account: '62000000001', type: 'cheque' };
const pay = (x: string) => read(`tenants/${T}/payments/${x}`)!;
const payee = (x: string) => read(`tenants/${T}/payees/${x}`)!;
useFakes();
beforeEach(() => {
  reset();
  mock.timers.enable({ apis: ['Date'], now: momentOf('2026-12-01', '09:00') });
  seed(`tenants/${T}`, { name: 'Sunrise', status: 'active', modules: ['hr', 'procurement', 'payments'] });
  seed(`tenants/${T}/system/payingAccount`, { holder: 'Sunrise', bank: 'FNB', branchCode: '250655', account: '62999999999', type: 'cheque', layoutId: 'general', layout: { columns: ['name', 'account', 'branch', 'amount', 'theirRef'], headings: false, file: 'csv', separator: ',', date: 'YYYYMMDD' } });
  member('hr', ['admin']);
  member('boss', ['admin']);
  member('buyer', ['buyer']);
  member('app', ['approver']);
  member('pay', ['payroll']);
});
afterEach(() => mock.timers.reset());

const supplier = async (name = 'Ben Painters') => (await as('buyer', f.savePayee, { name })).payeeId as string;
async function check(uid: string, payeeId: string, extra = {}) {
  const b = await as('hr', f.openPayeeBank, { payeeId });
  return as(uid, f.decidePayeeBank, { payeeId, status: 'verified', how: 'letter', version: b.version, ...extra });
}
async function ready(name?: string, account = BANK.account) {
  const s = await supplier(name);
  await as('buyer', f.savePayeeBank, { payeeId: s, ...BANK, account });
  await check('hr', s);
  return s;
}
const make = async (payeeId: string, over = {}) => (await as('buyer', f.savePayment, { payeeId, kind: 'supplier', amount: '1 500', reference: 'INV-7', reason: 'Paint for the hall', ...over })).paymentId as string;
const approve = (uid: string, paymentId: string, over = {}) => as(uid, f.decidePayment, { paymentId, approve: true, amountCents: 150_000, ...over });
async function approved(payeeId: string, over = {}) {
  const x = await make(payeeId, over);
  await as('buyer', f.submitPayment, { paymentId: x });
  await approve('app', x, { amountCents: pay(x).amountCents });
  return x;
}

test('a supplier: who may add one, and the account number is only for the administrator who checks it', async () => {
  await assert.rejects(as('app', f.savePayee, { name: 'Ben' }), code('permission-denied'));
  const s = await supplier();
  await as('buyer', f.savePayeeBank, { payeeId: s, ...BANK });
  assert.deepEqual([payee(s).number, payee(s).bank.last4], ['S0001', '0001']);
  assert.ok(!JSON.stringify([payee(s), list(`tenants/${T}/auditLog`), notices]).includes(BANK.account));
  await assert.rejects(as('buyer', f.openPayeeBank, { payeeId: s }), code('permission-denied'));
  assert.equal((await as('hr', f.openPayeeBank, { payeeId: s })).account, BANK.account);
  assert.ok(list(`tenants/${T}/auditLog`).some((l) => l.action === 'payee.bank.view'));
});

test('bank details: somebody else checks and says how, a change starts again, and known accounts are shown', async () => {
  seed(`tenants/${T}/employees/e1`, { firstName: 'Lerato', lastName: 'Buyer' });
  seed(`tenants/${T}/bankAccounts/e1`, { ...BANK });
  const s = await supplier();
  await as('hr', f.savePayeeBank, { payeeId: s, ...BANK });
  assert.match((await as('boss', f.openPayeeBank, { payeeId: s })).warnings[0], /account of Lerato Buyer, who works here/);
  await assert.rejects(check('hr', s), /Somebody else/);
  await assert.rejects(check('boss', s, { how: 'name' }), /bank letter or call/);
  await assert.rejects(check('boss', s, { version: '99' }), /changed meanwhile/);
  await check('boss', s);
  assert.equal(payee(s).bank.status, 'verified');
  await as('buyer', f.savePayee, { payeeId: s, name: 'Ben Painters Two' });
  assert.equal(payee(s).bank.status, 'pending');
  const other = await supplier('Copy');
  await as('buyer', f.savePayeeBank, { payeeId: other, ...BANK });
  assert.equal((await as('boss', f.openPayeeBank, { payeeId: other })).warnings.length, 2);
});

test('a payment: prepared, sent, approved by somebody else, and then it stays the same', async () => {
  const s = await supplier();
  const x = await make(s);
  await assert.rejects(approve('app', x), code('failed-precondition'));
  await as('buyer', f.submitPayment, { paymentId: x });
  assert.deepEqual([pay(x).status, pay(x).warnings], ['submitted', ['There is no invoice with it.']]);
  await assert.rejects(as('buyer', f.savePayment, { paymentId: x, payeeId: s, kind: 'supplier', amount: '9000', reference: 'INV-7', reason: 'Paint for the hall' }), /cannot change/);
  await assert.rejects(approve('buyer', x), code('permission-denied'));
  await assert.rejects(approve('app', x, { amountCents: 1 }), /changed/);
  await as('app', f.decidePayment, { paymentId: x, approve: false, note: 'Add the invoice', amountCents: 150_000 });
  const path = `tenants/${T}/payments/${x}/file-1765000000000.pdf`;
  files.set(path, Buffer.from('%PDF-1.7 invoice'));
  await as('buyer', f.addMoneyFile, { area: 'payments', id: x, path, name: 'invoice.pdf' });
  await as('buyer', f.submitPayment, { paymentId: x });
  assert.deepEqual(pay(x).warnings, []);
  assert.equal((await as('app', f.openMoneyFile, { area: 'payments', id: x, index: 0 })).name, 'invoice.pdf');
  await approve('app', x);
  await assert.rejects(as('buyer', f.addMoneyFile, { area: 'payments', id: x, path, name: 'other.pdf' }), /cannot change/);
});

test('an administrator who prepared it cannot approve it, unless there is really nobody else', async () => {
  const s = await supplier();
  const x = (await as('hr', f.savePayment, { payeeId: s, kind: 'other', amount: '1500', reference: 'Rent', reason: 'Rent of December' })).paymentId;
  await as('hr', f.submitPayment, { paymentId: x });
  await assert.rejects(approve('hr', x, { override: true }), /Somebody else/);
  for (const u of ['boss', 'app']) member(u, ['viewer']);
  await assert.rejects(approve('hr', x), /Nobody else/);
  await approve('hr', x, { override: true });
  assert.ok(list(`tenants/${T}/auditLog`).some((l) => l.action === 'payment.decide' && l.details.soleAdminOverride));
});

test('the same invoice is not paid twice, and what looks strange is shown', async () => {
  const s = await supplier();
  await approved(s);
  await assert.rejects(make(s, { reference: 'inv 7' }), /P0001 already has the reference/);
  const x = await make(s, { reference: 'INV-8' });
  await as('buyer', f.submitPayment, { paymentId: x });
  assert.match(pay(x).warnings[0], /P0001 is for the same amount/);
  await as('buyer', f.cancelPayment, { paymentId: x, reason: 'Wrong invoice' });
  await make(s, { reference: 'INV-8' });
});

test('the bank file: approved and checked only, nobody twice, and then paid or not used', async () => {
  const a = await ready();
  const x = await approved(a);
  const b = await supplier('Not checked');
  const y = await approved(b, { reference: 'A1' });
  await make(a, { reference: 'INV-9', amount: '10' });
  await assert.rejects(as('buyer', f.makePaymentFile), code('permission-denied'));
  const file = await as('pay', f.makePaymentFile);
  assert.deepEqual([file.fileId, file.count, file.totalCents, file.waiting], ['F0001', 1, 150_000, ['Not checked']]);
  assert.match(Buffer.from(file.data, 'base64').toString(), /^Ben Painters,62000000001,250655,1500\.00,INV-7\r\n$/);
  await assert.rejects(as('pay', f.makePaymentFile), /not checked: Not checked/);
  assert.equal((await as('pay', f.makePaymentFile, { fileId: 'F0001' })).totalCents, 150_000);
  await assert.rejects(as('buyer', f.cancelPayment, { paymentId: x, reason: 'Too late' }), /in a bank file/);
  await as('pay', f.closePaymentFile, { fileId: 'F0001', paid: false, reason: 'Wrong day' });
  assert.equal((await as('pay', f.makePaymentFile)).fileId, 'F0002');
  await assert.rejects(as('pay', f.closePaymentFile, { fileId: 'F0002', paid: true, paidOn: '2026-12-02' }), /today or earlier/);
  await as('pay', f.closePaymentFile, { fileId: 'F0002', paid: true, paidOn: '2026-12-01' });
  assert.deepEqual([pay(x).status, pay(x).paidOn, pay(y).status], ['paid', '2026-12-01', 'approved']);
  await assert.rejects(as('pay', f.closePaymentFile, { fileId: 'F0002', paid: true }), /already marked/);
  await as('hr', f.paymentReturned, { paymentId: x, reason: 'Account closed' });
  assert.deepEqual([pay(x).status, pay(x).fileId, payee(a).bank.status], ['approved', null, 'rejected']);
});

test('a blocked supplier gets nothing', async () => {
  const s = await ready();
  await approved(s);
  await assert.rejects(as('buyer', f.setPayeeStatus, { payeeId: s, status: 'blocked', reason: 'Fake invoices' }), code('permission-denied'));
  await as('hr', f.setPayeeStatus, { payeeId: s, status: 'blocked', reason: 'Fake invoices' });
  await assert.rejects(as('pay', f.makePaymentFile), /Blocked/);
  await assert.rejects(make(s, { reference: 'X' }), /blocked/);
});

test('who won a tender becomes a supplier, adds the bank details, and is not paid by who chose them', async () => {
  const bid = { uid: 'ben', email: 'ben@x.test', tenantId: T, business: 'Sunrise', tenderId: 'x1', tenderTitle: 'Paint', number: 'T0001', company: { name: 'Ben Painters', regNo: null, vatNo: null, contact: 'Ben', phone: null, address: null }, priceCents: 200_000, status: 'submitted', papers: {} };
  seed('bids/x1_ben', bid);
  seed(`tenants/${T}/tenders/x1`, { number: 'T0001', title: 'Paint', status: 'proposed', panel: [], openedBy: ['hr', 'buyer'], openedAt: 1, setAside: {}, award: { bidId: 'x1_ben', company: 'Ben Painters', by: 'buyer', priceCents: 200_000, reason: 'Best' } });
  await assert.rejects(as('ben', f.savePayeeBank, { bidId: 'x1_ben', ...BANK }), code('not-found'));
  await as('hr', f.decideAward, { tenderId: 'x1', bidId: 'x1_ben', approve: true });
  const s = 'b_ben';
  assert.deepEqual([payee(s).name, payee(s).chosenBy, payee(s).awards[0].cents], ['Ben Painters', ['buyer', 'hr'], 200_000]);
  await as('ben', f.savePayeeBank, { bidId: 'x1_ben', ...BANK });
  await assert.rejects(check('hr', s), /helped to choose/);
  await check('boss', s);
  const x = await make(s, { amount: '2500' });
  await as('buyer', f.submitPayment, { paymentId: x });
  assert.ok(pay(x).warnings.some((w: string) => /awarded for R2000\.00/.test(w)));
  await assert.rejects(approve('hr', x, { amountCents: 250_000 }), /helped to choose/);
  await approve('boss', x, { amountCents: 250_000 });
  await as('pay', f.makePaymentFile);
  notices.length = 0;
  await as('pay', f.closePaymentFile, { fileId: 'F0001', paid: true });
  assert.deepEqual([notices[0].kind, notices[0].members.includes('ben')], ['bid', true]);
});

test('a refund from another app: no account numbers, no second payment, and the person types the details once', async () => {
  const { key } = await as('hr', f.createApiKey, { name: 'Ilapha', app: 'ilapha' });
  const other = await as('hr', f.createApiKey, { name: 'LMS', app: 'efundasa' });
  const body = { externalRef: 'refund/9', name: 'Sipho Rider', amountCents: 8_500, reference: 'Trip 77', reason: 'Trip cancelled after paying', phone: '0821234567' };
  const post = (b: object) => route('POST', '/v1/payments', {}, `Bearer ${key}`, b) as Promise<{ status: number; body: { id: string; link: string; status: string; bankDetails: string } }>;
  await assert.rejects(post({ ...body, account: '62000000001' }), /Not accepted: account/);
  await assert.rejects(post({ ...body, amountCents: 85.5 }), /whole number/);
  const first = await post(body);
  const again = await post(body);
  assert.deepEqual([first.status, again.status, again.body.id === first.body.id, list(`tenants/${T}/payments`).length], [201, 200, true, 1]);
  await assert.rejects(post({ ...body, amountCents: 9_000 }), /another amount/);
  const token = (l: string) => l.split('/').pop()!;
  await assert.rejects(call(f.openPayLink, null, { token: token(first.body.link) }), code('not-found'), 'the newer link replaces it');
  const seen = await call(f.openPayLink, null, { token: token(again.body.link) });
  assert.deepEqual(seen, { business: 'Sunrise', name: 'Sipho Rider', payments: [{ amountCents: 8_500, reference: 'Trip 77' }] });
  await call(f.savePayLinkBank, null, { token: token(again.body.link), ...BANK, holder: 'Sipho Rider' });
  await assert.rejects(call(f.savePayLinkBank, null, { token: token(again.body.link), ...BANK }), code('not-found'), 'once');
  assert.equal('link' in (await post(body)).body, false);
  const x = first.body.id;
  await check('hr', pay(x).payeeId, { how: 'name' });
  await approve('app', x, { amountCents: 8_500 });
  await as('pay', f.makePaymentFile);
  await as('pay', f.closePaymentFile, { fileId: 'F0001', paid: true });
  const get = (k: string) => route('GET', `/v1/payments/${x}`, {}, `Bearer ${k}`, null) as Promise<{ body: { status: string; paidOn: string } }>;
  const now = await get(key);
  assert.deepEqual([now.body.status, now.body.paidOn, JSON.stringify(now).includes('6200')], ['paid', '2026-12-01', false]);
  await assert.rejects(get(other.key), code('not-found'));
  assert.equal((await route('GET', '/v1/payments', { externalRef: 'refund/9' }, `Bearer ${key}`, null)).status, 200);
});

test('a link by hand: only while there are no bank details, and 14 days', async () => {
  const s = (await as('buyer', f.savePayee, { name: 'Anna Parent', type: 'person' })).payeeId;
  const { token } = await as('buyer', f.createPayLink, { payeeId: s });
  mock.timers.setTime(momentOf('2026-12-16', '09:00'));
  await assert.rejects(call(f.openPayLink, null, { token }), code('not-found'));
  const next = (await as('buyer', f.createPayLink, { payeeId: s })).token;
  await call(f.savePayLinkBank, null, { token: next, ...BANK });
  await assert.rejects(as('buyer', f.createPayLink, { payeeId: s }), /bank details already/);
  assert.ok(!JSON.stringify(list('payLinks')).includes(next));
});
