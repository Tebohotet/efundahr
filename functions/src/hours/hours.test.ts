// Clocking, approval, proof of work and the way into the pay run. Runs the real functions in memory.
process.env.GCLOUD_PROJECT ??= 'demo-efundahr';
process.env.FIREBASE_CONFIG ??= JSON.stringify({ projectId: 'demo-efundahr', storageBucket: 'demo-efundahr.appspot.com' });
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import * as f from '../index';
import { route } from '../api/api';
import { call, list, notices, read, reset, seed, useFakes } from '../testing/fakeDb';
import { countAnswer } from './proof';
import { asHours, dayOf, isHoliday, minutesOf, momentOf, questionsAbout, splitTime, weekOf } from './time';

const T = 't1';
const code = (c: string) => (e: { code?: string }) => e.code === c;
const member = (uid: string, roles: string[], extra = {}) => seed(`tenants/${T}/members/${uid}`, { uid, email: `${uid}@x.test`, displayName: uid, roles, status: 'active', ...extra });
const go = (at: string) => mock.timers.setTime(momentOf(at.slice(0, 10), at.slice(11)));
const as = (uid: string, fn: unknown, data = {}) => call(fn, uid, { tenantId: T, ...data });
const mine = () => list(`tenants/${T}/times`);
const pay = (over = {}) => ({
  payType: 'hourly', frequency: 'weekly', amountCents: 5000, hoursPerWeek: 40, allowanceCents: 0, travelCents: 0, travelKind: 'travel', taxMethod: 'tables', directiveBps: null, uifExempt: false,
  retirementEmployeeCents: 0, retirementEmployerCents: 0, medicalPeople: 0, medicalEmployeeCents: 0, medicalEmployerCents: 0, ...over,
});

useFakes();
beforeEach(() => {
  reset();
  mock.timers.enable({ apis: ['Date'], now: momentOf('2026-11-02', '08:00') }); // a Monday
  seed(`tenants/${T}`, { name: 'Sunrise', legalName: 'Sunrise', address: '1 Demo Street', status: 'active', sdlLiable: false });
  member('hr', ['admin']);
  member('boss', ['admin', 'approver']);
  member('pay', ['payroll']);
  for (const e of ['ann', 'ben']) {
    member(e, ['employee'], { employeeId: e });
    seed(`tenants/${T}/employees/${e}`, {
      firstName: e, lastName: 'Demo', employeeNumber: e, status: 'active', workerType: 'employee', startDate: '2026-03-01', loginUid: e, bank: { status: 'verified' }, hasTaxNumber: true, time: { clock: true, proof: true, sundays: false },
    });
    seed(`tenants/${T}/employeePrivate/${e}`, { idType: 'passport', birthDate: '1990-01-01' });
    seed(`tenants/${T}/payDetails/${e}`, pay());
  }
});
afterEach(() => mock.timers.reset());

test('days: a night shift belongs to the day with most of it, and public holidays move from Sunday to Monday', () => {
  assert.equal(dayOf(momentOf('2026-11-07', '22:00'), momentOf('2026-11-08', '06:00')), '2026-11-08');
  assert.equal(dayOf(momentOf('2026-11-07', '16:00'), momentOf('2026-11-08', '01:00')), '2026-11-07');
  assert.equal(weekOf('2026-11-08'), '2026-11-02');
  const y2026 = ['2026-01-01', '2026-03-21', '2026-04-03', '2026-04-06', '2026-04-27', '2026-05-01', '2026-06-16', '2026-08-09', '2026-08-10', '2026-09-24', '2026-12-16', '2026-12-25', '2026-12-26'];
  const found = Array.from({ length: 365 }, (_, i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)).filter(isHoliday);
  assert.deepEqual(found, y2026);
});

test('ordinary and overtime: 9 hours a day, the hours of the week, Sundays and holidays apart', () => {
  const h = (list: [string, number][], week = 45, sundays = false) => {
    const total: Record<string, number> = {};
    for (const part of splitTime(list.map(([date, hours], i) => ({ id: `${i}`, date, minutes: hours * 60 })), week, sundays).values()) for (const [k, m] of Object.entries(part)) total[k] = (total[k] ?? 0) + m / 60;
    return total;
  };
  assert.deepEqual(h([['2026-11-02', 12]]), { ordinary: 9, overtime: 3 });
  assert.deepEqual(h([['2026-11-02', 5], ['2026-11-02', 5]]), { ordinary: 9, overtime: 1 });
  assert.deepEqual(h([['2026-11-02', 8], ['2026-11-03', 8], ['2026-11-04', 8], ['2026-11-05', 8], ['2026-11-06', 8], ['2026-11-07', 5]], 40), { ordinary: 40, overtime: 5 });
  assert.deepEqual(h([['2026-11-08', 6], ['2026-12-16', 7]]), { sunday: 6, publicHoliday: 7 });
  assert.deepEqual(h([['2026-11-08', 6]], 45, true), { sundayOrdinary: 6 });
  assert.deepEqual([asHours(480), asHours(20), asHours(0)], [8, 0.34, 0]);
});

test('questions for the supervisor: both ways, and a quiet day is not an accusation', () => {
  const now = momentOf('2026-11-04', '12:00');
  const time = (from: string, to: string | null, source: 'clock' | 'typed' = 'clock') => ({ from: momentOf('2026-11-03', from), to: to ? momentOf('2026-11-03', to) : null, breakMinutes: 0, source });
  const ask = (x: object) => questionsAbout({ date: '2026-11-03', shift: null, times: [], done: null, proof: true, ...x }, now).join(' ');
  const done = { count: 9, first: '08:10', last: '15:50' };
  assert.equal(ask({ times: [time('08:00', '16:00')], done, shift: { start: '08:00', end: '16:00' } }), '');
  assert.match(ask({ shift: { start: '08:00', end: '16:00' } }), /Planned, but not clocked/);
  assert.match(ask({ done }), /Worked, but not clocked/);
  assert.match(ask({ times: [time('08:00', '12:00')], done }), /outside the clocked time/);
  assert.match(ask({ times: [time('08:00', '16:00')] }), /quiet day/);
  assert.equal(ask({ times: [time('08:00', '16:00')], proof: false }), '');
  assert.match(ask({ times: [time('08:00', null)], done }), /Forgot to clock out/);
  assert.match(ask({ times: [time('06:00', '19:00', 'typed')], done }), /More than 12 hours.*Typed/);
});

test('clocking: the time of the server, breaks, and one place at a time', async () => {
  await assert.rejects(as('hr', f.clock, { action: 'in' }), code('permission-denied'));
  await as('ann', f.clock, { action: 'in' });
  await assert.rejects(as('ann', f.clock, { action: 'in' }), /already clocked in/);
  go('2026-11-02 12:00');
  await as('ann', f.clock, { action: 'break' });
  go('2026-11-02 12:30');
  await as('ann', f.clock, { action: 'back' });
  go('2026-11-02 16:30');
  await as('ann', f.clock, { action: 'out' });
  assert.deepEqual([mine()[0].minutes, mine()[0].breakMinutes, mine()[0].status, minutesOf(mine()[0] as never)], [480, 30, 'waiting', 480]);
  await assert.rejects(as('ann', f.saveTime, { date: '2026-11-02', start: '16:00', end: '16:20', note: 'More work' }), /already time from/);
  await assert.rejects(as('ann', f.saveTime, { date: '2026-11-03', start: '08:00', end: '16:00', note: 'Tomorrow' }), /not come yet/);
  await assert.rejects(as('ann', f.saveTime, { employeeId: 'ben', date: '2026-11-02', start: '06:00', end: '07:00', note: 'For Ben' }), code('permission-denied'));
});

test('forgot to clock out: the person says when they stopped', async () => {
  await as('ann', f.clock, { action: 'in' });
  go('2026-11-03 08:00');
  await assert.rejects(as('ann', f.clock, { action: 'out' }), /At what time|at what time/);
  await as('ann', f.clock, { action: 'out', end: '16:00' });
  assert.deepEqual([mine()[0].minutes, mine()[0].source, mine()[0].date], [480, 'typed', '2026-11-02']);
});

test('approval: never your own time, a change needs a reason, and the employee can object', async () => {
  go('2026-11-03 08:00');
  await as('ann', f.saveTime, { date: '2026-11-02', start: '8:00', end: '17:00', breakMinutes: 60, note: 'Phone was flat' });
  const entryIds = [mine()[0].id];
  await assert.rejects(as('pay', f.decideTime, { entryIds, status: 'approved' }), code('permission-denied'));
  await assert.rejects(as('boss', f.decideTime, { entryIds, status: 'approved', start: '09:00', end: '17:00', breakMinutes: 60 }), /reason/);
  await as('boss', f.decideTime, { entryIds, status: 'approved', start: '09:00', end: '17:00', breakMinutes: 60, note: 'The shop opened at 9' });
  assert.deepEqual([mine()[0].minutes, minutesOf(mine()[0].original)], [420, 480]);
  await as('ann', f.objectToTime, { entryId: entryIds[0], note: 'I opened it at 8' });
  assert.equal(mine()[0].status, 'disputed');
  assert.deepEqual(notices.map((n) => [n.members.sort().join(), n.status]), [['ann,boss,hr', 'Approved'], ['ann,boss,hr', 'Look again']]);
  await as('hr', f.decideTime, { entryIds, status: 'approved', start: '08:00', end: '17:00', breakMinutes: 60, note: 'The camera shows it' });
  assert.equal(mine()[0].minutes, 480);
  // Typed by an administrator: somebody else approves it.
  await as('hr', f.saveTime, { employeeId: 'ben', date: '2026-11-02', start: '08:00', end: '12:00', note: 'No phone' });
  await assert.rejects(as('hr', f.decideTime, { entryIds: [mine()[1].id], status: 'approved' }), code('permission-denied'));
});

test('proof of work: answers in the helpdesk and work from another app, next to the clocked time', async () => {
  member('boss', ['admin', 'approver', 'employee'], { employeeId: 'ben' });
  seed('chats/s1', { kind: 'support', context: { kind: 'support', id: T }, support: { requester: 'ann' } });
  seed('chats/b1', { kind: 'context', context: { kind: 'business', id: T } });
  const at = (t: string) => momentOf('2026-11-02', t);
  for (const [c, who, t] of [['s1', 'boss', '09:00'], ['s1', 'boss', '08:40'], ['s1', 'ann', '09:05'], ['s1', 'system', '09:06'], ['s1', 'hr', '09:07'], ['b1', 'boss', '18:00']] as const) await countAnswer(c, who, at(t));
  assert.deepEqual(list(`tenants/${T}/workDone`).map((w) => w.apps), [{ efundahr: { count: 2, what: 'answers in the helpdesk', first: '08:40', last: '09:00' } }]);

  const { key } = await as('hr', f.createApiKey, { name: 'Ilapha', app: 'ilapha' });
  const send = (method: string, path: string, body: object) => route(method, path, {}, `Bearer ${key}`, body);
  await send('POST', '/v1/employees', { externalRef: 'd1', firstName: 'Dan', lastName: 'Driver', workerType: 'commission_driver' });
  const work = { externalRef: 'd1', date: '2026-11-02', count: 4, what: 'trips', first: '07:00', last: '18:00' };
  await assert.rejects(send('PUT', '/v1/work', { ...work, amount: 5 }), /Not accepted: amount/);
  await assert.rejects(send('PUT', '/v1/work', { ...work, externalRef: 'nobody' }), code('not-found'));
  await send('PUT', '/v1/work', work);
  await send('PUT', '/v1/work', { ...work, count: 6 });
  await assert.rejects(as('ann', f.hoursReview), code('permission-denied'));
  const r = await as('pay', f.hoursReview);
  const dan = r.people.find((x: { name: string }) => x.name === 'Dan Driver');
  assert.deepEqual([dan.days[0].done, dan.days[0].questions], ['6 trips', ['Worked, but not clocked.']]);
});

test('shifts: chosen days, and removing them again', async () => {
  const plan = { employeeId: 'ann', from: '2026-11-02', to: '2026-11-15', days: ['1', '5'], start: '08:00', end: '16:00', breakMinutes: '30' };
  await assert.rejects(as('ann', f.saveShifts, plan), code('permission-denied'));
  assert.equal((await as('pay', f.saveShifts, plan)).count, 4);
  await as('pay', f.saveShifts, { ...plan, from: '2026-11-09', remove: true });
  assert.deepEqual(list(`tenants/${T}/shifts`).map((s) => s.date).sort(), ['2026-11-02', '2026-11-06']);
});

test('the pay run pays approved time once, also when it was approved too late', async () => {
  go('2026-11-09 08:00');
  const add = (date: string, start: string, end: string) => as('ann', f.saveTime, { date, start, end, note: 'Typed for the test' });
  await add('2026-11-02', '08:00', '16:00');
  await add('2026-11-03', '08:00', '19:00'); // 11 hours: 9 ordinary, 2 overtime
  await add('2026-11-04', '08:00', '12:00');
  const [a, b, late] = mine().map((t) => t.id);
  await as('boss', f.decideTime, { entryIds: [a, b], status: 'approved' });
  seed(`tenants/${T}/payDetails/ben`, pay({ payType: 'salary', amountCents: 200000 }));
  const week = { frequency: 'weekly', periodStart: '2026-11-02', periodEnd: '2026-11-08', payDate: '2026-11-09' };
  const { runId } = await as('pay', f.createPayRun, week);
  const line = () => read(`tenants/${T}/payRuns/${runId}/lines/ann`)!;
  assert.deepEqual([line().hours.map((h: { hours: number }) => h.hours), line().result.grossCents], [[17, 2], 17 * 5000 + 2 * 7500]);
  assert.match(line().warnings[0], /1 clocked time is not approved/);
  const run = () => read(`tenants/${T}/payRuns/${runId}`)!;
  const approve = () => as('boss', f.decidePayRun, { runId, status: 'approved', version: run().version });
  await as('pay', f.submitPayRun, { runId });
  assert.equal(notices.at(-1)!.kind, 'payrun');
  // Something changed after it was sent: the approver cannot approve old hours.
  await as('ann', f.objectToTime, { entryId: a, note: 'It was longer' });
  await assert.rejects(approve(), code('aborted'));
  await as('boss', f.decideTime, { entryIds: [a], status: 'approved' });
  await approve();
  assert.deepEqual(mine().map((t) => [t.unpaid, t.runId]), [[false, runId], [false, runId], [true, null]]);
  await assert.rejects(as('ann', f.objectToTime, { entryId: a, note: 'Too late' }), /already in a pay run/);
  // The next week pays what was forgotten.
  await as('boss', f.decideTime, { entryIds: [late], status: 'approved' });
  const next = await as('pay', f.createPayRun, { ...week, periodStart: '2026-11-09', periodEnd: '2026-11-15', payDate: '2026-11-16' });
  assert.equal(read(`tenants/${T}/payRuns/${next.runId}/lines/ann`)!.result.grossCents, 4 * 5000);
  // Typed hours replace the clocked ones, with a warning, and never both.
  await as('pay', f.savePayRunLine, { runId: next.runId, employeeId: 'ann', ordinary: '5' });
  const typed = read(`tenants/${T}/payRuns/${next.runId}/lines/ann`)!;
  assert.deepEqual([typed.result.grossCents, typed.timeEntries], [25000, []]);
  assert.match(typed.warnings.join(), /paid twice/);
});

test('an invitation as a link: works once, only for an empty record, and shows nothing private', async () => {
  seed(`tenants/${T}/employees/new`, { firstName: 'Sipho', lastName: 'Demo', status: 'draft', bank: { status: 'missing' }, docs: {} });
  await assert.rejects(as('pay', f.createInviteLink, { employeeId: 'new' }), code('permission-denied'));
  await assert.rejects(as('hr', f.createInviteLink, { employeeId: 'ann' }), /already has papers/);
  const old = (await as('hr', f.createInviteLink, { employeeId: 'new' })).token;
  const { token } = await as('hr', f.createInviteLink, { employeeId: 'new' });
  assert.ok(!JSON.stringify(list('inviteLinks')).includes(token), 'only a hash is stored');
  await assert.rejects(call(f.openInviteLink, null, { token: old }), code('not-found'));
  assert.deepEqual(await call(f.openInviteLink, null, { token }), { business: 'Sunrise', firstName: 'Sipho' });
  await call(f.acceptInviteLink, null, { token, email: 'wrong@x.test' });
  assert.deepEqual([read(`tenants/${T}/members/u_wrong`)!.roles, read(`tenants/${T}/employees/new`)!.status], [['employee'], 'onboarding']);
  assert.match(notices.at(-1)!.text, /wrong@x.test/);
  await assert.rejects(call(f.acceptInviteLink, null, { token, email: 'second@x.test' }), code('not-found'));
  // The address was wrong and nobody signed in: a new link replaces it.
  const again = (await as('hr', f.createInviteLink, { employeeId: 'new' })).token;
  assert.equal(read(`tenants/${T}/members/u_wrong`), undefined);
  mock.timers.setTime(Date.now() + 8 * 86_400_000);
  await assert.rejects(call(f.acceptInviteLink, null, { token: again, email: 'sipho@x.test' }), code('not-found'));
});
