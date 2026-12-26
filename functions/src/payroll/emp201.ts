// The monthly declaration to SARS (EMP201). Pure: no database, no clock. eFundaHR works out the figures; somebody types
// them on eFiling and pays SARS.
import { sum } from './money';

/** What a pay run adds to the month. UIF is both sides together. */
export interface Emp201Run {
  runId: string;
  number: string;
  payeCents: number;
  sdlCents: number;
  uifCents: number;
}
/** Employment Tax Incentive. The business works it out itself, see developer-site/overview/emp201.md. */
export interface Eti {
  broughtForwardCents: number;
  calculatedCents: number;
  usedCents: number;
  carryForwardCents: number;
}
export const NO_ETI: Eti = { broughtForwardCents: 0, calculatedCents: 0, usedCents: 0, carryForwardCents: 0 };

/** `YYYY-MM`, as text, some months later or earlier. */
export function monthPlus(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}
export const isMonth = (s: string): boolean => /^20\d{2}-(0[1-9]|1[0-2])$/.test(s);
/** SARS starts again with nothing brought forward in March and September. */
export const etiStartsAgain = (month: string): boolean => month.endsWith('-03') || month.endsWith('-09');

/** Easter Sunday (Gregorian, the method of Meeus). The only public holidays that can fall on 1 to 7 of a month a payment is due in. */
export function easter(y: number): number {
  const [a, b, c] = [y % 19, Math.floor(y / 100), y % 100];
  const g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - Math.floor(b / 4) - g + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 19 * l) / 433);
  const month = Math.floor((h + l - 7 * m + 90) / 25);
  return Date.UTC(y, month - 1, (h + l - 7 * m + 33 * month + 19) % 32);
}
const DAY = 86_400_000;

/**
 * The 7th of the next month, or the last business day before it. Holidays that the president declares for one year,
 * such as an election day, are not known here.
 */
export function dueDate(month: string): string {
  let d = Date.parse(`${monthPlus(month, 1)}-07T00:00:00Z`);
  const sunday = easter(new Date(d).getUTCFullYear());
  const closed = (t: number) => [0, 6].includes(new Date(t).getUTCDay()) || t === sunday - 2 * DAY || t === sunday + DAY;
  while (closed(d)) d -= DAY;
  return new Date(d).toISOString().slice(0, 10);
}

export interface Emp201Figures {
  payeCents: number;
  sdlCents: number;
  uifCents: number;
  /** PAYE + SDL + UIF, before the incentive. */
  liabilityCents: number;
  eti: Eti;
  payablePayeCents: number;
  /** What must be paid to SARS. Penalties and interest of SARS are not in it. */
  payableCents: number;
}
export function figuresOf(runs: Emp201Run[], eti: Eti = NO_ETI): Emp201Figures {
  const [payeCents, sdlCents, uifCents] = (['payeCents', 'sdlCents', 'uifCents'] as const).map((k) => sum(runs.map((r) => r[k])));
  const liabilityCents = payeCents + sdlCents + uifCents;
  return { payeCents, sdlCents, uifCents, liabilityCents, eti, payablePayeCents: payeCents - eti.usedCents, payableCents: liabilityCents - eti.usedCents };
}

/** The incentive of the month, or what is wrong. Without `used`, as much as possible is used. */
export function etiFrom(payeCents: number, broughtForwardCents: number, calculatedCents: number, used: number | null): Eti | string {
  const available = broughtForwardCents + calculatedCents;
  const usedCents = used ?? Math.min(available, payeCents);
  if (usedCents > payeCents) return 'The incentive used cannot be more than the PAYE of the month.';
  if (usedCents > available) return 'The incentive used cannot be more than what was brought forward and calculated.';
  return { broughtForwardCents, calculatedCents, usedCents, carryForwardCents: available - usedCents };
}
