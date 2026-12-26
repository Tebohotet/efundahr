// Drivers, vehicles and the transport roster. Runs the real functions in memory.
process.env.GCLOUD_PROJECT ??= 'demo-efundahr';
process.env.FIREBASE_CONFIG ??= JSON.stringify({ projectId: 'demo-efundahr', storageBucket: 'demo-efundahr.appspot.com' });
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, mock, test } from 'node:test';
import * as f from '../index';
import { momentOf } from '../hours/time';
import { call, files, list, notices, read, reset, seed, useFakes } from '../testing/fakeDb';
import { expiryLines, FLEET_PAPERS, fleetProblems, wakeOn, type FleetPaper } from './rules';
import { runTransport } from './trips';

const T = 't1';
const code = (c: string) => (e: { code?: string }) => e.code === c;
const as = (uid: string | null, fn: unknown, data = {}, token = {}) => call(fn, uid, { tenantId: T, ...data }, uid ? { email: `${uid}@x.test`, email_verified: true, ...token } : {});
const member = (uid: string, roles: string[], more = {}) => seed(`tenants/${T}/members/${uid}`, { uid, displayName: uid, roles, status: 'active', ...more });
const at = (d: string, t: string) => mock.timers.setTime(momentOf(d, t));
const paper = (expires: string, status: FleetPaper['status'] = 'verified'): FleetPaper => ({ status, expires, path: 'x', name: 'x', type: 'x', savedBy: 'buyer', note: null });
const DRIVER = { licence: paper('2028-01-01'), pdp: paper('2027-06-30') };
const CAR = { disc: paper('2027-03-31'), insurance: paper('2027-12-31'), roadworthy: paper('2027-12-31'), operating: { ...paper('2027-12-31'), status: 'not_needed' as const } };
const trip = (x: string) => read(`tenants/${T}/trips/${x}`)!;
const PDF = Buffer.from('%PDF-1.4 a licence');
const sent = (kind: string, to: string) => notices.filter((n) => n.kind === kind && n.members.includes(to)).map((n) => n.status);
useFakes();
beforeEach(() => {
  reset();
  mock.timers.enable({ apis: ['Date'], now: momentOf('2027-01-04', '09:00') }); // a Monday
  seed(`tenants/${T}`, { name: 'Harbour Hotel', status: 'active', modules: ['hr', 'transport'] });
  seed(`tenants/${T}/payees/s1`, { name: 'Coast Shuttles', status: 'active' });
  seed(`tenants/${T}/drivers/d1`, { name: 'Dan', phone: null, email: 'dan@x.test', uid: null, payeeId: 's1', payeeName: 'Coast Shuttles', status: 'active', papers: DRIVER, wakeOn: null });
  seed(`tenants/${T}/drivers/d2`, { name: 'Eva', phone: null, email: null, uid: null, payeeId: null, payeeName: null, status: 'active', papers: DRIVER, wakeOn: null });
  for (const [v, seats] of [['v1', 3], ['v2', 15]] as const) seed(`tenants/${T}/vehicles/${v}`, { registration: `CF${v.toUpperCase()}`, what: 'White bus', seats, payeeId: 's1', payeeName: 'Coast Shuttles', status: 'active', papers: CAR, wakeOn: null });
  for (const e of ['ann', 'bob', 'cat', 'dee']) seed(`tenants/${T}/employees/${e}`, { firstName: e, lastName: 'X', status: 'active', loginUid: e });
  member('hr', ['admin']);
  member('boss', ['admin']);
  member('buyer', ['buyer']);
  member('sup', ['approver']);
  member('pay', ['payroll']);
  member('ann', ['employee'], { employeeId: 'ann' });
});
afterEach(() => mock.timers.reset());

const RIDE = {
  date: '2027-01-06', start: '05:00', end: '06:00', direction: 'work', site: 'Harbour Hotel', driverId: 'd1', vehicleId: 'v1',
  riders: [{ employeeId: 'ann', place: '1 First Street', time: '05:10' }, { employeeId: 'bob', place: '2 Second Street', time: '5:20' }],
};
const plan = async (over = {}, uid = 'sup') => (await as(uid, f.saveTrip, { ...RIDE, ...over })).tripId as string;
const step = (uid: string, tripId: string, action: string, over = {}) => as(uid, f.stepTrip, { tripId, action, from: trip(tripId).from, ...over });

test('the rules: papers on a day, when to warn, and the same list in the app', () => {
  assert.deepEqual(fleetProblems('drivers', { status: 'active', papers: DRIVER }, '2027-06-30'), []);
  assert.deepEqual(fleetProblems('drivers', { status: 'active', papers: DRIVER }, '2027-07-01'), ['Professional driving permit (PrDP) is over on 2027-06-30.']);
  assert.deepEqual(fleetProblems('vehicles', { status: 'blocked', papers: { ...CAR, disc: paper('2027-03-31', 'pending') } }, '2027-01-01'), ['This vehicle is blocked.', 'Licence disc is waiting for a check.']);
  assert.equal(fleetProblems('vehicles', { status: 'active', papers: {} }, '2027-01-01').length, 4);
  assert.equal(wakeOn(DRIVER, '2027-01-04'), '2027-05-31');
  assert.equal(wakeOn(DRIVER, '2027-05-31'), '2027-06-23');
  assert.equal(wakeOn(DRIVER, '2027-06-23'), '2027-07-01');
  assert.deepEqual(expiryLines('drivers', DRIVER, '2027-07-01'), ['Professional driving permit (PrDP): over since 2027-06-30']);
  const dart = readFileSync(join(__dirname, '../../../app/lib/models/transport.dart'), 'utf8');
  for (const [area, kinds] of Object.entries(FLEET_PAPERS)) for (const k of kinds) assert.ok(dart.includes(`FleetPaperKind('${k.id}', '${k.label}', optional: ${k.optional})`), `${area} ${k.id}`);
});

test('papers: somebody else checks them, with a last day, and only some can be left out', async () => {
  await assert.rejects(as('sup', f.saveDriver, { name: 'Fay' }), code('permission-denied'));
  const d = (await as('buyer', f.saveDriver, { name: 'Fay', phone: '082 000 0000', email: 'Fay@x.test', payeeId: 's1' })).id;
  await assert.rejects(as('buyer', f.saveDriver, { name: 'Fay two', email: 'fay@x.test' }), /already a driver/);
  const p = { area: 'drivers', id: d, kind: 'licence' };
  const path = `tenants/${T}/drivers/${d}/file-1798300000000.pdf`;
  files.set(path, PDF);
  await assert.rejects(as('buyer', f.addFleetPaper, { ...p, path: `tenants/${T}/drivers/other/file-1798300000000.pdf`, name: 'l.pdf' }), /right folder/);
  await as('buyer', f.addFleetPaper, { ...p, path, name: 'l.pdf' });
  await assert.rejects(as('buyer', f.decideFleetPaper, { ...p, status: 'verified', expires: '2028-01-01' }), /Someone else/);
  await assert.rejects(as('hr', f.decideFleetPaper, { ...p, status: 'verified' }), /last day/);
  await assert.rejects(as('hr', f.decideFleetPaper, { ...p, status: 'verified', expires: '2027-01-01' }), /over already/);
  await as('hr', f.decideFleetPaper, { ...p, status: 'verified', expires: '2028-01-01' });
  assert.deepEqual([read(`tenants/${T}/drivers/${d}`)!.papers.licence.status, read(`tenants/${T}/drivers/${d}`)!.wakeOn], ['verified', '2027-12-02']);
  await assert.rejects(as('hr', f.decideFleetPaper, { area: 'vehicles', id: 'v1', kind: 'insurance', status: 'not_needed', note: 'We trust them' }), /always needed/);
  await assert.rejects(as('buyer', f.decideFleetPaper, { ...p, kind: 'pdp', status: 'not_needed', note: 'Own small car' }), code('permission-denied'));
  await as('hr', f.decideFleetPaper, { ...p, kind: 'pdp', status: 'not_needed', note: 'Own small car' });
  assert.equal((await as('buyer', f.openFleetPaper, p)).data, PDF.toString('base64'));
  await assert.rejects(as('sup', f.openFleetPaper, p), code('permission-denied'));
  // Another name on checked papers is another check.
  await as('buyer', f.saveDriver, { id: d, name: 'Faye' });
  assert.equal(read(`tenants/${T}/drivers/${d}`)!.papers.licence.status, 'pending');
  await assert.rejects(as('buyer', f.saveVehicle, { registration: 'cf v1', what: 'Bus', seats: 3 }), /already a vehicle/);
  seed(`tenants/${T}`, { ...read(`tenants/${T}`), modules: ['hr'] });
  await assert.rejects(as('buyer', f.saveVehicle, { registration: 'CF 9', what: 'Bus', seats: 3 }), /switched off/);
});

test('planning: papers, seats, times, and nobody at two places at once', async () => {
  for (const u of ['buyer', 'pay', 'ann']) await assert.rejects(plan({}, u), code('permission-denied'));
  await assert.rejects(plan({ date: '2027-01-03' }), /over already/);
  await assert.rejects(plan({ end: '12:00' }), /6 hours/);
  await assert.rejects(plan({ riders: [{ ...RIDE.riders[0], time: '06:30' }] }), /not between/);
  await assert.rejects(plan({ riders: [RIDE.riders[0], RIDE.riders[0]] }), /twice/);
  await assert.rejects(plan({ riders: ['ann', 'bob', 'cat', 'dee'].map((employeeId) => ({ employeeId, place: 'Home', time: '05:10' })) }), /3 seats/);
  await assert.rejects(plan({ date: '2027-04-01' }), /Licence disc is over/);
  const t = await plan();
  assert.deepEqual([trip(t).status, trip(t).riders[1].time, trip(t).payeeId, trip(t).week], ['planned', '05:20', 's1', '2027-01-04']);
  await assert.rejects(plan({ vehicleId: 'v2', riders: [{ employeeId: 'cat', place: 'Home', time: '05:30' }] }), /driver has another trip/);
  await assert.rejects(plan({ driverId: 'd2', riders: [{ employeeId: 'cat', place: 'Home', time: '05:30' }] }), /vehicle is on another/);
  await assert.rejects(plan({ driverId: 'd2', vehicleId: 'v2' }), /ann X is on another trip/);
  // Home after midnight, on the last night of a permit: the trip ends the day after.
  const late = { driverId: 'd2', vehicleId: 'v2', direction: 'home', start: '23:30', end: '00:30' };
  seed(`tenants/${T}/drivers/d2`, { ...read(`tenants/${T}/drivers/d2`), papers: { ...DRIVER, pdp: paper('2027-01-07') } });
  await assert.rejects(plan({ ...late, date: '2027-01-07' }), /over on 2027-01-07/);
  assert.equal(trip(await plan({ ...late, date: '2027-01-06' })).riders[0].time, null);
  assert.equal((await as('sup', f.transportPeople, { date: '2027-01-08' })).people.find((x: { employeeId: string }) => x.employeeId === 'ann').place, '1 First Street');
});

test('the driver sees only the own trips, accepts, says who rode, and finishes', async () => {
  const t = await plan();
  assert.deepEqual((await as('dan', f.myTrips, {}, { email_verified: false })).businesses, []);
  assert.deepEqual((await as('zed', f.myTrips)).businesses, []);
  const seen = (await as('dan', f.myTrips)).businesses[0];
  assert.deepEqual([seen.business, seen.trips.length, seen.trips[0].riders[0].place], ['Harbour Hotel', 1, '1 First Street']);
  assert.equal(read(`tenants/${T}/drivers/d1`)!.uid, 'dan');
  for (const u of ['zed', 'ann', 'buyer']) await assert.rejects(step(u, t, 'accept'), code('permission-denied'));
  await assert.rejects(step('dan', t, 'cancel', { reason: 'No time' }), code('permission-denied'));
  await assert.rejects(step('dan', t, 'accept', { from: 1 }), /changed/);
  await step('dan', t, 'accept');
  // A change needs a new answer.
  await as('sup', f.saveTrip, { ...RIDE, tripId: t, start: '04:50' });
  assert.equal(trip(t).status, 'planned');
  assert.deepEqual(sent('driver', 'dan').slice(-1), ['Accept']);
  await step('dan', t, 'accept');
  await assert.rejects(step('dan', t, 'rode', { employeeId: 'ann' }), /hour before/);
  at('2027-01-06', '05:10');
  await step('dan', t, 'rode', { employeeId: 'ann' });
  await assert.rejects(step('dan', t, 'finish'), /everybody/);
  await assert.rejects(step('dan', t, 'absent', { employeeId: 'cat' }), /not on the trip/);
  await step('dan', t, 'absent', { employeeId: 'bob' });
  await step('dan', t, 'finish');
  assert.deepEqual([trip(t).status, trip(t).riders.map((r: { state: string }) => r.state)], ['done', ['rode', 'absent']]);
  assert.deepEqual(await as('buyer', f.countTrips, { payeeId: 's1', from: '2027-01-01', to: '2027-01-31' }), { planned: 1, done: 1 });
});

test('decline, cancel, and what the passenger sees', async () => {
  const t = await plan({ date: '2027-01-05' });
  await step('dan', t, 'decline', { reason: 'The bus is broken' });
  assert.ok(sent('driver', 'sup').includes('Declined'));
  await as('sup', f.saveTrip, { ...RIDE, date: '2027-01-05', tripId: t, driverId: 'd2', vehicleId: 'v2' });
  const mine = (await as('ann', f.myTransport)).trips;
  assert.deepEqual([mine.length, mine[0].place, mine[0].time, mine[0].driver, mine[0].vehicle], [1, '1 First Street', '05:10', 'Eva', 'CFV2, White bus']);
  assert.ok(!JSON.stringify(mine).includes('Second Street'), 'not where others live');
  // Eva has no phone: who plans says it for her.
  await step('sup', t, 'accept');
  notices.length = 0;
  await step('sup', t, 'cancel', { reason: 'The road is closed' });
  assert.deepEqual(notices.filter((n) => n.kind === 'record').map((n) => [n.id, n.page]), [['ann', 'hours'], ['bob', 'hours']]);
  await assert.rejects(step('sup', t, 'accept'), /cannot change/);
  await as('ann', f.savePickup, { place: 'The corner shop' });
  assert.ok(!JSON.stringify(list(`tenants/${T}/auditLog`)).includes('corner shop'));
  assert.equal((await as('ann', f.myTransport)).place, 'The corner shop');
});

test('the same trip on more days: a day that does not work is skipped, with the reason', async () => {
  const t = await plan({ date: '2027-01-06' });
  await plan({ date: '2027-01-08', vehicleId: 'v2', riders: [{ employeeId: 'cat', place: 'Home', time: '05:10' }] });
  const r = await as('sup', f.repeatTrip, { tripId: t, until: '2027-01-12', days: [1, 2, 3, 4, 5] });
  assert.equal(r.made, 3);
  assert.match(r.skipped[0], /^2027-01-08: This driver has another trip/);
  await assert.rejects(as('sup', f.repeatTrip, { tripId: t, until: '2027-03-12', days: [1] }), /31 days/);
});

test('every night: papers that end, and places that are erased', async () => {
  const t = await plan({ date: '2027-01-06' });
  seed(`tenants/${T}/drivers/d1`, { ...read(`tenants/${T}/drivers/d1`), papers: { ...DRIVER, pdp: paper('2027-01-04') }, wakeOn: '2027-01-05' });
  at('2027-01-05', '05:45');
  assert.deepEqual(await runTransport('2027-01-05'), { told: 1, cleaned: 0 });
  assert.match(notices.at(-1)!.text, /over since 2027-01-04.*Planned trips now: 1/);
  await assert.rejects(step('dan', t, 'accept'), /cannot go on/);
  assert.equal((await runTransport('2027-01-05')).told, 0);
  assert.equal((await as('buyer', f.setFleetStatus, { area: 'vehicles', id: 'v1', status: 'blocked', reason: 'Bad brakes' })).trips, 1);
  assert.ok(!notices.some((n) => n.text.includes('Bad brakes')));
  at('2027-04-06', '05:45');
  assert.equal((await runTransport('2027-04-06')).cleaned, 1);
  assert.deepEqual([trip(t).riders[0].place, trip(t).riders[0].name, trip(t).cleanOn], [null, 'ann X', null]);
});
