// Shifts, clocking, approval. The employee clocks with the time of the server. A supervisor approves; nothing is ever taken
// off by the app itself, and the employee can object.
import { FieldValue, type Transaction } from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { tellRecord } from '../chat/notices';
import { auditIn } from '../lib/audit';
import { db } from '../lib/db';
import { requireAuth, requireEditor, requireMember, type MemberDoc } from '../lib/guards';
import { assertSecondPerson } from '../lib/ownWork';
import type { Role } from '../lib/roles';
import { id, oneOf, optDate, optStr, str } from '../lib/validate';
import type { TimeSettings } from '../rules/employee';
import { changeProblem, type StatusOf } from '../status/statuses';
import { addDays, asHours, dayOf, minutesOf, momentOf, questionsAbout, saDate, saTime, weekOf, type Clocked } from './time';

const MIN = 60_000;
type Params = Record<string, unknown>;

export interface TimeDoc extends Clocked {
  employeeId: string;
  name: string;
  /** The day it belongs to, and the Monday of that week. */
  date: string;
  week: string;
  minutes: number;
  /** When the running break started. */
  breakFrom: number | null;
  source: 'clock' | 'typed';
  status: StatusOf<'time'>;
  /** False once it is in an approved pay run, or not accepted. */
  unpaid: boolean;
  runId: string | null;
  note: string | null;
  savedBy: string;
  /** What it was before a supervisor changed it. */
  original: { from: number; to: number; breakMinutes: number } | null;
  decisionNote: string | null;
  objection: string | null;
}
const at = (tenantId: string, path: string) => `tenants/${tenantId}/${path}`;
export const times = (tenantId: string) => db.collection(at(tenantId, 'times'));

async function start(req: CallableRequest<unknown>, roles: Role[]): Promise<{ by: string; p: Params; tenantId: string; member: MemberDoc }> {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const tenantId = id(p.tenantId, 'tenantId');
  return { by, p, tenantId, member: await requireEditor(tenantId, by, roles) };
}
const fail = (code: 'invalid-argument' | 'failed-precondition' | 'not-found' | 'permission-denied', m: string): never => {
  throw new HttpsError(code, m);
};
function clockTime(v: unknown, label: string): string {
  const s = String(v ?? '').trim().replace('.', ':').replace('h', ':').padStart(5, '0');
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s : fail('invalid-argument', `${label} looks like 08:30.`);
}
function breakOf(v: unknown): number {
  const n = v === undefined || v === null || v === '' ? 0 : Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 480 ? n : fail('invalid-argument', 'Give the break in minutes, like 30.');
}
/** From and to on a day. An end before the start is the next morning. */
function span(date: string, p: Params): Clocked & { to: number } {
  const from = momentOf(date, clockTime(p.start, 'The start'));
  let to = momentOf(date, clockTime(p.end, 'The end'));
  if (to <= from) to += 24 * 60 * MIN;
  const c = { from, to, breakMinutes: breakOf(p.breakMinutes) };
  return minutesOf(c) > 0 ? c : fail('invalid-argument', 'The break is longer than the time.');
}
const facts = (c: Clocked & { to: number }) => {
  const date = dayOf(c.from, c.to);
  return { ...c, date, week: weekOf(date), minutes: minutesOf(c) };
};

type Emp = { firstName: string; lastName: string; status: string; time?: TimeSettings; loginUid?: string };
async function employeeIn(tx: Transaction, tenantId: string, employeeId: string): Promise<Emp> {
  const e = (await tx.get(db.doc(at(tenantId, `employees/${employeeId}`)))).data() as Emp | undefined;
  return e ?? fail('not-found', 'Employee not found.');
}
const ownRecord = (m: MemberDoc): string => m.employeeId ?? fail('failed-precondition', 'Your login is not connected to an employee record.');

/** Nobody is at two places at once. Looks at the weeks around it, because a night shift can start in the week before. */
async function assertFree(tx: Transaction, tenantId: string, employeeId: string, c: { from: number; to: number }, except?: string): Promise<void> {
  const week = weekOf(saDate(c.from));
  for (const w of [addDays(week, -7), week, addDays(week, 7)]) {
    const same = await tx.get(times(tenantId).where('employeeId', '==', employeeId).where('week', '==', w));
    for (const d of same.docs) {
      const t = d.data() as TimeDoc;
      if (d.id !== except && t.status !== 'rejected' && t.from < c.to && (t.to ?? Infinity) > c.from) {
        fail('failed-precondition', `There is already time from ${saTime(t.from)}${t.to ? ` to ${saTime(t.to)}` : ''} on ${saDate(t.from)}.`);
      }
    }
  }
}

/** Who clocks, and whether the work can be counted. */
export const saveTimeSettings = onCall(async (req) => {
  const { by, p, tenantId } = await start(req, ['admin']);
  const employeeId = id(p.employeeId, 'employeeId');
  const yes = (k: string) => p[k] === true || p[k] === 'yes';
  const time: TimeSettings = { clock: yes('clock'), proof: yes('proof'), sundays: yes('sundays') };
  await db.runTransaction(async (tx) => {
    await employeeIn(tx, tenantId, employeeId);
    tx.update(db.doc(at(tenantId, `employees/${employeeId}`)), { time, updatedAt: FieldValue.serverTimestamp(), updatedBy: by });
    auditIn(tx, tenantId, { action: 'time.settings', actorUid: by, targetId: employeeId, details: { ...time } });
  });
  return { ok: true };
});

/** In, break, back and out, with the time of the server. */
export const clock = onCall(async (req) => {
  const { by, p, tenantId, member } = await start(req, ['employee']);
  const employeeId = ownRecord(member);
  const action = oneOf(p.action, 'action', ['in', 'break', 'back', 'out']);
  const now = Date.now();
  return db.runTransaction(async (tx) => {
    const e = await employeeIn(tx, tenantId, employeeId);
    if (!e.time?.clock) fail('failed-precondition', 'You do not have to clock. Ask an administrator when this is not right.');
    const open = (await tx.get(times(tenantId).where('employeeId', '==', employeeId).where('status', '==', 'running'))).docs[0];
    if (action === 'in') {
      if (open) fail('failed-precondition', 'You are already clocked in.');
      if (e.status !== 'active' && e.status !== 'onboarding') fail('failed-precondition', 'You cannot clock in now. Ask your administrator.');
      const date = saDate(now);
      await assertFree(tx, tenantId, employeeId, { from: now, to: now + 1 });
      const doc: TimeDoc = {
        employeeId, name: `${e.firstName} ${e.lastName}`, from: now, to: null, breakMinutes: 0, breakFrom: null, minutes: 0, date, week: weekOf(date),
        source: 'clock', status: 'running', unpaid: true, runId: null, note: null, savedBy: by, original: null, decisionNote: null, objection: null,
      };
      tx.create(times(tenantId).doc(), doc);
      return { status: 'running' };
    }
    if (!open) return fail('failed-precondition', 'You are not clocked in.');
    const t = open.data() as TimeDoc;
    if (action === 'break') {
      if (t.breakFrom !== null) fail('failed-precondition', 'Your break is already running.');
      tx.update(open.ref, { breakFrom: now });
      return { status: 'break' };
    }
    const breakMinutes = t.breakMinutes + (t.breakFrom === null ? 0 : Math.round((now - t.breakFrom) / MIN));
    if (action === 'back') {
      if (t.breakFrom === null) fail('failed-precondition', 'You are not on a break.');
      tx.update(open.ref, { breakFrom: null, breakMinutes });
      return { status: 'running' };
    }
    // Forgot to clock out: then the person says when they stopped, and the supervisor sees that it was typed.
    const typed = optStr(p.end, 'The end', 5);
    let to = now;
    if (typed) {
      to = momentOf(saDate(t.from), clockTime(typed, 'The end'));
      if (to <= t.from) to += 24 * 60 * MIN;
      if (to > now) fail('invalid-argument', 'That time has not come yet.');
    } else if (now - t.from > 14 * 60 * MIN) {
      fail('failed-precondition', 'You clocked in more than 14 hours ago. Say at what time you stopped.');
    }
    const c = { from: t.from, to, breakMinutes: typed ? Math.min(t.breakMinutes, Math.round((to - t.from) / MIN)) : breakMinutes };
    tx.update(open.ref, { ...facts(c), breakFrom: null, status: 'waiting', note: optStr(p.note, 'Note', 300), ...(typed ? { source: 'typed' } : {}) });
    return { status: 'waiting' };
  });
});

/** Time that was not clocked: typed by the person themselves, or by an administrator for somebody without a phone. */
export const saveTime = onCall(async (req) => {
  const { by, p, tenantId, member } = await start(req, ['admin', 'employee']);
  const employeeId = p.employeeId === undefined ? ownRecord(member) : id(p.employeeId, 'employeeId');
  if (!member.roles.includes('admin') && member.employeeId !== employeeId) fail('permission-denied', 'You can only add your own time.');
  const date = optDate(p.date, 'The day') ?? fail('invalid-argument', 'Give the day.');
  const today = saDate(Date.now());
  if (date < addDays(today, -62)) fail('invalid-argument', 'That is more than two months ago. Ask your administrator to pay it in the pay run.');
  const c = span(date, p);
  if (c.to > Date.now()) fail('invalid-argument', 'That time has not come yet.');
  const note = str(p.note, 'The reason', 3, 300);
  const entryId = p.entryId === undefined ? null : id(p.entryId, 'entryId');
  await db.runTransaction(async (tx) => {
    const e = await employeeIn(tx, tenantId, employeeId);
    if (!e.time?.clock) fail('failed-precondition', 'First switch on Hours on the record of this person.');
    const ref = entryId ? times(tenantId).doc(entryId) : times(tenantId).doc();
    const old = entryId ? ((await tx.get(ref)).data() as TimeDoc | undefined) : undefined;
    if (entryId && (!old || old.employeeId !== employeeId)) fail('not-found', 'This time does not exist.');
    if (old && old.status !== 'waiting' && old.status !== 'rejected') fail('failed-precondition', 'Only time that waits or was not accepted can be changed.');
    await assertFree(tx, tenantId, employeeId, c, entryId ?? undefined);
    const doc: TimeDoc = {
      employeeId, name: `${e.firstName} ${e.lastName}`, ...facts(c), breakFrom: null, source: 'typed', status: 'waiting', unpaid: true, runId: null, note, savedBy: by,
      original: old?.original ?? (old?.to ? { from: old.from, to: old.to, breakMinutes: old.breakMinutes } : null), decisionNote: null, objection: null,
    };
    tx.set(ref, doc);
    auditIn(tx, tenantId, { action: 'time.save', actorUid: by, targetId: employeeId, details: { date: doc.date, minutes: doc.minutes, changed: !!old } });
  });
  return { ok: true };
});

/** Approves or turns down. One time can be changed on the way, with a reason that the person sees. */
export const decideTime = onCall(async (req) => {
  const { by, p, tenantId, member } = await start(req, ['admin', 'approver']);
  const ids = [...new Set(Array.isArray(p.entryIds) ? p.entryIds.map((x) => id(x, 'entryIds')) : [])];
  if (ids.length === 0 || ids.length > 50) fail('invalid-argument', 'Choose 1 to 50 times.');
  const to = oneOf(p.status, 'status', ['approved', 'rejected']);
  const changing = p.start !== undefined || p.end !== undefined || p.breakMinutes !== undefined;
  if (changing && (ids.length > 1 || to !== 'approved')) fail('invalid-argument', 'Change one time at a time.');
  const note = optStr(p.note, 'Reason', 300);
  if ((to === 'rejected' || changing) && !note) fail('invalid-argument', 'Give a reason. The employee sees it.');
  const seen = await Promise.all(ids.map(async (x) => (await times(tenantId).doc(x).get()).data() as TimeDoc | undefined));
  const own = seen.some((t) => t && (t.employeeId === member.employeeId || (t.savedBy === by && t.source === 'typed')));
  const { override } = await assertSecondPerson(tenantId, own, p.override, ['admin', 'approver']);
  const tell: { employeeId: string; text: string }[] = [];
  await db.runTransaction(async (tx) => {
    tell.length = 0;
    const docs = [];
    for (const x of ids) docs.push(await tx.get(times(tenantId).doc(x)));
    const changes: [FirebaseFirestore.DocumentReference, Params, TimeDoc][] = [];
    for (const d of docs) {
      const t = (d.data() as TimeDoc | undefined) ?? fail('not-found', 'This time does not exist.');
      const problem = changeProblem('time', t.status, to);
      if (problem) fail('failed-precondition', problem);
      if (own !== (t.employeeId === member.employeeId || (t.savedBy === by && t.source === 'typed')) && ids.length === 1) throw new HttpsError('aborted', 'This time was just changed. Look again.');
      let change: Params = {};
      if (changing) {
        const c = span(saDate(t.from), p);
        await assertFree(tx, tenantId, t.employeeId, c, d.id);
        change = { ...facts(c), original: t.original ?? { from: t.from, to: t.to, breakMinutes: t.breakMinutes } };
      }
      changes.push([d.ref, { ...change, status: to, unpaid: to === 'approved', decisionNote: note, decidedBy: by, decidedAt: FieldValue.serverTimestamp() }, t]);
    }
    for (const [ref, change, t] of changes) {
      tx.update(ref, change);
      auditIn(tx, tenantId, { action: 'time.decide', actorUid: by, targetId: t.employeeId, details: { date: t.date, to, minutes: (change.minutes as number | undefined) ?? t.minutes, changed: changing, ...(override ? { soleAdminOverride: true } : {}) } });
      if (to === 'rejected' || changing || t.status === 'disputed') {
        tell.push({ employeeId: t.employeeId, text: to === 'rejected' ? `Your time of ${t.date} was not accepted: ${note}. You can object under Hours.` : changing ? `Your time of ${t.date} was changed and approved: ${note}. You can object under Hours.` : `Your time of ${t.date} was approved after your objection.` });
      }
    }
  });
  for (const x of tell) await tellRecord(tenantId, x.employeeId, by, x.text, to === 'approved' ? 'Approved' : 'Not accepted', 'hours');
  return { ok: true };
});

/** The employee does not agree. A supervisor must look again. */
export const objectToTime = onCall(async (req) => {
  const { by, p, tenantId, member } = await start(req, ['employee']);
  const employeeId = ownRecord(member);
  const objection = str(p.note, 'The reason', 3, 300);
  const ref = times(tenantId).doc(id(p.entryId, 'entryId'));
  const date = await db.runTransaction(async (tx) => {
    const t = (await tx.get(ref)).data() as TimeDoc | undefined;
    if (!t || t.employeeId !== employeeId) return fail('not-found', 'This time does not exist.');
    if (t.runId) fail('failed-precondition', 'This time is already in a pay run. Add the missing time as a new line, with the reason.');
    const problem = changeProblem('time', t.status, 'disputed');
    if (problem) fail('failed-precondition', problem);
    tx.update(ref, { status: 'disputed', objection, unpaid: true });
    auditIn(tx, tenantId, { action: 'time.object', actorUid: by, targetId: employeeId, details: { date: t.date } });
    return t.date;
  });
  await tellRecord(tenantId, employeeId, by, `Objection about the time of ${date}: ${objection}`, 'Look again', 'hours', member.roles.includes('approver') ? [] : await approversOf(tenantId));
  return { ok: true };
});
async function approversOf(tenantId: string): Promise<string[]> {
  const found = await db.collection(at(tenantId, 'members')).where('status', '==', 'active').where('roles', 'array-contains', 'approver').get();
  return found.docs.map((d) => d.id);
}

/** Plans or removes shifts: chosen weekdays between two days, one shift a day. */
export const saveShifts = onCall(async (req) => {
  const { by, p, tenantId } = await start(req, ['admin', 'payroll']);
  const employeeId = id(p.employeeId, 'employeeId');
  const [from, to] = [optDate(p.from, 'First day') ?? fail('invalid-argument', 'Give the first day.'), optDate(p.to, 'Last day') ?? fail('invalid-argument', 'Give the last day.')];
  if (to < from || to > addDays(from, 92)) fail('invalid-argument', 'Plan at most 3 months at a time.');
  const days = Array.isArray(p.days) ? p.days.map(Number) : [];
  if (!days.length || days.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) fail('invalid-argument', 'Choose at least one day of the week.');
  const remove = p.remove === true || p.remove === 'yes';
  const c = remove ? null : { start: clockTime(p.start, 'The start'), end: clockTime(p.end, 'The end'), breakMinutes: breakOf(p.breakMinutes) };
  const dates: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (days.includes(new Date(`${d}T00:00:00Z`).getUTCDay() || 7)) dates.push(d);
  if (!dates.length) fail('invalid-argument', 'There is no such day between these dates.');
  await db.runTransaction(async (tx) => {
    const e = await employeeIn(tx, tenantId, employeeId);
    for (const date of dates) {
      const ref = db.doc(at(tenantId, `shifts/${employeeId}_${date}`));
      if (c) tx.set(ref, { employeeId, name: `${e.firstName} ${e.lastName}`, date, week: weekOf(date), ...c });
      else tx.delete(ref);
    }
    auditIn(tx, tenantId, { action: 'time.shifts', actorUid: by, targetId: employeeId, details: { from, to, days: dates.length, removed: remove } });
  });
  return { count: dates.length };
});

/** One week of everybody, with the questions a supervisor should ask. */
export const hoursReview = onCall(async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const tenantId = id(p.tenantId, 'tenantId');
  await requireMember(tenantId, by, ['admin', 'payroll', 'approver']);
  const now = Date.now();
  const week = weekOf(optDate(p.week, 'The week') ?? saDate(now));
  const inWeek = async (path: string) => (await db.collection(at(tenantId, path)).where('week', '==', week).get()).docs.map((d) => ({ ...d.data(), id: d.id }) as Params & { id: string; employeeId: string; date: string });
  const [entries, shifts, done, people] = [await inWeek('times'), await inWeek('shifts'), await inWeek('workDone'), await db.collection(at(tenantId, 'employees')).get()];
  // Older time that still waits, so that it is never forgotten.
  const waiting = (await db.collection(at(tenantId, 'times')).where('unpaid', '==', true).get()).docs.map((d) => d.data() as TimeDoc);
  const older = [...new Set(waiting.filter((t) => t.week < week && (t.status === 'waiting' || t.status === 'disputed')).map((t) => t.week))].sort();
  const names = new Map(people.docs.map((d) => [d.id, d.data() as Emp]));
  const ids = [...new Set([...entries, ...shifts, ...done].map((x) => x.employeeId))].filter((x) => names.has(x));
  return {
    week, older,
    people: ids.map((employeeId) => {
      const e = names.get(employeeId)!;
      const mine = <T extends { employeeId: string }>(list: T[]) => list.filter((x) => x.employeeId === employeeId);
      const [t, s, w] = [mine(entries) as unknown as (TimeDoc & { id: string })[], mine(shifts), mine(done)];
      const dates = [...new Set([...t.map((x) => x.date), ...s.map((x) => x.date), ...w.map((x) => x.date)])].sort();
      return {
        employeeId, name: `${e.firstName} ${e.lastName}`,
        hours: asHours(t.filter((x) => x.status !== 'rejected').reduce((n, x) => n + x.minutes, 0)),
        days: dates.map((date) => {
          const shift = s.find((x) => x.date === date) as { start: string; end: string } | undefined;
          const apps = Object.values((w.find((x) => x.date === date)?.apps ?? {}) as Record<string, WorkOfApp>);
          const at1 = (k: 'first' | 'last') => apps.map((a) => a[k]).filter((x): x is string => !!x).sort();
          const work = apps.length ? { count: apps.reduce((n, a) => n + a.count, 0), first: at1('first')[0] ?? null, last: at1('last').at(-1) ?? null, what: apps.map((a) => `${a.count} ${a.what}`).join(', ') } : null;
          const dayTimes = t.filter((x) => x.date === date).sort((a, b) => a.from - b.from);
          return {
            date, shift: shift ? { start: shift.start, end: shift.end } : null, done: work?.what ?? null,
            questions: questionsAbout({ date, shift: shift ?? null, times: dayTimes.filter((x) => x.status !== 'rejected'), done: work, proof: e.time?.proof === true }, now),
            times: dayTimes.map((x) => ({
              id: x.id, start: saTime(x.from), end: x.to === null ? null : saTime(x.to), breakMinutes: x.breakMinutes, minutes: x.minutes, status: x.status, source: x.source,
              note: x.note, objection: x.objection, decisionNote: x.decisionNote, paid: x.runId !== null,
            })),
          };
        }),
      };
    }).sort((a, b) => a.name.localeCompare(b.name)),
  };
});

export interface WorkOfApp {
  count: number;
  /** Like "requests answered". */
  what: string;
  first: string | null;
  last: string | null;
}
/** Saves what somebody did on a day in one app. */
export async function saveWork(tenantId: string, employeeId: string, date: string, app: string, change: (old: WorkOfApp | undefined) => WorkOfApp): Promise<void> {
  const ref = db.doc(at(tenantId, `workDone/${employeeId}_${date}`));
  await db.runTransaction(async (tx) => {
    const old = (await tx.get(ref)).data();
    tx.set(ref, { employeeId, date, week: weekOf(date), apps: { ...(old?.apps ?? {}), [app]: change(old?.apps?.[app]) } });
  });
}
