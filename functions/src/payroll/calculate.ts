// One person, one pay period: from earnings to net pay. Pure: no database, no clock, so every result can be repeated.
// Like the other rules, a returned text means "this is what is wrong".
import { isMoney, mulDiv, percentOf, sum } from './money';
import { ageGroup, medicalCredit, settleYear, taxOn, unitsOf, YEAR_UNITS } from './tax';
import { taxTableFor } from './taxTables';

interface EarningDef {
  label: string;
  /** Part of the amount that is taxed, in basis points. */
  taxBps: number;
  /** Paid once, not every period. */
  once?: boolean;
  /** The UIF Contributions Act leaves commission out. */
  noUif?: boolean;
  /** Has value but is not paid in money. */
  notCash?: boolean;
  /** Money back for costs of the business: not pay at all. */
  notPay?: boolean;
}

export const EARNINGS = {
  basic: { label: 'Basic pay', taxBps: 10_000 },
  overtime: { label: 'Overtime', taxBps: 10_000 },
  sunday: { label: 'Sunday work', taxBps: 10_000 },
  publicHoliday: { label: 'Public holiday work', taxBps: 10_000 },
  allowance: { label: 'Allowance', taxBps: 10_000 },
  commission: { label: 'Commission', taxBps: 10_000, noUif: true },
  bonus: { label: 'Bonus', taxBps: 10_000, once: true },
  leavePaidOut: { label: 'Leave paid out', taxBps: 10_000, once: true },
  travel: { label: 'Travel allowance', taxBps: 8_000 },
  travelMostlyWork: { label: 'Travel allowance (80% or more for work)', taxBps: 2_000 },
  benefit: { label: 'Benefit', taxBps: 10_000, notCash: true },
  costsPaidBack: { label: 'Costs paid back', taxBps: 0, notPay: true },
} as const satisfies Record<string, EarningDef>;
export type EarningKind = keyof typeof EARNINGS;

export const PERIODS_PER_YEAR = { monthly: [12], fortnightly: [26, 27], weekly: [52, 53] } as const;
export type PayFrequency = keyof typeof PERIODS_PER_YEAR;

export interface PayInput {
  frequency: PayFrequency;
  /** 53 or 27, in a tax year with an extra pay day. Otherwise leave it out. */
  periodsPerYear?: number;
  /** Decide the tax year: money is taxed when it is earned or paid, whichever comes first. */
  periodEnd: string;
  payDate: string;
  /** Someone who started or left inside the period: calendar days worked of all calendar days. */
  brokenPeriod?: { days: number; ofDays: number };
  birthDate: string;
  /**
   * tables: normal. nonStandard: 25%, for less than 22 hours a week without a declaration.
   * directive: the percentage SARS gave for this person.
   */
  tax: { method: 'tables' | 'nonStandard' } | { method: 'directive'; bps: number };
  /** Works less than 24 hours a month for this employer. */
  uifExempt?: boolean;
  /** Does this business owe the skills levy? */
  sdlLiable: boolean;
  earnings: { kind: EarningKind; cents: number; label?: string }[];
  retirement?: { employeeCents: number; employerCents: number };
  medical?: { people: number; employeeCents: number; employerCents: number };
  /** Only in the last pay of the tax year or of someone who leaves: what came before, so that the tax can be settled. */
  yearSoFar?: { units: number; regularCents: number; onceCents: number; medicalCreditCents: number; payeCents: number };
  /** After tax: a loan, a uniform. Needs the written consent of the employee. */
  deductions?: { label: string; cents: number }[];
}

export interface Line {
  label: string;
  cents: number;
}

export interface PayResult {
  taxTable: string;
  taxMethod: PayInput['tax']['method'];
  earnings: (Line & { kind: EarningKind })[];
  /** Pay in money, before anything is taken off. Costs paid back are not in it. */
  grossCents: number;
  /** Everything taken off, PAYE and UIF included. */
  deductions: Line[];
  deductionsCents: number;
  costsPaidBackCents: number;
  /** Into the employee's bank account. */
  netCents: number;
  payeCents: number;
  uif: { employeeCents: number; employerCents: number };
  sdlCents: number;
  /** What the business pays on top, for the payslip. */
  employerPays: Line[];
  /** Set when this pay settled the tax of the year. `tooMuchCents` can only come back from SARS. */
  settlement: { yearTaxCents: number; beforeCents: number; tooMuchCents: number } | null;
  /** Gross, costs paid back, benefits and everything the employer adds. */
  costToCompanyCents: number;
  /** How the tax was found, to explain a payslip and to settle the year. */
  working: {
    taxableCents: number;
    retirementDeductibleCents: number;
    regularBalanceCents: number;
    onceBalanceCents: number;
    yearlyCents: number;
    medicalCreditCents: number;
    uifBaseCents: number;
    sdlBaseCents: number;
    /** The part of the tax year this pay is for, see YEAR_UNITS. */
    units: number;
  };
}

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** What is wrong with the input, or null. */
function inputProblem(p: PayInput): string | null {
  if (!Object.hasOwn(PERIODS_PER_YEAR, p.frequency)) return 'Choose monthly, fortnightly or weekly pay.';
  if (p.periodsPerYear !== undefined && !(PERIODS_PER_YEAR[p.frequency] as readonly number[]).includes(p.periodsPerYear)) return `A year cannot have ${p.periodsPerYear} ${p.frequency} pay periods.`;
  if (![p.periodEnd, p.payDate].every(isDate)) return 'The end of the period or the pay date is not a date.';
  if (!isDate(p.birthDate) || p.birthDate >= p.payDate) return 'The date of birth is missing or wrong. It decides the tax rebate.';
  const b = p.brokenPeriod;
  if (b && !(Number.isInteger(b.days) && Number.isInteger(b.ofDays) && b.days > 0 && b.days <= b.ofDays && b.ofDays <= 31)) return 'The days worked must fit in the pay period.';
  if (p.tax.method === 'directive' && !(Number.isInteger(p.tax.bps) && p.tax.bps >= 0 && p.tax.bps <= 10_000)) return 'The percentage of the tax directive must be 0 to 100.';
  if (p.earnings.some((e) => !Object.hasOwn(EARNINGS, e.kind))) return 'Unknown kind of earning.';
  if (p.medical && !(Number.isInteger(p.medical.people) && p.medical.people >= 1 && p.medical.people <= 30)) return 'Say how many people are on the medical scheme.';
  const amounts = [
    ...p.earnings.map((e) => e.cents), ...(p.deductions ?? []).map((d) => d.cents),
    p.retirement?.employeeCents ?? 0, p.retirement?.employerCents ?? 0, p.medical?.employeeCents ?? 0, p.medical?.employerCents ?? 0,
  ];
  return amounts.every(isMoney) ? null : 'Every amount must be whole cents and not negative.';
}

export function calculatePay(p: PayInput): PayResult | string {
  const problem = inputProblem(p);
  if (problem) return problem;
  const taxDate = p.payDate < p.periodEnd ? p.payDate : p.periodEnd;
  const t = taxTableFor(taxDate);
  if (!t) return `There are no tax rates for ${taxDate} in the system yet.`;

  const retirement = p.retirement ?? { employeeCents: 0, employerCents: 0 };
  const medical = p.medical ?? { people: 0, employeeCents: 0, employerCents: 0 };
  const periods = p.periodsPerYear ?? PERIODS_PER_YEAR[p.frequency][0];
  const days = p.brokenPeriod ?? { days: 1, ofDays: 1 };
  const age = ageGroup(p.birthDate, t);

  const earnings = p.earnings.map((e) => ({ kind: e.kind, label: e.label || EARNINGS[e.kind].label, cents: e.cents }));
  const total = (value: (d: EarningDef, cents: number) => number) => sum(earnings.map((e) => value(EARNINGS[e.kind], e.cents)));
  const taxed = (d: EarningDef, c: number) => percentOf(c, d.taxBps);

  // What the employer pays into a fund or scheme is a taxed benefit.
  const employerBenefits = retirement.employerCents + medical.employerCents;
  const onceTaxable = total((d, c) => (d.once ? taxed(d, c) : 0));
  const taxableCents = total(taxed) + employerBenefits;

  // Retirement contributions come off before tax, up to a limit. What the employer paid in counts too.
  const retirementDeductibleCents = Math.min(
    retirement.employeeCents + retirement.employerCents, percentOf(taxableCents, t.retirement.bps), mulDiv(t.retirement.yearlyLimit, 1, periods),
  );
  const fromRegular = Math.min(retirementDeductibleCents, taxableCents - onceTaxable);
  const regularBalanceCents = taxableCents - onceTaxable - fromRegular;
  const onceBalanceCents = onceTaxable - (retirementDeductibleCents - fromRegular);
  const balance = regularBalanceCents + onceBalanceCents;

  const partOfYear = { part: days.days, whole: periods * days.ofDays };
  const units = unitsOf(partOfYear);
  const byTable = taxOn(regularBalanceCents, onceBalanceCents, partOfYear, age, t);
  const medicalCreditCents = p.tax.method === 'tables'
    ? medicalCredit({ people: medical.people, contributionCents: medical.employeeCents + medical.employerCents }, periods, age, t)
    : 0;
  const y = p.tax.method === 'tables' ? p.yearSoFar : undefined;
  // A year can have 53 pay weeks, but not more than a year of tax.
  const settled = y && settleYear({
    birthDate: p.birthDate, payeDeductedCents: y.payeCents,
    regularCents: y.regularCents + regularBalanceCents, onceCents: y.onceCents + onceBalanceCents,
    medicalCreditCents: y.medicalCreditCents + medicalCreditCents, worked: { part: Math.min(YEAR_UNITS, y.units + units), whole: YEAR_UNITS },
  }, t);
  // A directive percentage is on the pay before deductions, the 25% is on the balance (SARS employer guide).
  const payeCents = settled ? Math.max(0, settled.differenceCents)
    : p.tax.method === 'tables' ? Math.max(0, byTable.regularTax + byTable.onceTax - medicalCreditCents)
      : p.tax.method === 'directive' ? percentOf(taxableCents, p.tax.bps)
        : percentOf(balance, t.nonStandardBps);

  const uifBaseCents = p.uifExempt ? 0
    : Math.min(total((d, c) => (d.noUif ? 0 : taxed(d, c))) + employerBenefits, mulDiv(t.uif.monthlyCeiling, 12, periods));
  const uifCents = percentOf(uifBaseCents, t.uif.bps);
  const sdlBaseCents = p.sdlLiable ? balance : 0;
  const sdlCents = percentOf(sdlBaseCents, t.sdl.bps);

  const grossCents = total((d, c) => (d.notCash || d.notPay ? 0 : c));
  const costsPaidBackCents = total((d, c) => (d.notPay ? c : 0));
  const benefitsCents = total((d, c) => (d.notCash ? c : 0));
  const deductions: Line[] = [
    { label: 'PAYE', cents: payeCents },
    { label: 'UIF', cents: uifCents },
    { label: 'Retirement fund', cents: retirement.employeeCents },
    { label: 'Medical scheme', cents: medical.employeeCents },
    ...(p.deductions ?? []).map((d) => ({ label: d.label, cents: d.cents })),
  ].filter((d, i) => i < 2 || d.cents > 0);
  const deductionsCents = sum(deductions.map((d) => d.cents));
  if (deductionsCents > grossCents) return 'The deductions are more than the pay.';

  return {
    taxTable: t.version, taxMethod: p.tax.method,
    earnings, grossCents, deductions, deductionsCents, costsPaidBackCents,
    netCents: grossCents - deductionsCents + costsPaidBackCents,
    payeCents,
    uif: { employeeCents: uifCents, employerCents: uifCents },
    sdlCents,
    employerPays: [
      { label: 'UIF', cents: uifCents },
      { label: 'Skills levy (SDL)', cents: sdlCents },
      { label: 'Retirement fund', cents: retirement.employerCents },
      { label: 'Medical scheme', cents: medical.employerCents },
    ].filter((x) => x.cents > 0),
    settlement: y && settled ? { yearTaxCents: settled.taxCents, beforeCents: y.payeCents, tooMuchCents: Math.max(0, -settled.differenceCents) } : null,
    costToCompanyCents: grossCents + costsPaidBackCents + benefitsCents + employerBenefits + uifCents + sdlCents,
    working: {
      taxableCents, retirementDeductibleCents, regularBalanceCents, onceBalanceCents,
      yearlyCents: byTable.yearlyCents, medicalCreditCents, uifBaseCents, sdlBaseCents, units,
    },
  };
}
