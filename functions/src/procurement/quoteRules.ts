// Quick quotes. Pure rules, no database.
import { optPhone } from '../lib/validate';

/** Until an administrator sets another one: R30 000, with VAT. */
export const QUOTE_LIMIT = 30_000_00;
export const MAX_SUPPLIERS = 10;
/** With fewer prices the choice needs a reason. */
export const ENOUGH_PRICES = 3;

/** "Coast Plumbers, 082 123 4567" on each line. The phone number can be left out. */
export function linesToSuppliers(v: unknown): { name: string; phone: string | null }[] | string {
  const out: { name: string; phone: string | null }[] = [];
  for (const line of String(v ?? '').split('\n').map((x) => x.trim()).filter(Boolean)) {
    const m = /^(.*?)[\s,;:-]*(\+?\d[\d\s()-]{7,})?$/.exec(line)!;
    const name = m[1].trim();
    if (name.length < 2 || name.length > 100) return `"${line.slice(0, 40)}" looks like: Coast Plumbers, 082 123 4567.`;
    try {
      out.push({ name, phone: optPhone(m[2]?.trim()) });
    } catch {
      return `The phone number of ${name} does not look right.`;
    }
  }
  return out;
}

/** What somebody who looks later will ask about. Empty: no reason needed. [together]: this supplier in 30 days. */
export function whyNeeded(priceCents: number, answers: { priceCents: number | null }[], together: number, limit: number, ownTyping: boolean): string[] {
  const prices = answers.flatMap((a) => (a.priceCents === null ? [] : [a.priceCents]));
  return [
    ...(priceCents > Math.min(...prices) ? ['It is not the lowest price.'] : []),
    ...(prices.length < ENOUGH_PRICES ? [`There ${prices.length === 1 ? 'is only 1 price' : `are only ${prices.length} prices`}.`] : []),
    ...(together > limit ? [`This supplier was chosen for R${(together / 100).toFixed(0)} in 30 days, more than the limit of one quick quote.`] : []),
    ...(ownTyping ? ['You typed this price yourself.'] : []),
  ];
}
