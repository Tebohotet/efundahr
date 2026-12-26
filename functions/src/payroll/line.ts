// One person in a pay run: pay details + what is different this period = the figures for the payslip. Pure.
import { birthDateFromSaId } from '../rules/identity';
import { calculatePay, type PayFrequency, type PayInput, type PayResult } from './calculate';
import { mulDiv, sum } from './money';
import { HOUR_LABELS, hourRate, type PayDetails, type PeriodInput } from './payDetails';
import { taxTableFor, type TaxTable } from './taxTables';
import { hoursPay, type HourKind } from './wages';
import { daysIn, gapDays, isLastPay, taxDateOf, unitsBetween, type YearDoc } from './year';

export interface Period {
  frequency: PayFrequency;
  periodStart: string;
  periodEnd: string;
  payDate: string;
}

export const overlaps = (a: Period, b: Period): boolean => a.periodStart <= b.periodEnd && b.periodStart <= a.periodEnd;

/** What is wrong with the dates of a pay run, or null. */
export function periodProblem(p: Period): string | null {
  const days = daysIn(p.periodStart, p.periodEnd);
  const [min, max, words] = p.frequency === 'monthly' ? [28, 31, 'a month'] : p.frequency === 'fortnightly' ? [14, 14, '14 days'] : [7, 7, '7 days'];
  if (days < min || days > max) return `The pay period must be ${words}. From ${p.periodStart} to ${p.periodEnd} is ${days} days.`;
  if (p.payDate < p.periodStart) return 'The pay date is before the pay period.';
  if (daysIn(p.periodEnd, p.payDate) > 32) return 'The pay date is more than a month after the pay period.';
  const taxDate = taxDateOf(p);
  return taxTableFor(taxDate) ? null : `There are no tax rates for ${taxDate} in the system yet.`;
}

export interface Person {
  firstName: string;
  lastName: string;
  employeeNumber: string;
  occupation?: string | null;
  workerType: string;
  status: string;
  startDate?: string | null;
  endDate?: string | null;
  hasTaxNumber?: boolean;
  bank?: { status?: string };
}
export interface PrivateFacts {
  idType?: string;
  idNumber?: string;
  birthDate?: string | null;
}

/** Whether someone belongs in a pay run. A text says why someone who might expect pay is left out. */
export function belongs(e: Person, pay: PayDetails | undefined, p: Period): 'yes' | 'no' | { missing: string } {
  if (e.workerType !== 'employee' || e.status === 'archived' || e.status === 'draft') return 'no';
  if (e.startDate && e.startDate > p.periodEnd) return 'no';
  if (e.status === 'left' && (!e.endDate || e.endDate < p.periodStart)) return 'no';
  if (e.status === 'onboarding') return { missing: 'Not active yet: papers or details are still open.' };
  if (!pay) return { missing: 'No pay details yet.' };
  return pay.frequency === p.frequency ? 'yes' : 'no';
}

export interface LineFigures {
  rateCents: number;
  brokenPeriod: { days: number; ofDays: number } | null;
  hours: { kind: HourKind; label: string; hours: number; rateCents: number; cents: number }[];
  result: PayResult | null;
  /** Stops the pay run. */
  problem: string | null;
  /** Worth a look, does not stop anything. */
  warnings: string[];
}

/** The tax of the year is settled in the last pay of the tax year, and in the last pay of someone who leaves. */
const settles = (e: Person, pay: PayDetails, p: Period, t: TaxTable): boolean =>
  pay.taxMethod === 'tables' && (isLastPay(p, t) || (e.status === 'left' && !!e.endDate && e.endDate <= p.periodEnd));

/** What was paid before in this tax year. Undefined, with a warning, when it is not complete: a guess gives wrong tax. */
function beforeSettling(e: Person, p: Period, t: TaxTable, year: YearDoc | undefined, broken: LineFigures['brokenPeriod'], warnings: string[]) {
  const y = year?.total;
  const units = y?.units ?? 0;
  if (year?.otherTax) {
    warnings.push('The tax of the year was not settled: part of the year had a fixed percentage.');
    return undefined;
  }
  const days = gapDays(e, p, t, units + unitsBetween(p, broken));
  if (days > 0) {
    warnings.push(`The tax of the year was not settled: about ${days} days of this tax year are not in eFundaHR. Fill in "Earlier pay" for this person, then choose Refresh.`);
    return undefined;
  }
  return { units, regularCents: y?.regularBalanceCents ?? 0, onceCents: y?.onceBalanceCents ?? 0, medicalCreditCents: y?.medicalCreditCents ?? 0, payeCents: y?.payeCents ?? 0 };
}

export function lineFigures(e: Person, pay: PayDetails, priv: PrivateFacts | undefined, input: PeriodInput, p: Period, sdlLiable: boolean, year?: YearDoc): LineFigures {
  const from = e.startDate && e.startDate > p.periodStart ? e.startDate : p.periodStart;
  const to = e.endDate && e.endDate < p.periodEnd ? e.endDate : p.periodEnd;
  const [days, ofDays] = [daysIn(from, to), daysIn(p.periodStart, p.periodEnd)];
  const brokenPeriod = days < ofDays ? { days, ofDays } : null;
  /** Fixed amounts are paid for the days that someone worked here. */
  const share = (cents: number) => (brokenPeriod ? mulDiv(cents, days, ofDays) : cents);

  const rateCents = hourRate(pay);
  const hours = (Object.entries(input.hours) as [HourKind, number][]).filter(([k]) => pay.payType === 'hourly' || k !== 'ordinary')
    .map(([kind, h]) => ({ kind, label: HOUR_LABELS[kind], hours: h, rateCents, cents: hoursPay(rateCents, h, kind) }));
  const paidFor = (...kinds: HourKind[]) => sum(hours.filter((h) => kinds.includes(h.kind)).map((h) => h.cents));

  const earnings: PayInput['earnings'] = [
    { kind: 'basic' as const, cents: pay.payType === 'hourly' ? paidFor('ordinary') : input.basicCents ?? share(pay.amountCents) },
    { kind: 'overtime' as const, cents: paidFor('overtime') },
    { kind: 'sunday' as const, cents: paidFor('sunday', 'sundayOrdinary') },
    { kind: 'publicHoliday' as const, cents: paidFor('publicHoliday') },
    { kind: 'allowance' as const, cents: share(pay.allowanceCents) },
    { kind: pay.travelKind, cents: share(pay.travelCents) },
    ...Object.entries(input.extras).map(([kind, cents]) => ({ kind: kind as PayInput['earnings'][number]['kind'], cents: cents! })),
  ].filter((x, i) => i === 0 || x.cents > 0);

  const warnings: string[] = [];
  const table = taxTableFor(taxDateOf(p));
  const yearSoFar = table && settles(e, pay, p, table) ? beforeSettling(e, p, table, year, brokenPeriod, warnings) : undefined;

  const birthDate = priv?.birthDate ?? (priv?.idType === 'sa_id' && priv.idNumber ? birthDateFromSaId(priv.idNumber, p.payDate) : null);
  const r = birthDate === null
    ? 'The ID number, or the date of birth of someone with a passport, is missing. The tax depends on the age.'
    : calculatePay({
      frequency: p.frequency, periodEnd: p.periodEnd, payDate: p.payDate, birthDate, sdlLiable, earnings,
      uifExempt: pay.uifExempt,
      tax: pay.taxMethod === 'directive' ? { method: 'directive', bps: pay.directiveBps ?? 0 } : { method: pay.taxMethod },
      ...(brokenPeriod ? { brokenPeriod } : {}),
      ...(yearSoFar ? { yearSoFar } : {}),
      ...(pay.retirementEmployeeCents + pay.retirementEmployerCents ? { retirement: { employeeCents: pay.retirementEmployeeCents, employerCents: pay.retirementEmployerCents } } : {}),
      ...(pay.medicalPeople ? { medical: { people: pay.medicalPeople, employeeCents: pay.medicalEmployeeCents, employerCents: pay.medicalEmployerCents } } : {}),
      deductions: [
        ...(input.loanCents ? [{ label: 'Loan repayment', cents: input.loanCents }] : []),
        ...(input.otherCents ? [{ label: input.otherLabel!, cents: input.otherCents }] : []),
      ],
    });
  const result = typeof r === 'string' ? null : r;

  if (pay.payType === 'hourly' && !hours.length) warnings.push('No hours filled in.');
  else if (result && result.grossCents === 0) warnings.push('No pay this period.');
  if (e.status === 'left') warnings.push('Last pay: add leave that must be paid out.');
  if (e.status === 'suspended') warnings.push('Suspended: check whether the person is paid.');
  if (brokenPeriod) warnings.push(`Worked ${days} of ${ofDays} days.`);
  if (e.bank?.status !== 'verified') warnings.push('Bank details are not checked.');
  if (!e.hasTaxNumber) warnings.push('No tax number.');
  if (result?.settlement?.tooMuchCents) warnings.push('More tax was deducted this year than needed. SARS pays it back after the tax return.');
  return { rateCents, brokenPeriod, hours, result, problem: typeof r === 'string' ? r : null, warnings };
}

export interface Totals {
  people: number;
  grossCents: number;
  payeCents: number;
  /** Employee and employer together, as on the EMP201. */
  uifCents: number;
  sdlCents: number;
  netCents: number;
  costCents: number;
  problems: number;
  warnings: number;
}

/** Totals of everybody who is included. */
export function totalsOf(lines: { included: boolean; result: PayResult | null; problem: string | null; warnings: string[] }[]): Totals {
  const paid = lines.filter((l) => l.included);
  const total = (f: (r: PayResult) => number) => sum(paid.map((l) => (l.result ? f(l.result) : 0)));
  return {
    people: paid.length,
    grossCents: total((r) => r.grossCents),
    payeCents: total((r) => r.payeCents),
    uifCents: total((r) => r.uif.employeeCents + r.uif.employerCents),
    sdlCents: total((r) => r.sdlCents),
    netCents: total((r) => r.netCents),
    costCents: total((r) => r.costToCompanyCents),
    problems: paid.filter((l) => l.problem).length,
    warnings: paid.filter((l) => l.warnings.length > 0).length,
  };
}
