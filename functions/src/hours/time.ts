// Working time. Pure: no database, no clock. Moments are milliseconds; days and times are South African, which has no
// summer time.
import { easter } from '../payroll/emp201';
import type { HourKind } from '../payroll/wages';

const MIN = 60_000;
const DAY = 86_400_000;
const SA = 2 * 60 * MIN;

export const saDate = (ms: number): string => new Date(ms + SA).toISOString().slice(0, 10);
export const saTime = (ms: number): string => new Date(ms + SA).toISOString().slice(11, 16);
/** 08:30 on a day, as a moment. */
export const momentOf = (date: string, time: string): number => Date.parse(`${date}T${time}:00Z`) - SA;
export const addDays = (date: string, n: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const weekday = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay();
/** The Monday of the week. */
export const weekOf = (date: string): string => addDays(date, -((weekday(date) + 6) % 7));

/** The day a shift belongs to. Over midnight that is the day with most of it (BCEA sections 16 and 18), else the first. */
export function dayOf(from: number, to: number): string {
  const [first, last] = [saDate(from), saDate(to)];
  if (first === last) return first;
  const midnight = momentOf(last, '00:00');
  return to - midnight > midnight - from ? last : first;
}

/** Public holidays of the law. A day that the president declares for one year, such as an election day, is not known here. */
export function isHoliday(date: string): boolean {
  const y = Number(date.slice(0, 4));
  const fixed = ['01-01', '03-21', '04-27', '05-01', '06-16', '08-09', '09-24', '12-16', '12-25', '12-26'];
  if (fixed.includes(date.slice(5))) return true;
  if (weekday(date) === 1 && fixed.includes(addDays(date, -1).slice(5))) return true; // the Monday after a holiday on Sunday
  const sunday = new Date(easter(y)).toISOString().slice(0, 10);
  return date === addDays(sunday, -2) || date === addDays(sunday, 1);
}

export interface Clocked {
  from: number;
  to: number | null;
  breakMinutes: number;
}
export const minutesOf = (c: Clocked): number => (c.to === null ? 0 : Math.max(0, Math.round((c.to - c.from) / MIN) - c.breakMinutes));

/** Ordinary time is at most 9 hours a day (BCEA section 9). */
const DAY_LIMIT = 9 * 60;
export interface WorkedTime {
  id: string;
  date: string;
  minutes: number;
}

/**
 * Which part of each time is ordinary, overtime, Sunday or public holiday. Overtime is what is above 9 hours on a day, or
 * above the ordinary hours of the week. Give all approved time of the weeks, also what was paid before.
 */
export function splitTime(times: WorkedTime[], hoursPerWeek: number, worksSundays: boolean): Map<string, Partial<Record<HourKind, number>>> {
  const out = new Map<string, Partial<Record<HourKind, number>>>();
  const [dayUsed, weekUsed] = [new Map<string, number>(), new Map<string, number>()];
  for (const t of [...times].sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : a.date < b.date ? -1 : 1))) {
    if (isHoliday(t.date)) {
      out.set(t.id, { publicHoliday: t.minutes });
    } else if (weekday(t.date) === 0) {
      out.set(t.id, { [worksSundays ? 'sundayOrdinary' : 'sunday']: t.minutes });
    } else {
      const [d, w] = [dayUsed.get(t.date) ?? 0, weekUsed.get(weekOf(t.date)) ?? 0];
      const ordinary = Math.max(0, Math.min(t.minutes, DAY_LIMIT - d, Math.round(hoursPerWeek * 60) - w));
      dayUsed.set(t.date, d + ordinary);
      weekUsed.set(weekOf(t.date), w + ordinary);
      out.set(t.id, { ...(ordinary ? { ordinary } : {}), ...(t.minutes > ordinary ? { overtime: t.minutes - ordinary } : {}) });
    }
  }
  return out;
}

/** Minutes as hours with 2 decimals, rounded up: a rounded cent belongs to the worker. */
export const asHours = (minutes: number): number => Math.max(0, Math.ceil((minutes * 100) / 60 - 1e-9)) / 100;

export interface DayFacts {
  date: string;
  shift: { start: string; end: string } | null;
  times: (Clocked & { source: 'clock' | 'typed' })[];
  /** What was really done, from the helpdesk or another app. Times are HH:MM. */
  done: { count: number; first: string | null; last: string | null } | null;
  /** The work of this person can be counted, so nothing done means something. */
  proof: boolean;
}

/** What a supervisor should ask about. Never a reason by itself to pay less. */
export function questionsAbout(d: DayFacts, now: number): string[] {
  const q: string[] = [];
  const first = d.times.length ? Math.min(...d.times.map((t) => t.from)) : null;
  const running = d.times.some((t) => t.to === null);
  const last = running ? now : Math.max(...d.times.map((t) => t.to ?? 0), 0);
  const minutes = d.times.reduce((s, t) => s + minutesOf(t), 0);
  const count = d.done?.count ?? 0;
  if (d.shift && first === null && d.date < saDate(now)) q.push('Planned, but not clocked.');
  if (count > 0 && first === null) q.push('Worked, but not clocked.');
  if (count > 0 && first !== null) {
    const outside = (t: string | null) => t !== null && (momentOf(d.date, t) < first - 30 * MIN || momentOf(d.date, t) > last + 30 * MIN);
    if (outside(d.done!.first) || outside(d.done!.last)) q.push('Worked outside the clocked time.');
  }
  if (d.proof && count === 0 && minutes >= 60) q.push('Clocked, but no work was recorded. It may have been a quiet day.');
  if (running && now - first! > 14 * 60 * MIN) q.push('Forgot to clock out?');
  if (minutes > 12 * 60) q.push('More than 12 hours on one day.');
  if (d.times.some((t) => t.source === 'typed')) q.push('Typed, not clocked.');
  return q;
}
