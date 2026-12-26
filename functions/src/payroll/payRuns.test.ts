// Pay details and pay runs, with the real functions against the in-memory database.
process.env.GCLOUD_PROJECT ??= 'demo-efundahr';
process.env.FIREBASE_CONFIG ??= JSON.stringify({ projectId: 'demo-efundahr', storageBucket: 'demo-efundahr.appspot.com' });
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import * as f from '../index';
import { call, list, read, reset, seed, useFakes } from '../testing/fakeDb';
import { belongs, periodProblem, type Period, type Person } from './line';
import { moneyFrom } from './money';
import { hourRate, payDetailsFrom, periodInputFrom, type PayDetails } from './payDetails';
import { daysIn } from './year';

const T = 't1';
const code = (c: string) => (e: { code?: string }) => e.code === c;
const member = (uid: string, roles: string[], extra = {}) => seed(`tenants/${T}/members/${uid}`, { uid, displayName: uid, roles, status: 'active', ...extra });
const december = { frequency: 'monthly', periodStart: '2026-12-01', periodEnd: '2026-12-31', payDate: '2026-12-24' } as const;
const salary = { payType: 'salary', frequency: 'monthly', amount: '20 000', hoursPerWeek: '40' };

function person(id: string, extra = {}, privateExtra = {}) {
  seed(`tenants/${T}/employees/${id}`, {
    firstName: id, lastName: 'Demo', employeeNumber: `E-${id}`, workerType: 'employee', status: 'active', occupation: 'Teacher',
    startDate: '2026-01-05', hasTaxNumber: true, bank: { status: 'verified' }, ...extra,
  });
  seed(`tenants/${T}/employeePrivate/${id}`, { idType: 'sa_id', idNumber: '8001015009087', ...privateExtra });
}
const pay = (id: string, extra = {}) => call(f.savePayDetails, 'hr', { tenantId: T, employeeId: id, ...salary, ...extra });
const create = async (extra = {}, by = 'pay') => (await call(f.createPayRun, by, { tenantId: T, ...december, ...extra })).runId as string;
const run = (id: string) => read(`tenants/${T}/payRuns/${id}`)!;
const line = (id: string, employeeId: string) => read(`tenants/${T}/payRuns/${id}/lines/${employeeId}`)!;
const submit = (runId: string, by = 'pay') => call(f.submitPayRun, by, { tenantId: T, runId });
const decide = (by: string, runId: string, extra = {}) => call(f.decidePayRun, by, { tenantId: T, runId, status: 'approved', version: run(runId).version, ...extra });

useFakes();
beforeEach(async () => {
  reset();
  seed(`tenants/${T}`, { name: 'Sunrise', legalName: 'Sunrise NPC', address: '1 Demo Street', status: 'active', sdlLiable: true });
  member('hr', ['admin']);
  member('pay', ['payroll']);
  member('boss', ['approver']);
  person('ann');
  person('ben');
  await pay('ann');
  await pay('ben', { payType: 'hourly', amount: '50' });
});

test('amounts: as people type them, and nothing is guessed', () => {
  for (const [typed, cents] of [['1500', 150_000], ['1 500.50', 150_050], ['R1,500.5', 150_050], ['1500,50', 150_050], ['1,500', 150_000], [45.5, 4_550]] as const) assert.equal(moneyFrom(typed), cents, String(typed));
  for (const typed of ['', 'abc', '-5', '1.500', '1.5.0', '15,00,00', '1e5', null]) assert.equal(moneyFrom(typed), null, String(typed));
});

test('pay details: complete or refused', () => {
  const d = payDetailsFrom({ ...salary, medicalPeople: '2', medicalEmployee: '1000', taxMethod: 'directive', directivePercent: '18.5' }) as PayDetails;
  assert.equal(d.directiveBps, 1850);
  assert.equal(hourRate(d), 115_38); // 20 000 x 12 / 52 / 40
  assert.equal(hourRate(payDetailsFrom({ ...salary, frequency: 'weekly', amount: 2000 }) as PayDetails), 50_00);
  assert.match(String(payDetailsFrom({ ...salary, amount: '0' })), /salary or the hourly rate/);
  assert.match(String(payDetailsFrom({ ...salary, hoursPerWeek: '' })), /hours per week/);
  assert.match(String(payDetailsFrom({ ...salary, taxMethod: 'directive' })), /percentage/);
  assert.match(String(payDetailsFrom({ ...salary, medicalPeople: '2' })), /both/);
  assert.match(String(periodInputFrom({ other: '100' })), /what the other deduction is for/);
  assert.match(String(periodInputFrom({ overtime: 'ten' })), /Overtime/);
});

test('pay periods: the right length, and a tax table must exist', () => {
  assert.equal(daysIn('2026-02-01', '2026-02-28'), 28);
  assert.equal(periodProblem(december), null);
  assert.equal(periodProblem({ ...december, periodStart: '2026-11-26', periodEnd: '2026-12-25' }), null);
  assert.match(String(periodProblem({ ...december, periodEnd: '2026-12-15' })), /must be a month/);
  assert.match(String(periodProblem({ ...december, frequency: 'weekly' })), /7 days/);
  assert.match(String(periodProblem({ ...december, payDate: '2026-11-30' })), /before/);
  assert.match(String(periodProblem({ frequency: 'monthly', periodStart: '2027-03-01', periodEnd: '2027-03-31', payDate: '2027-03-25' })), /no tax rates/);
});

test('who is in a pay run', () => {
  const p: Period = december;
  const e = (extra: Partial<Person>) => ({ firstName: 'A', lastName: 'B', employeeNumber: 'E1', workerType: 'employee', status: 'active', ...extra });
  const d = payDetailsFrom(salary) as PayDetails;
  assert.equal(belongs(e({}), d, p), 'yes');
  assert.equal(belongs(e({ workerType: 'commission_driver' }), d, p), 'no');
  assert.equal(belongs(e({ startDate: '2027-01-01' }), d, p), 'no');
  assert.equal(belongs(e({ status: 'left', endDate: '2026-12-10' }), d, p), 'yes');
  assert.equal(belongs(e({ status: 'left', endDate: '2026-11-30' }), d, p), 'no');
  assert.equal(belongs(e({}), { ...d, frequency: 'weekly' }, p), 'no');
  assert.ok(typeof belongs(e({}), undefined, p) === 'object');
  assert.ok(typeof belongs(e({ status: 'onboarding' }), d, p) === 'object');
});

test('only an administrator sets a salary, and the amount is not in the log', async () => {
  await assert.rejects(call(f.savePayDetails, 'pay', { tenantId: T, employeeId: 'ann', ...salary }), code('permission-denied'));
  await assert.rejects(call(f.savePayDetails, 'boss', { tenantId: T, employeeId: 'ann', ...salary }), code('permission-denied'));
  await pay('ann', { amount: '23456.78' });
  assert.equal(read(`tenants/${T}/payDetails/ann`)!.amountCents, 23_456_78);
  const log = list(`tenants/${T}/auditLog`);
  assert.deepEqual(log.at(-1)!.details.changed, ['amountCents']);
  assert.ok(!JSON.stringify(log).includes('2345678'));
});

test('from draft to approved: figures, a second person, and then nothing changes', async () => {
  person('cee'); // no pay details
  const id = await create();
  assert.equal(run(id).number, 'PR0001');
  assert.deepEqual(run(id).missing.map((m: { name: string }) => m.name), ['cee Demo']);
  // The tax itself is tested in payroll.test.ts.
  assert.equal(line(id, 'ann').result.netCents, 20_000_00 - line(id, 'ann').result.payeCents - 177_12);
  assert.deepEqual(line(id, 'ben').warnings, ['No hours filled in.']);
  await call(f.savePayRunLine, 'pay', { tenantId: T, runId: id, employeeId: 'ben', ordinary: '160', overtime: '4.5', loan: '200' });
  const ben = line(id, 'ben');
  assert.equal(ben.result.grossCents, 160 * 50_00 + 337_50);
  assert.ok(ben.result.deductions.some((d: { label: string; cents: number }) => d.label === 'Loan repayment' && d.cents === 200_00));
  assert.equal(run(id).totals.netCents, line(id, 'ann').result.netCents + ben.result.netCents);

  await assert.rejects(decide('boss', id), code('failed-precondition')); // still a draft
  assert.equal((await submit(id)).status, 'submitted');
  await assert.rejects(call(f.savePayRunLine, 'pay', { tenantId: T, runId: id, employeeId: 'ben', ordinary: '200' }), code('failed-precondition'));
  await assert.rejects(decide('pay', id), code('permission-denied'));
  await assert.rejects(decide('boss', id, { version: 1 }), code('aborted'));
  await decide('boss', id);
  assert.equal(run(id).status, 'approved');
  assert.equal(run(id).employer.name, 'Sunrise NPC');

  const before = JSON.stringify([line(id, 'ann'), run(id).totals]);
  await pay('ann', { amount: '99 000' });
  for (const fn of [f.refreshPayRun, f.submitPayRun, f.cancelPayRun]) await assert.rejects(call(fn, 'hr', { tenantId: T, runId: id }), code('failed-precondition'));
  await assert.rejects(decide('boss', id, { status: 'draft', note: 'Wrong' }), code('failed-precondition'));
  assert.equal(JSON.stringify([line(id, 'ann'), run(id).totals]), before);
});

test('whoever worked on a run cannot approve it, not even an administrator', async () => {
  const id = await create({}, 'hr');
  await submit(id);
  await assert.rejects(decide('hr', id, { override: true }), code('permission-denied'));
  // Payroll sends it, but the administrator touched it: still not allowed.
  await decide('boss', id, { status: 'draft', note: 'Ben worked 160 hours' });
  assert.equal(run(id).note, 'Ben worked 160 hours');
  await submit(id, 'pay');
  await assert.rejects(decide('hr', id), code('permission-denied'));
  await decide('boss', id);
});

test('nobody else can approve: allowed after confirming, and the log says so', async () => {
  await call(f.updateMember, 'hr', { tenantId: T, uid: 'boss', status: 'suspended' });
  const id = await create({}, 'hr');
  await submit(id, 'hr');
  await assert.rejects(decide('hr', id), code('failed-precondition'));
  await decide('hr', id, { override: true });
  assert.equal(list(`tenants/${T}/auditLog`).find((l) => l.action === 'payrun.decide')!.details.soleAdminOverride, true);
});

test('a raise after the draft was made: the new figures are shown first, not sent on', async () => {
  const id = await create();
  await pay('ann', { amount: '25 000' });
  assert.deepEqual(await submit(id), { status: 'draft', changed: true });
  assert.equal(line(id, 'ann').result.grossCents, 25_000_00);
  assert.equal((await submit(id)).status, 'submitted');
});

test('a problem stops the run until it is solved or the person is left out', async () => {
  person('dan', {}, { idType: 'passport', idNumber: 'AB123456', idCountry: 'ZW' });
  await pay('dan');
  const id = await create();
  assert.equal(run(id).totals.problems, 1);
  await assert.rejects(submit(id), /Solve the problems/);
  await call(f.savePayRunLine, 'pay', { tenantId: T, runId: id, employeeId: 'dan', included: false });
  assert.equal(run(id).totals.people, 2);
  assert.equal((await submit(id)).status, 'submitted');
});

test('someone who starts in the period is paid for the days, and the salary can be typed over', async () => {
  person('eve', { startDate: '2026-12-17' });
  await pay('eve', { amount: '31 000' });
  const id = await create();
  assert.equal(line(id, 'eve').result.grossCents, 15_000_00);
  assert.equal(line(id, 'eve').result.working.yearlyCents, 372_000_00);
  await call(f.savePayRunLine, 'pay', { tenantId: T, runId: id, employeeId: 'eve', basic: '14 000' });
  assert.equal(line(id, 'eve').result.grossCents, 14_000_00);
  await call(f.refreshPayRun, 'pay', { tenantId: T, runId: id });
  assert.equal(line(id, 'eve').result.grossCents, 14_000_00);
  seed(`tenants/${T}/employees/eve`, { ...read(`tenants/${T}/employees/eve`), status: 'archived' });
  await call(f.refreshPayRun, 'pay', { tenantId: T, runId: id });
  assert.equal(line(id, 'eve'), undefined);
});

test('one run per period, a cancelled one does not count, and SDL must be answered', async () => {
  const id = await create();
  await assert.rejects(create({ periodStart: '2026-12-15', periodEnd: '2027-01-14' }), code('already-exists'));
  await assert.rejects(create({}, 'boss'), code('permission-denied'));
  await call(f.cancelPayRun, 'pay', { tenantId: T, runId: id });
  assert.ok(await create());
  seed(`tenants/${T}`, { name: 'Sunrise', status: 'active' });
  await assert.rejects(create({ periodStart: '2027-01-01', periodEnd: '2027-01-31', payDate: '2027-01-25' }), /skills levy/);
  await call(f.updateTenant, 'hr', { tenantId: T, name: 'Sunrise', legalName: 'Sunrise NPC', sdl: 'no' });
  const jan = await create({ periodStart: '2027-01-01', periodEnd: '2027-01-31', payDate: '2027-01-25' });
  assert.equal(run(jan).totals.sdlCents, 0);
});
