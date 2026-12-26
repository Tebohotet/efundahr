// The drivers and vehicles that take staff to work and home, and their papers. A driver or vehicle without papers in order
// cannot be put on a trip (trips.ts). The person who adds a paper never checks it.
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { tellFleet } from '../chat/notices';
import { audit, auditIn } from '../lib/audit';
import { db } from '../lib/db';
import { checkUpload, readFile } from '../lib/files';
import { requireAuth, requireMember } from '../lib/guards';
import { requireModule } from '../lib/modules';
import { assertSecondPerson } from '../lib/ownWork';
import { todaySA } from '../lib/time';
import { id, oneOf, optDate, optEmail, optPhone, optStr, str } from '../lib/validate';
import { begin, payeeRef, type Params } from '../payments/payees';
import { changeProblem, type StatusOf } from '../status/statuses';
import { FLEET_PAPERS, wakeOn, type Area, type FleetDoc, type FleetPaper } from './rules';

export interface DriverDoc extends FleetDoc {
  name: string;
  phone: string | null;
  /** The login that sees the trips. Must be proven, like every email address of a login. */
  email: string | null;
  uid: string | null;
  /** The transport company, or null for a driver of the business itself. */
  payeeId: string | null;
  payeeName: string | null;
  wakeOn: string | null;
}
export interface VehicleDoc extends FleetDoc {
  registration: string;
  what: string;
  /** For passengers, without the driver. */
  seats: number;
  payeeId: string | null;
  payeeName: string | null;
  wakeOn: string | null;
}
export const fleetRef = (tenantId: string, area: Area, docId: string) => db.doc(`tenants/${tenantId}/${area}/${docId}`);
const NONE = { drivers: 'This driver does not exist.', vehicles: 'This vehicle does not exist.' };
const EDIT = ['admin', 'buyer'] as const;

async function save(area: Area, by: string, tenantId: string, docId: unknown, p: Params, fields: Record<string, unknown>, action: string): Promise<string> {
  const payeeId = optStr(p.payeeId, 'The supplier', 128);
  if (!docId) await requireModule(tenantId, 'transport');
  const ref = docId ? fleetRef(tenantId, area, id(docId, 'id')) : db.collection(`tenants/${tenantId}/${area}`).doc();
  await db.runTransaction(async (tx) => {
    const old = (await tx.get(ref)).data() as (DriverDoc & VehicleDoc) | undefined;
    if (docId && !old) throw new HttpsError('not-found', NONE[area]);
    const payee = payeeId ? (await tx.get(payeeRef(tenantId, id(payeeId, 'payeeId')))).data() : null;
    if (payeeId && !payee) throw new HttpsError('not-found', 'This supplier does not exist.');
    if (area === 'vehicles') {
      const same = await tx.get(db.collection(`tenants/${tenantId}/vehicles`).where('registration', '==', fields.registration));
      if (same.docs.some((d) => d.id !== ref.id)) throw new HttpsError('already-exists', 'There is already a vehicle with this registration.');
    }
    const all = { ...fields, payeeId: payeeId ?? null, payeeName: (payee?.name as string | undefined) ?? null };
    if (old) {
      // Another vehicle or another person needs other papers.
      const another = (area === 'vehicles' && old.registration !== fields.registration) || (area === 'drivers' && old.name !== fields.name);
      const papers = Object.fromEntries(Object.entries(old.papers).map(([k, x]) => [k, another && x.status === 'verified' ? { ...x, status: 'pending' as const, savedBy: by } : x]));
      tx.update(ref, { ...all, papers, wakeOn: wakeOn(papers, todaySA()), ...(area === 'drivers' && old.email !== fields.email ? { uid: null } : {}) });
    } else {
      tx.create(ref, { ...all, ...(area === 'drivers' ? { uid: null } : {}), status: 'active', papers: {}, wakeOn: null, createdAt: FieldValue.serverTimestamp() });
    }
    auditIn(tx, tenantId, { action, actorUid: by, targetId: ref.id, details: { name: (fields.name ?? fields.registration) as string, new: !old } });
  });
  return ref.id;
}

export const saveDriver = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, [...EDIT]);
  const fields = { name: str(p.name, 'Name', 2, 100), phone: optPhone(p.phone), email: optEmail(p.email) };
  if (fields.email) {
    const same = await db.collection(`tenants/${tenantId}/drivers`).where('email', '==', fields.email).get();
    if (same.docs.some((d) => d.id !== p.id)) throw new HttpsError('already-exists', 'There is already a driver with this email address.');
  }
  return { id: await save('drivers', by, tenantId, p.id, p, fields, 'driver.save') };
});

export const saveVehicle = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, [...EDIT]);
  const registration = str(p.registration, 'Registration', 2, 15).toUpperCase().replace(/\s/g, '');
  if (!/^[A-Z0-9-]+$/.test(registration)) throw new HttpsError('invalid-argument', 'A registration has letters and digits, like CF 123-456.');
  const seats = Number(p.seats);
  if (!Number.isInteger(seats) || seats < 1 || seats > 100) throw new HttpsError('invalid-argument', 'Give the seats for passengers, without the driver, like 15.');
  return { id: await save('vehicles', by, tenantId, p.id, p, { registration, what: str(p.what, 'What it looks like', 2, 80), seats }, 'vehicle.save') };
});

const place = (p: Params) => ({ area: oneOf(p.area, 'area', ['drivers', 'vehicles']), docId: id(p.id, 'id') });
function kindOf(area: Area, v: unknown) {
  const k = FLEET_PAPERS[area].find((x) => x.id === v);
  if (!k) throw new HttpsError('invalid-argument', 'Unknown kind of paper.');
  return k;
}
/** Trips that still have to happen. */
export async function openTrips(tenantId: string, area: Area, docId: string): Promise<number> {
  const found = await db.collection(`tenants/${tenantId}/trips`).where(area === 'drivers' ? 'driverId' : 'vehicleId', '==', docId).where('to', '>=', Date.now()).get();
  return found.docs.filter((d) => ['planned', 'accepted'].includes(d.data().status)).length;
}
const tripsLine = (n: number) => (n ? ` ${n} planned ${n === 1 ? 'trip needs' : 'trips need'} somebody or something else.` : '');

export const setFleetStatus = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, [...EDIT]);
  const { area, docId } = place(p);
  const to = oneOf(p.status, 'status', ['active', 'blocked']) as StatusOf<'fleet'>;
  const reason = str(p.reason, 'The reason', 3, 300);
  await db.runTransaction(async (tx) => {
    const d = (await tx.get(fleetRef(tenantId, area, docId))).data() as FleetDoc | undefined;
    if (!d) throw new HttpsError('not-found', NONE[area]);
    const problem = changeProblem('fleet', d.status, to);
    if (problem) throw new HttpsError('failed-precondition', problem);
    tx.update(fleetRef(tenantId, area, docId), { status: to, note: to === 'blocked' ? reason : null });
    auditIn(tx, tenantId, { action: 'fleet.status', actorUid: by, targetId: docId, details: { from: d.status, to, reason } });
  });
  const trips = to === 'blocked' ? await openTrips(tenantId, area, docId) : 0;
  // The reason stays inside the business: a driver reads this chat too.
  await tellFleet(tenantId, area, docId, by, to === 'blocked' ? `Blocked: cannot be used for trips.${tripsLine(trips)}` : 'Allowed again.', to === 'blocked' ? 'Blocked' : 'Allowed');
  return { trips };
});

export const addFleetPaper = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, [...EDIT]);
  const { area, docId } = place(p);
  const kind = kindOf(area, p.kind);
  const path = str(p.path, 'path', 1, 500);
  const folder = `tenants/${tenantId}/${area}/${docId}/`;
  if (!path.startsWith(folder) || !/^file-\d{10,16}\.(pdf|jpg|png)$/.test(path.slice(folder.length))) throw new HttpsError('invalid-argument', 'The file is not in the right folder.');
  const type = await checkUpload(path);
  const ref = fleetRef(tenantId, area, docId);
  await db.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data() as FleetDoc | undefined;
    if (!d) throw new HttpsError('not-found', NONE[area]);
    const paper: FleetPaper = { status: 'pending', expires: null, path, name: str(p.name, 'File name', 1, 200), type, savedBy: by, note: null };
    const papers = { ...d.papers, [kind.id]: paper };
    tx.update(ref, { papers, wakeOn: wakeOn(papers, todaySA()) });
    auditIn(tx, tenantId, { action: 'fleet.paper', actorUid: by, targetId: docId, details: { kind: kind.id } });
  });
  await tellFleet(tenantId, area, docId, by, `${kind.label} was added. Somebody else must check it.`, 'Check');
  return { ok: true };
});

export const openFleetPaper = onCall({ memory: '512MiB' }, async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const tenantId = id(p.tenantId, 'tenantId');
  const { area, docId } = place(p);
  await requireMember(tenantId, by, [...EDIT]);
  const kind = kindOf(area, p.kind);
  const f = ((await fleetRef(tenantId, area, docId).get()).data() as FleetDoc | undefined)?.papers[kind.id];
  if (!f?.path) throw new HttpsError('not-found', 'This file does not exist.');
  await audit(tenantId, { action: 'fleet.paper.view', actorUid: by, targetId: docId, details: { kind: kind.id } });
  return { name: f.name, type: f.type, data: await readFile(f.path) };
});

/** Accepted with its last day, not accepted, or not needed. */
export const decideFleetPaper = onCall(async (req) => {
  const { by, p, tenantId, member } = await begin(req, [...EDIT]);
  const { area, docId } = place(p);
  const kind = kindOf(area, p.kind);
  const to = oneOf(p.status, 'status', ['verified', 'rejected', 'not_needed']);
  const today = todaySA();
  const expires = to === 'verified' ? optDate(p.expires, 'The last day') : null;
  if (to === 'verified' && (!expires || expires < today)) throw new HttpsError('invalid-argument', expires ? 'The last day is over already.' : 'Give the last day that is printed on it.');
  const note = to === 'verified' ? null : str(p.note, 'The reason', 5, 300);
  if (to === 'not_needed' && !kind.optional) throw new HttpsError('failed-precondition', `${kind.label} is always needed.`);
  if (to === 'not_needed' && !member.roles.includes('admin')) throw new HttpsError('permission-denied', 'Only an administrator can say that a paper is not needed.');
  const ref = fleetRef(tenantId, area, docId);
  const seen = ((await ref.get()).data() as FleetDoc | undefined)?.papers[kind.id];
  const { override } = to === 'verified' ? await assertSecondPerson(tenantId, seen?.savedBy === by, p.override, [...EDIT]) : { override: false };
  await db.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data() as FleetDoc | undefined;
    if (!d) throw new HttpsError('not-found', NONE[area]);
    const old = d.papers[kind.id];
    const problem = changeProblem('document', old?.status ?? 'missing', to);
    if (problem) throw new HttpsError('failed-precondition', problem);
    // What was on the screen is what is accepted.
    if (to === 'verified' && old?.path !== seen?.path) throw new HttpsError('aborted', 'Another file was added. Look at it again.');
    const paper: FleetPaper = { ...(old ?? { path: null, name: null, type: null, savedBy: by }), status: to, expires, note };
    const papers = { ...d.papers, [kind.id]: paper };
    tx.update(ref, { papers, wakeOn: wakeOn(papers, today) });
    auditIn(tx, tenantId, { action: 'fleet.paper.decide', actorUid: by, targetId: docId, details: { kind: kind.id, to, ...(expires ? { expires } : {}), ...(note ? { note } : {}), ...(override ? { soleAdminOverride: true } : {}) } });
  });
  if (to === 'rejected') await tellFleet(tenantId, area, docId, by, `${kind.label} was not accepted: ${note}${tripsLine(await openTrips(tenantId, area, docId))}`, 'Not accepted');
  return { ok: true };
});
