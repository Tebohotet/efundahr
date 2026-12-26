// Contracts and finished work. Pure rules, no database.
import { addDays } from '../hours/time';

/** What one price is for. */
export const UNITS = { month: 'month', trip: 'trip', job: 'job' } as const;
export type Unit = keyof typeof UNITS;

/** A number like 1, 0.5 or 22. For a job it is the part that is done, in percent. */
export function quantityFrom(v: unknown, unit: Unit): number | string {
  const s = String(v ?? '').trim().replace(',', '.');
  const n = /^\d{1,5}(\.\d{1,2})?$/.test(s) ? Number(s) : 0;
  if (n <= 0) return unit === 'job' ? 'Fill in how much of the job is done, from 1 to 100.' : 'The number looks like 1 or 22.';
  if (unit === 'job' && n > 100) return 'A job is done for 100 at most.';
  if (unit === 'trip' && !Number.isInteger(n)) return 'Trips are whole numbers.';
  return n;
}
export const amountOf = (unit: Unit, priceCents: number, quantity: number): number => Math.round((priceCents * quantity) / (unit === 'job' ? 100 : 1));

export interface Done { from: string; to: string; quantity: number; amountCents: number }
/** Why this work cannot be written down, or null. [others] are the same contract, without what was not accepted. */
export function workProblem(c: { unit: Unit; startsOn: string; endsOn: string; limitCents: number | null }, now: Done, others: Done[]): string | null {
  if (now.to < now.from) return 'The last day is before the first day.';
  if (now.from < c.startsOn || now.to > c.endsOn) return `The contract is from ${c.startsOn} to ${c.endsOn}.`;
  if (c.unit === 'month' && others.some((o) => o.from <= now.to && now.from <= o.to)) return 'Work for some of these days was sent already.';
  if (c.unit === 'job' && others.reduce((n, o) => n + o.quantity, now.quantity) > 100) return 'Together that is more than the whole job.';
  if (c.limitCents !== null && others.reduce((n, o) => n + o.amountCents, now.amountCents) > c.limitCents) return 'Together that is more than the contract may cost.';
  return null;
}

/** When to warn that a contract ends: 30 days before, or 7 days for a short one. */
export function remindOn(startsOn: string, endsOn: string): string {
  return addDays(endsOn, addDays(startsOn, 60) > endsOn ? -7 : -30);
}
/** Who won a tender has the id b_{uid}. Everybody else has no login. */
export const supplierUid = (payeeId: string): string | null => (payeeId.startsWith('b_') ? payeeId.slice(2) : null);
