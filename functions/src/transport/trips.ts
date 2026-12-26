// The transport roster: who is picked up where and when, by which driver and vehicle. The driver accepts, says who rode, and
// finishes. Where somebody lives is personal: only who plans and that driver see it, and it is erased after 90 days.
import { type Transaction } from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { tellFleet, tellRecord } from '../chat/notices';
import { addDays, momentOf, saDate, weekOf } from '../hours/time';
import { auditIn } from '../lib/audit';
import { db } from '../lib/db';
import { requireAuth, requireEditor, requireMember, requireOpenTenant } from '../lib/guards';
import { modulesOf, requireModule } from '../lib/modules';
import { todaySA } from '../lib/time';
import { id, oneOf, optDate, optStr, str } from '../lib/validate';
import { begin, type Params } from '../payments/payees';
import { changeProblem, type StatusOf } from '../status/statuses';
import { fleetRef, openTrips, type DriverDoc, type VehicleDoc } from './fleet';
import { expiryLines, fleetProblems, tripClash, wakeOn, type Area, type Busy, type FleetDoc } from './rules';

export interface Rider {
  employeeId: string;
  name: string;
  /** Where to pick up, or where to bring home. Null after 90 days. */
  place: string | null;
  /** When to pick up. Null on the way home. */
  time: string | null;
  state: 'planned' | 'rode' | 'absent';
}
export interface TripDoc extends Omit<Busy, 'id'> {
  date: string;
  week: string;
  start: string;
  end: string;
  direction: 'work' | 'home';
  /** The place of work. */
  site: string;
  driverName: string;
  vehicleName: string;
  payeeId: string | null;
  riders: Rider[];
  note: string | null;
  /** Why the driver cannot, or why it was cancelled. */
  reason: string | null;
  acceptedAt: number | null;
  savedBy: string;
  /** The day that the places are erased. */
  cleanOn: string | null;
}
const HOUR = 3_600_000;
const KEEP_DAYS = 90;
const PLANS = ['admin', 'approver'] as const;
export const trips = (t: string) => db.collection(`tenants/${t}/trips`);
const pickups = (t: string) => db.collection(`tenants/${t}/pickups`);
const bad = (m: string): never => {
  throw new HttpsError('invalid-argument', m);
};
const no = (m: string): never => {
  throw new HttpsError('failed-precondition', m);
};

function hhmm(v: unknown, label: string): string {
  const s = String(v ?? '').trim().replace('.', ':').replace('h', ':').padStart(5, '0');
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s : bad(`${label} looks like 05:30.`);
}
/** A time on the day of the trip, or after midnight. */
const after = (date: string, time: string, from: number): number => {
  const at = momentOf(date, time);
  return at < from ? at + 24 * HOUR : at;
};

interface Plan {
  start: string;
  end: string;
  direction: 'work' | 'home';
  site: string;
  driverId: string;
  vehicleId: string;
  riders: { employeeId: string; place: string; time: string | null }[];
  note: string | null;
}
function planFrom(p: Params): Plan {
  const direction = oneOf(p.direction, 'direction', ['work', 'home']);
  const list = Array.isArray(p.riders) ? (p.riders as Params[]) : [];
  if (!list.length || list.length > 60) bad('Choose at least one person.');
  const riders = list.map((r) => ({ employeeId: id(r?.employeeId, 'employeeId'), place: str(r?.place, 'The place of every person', 2, 200), time: direction === 'work' ? hhmm(r?.time, 'The time of every person') : null }));
  if (new Set(riders.map((r) => r.employeeId)).size !== riders.length) bad('Somebody is on the list twice.');
  return {
    start: hhmm(p.start, 'The start'), end: hhmm(p.end, 'The end'), direction, site: str(p.site, 'The place of work', 2, 200), driverId: id(p.driverId, 'driverId'), vehicleId: id(p.vehicleId, 'vehicleId'), riders,
    note: optStr(p.note, 'Note for the driver', 300),
  };
}

/** Checks everything and saves one trip. Without [tripId] it is a new one. */
async function put(tenantId: string, by: string, date: string, plan: Plan, tripId: string | null): Promise<{ tripId: string; old: TripDoc | null; now: TripDoc }> {
  const from = momentOf(date, plan.start);
  const to = after(date, plan.end, from + 1);
  if (to - from > 6 * HOUR) bad('A trip is at most 6 hours. Look at the start and the end.');
  if (to < Date.now()) bad('This trip is over already.');
  if (date > addDays(todaySA(), 92)) bad('Plan at most 3 months ahead.');
  for (const r of plan.riders) if (r.time !== null && after(date, r.time, from) > to) bad(`${r.time} is not between the start and the end of the trip.`);
  // In the order of the road.
  if (plan.direction === 'work') plan = { ...plan, riders: [...plan.riders].sort((a, b) => after(date, a.time!, from) - after(date, b.time!, from)) };
  const ref = tripId ? trips(tenantId).doc(tripId) : trips(tenantId).doc();
  return db.runTransaction(async (tx) => {
    const old = (tripId ? (((await tx.get(ref)).data() as TripDoc | undefined) ?? null) : null);
    if (tripId && !old) throw new HttpsError('not-found', 'This trip does not exist.');
    const problem = old && (old.status === 'planned' ? null : changeProblem('trip', old.status, 'planned'));
    if (problem) no(problem);
    const driver = (await tx.get(fleetRef(tenantId, 'drivers', plan.driverId))).data() as DriverDoc | undefined;
    const vehicle = (await tx.get(fleetRef(tenantId, 'vehicles', plan.vehicleId))).data() as VehicleDoc | undefined;
    if (!driver || !vehicle) return no('Choose a driver and a vehicle.');
    // On the last day of the trip: one that starts before midnight can end the day after.
    const gaps = [...fleetProblems('drivers', driver, saDate(to)).map((x) => `${driver.name}: ${x}`), ...fleetProblems('vehicles', vehicle, saDate(to)).map((x) => `${vehicle.registration}: ${x}`)];
    if (gaps.length) throw new HttpsError('failed-precondition', gaps.join(' '), { blockers: gaps });
    if (plan.riders.length > vehicle.seats) no(`There are ${plan.riders.length} people, but ${vehicle.registration} has ${vehicle.seats} seats.`);
    const names = new Map<string, string>();
    for (const r of plan.riders) {
      const e = (await tx.get(db.doc(`tenants/${tenantId}/employees/${r.employeeId}`))).data();
      if (!e || !['active', 'onboarding'].includes(e.status)) return no('Somebody on the list does not work here now.');
      names.set(r.employeeId, `${e.firstName} ${e.lastName}`);
    }
    const near: Busy[] = [];
    for (const w of new Set([addDays(date, -1), date, addDays(date, 1)].map(weekOf))) {
      near.push(...(await tx.get(trips(tenantId).where('week', '==', w))).docs.map((d) => ({ ...(d.data() as TripDoc), id: d.id })));
    }
    const riderIds = plan.riders.map((r) => r.employeeId);
    const clash = tripClash({ id: ref.id, from, to, driverId: plan.driverId, vehicleId: plan.vehicleId, riderIds }, near, (x) => names.get(x) ?? 'Somebody');
    if (clash) no(clash);
    const now: TripDoc = {
      ...plan, date, week: weekOf(date), from, to, riderIds, driverName: driver.name, vehicleName: `${vehicle.registration}, ${vehicle.what}`, payeeId: driver.payeeId,
      riders: plan.riders.map((r) => ({ ...r, name: names.get(r.employeeId)!, state: 'planned' as const })), status: 'planned', reason: null, acceptedAt: null, savedBy: by, cleanOn: addDays(date, KEEP_DAYS),
    };
    tx.set(ref, now);
    // The next trip begins with the same places.
    for (const r of plan.riders) tx.set(pickups(tenantId).doc(r.employeeId), { place: r.place, savedBy: by });
    auditIn(tx, tenantId, { action: 'trip.save', actorUid: by, targetId: ref.id, details: { date, start: plan.start, driver: driver.name, vehicle: vehicle.registration, people: riderIds.length, new: !old } });
    return { tripId: ref.id, old, now };
  });
}
const line = (t: Pick<TripDoc, 'date' | 'start' | 'end' | 'direction' | 'riders'>) => `${t.date}, ${t.start} to ${t.end}, ${t.direction === 'work' ? 'to work' : 'home'}, ${t.riders.length} ${t.riders.length === 1 ? 'person' : 'people'}`;

/** Passengers look under Hours. Close to the trip they also get a message, because they may have looked already. */
async function tellRiders(tenantId: string, t: TripDoc, who: string[], by: string, text: string, status: string): Promise<void> {
  if (t.from - Date.now() > 48 * HOUR || t.to < Date.now()) return;
  for (const r of who) await tellRecord(tenantId, r, by, text, status, 'hours');
}

export const saveTrip = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, [...PLANS]);
  await requireModule(tenantId, 'transport');
  const date = optDate(p.date, 'The day') ?? bad('Give the day.');
  const { tripId, old, now } = await put(tenantId, by, date, planFrom(p), p.tripId ? id(p.tripId, 'tripId') : null);
  if (old && old.driverId !== now.driverId) await tellFleet(tenantId, 'drivers', old.driverId, by, `Somebody else drives this trip: ${line(old)}.`, 'Not yours');
  await tellFleet(tenantId, 'drivers', now.driverId, by, `${old ? 'This trip changed' : 'New trip'}: ${line(now)}. Accept it under My trips.`, 'Accept');
  if (old) {
    const before = new Map(old.riders.map((r) => [r.employeeId, `${r.time} ${r.place}`]));
    const moved = now.riders.filter((r) => old.date !== now.date || old.start !== now.start || before.get(r.employeeId) !== `${r.time} ${r.place}`).map((r) => r.employeeId);
    await tellRiders(tenantId, now, moved, by, `Your transport on ${now.date} changed. Look under Hours.`, 'Changed');
    await tellRiders(tenantId, old, old.riderIds.filter((r) => !now.riderIds.includes(r)), by, `You are not on the transport of ${old.date}, ${old.start} any more.`, 'Changed');
  }
  return { tripId };
});

/** The same trip on more days. A day that does not work is skipped, and the answer says why. */
export const repeatTrip = onCall({ timeoutSeconds: 300 }, async (req) => {
  const { by, p, tenantId } = await begin(req, [...PLANS]);
  await requireModule(tenantId, 'transport');
  const t = (await trips(tenantId).doc(id(p.tripId, 'tripId')).get()).data() as TripDoc | undefined;
  if (!t || t.cleanOn === null) throw new HttpsError('not-found', 'This trip does not exist, or is too old.');
  const until = optDate(p.until, 'The last day') ?? bad('Give the last day.');
  const days = Array.isArray(p.days) ? p.days.map(Number) : [];
  if (!days.length) bad('Choose at least one day of the week.');
  if (until <= t.date || until > addDays(t.date, 31)) bad('The last day is at most 31 days after this trip.');
  const plan: Plan = { start: t.start, end: t.end, direction: t.direction, site: t.site, driverId: t.driverId, vehicleId: t.vehicleId, note: t.note, riders: t.riders.map((r) => ({ employeeId: r.employeeId, place: r.place!, time: r.time })) };
  let made = 0;
  const skipped: string[] = [];
  for (let d = addDays(t.date, 1); d <= until; d = addDays(d, 1)) {
    if (!days.includes(new Date(`${d}T00:00:00Z`).getUTCDay() || 7)) continue;
    try {
      await put(tenantId, by, d, plan, null);
      made += 1;
    } catch (e) {
      if (!(e instanceof HttpsError)) throw e;
      skipped.push(`${d}: ${e.message}`);
    }
  }
  if (made) await tellFleet(tenantId, 'drivers', t.driverId, by, `${made} new ${made === 1 ? 'trip' : 'trips'} until ${until}. Accept them under My trips.`, 'Accept');
  return { made, skipped };
});

const mailOf = (req: CallableRequest<unknown>): string | null => (req.auth?.token.email_verified === true ? String(req.auth.token.email ?? '').toLowerCase() || null : null);

/** What the driver does: accept, decline, say who rode, finish. Who plans may do it for a driver without a phone, and cancel. */
export const stepTrip = onCall(async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const [tenantId, tripId] = [id(p.tenantId, 'tenantId'), id(p.tripId, 'tripId')];
  const action = oneOf(p.action, 'action', ['accept', 'decline', 'rode', 'absent', 'finish', 'cancel']);
  const ref = trips(tenantId).doc(tripId);
  const driverId = ((await ref.get()).data() as TripDoc | undefined)?.driverId;
  const me = driverId ? ((await fleetRef(tenantId, 'drivers', driverId).get()).data() as DriverDoc | undefined) : undefined;
  const mail = mailOf(req);
  const isDriver = action !== 'cancel' && !!me?.email && me.email === mail;
  if (isDriver) await requireOpenTenant(tenantId);
  else await requireEditor(tenantId, by, [...PLANS]);
  const reason = action === 'decline' || action === 'cancel' ? str(p.reason, 'The reason', 3, 300) : null;
  const rider = action === 'rode' || action === 'absent' ? id(p.employeeId, 'employeeId') : null;
  const t = await db.runTransaction(async (tx) => {
    const now = (await tx.get(ref)).data() as TripDoc | undefined;
    if (!now || now.driverId !== driverId) throw new HttpsError('aborted', 'This trip changed. Look at it again.');
    if (rider) {
      if (now.status !== 'accepted') no('First accept the trip.');
      if (Date.now() < now.from - HOUR) no('You can say this from an hour before the start.');
      if (!now.riderIds.includes(rider)) throw new HttpsError('not-found', 'This person is not on the trip.');
      tx.update(ref, { riders: now.riders.map((r) => (r.employeeId === rider ? { ...r, state: action } : r)) });
      return now;
    }
    const to: StatusOf<'trip'> = ({ accept: 'accepted', decline: 'declined', finish: 'done', cancel: 'cancelled' } as const)[action as 'accept'];
    const problem = changeProblem('trip', now.status, to);
    if (problem) no(problem);
    if (action === 'accept') {
      if (now.from !== p.from) throw new HttpsError('aborted', 'This trip changed. Look at it again.');
      if (now.to < Date.now()) no('This trip is over already.');
      await assertReady(tx, tenantId, now);
    }
    if (action === 'finish') {
      if (Date.now() < now.from) no('The trip has not started yet.');
      if (now.riders.some((r) => r.state === 'planned')) no('First say for everybody whether they rode.');
    }
    tx.update(ref, { status: to, reason, ...(action === 'accept' ? { acceptedAt: Date.now() } : {}) });
    const rode = now.riders.filter((r) => r.state === 'rode').length;
    auditIn(tx, tenantId, { action: 'trip.status', actorUid: by, targetId: tripId, details: { date: now.date, from: now.status, to, byDriver: isDriver, ...(reason ? { reason } : {}), ...(action === 'finish' ? { rode, absent: now.riders.length - rode } : {}) } });
    return now;
  });
  if (action === 'decline') await tellFleet(tenantId, 'drivers', t.driverId, by, `${t.driverName} cannot drive on ${line(t)}: ${reason}. Choose somebody else.`, 'Declined');
  if (action === 'cancel') {
    await tellFleet(tenantId, 'drivers', t.driverId, by, `Cancelled: ${line(t)}. ${reason}`, 'Cancelled');
    await tellRiders(tenantId, t, t.riderIds, by, `There is no transport on ${t.date}, ${t.start}: ${reason}`, 'Cancelled');
  }
  return { ok: true };
});
async function assertReady(tx: Transaction, tenantId: string, t: TripDoc): Promise<void> {
  for (const [area, x] of [['drivers', t.driverId], ['vehicles', t.vehicleId]] as [Area, string][]) {
    const gaps = fleetProblems(area, (await tx.get(fleetRef(tenantId, area, x))).data() as FleetDoc, saDate(t.to));
    if (gaps.length) no(`This trip cannot go on. ${gaps.join(' ')}`);
  }
}

/** Who could need transport on a day: everybody who works here, with the shift and the last place. */
export const transportPeople = onCall(async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const tenantId = id(p.tenantId, 'tenantId');
  await requireMember(tenantId, by, [...PLANS]);
  const date = optDate(p.date, 'The day') ?? bad('Give the day.');
  const [people, shifts, places] = await Promise.all([
    db.collection(`tenants/${tenantId}/employees`).get(), db.collection(`tenants/${tenantId}/shifts`).where('date', '==', date).get(), pickups(tenantId).get(),
  ]);
  const shiftOf = new Map(shifts.docs.map((d) => [d.data().employeeId as string, d.data()]));
  const placeOf = new Map(places.docs.map((d) => [d.id, d.data().place as string]));
  return {
    people: people.docs.filter((d) => ['active', 'onboarding'].includes(d.data().status)).map((d) => {
      const s = shiftOf.get(d.id);
      return { employeeId: d.id, name: `${d.data().firstName} ${d.data().lastName}`, place: placeOf.get(d.id) ?? '', shift: s ? { start: s.start, end: s.end } : null };
    }).sort((a, b) => Number(!a.shift) - Number(!b.shift) || a.name.localeCompare(b.name)),
  };
});

const fresh = (t: TripDoc) => t.to > Date.now() - 24 * HOUR;
const comingWeeks = () => {
  const w = weekOf(addDays(todaySA(), -1));
  return [w, addDays(w, 7), addDays(w, 14)];
};
async function coming(q: FirebaseFirestore.Query): Promise<(TripDoc & { id: string })[]> {
  const all = await Promise.all(comingWeeks().map((w) => q.where('week', '==', w).get()));
  return all.flatMap((s) => s.docs.map((d) => ({ ...(d.data() as TripDoc), id: d.id }))).filter(fresh).sort((a, b) => a.from - b.from);
}

/** The trips of a driver, at every business. Only what a driver needs: names, places and times. */
export const myTrips = onCall(async (req) => {
  const uid = requireAuth(req);
  const mail = mailOf(req);
  const businesses = [];
  for (const d of mail ? (await db.collectionGroup('drivers').where('email', '==', mail).get()).docs : []) {
    const driver = d.data() as DriverDoc;
    if (driver.status !== 'active') continue;
    const tenantId = d.ref.path.split('/')[1];
    // From now on this login gets the messages.
    if (driver.uid !== uid) {
      await d.ref.update({ uid });
      await db.doc(`people/${uid}`).set({ driverName: driver.name }, { merge: true });
    }
    const list = await coming(trips(tenantId).where('driverId', '==', d.id));
    businesses.push({
      tenantId, business: (await db.doc(`tenants/${tenantId}`).get()).data()?.name as string, name: driver.name, problems: fleetProblems('drivers', driver, todaySA()),
      trips: list.map((t) => ({
        id: t.id, date: t.date, start: t.start, end: t.end, from: t.from, direction: t.direction, site: t.site, vehicle: t.vehicleName, note: t.note, status: t.status, reason: t.reason,
        riders: t.riders.map((r) => ({ employeeId: r.employeeId, name: r.name, place: r.place, time: r.time, state: r.state })),
      })),
    });
  }
  return { verified: mail !== null, businesses };
});

/** The transport of somebody who works here: only their own place and time, and which car to look for. */
export const myTransport = onCall(async (req) => {
  const by = requireAuth(req);
  const tenantId = id(((req.data ?? {}) as Params).tenantId, 'tenantId');
  const { employeeId } = await requireMember(tenantId, by, ['employee']);
  const on = modulesOf((await db.doc(`tenants/${tenantId}`).get()).data()).includes('transport');
  if (!employeeId || !on) return { on: false, place: null, trips: [] };
  const list = await coming(trips(tenantId).where('riderIds', 'array-contains', employeeId));
  return {
    on: true,
    place: ((await pickups(tenantId).doc(employeeId).get()).data()?.place as string | undefined) ?? null,
    trips: list.map((t) => {
      const r = t.riders.find((x) => x.employeeId === employeeId)!;
      return { date: t.date, start: t.start, direction: t.direction, site: t.site, place: r.place, time: r.time ?? t.start, driver: t.driverName, vehicle: t.vehicleName, status: t.status, reason: t.status === 'cancelled' ? t.reason : null };
    }),
  };
});

/** Somebody says where they want to be picked up. The next trip that is planned begins with it. */
export const savePickup = onCall(async (req) => {
  const { by, p, tenantId, member } = await begin(req, ['employee']);
  if (!member.employeeId) return no('Your login is not connected to an employee record.');
  const batch = db.batch();
  batch.set(pickups(tenantId).doc(member.employeeId), { place: str(p.place, 'The place', 2, 200), savedBy: by });
  auditIn(batch, tenantId, { action: 'trip.pickup', actorUid: by, targetId: member.employeeId });
  await batch.commit();
  return { ok: true };
});

/** How many trips of a transport company were really done, to compare with its invoice. */
export const countTrips = onCall(async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const tenantId = id(p.tenantId, 'tenantId');
  await requireMember(tenantId, by, ['admin', 'buyer', 'approver']);
  const [from, to] = [optDate(p.from, 'The first day'), optDate(p.to, 'The last day')];
  if (!from || !to) return bad('Give the first and the last day.');
  const found = (await trips(tenantId).where('payeeId', '==', id(p.payeeId, 'payeeId')).where('date', '>=', from).where('date', '<=', to).get()).docs.map((d) => d.data() as TripDoc);
  return { planned: found.filter((t) => t.status !== 'cancelled').length, done: found.filter((t) => t.status === 'done').length };
});

/** Every night: papers that end soon or are over, and places that nobody needs any more. */
export async function runTransport(today: string): Promise<{ told: number; cleaned: number }> {
  let [told, cleaned] = [0, 0];
  for (const area of ['drivers', 'vehicles'] as Area[]) {
    for (const d of (await db.collectionGroup(area).where('wakeOn', '<=', today).limit(500).get()).docs) {
      const x = d.data() as FleetDoc;
      const tenantId = d.ref.path.split('/')[1];
      await d.ref.update({ wakeOn: wakeOn(x.papers, today) });
      const lines = expiryLines(area, x.papers, today);
      if (!lines.length || x.status === 'blocked') continue;
      const over = lines.some((l) => l.includes('over since'));
      const n = over ? await openTrips(tenantId, area, d.id) : 0;
      await tellFleet(tenantId, area, d.id, 'system', `${lines.join('. ')}. Add the new one in time: without it no trip can be planned.${n ? ` Planned trips now: ${n}.` : ''}`, over ? 'Over' : 'Ends soon');
      told += 1;
    }
  }
  const old = await db.collectionGroup('trips').where('cleanOn', '<=', today).limit(400).get();
  if (old.docs.length) {
    const batch = db.batch();
    for (const d of old.docs) batch.update(d.ref, { cleanOn: null, riders: (d.data() as TripDoc).riders.map((r) => ({ ...r, place: null })) });
    await batch.commit();
    cleaned = old.docs.length;
  }
  return { told, cleaned };
}
export const transportNightly = onSchedule({ schedule: 'every day 05:45', timeZone: 'Africa/Johannesburg', region: 'europe-west1', timeoutSeconds: 540 }, async () => {
  await runTransport(todaySA());
});
