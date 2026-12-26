// The monthly declaration to SARS, with the real functions.
process.env.GCLOUD_PROJECT ??= 'demo-efundahr';
process.env.FIREBASE_CONFIG ??= JSON.stringify({ projectId: 'demo-efundahr', storageBucket: 'demo-efundahr.appspot.com' });
import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import * as f from '../index';
import { call, list, read, reset, seed, useFakes } from '../testing/fakeDb';
import type { Emp201Doc } from './declarations';
import { dueDate, etiFrom, monthPlus } from './emp201';

const T = 't1';
const code = (c: string) => (e: { code?: string }) => e.code === c;
const month = (m: string) => read(`tenants/${T}/emp201/${m}`) as Emp201Doc | undefined;
const last: Record<string, string> = { '2026-10': '31', '2026-11': '30', '2026-12': '31', '2027-01': '31', '2027-02': '28' };

async function draft(m: string, payDate = `${m}-${last[m]}`): Promise<string> {
  return (await call(f.createPayRun, 'pay', { tenantId: T, frequency: 'monthly', periodStart: `${m}-01`, periodEnd: `${m}-${last[m]}`, payDate })).runId;
}
async function approve(runId: string) {
  await call(f.submitPayRun, 'pay', { tenantId: T, runId });
  await call(f.decidePayRun, 'boss', { tenantId: T, runId, status: 'approved', version: read(`tenants/${T}/payRuns/${runId}`)!.version });
  return read(`tenants/${T}/payRuns/${runId}`)!.totals;
}
const declare = (m: string, extra = {}, by = 'pay') => call(f.declareEmp201, by, { tenantId: T, month: m, version: month(m)?.version ?? 0, ...extra });
const paid = (m: string, paidOn = '2027-02-26') => call(f.payEmp201, 'pay', { tenantId: T, month: m, version: month(m)!.version, paidOn });

// The tests are about one tax year, so they always run in it.
mock.timers.enable({ apis: ['Date'], now: new Date('2027-02-26T10:00:00Z') });
useFakes();
beforeEach(async () => {
  reset();
  seed(`tenants/${T}`, { name: 'Sunrise', legalName: 'Sunrise NPC', address: '1 Demo Street', status: 'active', sdlLiable: true });
  for (const [uid, role] of [['hr', 'admin'], ['pay', 'payroll'], ['boss', 'approver'], ['books', 'viewer']]) seed(`tenants/${T}/members/${uid}`, { uid, displayName: uid, roles: [role], status: 'active' });
  for (const [id, amount, frequency] of [['ann', '20 000', 'monthly'], ['ben', '30 000', 'monthly'], ['wim', '3000', 'weekly']]) {
    seed(`tenants/${T}/employees/${id}`, { firstName: id, lastName: 'Demo', employeeNumber: `E-${id}`, workerType: 'employee', status: 'active', startDate: '2026-10-01', hasTaxNumber: true, bank: { status: 'verified' } });
    seed(`tenants/${T}/employeePrivate/${id}`, { idType: 'sa_id', idNumber: '8001015009087' });
    await call(f.savePayDetails, 'hr', { tenantId: T, employeeId: id, payType: 'salary', frequency, amount, hoursPerWeek: '40' });
  }
});

test('due on the 7th, or the last business day before a weekend or public holiday', () => {
  assert.equal(dueDate('2026-12'), '2027-01-07');
  assert.equal(dueDate('2027-01'), '2027-02-05'); // the 7th is a Sunday
  assert.equal(dueDate('2026-10'), '2026-11-06'); // a Saturday
  assert.equal(dueDate('2023-03'), '2023-04-06'); // Good Friday
  assert.equal(dueDate('2026-03'), '2026-04-07'); // the day after Family Day
  assert.equal(dueDate('2020-12'), '2021-01-07');
  assert.deepEqual([monthPlus('2026-12', 1), monthPlus('2026-01', -1)], ['2027-01', '2025-12']);
});

test('the incentive: never more than the PAYE or than there is', () => {
  assert.deepEqual(etiFrom(1000, 300, 200, null), { broughtForwardCents: 300, calculatedCents: 200, usedCents: 500, carryForwardCents: 0 });
  assert.deepEqual(etiFrom(400, 300, 200, null), { broughtForwardCents: 300, calculatedCents: 200, usedCents: 400, carryForwardCents: 100 });
  assert.match(String(etiFrom(400, 300, 200, 450)), /more than the PAYE/);
  assert.match(String(etiFrom(1000, 300, 200, 501)), /brought forward/);
});

test('approved pay runs of all frequencies add up per month; UIF is both sides', async () => {
  const a = await draft('2026-12');
  assert.equal(month('2026-12'), undefined);
  const monthly = await approve(a);
  const { runId } = await call(f.createPayRun, 'pay', { tenantId: T, frequency: 'weekly', periodStart: '2026-12-07', periodEnd: '2026-12-13', payDate: '2026-12-11' });
  const weekly = await approve(runId);
  const d = month('2026-12')!;
  assert.deepEqual([d.payeCents, d.sdlCents, d.uifCents], [monthly.payeCents + weekly.payeCents, monthly.sdlCents + weekly.sdlCents, monthly.uifCents + weekly.uifCents]);
  // R20 000 is above the UIF ceiling and so is R30 000: 2 x R177.12 each. R3 000: 2 x R30.
  assert.equal(d.uifCents, 4 * 177_12 + 2 * 30_00);
  assert.equal(d.payableCents, d.payeCents + d.sdlCents + d.uifCents);
  assert.deepEqual([d.status, d.dueDate, d.runs.length], ['open', '2027-01-07', 2]);
});

test('January pay that is paid in February is declared for January', async () => {
  await approve(await draft('2027-01', '2027-02-05'));
  assert.ok(month('2027-01'));
  assert.equal(month('2027-02'), undefined);
});

test('from sent to paid; an unapproved run, an old version and other roles are refused', async () => {
  await approve(await draft('2026-12'));
  const { runId } = await call(f.createPayRun, 'pay', { tenantId: T, frequency: 'weekly', periodStart: '2026-12-07', periodEnd: '2026-12-13', payDate: '2026-12-11' });
  await assert.rejects(declare('2026-12'), /PR0002/);
  await call(f.cancelPayRun, 'pay', { tenantId: T, runId });
  for (const by of ['boss', 'books']) await assert.rejects(declare('2026-12', {}, by), code('permission-denied'));
  await assert.rejects(declare('2026-12', { version: 7 }), code('aborted'));
  await assert.rejects(paid('2026-12'), code('failed-precondition'));
  await declare('2026-12', { reference: '7123456789LC202612' });
  assert.equal(month('2026-12')!.status, 'declared');
  await assert.rejects(paid('2026-12', '2027-03-01'), /future/);
  await paid('2026-12', '2027-01-07');
  assert.deepEqual([month('2026-12')!.status, month('2026-12')!.paidCents], ['paid', month('2026-12')!.payableCents]);
  assert.deepEqual(list(`tenants/${T}/auditLog`).map((l) => l.action).filter((a) => a.startsWith('emp201')).sort(), ['emp201.declare', 'emp201.pay']);
});

test('a pay run after the declaration: send again, and pay only the difference', async () => {
  await approve(await draft('2026-12'));
  await declare('2026-12');
  await paid('2026-12');
  const before = month('2026-12')!.payableCents;
  const { runId } = await call(f.createPayRun, 'pay', { tenantId: T, frequency: 'weekly', periodStart: '2026-12-07', periodEnd: '2026-12-13', payDate: '2026-12-11' });
  await approve(runId);
  assert.equal(month('2026-12')!.status, 'changed');
  await assert.rejects(paid('2026-12'), code('failed-precondition'));
  await declare('2026-12');
  const d = month('2026-12')!;
  assert.deepEqual([d.status, d.paidCents], ['declared', before]);
  await paid('2026-12');
  assert.equal(list(`tenants/${T}/auditLog`).filter((l) => l.action === 'emp201.pay').reduce((n, l) => n + l.details.amountCents, 0), d.payableCents);
});

test('a month without pay is declared as zero, but not while it still runs', async () => {
  await assert.rejects(declare('2027-02'), /not over/);
  await assert.rejects(declare('2027-03'), /not started/);
  await assert.rejects(declare('2027-13'), code('invalid-argument'));
  assert.equal((await declare('2027-01')).status, 'paid');
  assert.equal(month('2027-01')!.payableCents, 0);
});

test('the incentive goes to the next month, in order, and a correction reaches the next month', async () => {
  for (const m of ['2026-11', '2026-12']) await approve(await draft(m));
  const { payeCents } = month('2026-11')!;
  await assert.rejects(declare('2026-12'), /First finish the declaration of 2026-11/);
  await assert.rejects(declare('2026-11', { etiCalculated: '1,5,0' }), /type an amount/);
  await declare('2026-11', { etiBroughtForward: '100', etiCalculated: String(payeCents / 100) });
  assert.deepEqual([month('2026-11')!.payablePayeCents, month('2026-11')!.eti.carryForwardCents], [0, 100_00]);
  await declare('2026-12', { etiBroughtForward: '999' });
  assert.deepEqual([month('2026-12')!.eti.broughtForwardCents, month('2026-12')!.eti.usedCents], [100_00, 100_00]);
  await declare('2026-11', { etiCalculated: '0', etiBroughtForward: '0' });
  assert.equal(month('2026-12')!.status, 'changed');
});

test('September starts without an incentive from before', async () => {
  seed(`tenants/${T}/emp201/2026-08`, { month: '2026-08', status: 'paid', version: 1, eti: { carryForwardCents: 500_00 } });
  await declare('2026-09');
  assert.equal(month('2026-09')!.eti.broughtForwardCents, 0);
});
