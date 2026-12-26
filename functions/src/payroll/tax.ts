// Income tax (PAYE), the way the SARS employer guide does it: turn the pay into a yearly amount, work out the tax of a
// whole year, and take the part that belongs to the period.
import { mulDiv, percentOf } from './money';
import type { TaxTable } from './taxTables';

/** Tax amounts are kept in 1/10 000 of a cent until the end, so that they are rounded only once. */
const SCALE = 10_000n;

export type AgeGroup = 'under65' | '65to74' | '75plus';

/** The age on the LAST day of the tax year counts from the first day: turning 65 in January helps from March. */
export function ageGroup(birthDate: string, t: TaxTable): AgeGroup {
  const had = (age: number) => `${Number(birthDate.slice(0, 4)) + age}${birthDate.slice(4)}` <= t.to;
  return had(75) ? '75plus' : had(65) ? '65to74' : 'under65';
}

/** Tax of a whole year after rebates, in 1/10 000 cent. */
function yearTax(yearlyCents: number, age: AgeGroup, t: TaxTable): bigint {
  const b = t.brackets.findLast((x) => yearlyCents > x.above) ?? t.brackets[0];
  const rebates = t.rebates.primary + (age === 'under65' ? 0 : t.rebates.age65) + (age === '75plus' ? t.rebates.age75 : 0);
  const tax = BigInt(b.base - rebates) * SCALE + BigInt(yearlyCents - b.above) * BigInt(b.bps);
  return tax > 0n ? tax : 0n;
}

/** Which part of a year the pay is for: 1 of 12 months, or 15 of 30 days of 1 of 12 months = 15 of 360. */
export interface PartOfYear {
  part: number;
  whole: number;
}

/**
 * Tax on pay for a part of the year, plus tax on amounts that are paid once (bonus, leave paid out). Those are not
 * multiplied by 12: they are added on top of the yearly amount and the extra tax is taken at once.
 */
export function taxOn(regularCents: number, onceCents: number, y: PartOfYear, age: AgeGroup, t: TaxTable) {
  const yearlyCents = mulDiv(regularCents, y.whole, y.part);
  const regular = yearTax(yearlyCents, age, t);
  const once = yearTax(yearlyCents + onceCents, age, t) - regular;
  return {
    yearlyCents,
    regularTax: mulDiv(regular, y.part, SCALE * BigInt(y.whole)),
    onceTax: mulDiv(once, 1, SCALE),
  };
}

export interface MedicalCover {
  /** Everybody on the scheme, the employee included. */
  people: number;
  /** What the employee and the employer pay together this period. */
  contributionCents: number;
}

/** Medical scheme credit for a period. From 65, a third of what is paid above three times the credit is added. */
export function medicalCredit(m: MedicalCover, periodsPerYear: number, age: AgeGroup, t: TaxTable): number {
  if (m.people < 1 || m.contributionCents === 0) return 0;
  const c = t.medicalMonthly;
  const month = c.member + (m.people > 1 ? c.firstDependant : 0) + Math.max(0, m.people - 2) * c.otherDependant;
  const credit = mulDiv(month, 12, periodsPerYear);
  const extra = age === 'under65' ? 0 : percentOf(Math.max(0, m.contributionCents - 3 * credit), 3330);
  return credit + extra;
}

/** A tax year in small equal parts, so that months, fortnights, weeks and broken periods can be added without rounding. */
export const YEAR_UNITS = 74_412_000;
export const unitsOf = (y: PartOfYear): number => mulDiv(YEAR_UNITS, y.part, y.whole);

export interface YearSoFar {
  birthDate: string;
  /** Ordinary pay after retirement contributions, for every period of this tax year here. */
  regularCents: number;
  /** Bonuses and other once-off amounts. */
  onceCents: number;
  /** For example 7 of 12 months, or 12 of 12. */
  worked: PartOfYear;
  medicalCreditCents: number;
  payeDeductedCents: number;
}

/**
 * The last pay of the tax year, or of someone who leaves: the right tax for the time worked, and the difference with
 * what was deducted. Plus = still to deduct. Minus = too much was deducted: the last pay can go down to no tax at all,
 * but SARS does not let an employer pay tax back. Needed because overtime in one month is taxed as if it came every
 * month.
 */
export function settleYear(y: YearSoFar, t: TaxTable): { taxCents: number; differenceCents: number } {
  const x = taxOn(y.regularCents, y.onceCents, y.worked, ageGroup(y.birthDate, t), t);
  const taxCents = Math.max(0, x.regularTax + x.onceTax - y.medicalCreditCents);
  return { taxCents, differenceCents: taxCents - y.payeDeductedCents };
}
