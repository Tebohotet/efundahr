// Payslips, totals of the tax year, settling the tax and bank files, with the real functions.
process.env.GCLOUD_PROJECT ??= 'demo-efundahr';
process.env.FIREBASE_CONFIG ??= JSON.stringify({ projectId: 'demo-efundahr', storageBucket: 'demo-efundahr.appspot.com' });
import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import * as f from '../index';
import { sniffType } from '../rules/papers';
import { call, list, read, reset, seed, useFakes } from '../testing/fakeDb';
import { TAX_TABLES } from './taxTables';
import { isLastPay } from './year';

const T = 't1';
const code = (c: string) => (e: { code?: string }) => e.code === c;
const member = (uid: string, roles: string[], extra = {}) => seed(`tenants/${T}/members/${uid}`, { uid, displayName: uid, roles, status: 'active', ...extra });
const months: Record<string, [string, string]> = { dec: ['2026-12-01', '2026-12-31'], jan: ['2027-01-01', '2027-01-31'], feb: ['2027-02-01', '2027-02-28'] };

function person(id: string, extra = {}, bank = {}) {
  seed(`tenants/${T}/employees/${id}`, {
    firstName: id, lastName: 'Demo', employeeNumber: `E-${id}`, workerType: 'employee', status: 'active', occupation: 'Teacher',
    startDate: '2026-12-01', hasTaxNumber: true, bank: { status: 'verified' }, ...extra,
  });
  seed(`tenants/${T}/employeePrivate/${id}`, { idType: 'sa_id', idNumber: '8001015009087' });
  seed(`tenants/${T}/bankAccounts/${id}`, { holder: `${id} Demo`, bank: 'Capitec', branchCode: '470010', account: `100000000${id.length}`, type: 'savings', status: 'verified', ...bank });
}
const pay = (id: string, extra = {}) => call(f.savePayDetails, 'hr', { tenantId: T, employeeId: id, payType: 'salary', frequency: 'monthly', amount: '20 000', hoursPerWeek: '40', ...extra });
const total = (id: string) => read(`tenants/${T}/yearTotals/2026-2027_${id}`)!;
const slip = (runId: string, id: string) => read(`tenants/${T}/payslips/${runId}_${id}`)!;
const line = (runId: string, id: string) => read(`tenants/${T}/payRuns/${runId}/lines/${id}`)!;

async function draft(month: string, input: Record<string, Record<string, string>> = {}): Promise<string> {
  const [periodStart, periodEnd] = months[month];
  const { runId } = await call(f.createPayRun, 'pay', { tenantId: T, frequency: 'monthly', periodStart, periodEnd, payDate: periodEnd });
  for (const [employeeId, i] of Object.entries(input)) await call(f.savePayRunLine, 'pay', { tenantId: T, runId, employeeId, ...i });
  return runId;
}
async function approve(runId: string) {
  assert.equal((await call(f.submitPayRun, 'pay', { tenantId: T, runId })).status, 'submitted');
  await call(f.decidePayRun, 'boss', { tenantId: T, runId, status: 'approved', version: read(`tenants/${T}/payRuns/${runId}`)!.version });
  return runId;
}
const paid = async (month: string, input = {}) => approve(await draft(month, input));

// The tests are about one tax year, so they always run in it.
mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-28T10:00:00Z') });
useFakes();
beforeEach(async () => {
  reset();
  seed(`tenants/${T}`, { name: 'Sunrise', legalName: 'Sunrise NPC', address: '1 Demo Street', status: 'active', sdlLiable: true });
  member('hr', ['admin']);
  member('pay', ['payroll']);
  member('boss', ['approver']);
  member('annLogin', ['employee'], { employeeId: 'ann' });
  person('ann');
  await pay('ann');
});

test('a payslip is made at approval, has what the law asks for, and never changes', async () => {
  const runId = await draft('dec', { ann: { overtime: '4', loan: '200', costsPaidBack: '150' } });
  assert.equal(slip(runId, 'ann'), undefined);
  await approve(runId);
  const s = slip(runId, 'ann');
  assert.deepEqual([s.employer.name, s.employer.address, s.name, s.occupation, s.periodStart, s.periodEnd], ['Sunrise NPC', '1 Demo Street', 'ann Demo', 'Teacher', '2026-12-01', '2026-12-31']);
  assert.deepEqual(s.hours, [{ label: 'Overtime', hours: 4, rateCents: 173_07, cents: 692_28 }]);
  assert.equal(s.earnings.reduce((n: number, e: { cents: number }) => n + e.cents, 0), s.grossCents);
  assert.equal(s.grossCents - s.deductionsCents + s.costsPaidBackCents, s.netCents);
  assert.ok(s.deductions.some((d: { label: string }) => d.label === 'Loan repayment'));
  const before = JSON.stringify(s);
  await call(f.updateTenant, 'hr', { tenantId: T, name: 'New', legalName: 'New name', address: 'Elsewhere' });
  await pay('ann', { amount: '30 000' });
  await paid('jan');
  assert.equal(JSON.stringify(slip(runId, 'ann')), before);
});

test('without an address there is no payslip, so no approval', async () => {
  seed(`tenants/${T}`, { ...read(`tenants/${T}`), address: null });
  await assert.rejects(paid('dec'), /address/);
  assert.equal(list(`tenants/${T}/payslips`).length, 0);
});

test('the PDF: own payslip, or payroll and then it is in the log', async () => {
  person('benjamin');
  await pay('benjamin');
  const runId = await paid('dec');
  const open = (by: string, who: string) => call(f.openPayslip, by, { tenantId: T, payslipId: `${runId}_${who}` });
  const mine = await open('annLogin', 'ann');
  assert.equal(sniffType(Buffer.from(mine.data, 'base64')), 'application/pdf');
  assert.equal(mine.name, 'Payslip_2026-12-31_E-ann.pdf');
  assert.ok(!list(`tenants/${T}/auditLog`).some((l) => l.action === 'payslip.view'));
  await assert.rejects(open('annLogin', 'benjamin'), code('permission-denied'));
  await assert.rejects(open('annLogin', 'nobody'), code('permission-denied'));
  await assert.rejects(open('boss', 'ann'), code('permission-denied'));
  await open('pay', 'ann');
  assert.equal(list(`tenants/${T}/auditLog`).filter((l) => l.action === 'payslip.view').length, 1);
});

test('the year adds up from approved runs only, and is on the payslip', async () => {
  const [a, b] = [await paid('dec'), await draft('jan')];
  assert.equal(total('ann').total.grossCents, 20_000_00);
  await approve(b);
  assert.equal(total('ann').total.grossCents, 40_000_00);
  assert.equal(slip(a, 'ann').year.grossCents, 20_000_00);
  assert.equal(slip(b, 'ann').year.grossCents, 40_000_00);
  assert.equal(slip(b, 'ann').year.payeCents, line(a, 'ann').result.payeCents * 2);
});

test('which pay is the last of the tax year', () => {
  const t = TAX_TABLES[0];
  const p = (frequency: 'monthly' | 'weekly' | 'fortnightly', periodEnd: string, payDate = periodEnd) => isLastPay({ frequency, periodStart: '2027-01-01', periodEnd, payDate }, t);
  assert.deepEqual([p('monthly', '2027-01-31', '2027-02-05'), p('monthly', '2027-02-28', '2027-02-25'), p('monthly', '2027-02-25')], [false, true, true]);
  assert.deepEqual([p('weekly', '2027-02-21'), p('weekly', '2027-02-22'), p('fortnightly', '2027-02-14'), p('fortnightly', '2027-02-15')], [false, true, false, true]);
});

test('February settles the year: overtime of a busy month is taxed fairly in the end', async () => {
  const same = await paid('dec');
  const monthly = line(same, 'ann').result.payeCents;
  await paid('jan', { ann: { overtime: '60' } });
  const feb = await paid('feb');
  const s = slip(feb, 'ann').settlement;
  assert.ok(s, 'settled');
  assert.ok(line(feb, 'ann').result.payeCents < monthly, 'less tax than in a normal month');
  assert.equal(s.tooMuchCents, 0);
  // Everything deducted together is the tax on the average month.
  assert.equal(total('ann').total.payeCents, s.yearTaxCents);
  assert.equal(total('ann').settledIn, 'PR0003');
});

test('three equal months: the settlement changes nothing but a rounded cent', async () => {
  const dec = await paid('dec');
  await paid('jan');
  const feb = await paid('feb');
  assert.ok(Math.abs(line(feb, 'ann').result.payeCents - line(dec, 'ann').result.payeCents) <= 2);
});

test('too much tax is never paid back by the business: the last pay has no tax, SARS returns the rest', async () => {
  await paid('dec', { ann: { overtime: '150' } });
  await paid('jan', { ann: { basic: '0' } });
  const feb = await paid('feb', { ann: { basic: '1000' } });
  const r = line(feb, 'ann').result;
  assert.equal(r.payeCents, 0);
  assert.ok(r.settlement.tooMuchCents > 0);
  assert.ok(r.netCents <= r.grossCents);
  assert.ok(line(feb, 'ann').warnings.some((w: string) => w.includes('SARS pays it back')));
});

test('someone who leaves: settled in the last pay, for the time worked', async () => {
  await paid('dec', { ann: { overtime: '60' } });
  seed(`tenants/${T}/employees/ann`, { ...read(`tenants/${T}/employees/ann`), status: 'left', endDate: '2027-01-15' });
  const jan = await paid('jan', { ann: { leavePaidOut: '3000' } });
  assert.ok(slip(jan, 'ann').settlement);
  assert.equal(total('ann').total.payeCents, slip(jan, 'ann').settlement.yearTaxCents);
});

test('missing months: not settled, with the reason, until the earlier pay is filled in', async () => {
  person('ann', { startDate: '2024-01-01' });
  await paid('dec');
  await paid('jan');
  const feb = await draft('feb');
  assert.equal(line(feb, 'ann').result.settlement, null);
  assert.ok(line(feb, 'ann').warnings.some((w: string) => w.includes('Earlier pay')));
  const monthly = line(feb, 'ann').result.payeCents;
  const earlier = { tenantId: T, employeeId: 'ann', months: '9', gross: '180 000', taxable: '180 000', paye: String((monthly * 9) / 100), uif: '1594.08' };
  await assert.rejects(call(f.saveEarlierPay, 'pay', earlier), code('permission-denied'));
  await assert.rejects(call(f.saveEarlierPay, 'hr', { ...earlier, months: '' }), /number of months/);
  await assert.rejects(call(f.saveEarlierPay, 'hr', { ...earlier, once: '200 000' }), /bonus/);
  await call(f.saveEarlierPay, 'hr', earlier);
  // The draft gets the new figures first and stays a draft when the tax changed.
  await call(f.refreshPayRun, 'pay', { tenantId: T, runId: feb });
  assert.ok(line(feb, 'ann').result.settlement);
  await approve(feb);
  assert.equal(total('ann').total.grossCents, 240_000_00);
  assert.ok(Math.abs(total('ann').total.payeCents - monthly * 12) <= 6);
  await assert.rejects(call(f.saveEarlierPay, 'hr', earlier), /already settled/);
  assert.deepEqual(list(`tenants/${T}/auditLog`).filter((l) => l.action === 'pay.earlier').map((l) => l.details), [{ taxYear: '2026-2027', change: 'added' }]);
});

test('totals that change between sending and approving stop the approval', async () => {
  await paid('dec');
  await paid('jan');
  const feb = await draft('feb');
  await call(f.submitPayRun, 'pay', { tenantId: T, runId: feb });
  await call(f.saveEarlierPay, 'hr', { tenantId: T, employeeId: 'ann', months: '1', gross: '9000', taxable: '9000', paye: '100' });
  await assert.rejects(call(f.decidePayRun, 'boss', { tenantId: T, runId: feb, status: 'approved', version: read(`tenants/${T}/payRuns/${feb}`)!.version }), code('aborted'));
  assert.equal(read(`tenants/${T}/payRuns/${feb}`)!.status, 'submitted');
});

test('a year with a fixed percentage in it is not settled', async () => {
  await pay('ann', { taxMethod: 'nonStandard' });
  await paid('dec');
  await pay('ann');
  await paid('jan');
  const feb = await paid('feb');
  assert.equal(slip(feb, 'ann').settlement, null);
  assert.ok(line(feb, 'ann').warnings.some((w: string) => w.includes('fixed percentage')));
});

const paying = (extra = {}) => call(f.savePayingAccount, 'hr', { tenantId: T, holder: 'Sunrise NPC', bank: 'FNB', branchCode: '250655', account: '62000000000', type: 'cheque', layout: 'fnb', ...extra });
const file = (runId: string, by = 'pay', extra = {}) => call(f.makeBankFile, by, { tenantId: T, runId, ...extra });
const content = (r: { data: string }) => Buffer.from(r.data, 'base64').toString();

test('a bank file: approved runs only, checked accounts only, and nobody twice', async () => {
  person('ben', { bank: { status: 'pending' } }, { status: 'pending' });
  await pay('ben');
  const runId = await draft('dec');
  await assert.rejects(file(runId), /approved/);
  await approve(runId);
  await assert.rejects(file(runId), /account you pay from/);
  await assert.rejects(call(f.savePayingAccount, 'pay', { tenantId: T }), code('permission-denied'));
  await paying();
  await assert.rejects(file(runId, 'boss'), code('permission-denied'));
  const first = await file(runId);
  assert.deepEqual([first.count, first.waiting, first.totalCents], [1, ['ben Demo'], line(runId, 'ann').result.netCents]);
  assert.ok(content(first).includes('1000000003'));
  await assert.rejects(file(runId), /not checked: ben Demo/);
  seed(`tenants/${T}/bankAccounts/ben`, { ...read(`tenants/${T}/bankAccounts/ben`), status: 'verified' });
  const second = await file(runId);
  assert.equal(second.count, 1);
  assert.ok(content(second).includes('ben Demo') && !content(second).includes('ann Demo'));
  await assert.rejects(file(runId), /already in a bank file/);
  assert.equal(content(await file(runId, 'pay', { fileId: '1' })), content(first));
  const log = JSON.stringify(list(`tenants/${T}/auditLog`));
  assert.ok(!log.includes('1000000003') && !log.includes('62000000000'), 'no account numbers in the log');
  assert.equal(list(`tenants/${T}/auditLog`).filter((l) => l.action === 'payrun.bankfile').length, 3);
});

test('two people with one account: the file is made, and it says so', async () => {
  person('ben', {}, { account: '1000000003' });
  await pay('ben');
  await paying();
  const r = await file(await paid('dec'));
  assert.deepEqual(r.sameAccount, ['ann Demo and ben Demo']);
});
