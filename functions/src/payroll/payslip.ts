// A payslip: everything section 33 of the BCEA asks for, copied at approval so that it never changes afterwards.
import { EARNINGS, type Line, type PayResult } from './calculate';
import type { LineFigures, Period } from './line';
import { mulDiv } from './money';
import type { YearDoc } from './year';

export interface Employer {
  name: string;
  address: string | null;
  payeRef: string | null;
  uifRef: string | null;
  sdlRef: string | null;
}

export interface Payslip extends Period {
  employeeId: string;
  runId: string;
  runNumber: string;
  taxYear: string;
  employer: Employer;
  name: string;
  employeeNumber: string;
  occupation: string | null;
  payType: 'salary' | 'hourly';
  /** What one ordinary hour is worth. */
  rateCents: number;
  brokenPeriod: LineFigures['brokenPeriod'];
  hours: { label: string; hours: number; rateCents: number; cents: number }[];
  earnings: Line[];
  grossCents: number;
  deductions: Line[];
  deductionsCents: number;
  costsPaidBackCents: number;
  netCents: number;
  employerPays: Line[];
  settlement: PayResult['settlement'];
  /** The tax year up to and including this payslip. */
  year: { grossCents: number; /** After retirement contributions. */ taxableCents: number; payeCents: number; uifCents: number };
}

export const payslipId = (runId: string, employeeId: string): string => `${runId}_${employeeId}`;

export function payslipFrom(
  employeeId: string, runId: string, run: Period & { number: string },
  l: LineFigures & { name: string; employeeNumber: string; occupation: string | null; payType: 'salary' | 'hourly' }, employer: Employer, year: YearDoc,
): Payslip {
  const r = l.result!;
  const { grossCents, regularBalanceCents, onceBalanceCents, payeCents, uifCents } = year.total;
  return {
    employeeId, runId, runNumber: run.number, taxYear: year.taxYear, employer,
    frequency: run.frequency, periodStart: run.periodStart, periodEnd: run.periodEnd, payDate: run.payDate,
    name: l.name, employeeNumber: l.employeeNumber, occupation: l.occupation, payType: l.payType, rateCents: l.rateCents, brokenPeriod: l.brokenPeriod,
    // The rate that was really paid, so 1.5 times for overtime.
    hours: l.hours.map((h) => ({ label: h.label, hours: h.hours, rateCents: mulDiv(h.cents, 100, Math.round(h.hours * 100)), cents: h.cents })),
    // Costs paid back are not pay, so they have their own line and the rest adds up to the gross pay.
    earnings: r.earnings.filter((e) => !('notPay' in EARNINGS[e.kind])).map(({ label, cents }) => ({ label, cents })),
    grossCents: r.grossCents, deductions: r.deductions, deductionsCents: r.deductionsCents, costsPaidBackCents: r.costsPaidBackCents, netCents: r.netCents,
    employerPays: r.employerPays, settlement: r.settlement, year: { grossCents, taxableCents: regularBalanceCents + onceBalanceCents, payeCents, uifCents },
  };
}

/** Cents as money: 1234567 is "R 12 345.67". The app does the same (rands in models.dart). */
export const rands = (cents: number): string => `R ${Math.floor(cents / 100).toString().replace(/\B(?=(\d{3})+$)/g, ' ')}.${String(cents % 100).padStart(2, '0')}`;

/** The rows of the document. Benefits and costs paid back are not part of the gross pay, so they say so. */
export function payslipFacts(p: Payslip): { paid: [string, string][]; settled: string | null } {
  const paid: [string, string][] = [
    ['Employee number', p.employeeNumber], ['Occupation', p.occupation ?? '-'],
    ['Pay period', `${p.periodStart} to ${p.periodEnd}`], ['Pay date', p.payDate],
    [p.payType === 'hourly' ? 'Rate per hour' : 'Hourly value of the salary', rands(p.rateCents)],
    ...(p.brokenPeriod ? [['Days worked here', `${p.brokenPeriod.days} of ${p.brokenPeriod.ofDays}`] as [string, string]] : []),
  ];
  const s = p.settlement;
  const settled = !s ? null
    : `The tax of the year was settled: ${rands(s.yearTaxCents)} for the time worked here, of which ${rands(s.beforeCents)} was already deducted.`
      + (s.tooMuchCents ? ` ${rands(s.tooMuchCents)} too much was deducted. SARS pays it back after your tax return.` : '');
  return { paid, settled };
}
