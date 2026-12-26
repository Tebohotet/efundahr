// Sign-up, plans and our own fees. Runs the real functions in memory, with a provider made of paper.
process.env.GCLOUD_PROJECT ??= 'demo-efundahr';
process.env.FIREBASE_CONFIG ??= JSON.stringify({ projectId: 'demo-efundahr', storageBucket: 'demo-efundahr.appspot.com' });
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import * as f from '../index';
import { momentOf } from '../hours/time';
import type { InvoiceDoc } from './billing';
import { statementOf } from './statement';
import { call, list, notices, read, reset, seed, useFakes } from '../testing/fakeDb';
import { hookFrom, runBilling } from './billing';
import { provider } from './paystack';
import { linesFor, nextMonth, pricesOn, vatIn } from './plans';

const code = (c: string) => (e: { code?: string }) => e.code === c;
const as = (uid: string, fn: unknown, data = {}, verified = true) => call(fn, uid, data, { email: `${uid}@x.test`, email_verified: verified });
const staff = (fn: unknown, data = {}) => call(fn, 'staff1', data, { platformAdmin: true });
const PRICES = {
  company: '0', hr: '200', procurement: '150', payments: '0', perPerson: '10', signup: 'yes', termsUrl: 'https://x.test/terms',
  sellerName: 'eFundaSA (Pty) Ltd', sellerAddress: '1 Demo Street', sellerBank: 'FNB 62000000000, branch 250655', sellerEmail: 'Accounts@x.test', sellerPhone: '082 123 4567',
};
const NEW = { name: 'Bakery', adminName: 'Anna', modules: ['hr', 'procurement'], agree: true };
const tenant = (t: string) => read(`tenants/${t}`)!;
const invoicesOf = (t: string) => list(`tenants/${t}/invoices`);
const night = async (date: string) => {
  mock.timers.setTime(momentOf(date, '02:30'));
  return runBilling(date);
};
const real = { ...provider };
const paid = new Map<string, number>();
useFakes();
beforeEach(() => {
  reset();
  paid.clear();
  Object.assign(provider, real, { ready: () => false });
  mock.timers.enable({ apis: ['Date'], now: momentOf('2026-12-01', '09:00') });
});
afterEach(() => mock.timers.reset());
const online = () => Object.assign(provider, {
  ready: () => true, start: async (c: { reference: string }) => `https://pay.test/${c.reference}`,
  look: async (r: string) => ({ paid: paid.has(r), amountCents: paid.get(r) ?? 0, currency: 'ZAR' }),
});
async function start(uid = 'anna'): Promise<string> {
  await staff(f.savePrices, PRICES);
  return (await as(uid, f.startBusiness, NEW)).tenantId;
}

test('prices: parts, people, VAT inside, and the last day of a month', () => {
  const p = { modules: { hr: 200_00, procurement: 150_00, payments: 0 }, perPersonCents: 10_00 };
  assert.deepEqual(linesFor(p, ['hr', 'payments'], 3).map((l) => l.cents), [200_00, 30_00]);
  assert.deepEqual(linesFor(p, ['procurement'], 3).map((l) => l.cents), [150_00]);
  assert.equal(vatIn(115_00), 15_00);
  assert.deepEqual([nextMonth('2027-01-31', 31), nextMonth('2027-02-28', 31), nextMonth('2026-12-15', 15)], ['2027-02-28', '2027-03-31', '2027-01-15']);
  assert.deepEqual(linesFor({ companyCents: 500_00, modules: { hr: 0, procurement: 0, payments: 0 }, perPersonCents: 0 }, ['hr', 'payments'], 40), [{ label: 'eFundaHR, 1 month', cents: 500_00 }]);
  const doc = { current: p, next: { ...p, perPersonCents: 12_00, from: '2027-02-01' } };
  assert.deepEqual([pricesOn(doc, '2027-01-31').perPersonCents, pricesOn(doc, '2027-02-01').perPersonCents], [10_00, 12_00]);
});

test('starting: only when it is open, with a proven address, and at most three', async () => {
  await assert.rejects(as('anna', f.startBusiness, NEW), /cannot start by themselves/);
  await assert.rejects(as('anna', f.savePrices, PRICES), code('permission-denied'));
  await assert.rejects(staff(f.savePrices, { ...PRICES, termsUrl: '' }), /terms/);
  await staff(f.savePrices, PRICES);
  await assert.rejects(as('anna', f.startBusiness, NEW, false), /prove your email/);
  await assert.rejects(as('anna', f.startBusiness, { ...NEW, agree: false }), /Agree/);
  const { tenantId, trialEndsOn } = await as('anna', f.startBusiness, NEW);
  assert.deepEqual([trialEndsOn, tenant(tenantId).status, read(`tenants/${tenantId}/members/anna`)!.roles], ['2026-12-31', 'trial', ['admin']]);
  await as('anna', f.saveEmployee, { tenantId, firstName: 'A', lastName: 'B', workerType: 'employee' });
  await as('anna', f.startBusiness, NEW);
  await as('anna', f.startBusiness, NEW);
  await assert.rejects(as('anna', f.startBusiness, NEW), code('resource-exhausted'));
});

test('a month: nothing during the trial, then one invoice with what is used', async () => {
  const t = await start();
  seed(`tenants/${t}/employees/e1`, { status: 'active' });
  seed(`tenants/${t}/employees/e2`, { status: 'left' });
  seed('tenants/old', { name: 'CatholicSA', status: 'active' });
  assert.deepEqual(await night('2026-12-30'), { billed: 0, paused: 0 });
  await night('2026-12-31');
  await night('2027-01-01');
  const [x] = invoicesOf(t);
  assert.deepEqual([invoicesOf(t).length, x.number, x.totalCents, x.vatCents, x.from, x.to, x.dueOn], [1, 'EF00001', 360_00, 0, '2026-12-31', '2027-01-30', '2027-01-14']);
  assert.deepEqual([tenant(t).billing.nextOn, notices.at(-1)!.members, invoicesOf('old').length], ['2027-01-31', ['anna'], 0]);
  const pdf = await as('anna', f.openInvoice, { tenantId: t, invoiceId: 'EF00001' });
  assert.equal(Buffer.from(pdf.data, 'base64').subarray(0, 5).toString(), '%PDF-');
  await assert.rejects(as('eve', f.openInvoice, { tenantId: t, invoiceId: 'EF00001' }), code('permission-denied'));
});

test('not paid: four weeks later read-only, and after paying everything works at once without the lost time', async () => {
  const t = await start();
  await night('2026-12-31');
  assert.equal((await night('2027-01-27')).paused, 0);
  assert.equal((await night('2027-01-28')).paused, 1);
  assert.deepEqual([tenant(t).status, tenant(t).suspendedFor], ['suspended', 'billing']);
  await assert.rejects(as('anna', f.saveEmployee, { tenantId: t, firstName: 'A', lastName: 'B', workerType: 'employee' }), /under Plan and invoices/);
  assert.equal((await as('anna', f.billingOverview, { tenantId: t })).status, 'suspended');
  await night('2027-03-10');
  assert.equal(invoicesOf(t).length, 1, 'no new invoices while nothing works');
  await as('anna', f.payInvoice, { tenantId: t, invoiceId: 'EF00001' });
  assert.deepEqual([tenant(t).status, tenant(t).billing.nextOn, tenant(t).billing.dueOn], ['active', '2027-03-10', null]);
});

test('staff suspended a business: paying does not open it again', async () => {
  const t = await start();
  await night('2026-12-31');
  await staff(f.setTenantStatus, { tenantId: t, status: 'suspended', reason: 'Fraud' });
  await staff(f.closeInvoice, { tenantId: t, invoiceId: 'EF00001', what: 'paid', reference: 'EF00001' });
  assert.equal(tenant(t).status, 'suspended');
  await assert.rejects(as('anna', f.setSubscription, { tenantId: t, stop: false }), /contact eFundaHR/);
});

test('paying online: only what the provider itself confirms counts, once', async () => {
  const t = await start();
  await night('2026-12-31');
  online();
  await assert.rejects(as('eve', f.payInvoice, { tenantId: t, invoiceId: 'EF00001' }), code('permission-denied'));
  const ref = async () => (await as('anna', f.payInvoice, { tenantId: t, invoiceId: 'EF00001' })).url.split('/').pop() as string;
  const [a, b] = [await ref(), await ref()];
  const hook = (reference: string) => hookFrom({ event: 'charge.success', data: { reference, status: 'success', amount: 350_00 } });
  await hook(a);
  assert.equal(invoicesOf(t)[0].status, 'open', 'a false message');
  paid.set(a, 1_00);
  await hook(a);
  assert.equal(invoicesOf(t)[0].status, 'open', 'a wrong amount');
  paid.set(a, 350_00);
  await hook(a);
  await hook(a);
  assert.deepEqual([invoicesOf(t)[0].status, tenant(t).status, notices.filter((n) => n.status === 'Paid').length], ['paid', 'active', 1]);
  paid.set(b, 350_00);
  await hook(b);
  assert.equal(read(`feePayments/${b}`)!.twice, true, 'paid twice is remembered');
  await hookFrom({ event: 'charge.success', data: { reference: '../../tenants/x' } });
  await assert.rejects(as('anna', f.payInvoice, { tenantId: t, invoiceId: 'EF00001' }), /does not have to be paid/);
});

test('somebody who paid and came back does not pay again', async () => {
  const t = await start();
  await night('2026-12-31');
  online();
  const { url } = await as('anna', f.payInvoice, { tenantId: t, invoiceId: 'EF00001' });
  assert.equal((await as('anna', f.checkInvoice, { tenantId: t, invoiceId: 'EF00001' })).status, 'open');
  paid.set(url.split('/').pop(), 350_00);
  assert.deepEqual(await as('anna', f.payInvoice, { tenantId: t, invoiceId: 'EF00001' }), { paid: true });
});

test('stopping: until the end of the month, no new invoice, and starting again', async () => {
  const t = await start();
  await as('anna', f.setSubscription, { tenantId: t, stop: true });
  await night('2026-12-31');
  assert.deepEqual([tenant(t).status, tenant(t).suspendedFor, invoicesOf(t).length], ['suspended', 'stopped', 0]);
  mock.timers.setTime(momentOf('2027-02-05', '10:00'));
  await as('anna', f.setSubscription, { tenantId: t, stop: false });
  assert.deepEqual([tenant(t).status, tenant(t).billing.nextOn, tenant(t).billing.stop], ['active', '2027-02-05', false]);
  await night('2027-02-06');
  assert.equal(invoicesOf(t).length, 1);
});

test('new prices: at once before anybody has a plan, later with 30 days notice; VAT only when registered', async () => {
  await staff(f.savePrices, PRICES);
  await staff(f.savePrices, { ...PRICES, hr: '250' });
  assert.equal(read('platform/prices')!.current.modules.hr, 250_00);
  const t = (await as('anna', f.startBusiness, NEW)).tenantId;
  await assert.rejects(staff(f.savePrices, { ...PRICES, hr: '300' }), /2026-12-31/);
  await staff(f.savePrices, { ...PRICES, hr: '300', from: '2027-01-01', sellerVatNo: '4000000000' });
  assert.deepEqual([read('platform/prices')!.current.modules.hr, read('platform/prices')!.next.from], [250_00, '2027-01-01']);
  await staff(f.savePrices, { ...PRICES, hr: '250', sellerVatNo: '4000000000' });
  assert.equal(read('platform/prices')!.next.from, '2027-01-01', 'saving other things keeps the planned prices');
  await night('2026-12-31');
  assert.deepEqual([invoicesOf(t)[0].totalCents, invoicesOf(t)[0].vatCents], [400_00, vatIn(400_00)]);
  await night('2027-01-31');
  assert.equal(invoicesOf(t).at(-1)!.totalCents, 450_00);
});

test('staff: charge a business or not, an EFT, and a mistake', async () => {
  await staff(f.savePrices, PRICES);
  seed('tenants/old', { name: 'CatholicSA', status: 'active', modules: ['hr'] });
  await assert.rejects(as('anna', f.setBilling, { tenantId: 'old', charge: 'yes', nextOn: '2026-12-01' }), code('permission-denied'));
  await staff(f.setBilling, { tenantId: 'old', charge: 'yes', nextOn: '2026-12-01' });
  await night('2026-12-02');
  await staff(f.closeInvoice, { tenantId: 'old', invoiceId: 'EF00001', what: 'void', reason: 'Our own business' });
  assert.deepEqual([invoicesOf('old')[0].status, tenant('old').billing.dueOn], ['void', null]);
  await assert.rejects(staff(f.closeInvoice, { tenantId: 'old', invoiceId: 'EF00001', what: 'paid' }), /not open/);
  await staff(f.setBilling, { tenantId: 'old', charge: 'no' });
  assert.equal(tenant('old').billing, null);
});

test('a statement: what was open before, invoices before payments, no cancelled invoice, and what is late', () => {
  const inv = (number: string, issuedOn: string, status: 'open' | 'paid' | 'void', paidOn: string | null = null) =>
    ({ number, issuedOn, dueOn: `${issuedOn.slice(0, 8)}15`, from: issuedOn, to: issuedOn, status, paidOn, totalCents: 500_00 }) as unknown as InvoiceDoc;
  const all = [inv('E1', '2026-10-01', 'open'), inv('E2', '2026-11-01', 'paid', '2026-11-01'), inv('E3', '2026-11-02', 'void'), inv('E4', '2026-12-01', 'paid', '2027-01-05')];
  const x = statementOf(all, '2026-11-01', '2026-12-10');
  assert.equal(x.openingCents, 500_00);
  assert.deepEqual(x.rows.map((r) => [r.number, r.chargeCents, r.paidCents, r.balanceCents]), [['E2', 500_00, 0, 1000_00], ['E2', 0, 500_00, 500_00], ['E4', 500_00, 0, 1000_00]]);
  assert.deepEqual([x.closingCents, x.lateCents], [1000_00, 500_00]);
  assert.deepEqual([statementOf(all, '2027-01-01', '2027-01-31').closingCents, statementOf([], '2027-01-01', '2027-01-31').closingCents], [500_00, 0]);
});

test('our documents: a PDF for the administrator and staff, not for another business', async () => {
  const t = await start();
  await night('2026-12-31');
  assert.equal(invoicesOf(t)[0].seller.email, 'accounts@x.test');
  const period = { tenantId: t, from: '2026-12-01', to: '2027-12-31' };
  const pdf = await as('anna', f.openStatement, period);
  assert.ok(Buffer.from(pdf.data, 'base64').toString('latin1').startsWith('%PDF-'));
  // Nobody knows what is paid after today.
  assert.deepEqual([pdf.name, pdf.closingCents], ['Statement_2026-12-01_2026-12-31.pdf', invoicesOf(t)[0].totalCents]);
  assert.ok((await staff(f.openStatement, period)).data);
  await assert.rejects(as('ben', f.openStatement, period), code('permission-denied'));
  await assert.rejects(as('anna', f.openStatement, { ...period, from: '2027-12-31', to: '2026-12-01' }), /last day comes after/);
  await assert.rejects(as('anna', f.openStatement, { ...period, from: '2027-02-01' }), /in the future/);
});
