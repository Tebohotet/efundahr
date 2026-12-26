// The totals of one person in one tax year: on the payslip, and needed to settle the tax. Pure.
import { PERIODS_PER_YEAR, type PayResult } from './calculate';
import type { Period, Person } from './line';
import { unitsOf, YEAR_UNITS } from './tax';
import type { TaxTable } from './taxTables';

const DAY = 86_400_000;
/** Calendar days from a to b, both included. */
export const daysIn = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / DAY) + 1;
const plusDays = (d: string, n: number): string => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);

/** Money is taxed when it is earned or paid, whichever comes first. */
export const taxDateOf = (p: Period): string => (p.payDate < p.periodEnd ? p.payDate : p.periodEnd);

/** Does the next pay of the same kind fall in another tax year? Tax years end in February. */
export const isLastPay = (p: Period, t: TaxTable): boolean =>
  p.frequency === 'monthly' ? taxDateOf(p).slice(0, 7) === t.to.slice(0, 7) : plusDays(taxDateOf(p), p.frequency === 'weekly' ? 7 : 14) > t.to;

export const unitsBetween = (p: Period, broken: { days: number; ofDays: number } | null): number =>
  unitsOf({ part: broken?.days ?? 1, whole: PERIODS_PER_YEAR[p.frequency][0] * (broken?.ofDays ?? 1) });

/** About how many days that someone worked here in this tax year have no pay in the system. A few days are ignored. */
export function gapDays(e: Pick<Person, 'startDate' | 'endDate'>, p: Period, t: TaxTable, units: number): number {
  const from = e.startDate && e.startDate > t.from ? e.startDate : t.from;
  const to = [p.periodEnd, t.to, e.endDate ?? t.to].sort()[0];
  const gap = daysIn(from, to) - Math.round((units * 365) / YEAR_UNITS);
  return gap > 5 ? gap : 0;
}

/** The two balances together are the taxable pay, after retirement contributions. */
const KEYS = [
  'units', 'grossCents', 'regularBalanceCents', 'onceBalanceCents', 'medicalCreditCents', 'payeCents', 'uifCents', 'sdlCents', 'netCents',
] as const;
export type YearSums = Record<(typeof KEYS)[number], number>;
export const NOTHING = Object.fromEntries(KEYS.map((k) => [k, 0])) as YearSums;
export const addSums = (a: YearSums, b: YearSums): YearSums => Object.fromEntries(KEYS.map((k) => [k, a[k] + b[k]])) as YearSums;

export const sumsOf = (r: PayResult): YearSums => ({
  units: r.working.units, grossCents: r.grossCents,
  regularBalanceCents: r.working.regularBalanceCents, onceBalanceCents: r.working.onceBalanceCents,
  medicalCreditCents: r.working.medicalCreditCents, payeCents: r.payeCents, uifCents: r.uif.employeeCents, sdlCents: r.sdlCents, netCents: r.netCents,
});

/** `yearTotals/{taxYear}_{employeeId}`. Only approved pay runs are in `runs`. */
export interface YearDoc {
  taxYear: string;
  employeeId: string;
  name: string;
  employeeNumber: string;
  runs: YearSums;
  /** Pay from before eFundaHR in the same tax year. */
  opening: YearSums | null;
  /** runs + opening */
  total: YearSums;
  /** Part of the year was taxed with a fixed percentage, so the tables cannot settle it. */
  otherTax: boolean;
  /** Number of the pay run that settled the tax. */
  settledIn: string | null;
}
export const yearId = (taxYear: string, employeeId: string): string => `${taxYear}_${employeeId}`;
export const withTotal = (d: Omit<YearDoc, 'total'>): YearDoc => ({ ...d, total: addSums(d.runs, d.opening ?? NOTHING) });
