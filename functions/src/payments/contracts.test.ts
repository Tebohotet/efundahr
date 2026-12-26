// Contracts, finished work, and the proof that it was paid. Runs the real functions in memory.
process.env.GCLOUD_PROJECT ??= 'demo-efundahr';
process.env.FIREBASE_CONFIG ??= JSON.stringify({ projectId: 'demo-efundahr', storageBucket: 'demo-efundahr.appspot.com' });
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import * as f from '../index';
import { momentOf } from '../hours/time';
import { call, files, list, notices, read, reset, seed, useFakes } from '../testing/fakeDb';
import { runContracts } from './contracts';
import { newPayee } from './payees';
import { amountOf, quantityFrom, remindOn, workProblem } from './rules';

const T = 't1';
const code = (c: string) => (e: { code?: string }) => e.code === c;
const as = (uid: string | null, fn: unknown, data = {}) => call(fn, uid, { tenantId: T, ...data }, uid ? { email: `${uid}@x.test`, email_verified: true } : {});
const member = (uid: string, roles: string[]) => seed(`tenants/${T}/members/${uid}`, { uid, displayName: uid, roles, status: 'active' });
const day = (d: string) => mock.timers.setTime(momentOf(d, '09:00'));
const contract = (x: string) => read(`tenants/${T}/contracts/${x}`)!;
const work = (x: string) => read(`tenants/${T}/work/${x}`)!;
const pay = (x: string) => read(`tenants/${T}/payments/${x}`)!;
const YEAR = { payeeId: 'b_sam', title: 'Cleaning the church', what: 'Every Friday, the hall and the church', tender: 'T0001', startsOn: '2027-01-01', endsOn: '2027-12-31', unit: 'month', price: '4 000' };
const PDF = Buffer.from('%PDF-1.4 proof of the work');
useFakes();
beforeEach(() => {
  reset();
  mock.timers.enable({ apis: ['Date'], now: momentOf('2026-12-28', '09:00') });
  seed(`tenants/${T}`, { name: 'St Peter', status: 'active', modules: ['procurement', 'payments'] });
  seed(`tenants/${T}/system/payingAccount`, { holder: 'St Peter', bank: 'FNB', branchCode: '250655', account: '62999999999', type: 'cheque', layoutId: 'general', layout: { columns: ['name', 'account', 'branch', 'amount', 'theirRef'], headings: false, file: 'csv', separator: ',', date: 'YYYYMMDD' } });
  seed(`tenants/${T}/tenders/t`, { number: 'T0001', title: 'Cleaning', panel: [], openedAt: 1 });
  seed('bids/t_sam', { uid: 'sam', tenantId: T, business: 'St Peter', tenderId: 't', tenderTitle: 'Cleaning', number: 'T0001', status: 'awarded', company: { name: 'Sam Cleaning' } });
  seed(`tenants/${T}/payees/b_sam`, { ...newPayee('S0001', { type: 'supplier', name: 'Sam Cleaning' }), bidId: 't_sam', chosenBy: ['hr', 'boss'], awards: [{ number: 'T0001', title: 'Cleaning', cents: 48_000_00 }], bank: { status: 'verified', name: 'FNB', last4: '0001' } });
  seed(`tenants/${T}/payeeBanks/b_sam`, { holder: 'Sam Cleaning', bank: 'FNB', branchCode: '250655', account: '62000000001', type: 'cheque', status: 'verified', savedBy: 'sam' });
  member('hr', ['admin']);
  member('boss', ['admin']);
  member('buyer', ['buyer']);
  member('app', ['approver']);
  member('pay', ['payroll']);
});
afterEach(() => mock.timers.reset());

const make = async (over = {}) => (await as('buyer', f.saveContract, { ...YEAR, ...over })).contractId as string;
const approve = (uid: string, contractId: string, over = {}) => as(uid, f.setContract, { contractId, to: 'active', priceCents: contract(contractId).priceCents, endsOn: contract(contractId).endsOn, ...over });
async function running(over = {}) {
  const c = await make(over);
  await as('buyer', f.setContract, { contractId: c, to: 'submitted' });
  await approve('hr', c);
  return c;
}
const send = async (contractId: string, over = {}, uid = 'sam') => (await as(uid, f.saveWork, { contractId, from: '2027-01-01', to: '2027-01-31', quantity: '1', invoiceNo: 'INV-1', ...over })).workId as string;

test('the rules: numbers, amounts, dates and limits', () => {
  assert.deepEqual([quantityFrom('0,5', 'month'), quantityFrom('22', 'trip'), quantityFrom('100', 'job')], [0.5, 22, 100]);
  for (const [v, u] of [['0', 'month'], ['1.5', 'trip'], ['101', 'job'], ['-1', 'trip'], ['', 'job'], ['1e3', 'trip']] as const) assert.equal(typeof quantityFrom(v, u), 'string', `${v} ${u}`);
  assert.deepEqual([amountOf('job', 35_000_00, 40), amountOf('trip', 850_00, 22), amountOf('month', 999_99, 0.5)], [14_000_00, 18_700_00, 500_00]);
  const c = { unit: 'month' as const, startsOn: '2027-01-01', endsOn: '2027-12-31', limitCents: 100 };
  const w = (from: string, to: string, amountCents = 10, quantity = 1) => ({ from, to, quantity, amountCents });
  assert.equal(workProblem(c, w('2027-02-01', '2027-02-28'), [w('2027-01-01', '2027-01-31')]), null);
  assert.match(workProblem(c, w('2027-01-31', '2027-02-28'), [w('2027-01-01', '2027-01-31')])!, /sent already/);
  assert.match(workProblem(c, w('2026-12-31', '2027-01-30'), [])!, /contract is from/);
  assert.match(workProblem(c, w('2027-02-01', '2027-02-28', 95), [w('2027-01-01', '2027-01-31')])!, /may cost/);
  assert.match(workProblem({ ...c, unit: 'job' }, w('2027-01-01', '2027-01-02', 1, 60), [w('2027-01-01', '2027-01-02', 1, 50)])!, /whole job/);
  assert.deepEqual([remindOn('2027-01-01', '2027-12-31'), remindOn('2027-01-01', '2027-01-31')], ['2027-12-01', '2027-01-24']);
});

test('a contract: somebody else approves what was on the screen, and then it cannot change', async () => {
  await assert.rejects(as('app', f.saveContract, YEAR), code('permission-denied'));
  await assert.rejects(make({ endsOn: '2026-01-01' }), /last day/);
  await assert.rejects(make({ limit: '10' }), /less than the price/);
  await assert.rejects(make({ payeeId: 'nobody' }), /does not exist/);
  const c = (await as('hr', f.saveContract, YEAR)).contractId;
  await assert.rejects(approve('boss', c), /cannot change to/);
  await as('hr', f.setContract, { contractId: c, to: 'submitted' });
  await assert.rejects(as('hr', f.saveContract, { ...YEAR, contractId: c, price: '9000' }), /cannot change/);
  await assert.rejects(approve('hr', c), /Somebody else/);
  await assert.rejects(approve('buyer', c), code('permission-denied'));
  await assert.rejects(approve('boss', c, { priceCents: 1 }), /changed/);
  assert.ok(!notices.some((n) => n.kind === 'bid'), 'the supplier hears nothing before the approval');
  await approve('boss', c);
  assert.deepEqual([contract(c).number, contract(c).status, contract(c).wakeOn], ['C0001', 'active', '2027-12-01']);
  assert.ok(notices.some((n) => n.kind === 'bid' && n.members.includes('sam')));
  seed(`tenants/${T}`, { ...read(`tenants/${T}`), modules: ['hr'] });
  await assert.rejects(make(), /switched off/);
});

test('from finished work to money: supplier, confirm, approve, bank, slip and proof', async () => {
  const c = await running();
  await assert.rejects(send(c), /future/);
  day('2027-02-01');
  await assert.rejects(send(c, {}, 'stranger'), code('permission-denied'));
  await assert.rejects(send('nothing', {}, 'stranger'), code('permission-denied'));
  const w = await send(c, { note: 'Four Fridays' });
  await assert.rejects(send(c, { invoiceNo: 'INV-2' }), /sent already/);
  const path = `tenants/${T}/contracts/${c}/sam/file-1800000000000.pdf`;
  files.set(path, PDF);
  await as('sam', f.addWorkFile, { workId: w, path, name: 'invoice.pdf' });
  assert.equal((await as('sam', f.openWorkFile, { workId: w, index: 0 })).name, 'invoice.pdf');
  await assert.rejects(as('stranger', f.openWorkFile, { workId: w, index: 0 }), code('permission-denied'));
  await assert.rejects(as('sam', f.decideWork, { workId: w, confirm: true, files: 1 }), code('permission-denied'));
  await assert.rejects(as('buyer', f.decideWork, { workId: w, confirm: true, files: 0 }), /document was added/);
  const x = (await as('buyer', f.decideWork, { workId: w, confirm: true, files: 1 })).paymentId;
  await assert.rejects(as('hr', f.decideWork, { workId: w, confirm: true, files: 1 }), /already/);
  assert.deepEqual([pay(x).status, pay(x).amountCents, pay(x).reference, pay(x).files.length, pay(x).warnings.length, work(w).paymentId], ['submitted', 4_000_00, 'INV-1', 1, 0, x]);
  // Who chose the supplier cannot approve the payment, and it is not paid yet.
  await assert.rejects(as('hr', f.decidePayment, { paymentId: x, approve: true, amountCents: 4_000_00 }), /Somebody else/);
  await as('app', f.decidePayment, { paymentId: x, approve: true, amountCents: 4_000_00 });
  await assert.rejects(as('sam', f.openPaymentSlip, { paymentId: x }), /not paid yet/);
  const file = await as('pay', f.makePaymentFile);
  await as('pay', f.closePaymentFile, { fileId: file.fileId, paid: true, paidOn: '2027-02-01' });
  const slip = await as('sam', f.openPaymentSlip, { paymentId: x });
  assert.ok(Buffer.from(slip.data, 'base64').subarray(0, 5).equals(Buffer.from('%PDF-')));
  assert.deepEqual(pay(x).paidTo, { bank: 'FNB', last4: '0001' });
  await assert.rejects(as('stranger', f.openPaymentSlip, { paymentId: x }), code('permission-denied'));
  const proof = `tenants/${T}/payments/${x}/proof-1800000000001.pdf`;
  files.set(proof, PDF);
  await assert.rejects(as('buyer', f.addPaymentProof, { paymentId: x, path: proof, name: 'bank.pdf' }), code('permission-denied'));
  await as('pay', f.addPaymentProof, { paymentId: x, path: proof, name: 'bank.pdf' });
  assert.equal((await as('sam', f.openPaymentSlip, { paymentId: x, proof: 0 })).name, 'bank.pdf');
  await assert.rejects(as('sam', f.openPaymentSlip, { paymentId: x, proof: 7 }), code('not-found'));
  const mine = await as('sam', f.myContracts);
  assert.deepEqual([mine.businesses[0].contracts.length, mine.businesses[0].work[0].status, mine.businesses[0].payments[0].status], [1, 'confirmed', 'paid']);
  assert.ok(!JSON.stringify([mine, list(`tenants/${T}/auditLog`), notices]).includes('62000000001'));
  assert.ok(!/preparedBy|chosenBy|approvedBy|warnings/.test(JSON.stringify(mine)));
  assert.deepEqual((await as('stranger', f.myContracts)).businesses, []);
});

test('work of a supplier without a login: who wrote it down does not confirm it', async () => {
  seed(`tenants/${T}/payees/roof`, newPayee('S0002', { type: 'supplier', name: 'Roof Fixers' }));
  const c = await running({ payeeId: 'roof', title: 'The roof', unit: 'job', price: '35000', startsOn: '2027-01-05', endsOn: '2027-02-05' });
  day('2027-01-20');
  const w = await send(c, { from: '2027-01-05', to: '2027-01-20', quantity: '40' }, 'buyer');
  await assert.rejects(as('buyer', f.decideWork, { workId: w, confirm: true, files: 0 }), /Somebody else/);
  await as('hr', f.decideWork, { workId: w, confirm: true, files: 0 });
  assert.equal(work(w).amountCents, 14_000_00);
  assert.deepEqual(pay(work(w).paymentId).preparedBy, ['hr', 'buyer']);
  assert.match(pay(work(w).paymentId).warnings.join(), /no invoice/);
  await assert.rejects(send(c, { from: '2027-01-20', to: '2027-01-20', quantity: '70', invoiceNo: 'INV-2' }, 'buyer'), /whole job/);
});

test('not confirmed, or the payment stopped: the work can be looked at again, and nothing is paid twice', async () => {
  const c = await running();
  day('2027-02-01');
  const a = await send(c);
  await assert.rejects(as('hr', f.decideWork, { workId: a, confirm: false }), /reason/i);
  await as('hr', f.decideWork, { workId: a, confirm: false, reason: 'The hall was not cleaned' });
  const b = await send(c);
  const x = (await as('hr', f.decideWork, { workId: b, confirm: true, files: 0 })).paymentId;
  await as('app', f.decidePayment, { paymentId: x, approve: false, amountCents: 4_000_00, note: 'Which weeks?' });
  await assert.rejects(as('buyer', f.savePayment, { paymentId: x, payeeId: 'b_sam', kind: 'supplier', amount: '9000', reference: 'X', reason: 'More money' }), /confirmed work/);
  await as('buyer', f.cancelPayment, { paymentId: x, reason: 'Look again' });
  assert.deepEqual([work(b).status, work(b).paymentId], ['waiting', null]);
  await as('hr', f.decideWork, { workId: b, confirm: true, files: 0 });
  assert.equal(list(`tenants/${T}/payments`).filter((p) => p.status !== 'cancelled').length, 1);
  // A payment beside the contract is possible, and the approver sees it.
  const y = (await as('buyer', f.savePayment, { payeeId: 'b_sam', kind: 'supplier', amount: '100', reference: 'EXTRA', reason: 'Soap and mops' })).paymentId;
  await as('buyer', f.submitPayment, { paymentId: y });
  assert.match(pay(y).warnings.join(), /Contract C0001 runs/);
});

test('the end: a warning in time, then it closes, and late work is still possible for 60 days', async () => {
  const c = await running();
  assert.deepEqual(await runContracts('2027-11-30'), { warned: 0, ended: 0 });
  assert.deepEqual(await runContracts('2027-12-01'), { warned: 1, ended: 0 });
  assert.deepEqual(await runContracts('2027-12-31'), { warned: 0, ended: 0 });
  assert.deepEqual(await runContracts('2028-01-01'), { warned: 0, ended: 1 });
  assert.equal(contract(c).status, 'ended');
  day('2028-02-15');
  await send(c, { from: '2027-12-01', to: '2027-12-31' });
  day('2028-03-15');
  await assert.rejects(send(c, { from: '2027-11-01', to: '2027-11-30', invoiceNo: 'INV-9' }), /No work can be sent/);
});

test('a stopped contract: only work from before that day', async () => {
  const c = await running();
  day('2027-02-10');
  await assert.rejects(as('hr', f.setContract, { contractId: c, to: 'stopped' }), /reason/i);
  await as('hr', f.setContract, { contractId: c, to: 'stopped', note: 'They did not come' });
  day('2027-03-01');
  await assert.rejects(send(c, { from: '2027-02-01', to: '2027-02-28' }), /2027-02-10/);
  await send(c, { from: '2027-02-01', to: '2027-02-10', quantity: '0.33' });
});
