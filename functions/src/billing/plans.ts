// What we charge. Pure rules, no database. The prices themselves are set by eFundaHR staff in the app, never in the code.
import { MODULE_NAMES, MODULES, type Module } from '../lib/modules';

export const TRIAL_DAYS = 30;
/** Days to pay an invoice, and after that the days before the business becomes read-only. */
export const DUE_DAYS = 14;
export const GRACE_DAYS = 14;
/** New prices for existing customers start at least this many days later. */
export const NOTICE_DAYS = 30;
export const VAT_PERCENT = 15;

export interface Prices {
  /** For the business itself, whatever it uses. Missing in prices from before this existed. */
  companyCents?: number;
  /** Cents a month, VAT included when we are registered for VAT. */
  modules: Partial<Record<Module, number>>;
  /** For every active person, when "People and pay" is on. */
  perPersonCents: number;
}
export interface PriceDoc {
  current: Prices;
  next: (Prices & { from: string }) | null;
  signup: boolean;
  termsUrl: string | null;
  vat: boolean;
}
export const pricesOn = (p: Pick<PriceDoc, 'current' | 'next'>, date: string): Prices => (p.next && p.next.from <= date ? p.next : p.current);

export interface InvoiceLine {
  label: string;
  cents: number;
}
export function linesFor(p: Prices, modules: Module[], people: number): InvoiceLine[] {
  const out: InvoiceLine[] = p.companyCents ? [{ label: 'eFundaHR, 1 month', cents: p.companyCents }] : [];
  out.push(...MODULES.filter((m) => modules.includes(m) && (p.modules[m] ?? 0) > 0).map((m) => ({ label: `${MODULE_NAMES[m]}, 1 month`, cents: p.modules[m]! })));
  if (modules.includes('hr') && people > 0 && p.perPersonCents > 0) out.push({ label: `${people} active ${people === 1 ? 'person' : 'people'}, 1 month`, cents: people * p.perPersonCents });
  return out;
}
export const totalOf = (lines: InvoiceLine[]): number => lines.reduce((n, l) => n + l.cents, 0);
/** The VAT inside an amount that includes it. */
export const vatIn = (cents: number): number => Math.round((cents * VAT_PERCENT) / (100 + VAT_PERCENT));

/** The same day of the next month, or its last day. The day of the start is kept: 31 January, 28 February, 31 March. */
export function nextMonth(date: string, day: number): string {
  const [y, m] = date.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(day, last))).toISOString().slice(0, 10);
}
