// What someone earns and how it is taxed. Pure, like calculate.ts: a returned text means "this is what is wrong".
import { moneyFrom, mulDiv, sum } from './money';
import { EARNINGS, PERIODS_PER_YEAR, type EarningKind, type PayFrequency } from './calculate';
import { unitsOf } from './tax';
import { hourlyRate, type HourKind } from './wages';
import { NOTHING, type YearSums } from './year';

export interface PayDetails {
  payType: 'salary' | 'hourly';
  frequency: PayFrequency;
  /** The salary of one pay period, or the rate of one hour. */
  amountCents: number;
  /** Ordinary hours, for the overtime rate of someone with a salary. */
  hoursPerWeek: number;
  allowanceCents: number;
  travelCents: number;
  travelKind: 'travel' | 'travelMostlyWork';
  taxMethod: 'tables' | 'nonStandard' | 'directive';
  directiveBps: number | null;
  uifExempt: boolean;
  retirementEmployeeCents: number;
  retirementEmployerCents: number;
  medicalPeople: number;
  medicalEmployeeCents: number;
  medicalEmployerCents: number;
}

const isIn = <T extends string>(v: unknown, list: readonly T[]): v is T => (list as readonly unknown[]).includes(v);
const numberFrom = (v: unknown): number => (typeof v === 'number' ? v : /^\d+([.,]\d{1,2})?$/.test(String(v ?? '').trim()) ? Number(String(v).trim().replace(',', '.')) : NaN);
const blank = (v: unknown) => v === undefined || v === null || String(v).trim() === '';

/** Reads several optional amounts. The key becomes <key>Cents. */
function amounts<K extends string>(p: Record<string, unknown>, labels: Record<K, string>): Record<`${K}Cents`, number> | string {
  const out: Record<string, number> = {};
  for (const [k, label] of Object.entries(labels)) {
    const c = blank(p[k]) ? 0 : moneyFrom(p[k]);
    if (c === null) return `${label} must be an amount like 1500 or 1 500.50.`;
    out[`${k}Cents`] = c;
  }
  return out as Record<`${K}Cents`, number>;
}

export function payDetailsFrom(p: Record<string, unknown>): PayDetails | string {
  if (!isIn(p.payType, ['salary', 'hourly'])) return 'Choose a salary or pay per hour.';
  if (!isIn(p.frequency, Object.keys(PERIODS_PER_YEAR) as PayFrequency[])) return 'Choose monthly, fortnightly or weekly pay.';
  const amountCents = moneyFrom(p.amount);
  if (!amountCents) return 'Give the salary or the hourly rate, like 18 500 or 45.50.';
  const hoursPerWeek = numberFrom(p.hoursPerWeek);
  if (!(hoursPerWeek > 0 && hoursPerWeek <= 60)) return 'Give the ordinary hours per week, for example 40.';
  const taxMethod = blank(p.taxMethod) ? 'tables' : p.taxMethod;
  if (!isIn(taxMethod, ['tables', 'nonStandard', 'directive'])) return 'Choose how the tax is worked out.';
  const directive = numberFrom(p.directivePercent);
  if (taxMethod === 'directive' && !(directive >= 0 && directive <= 100)) return 'Give the percentage on the tax directive.';
  const travelKind = blank(p.travelKind) ? 'travel' : p.travelKind;
  if (!isIn(travelKind, ['travel', 'travelMostlyWork'])) return 'Choose how much of the driving is for work.';
  const money = amounts(p, {
    allowance: 'The fixed allowance', travel: 'The travel allowance',
    retirementEmployee: 'The retirement contribution of the employee', retirementEmployer: 'The retirement contribution of the business',
    medicalEmployee: 'The medical contribution of the employee', medicalEmployer: 'The medical contribution of the business',
  });
  if (typeof money === 'string') return money;
  const medicalPeople = blank(p.medicalPeople) ? 0 : numberFrom(p.medicalPeople);
  if (!Number.isInteger(medicalPeople) || medicalPeople < 0 || medicalPeople > 30) return 'Say how many people are on the medical scheme, the employee included.';
  if ((medicalPeople > 0) !== (money.medicalEmployeeCents + money.medicalEmployerCents > 0)) return 'For a medical scheme, give both the number of people and what is paid.';
  return {
    payType: p.payType, frequency: p.frequency, amountCents, hoursPerWeek, taxMethod, travelKind, medicalPeople, ...money,
    directiveBps: taxMethod === 'directive' ? Math.round(directive * 100) : null,
    uifExempt: p.uifExempt === true || p.uifExempt === 'yes',
  };
}

/** What one ordinary hour is worth. */
export function hourRate(d: PayDetails): number {
  if (d.payType === 'hourly') return d.amountCents;
  if (d.frequency === 'monthly') return hourlyRate(d.amountCents, d.hoursPerWeek);
  return mulDiv(d.amountCents, 100, Math.round(d.hoursPerWeek * 100) * (d.frequency === 'fortnightly' ? 2 : 1));
}

/** Hours that can be filled in for a pay period, with their names on screen and on the payslip. */
export const HOUR_LABELS = {
  ordinary: 'Ordinary hours', overtime: 'Overtime', sunday: 'Sunday work', sundayOrdinary: 'Sunday work (normal work day)', publicHoliday: 'Public holiday work',
} as const satisfies Record<HourKind, string>;

export const EXTRAS = ['commission', 'bonus', 'leavePaidOut', 'costsPaidBack'] as const satisfies readonly EarningKind[];

/** What is different in one pay period. */
export interface PeriodInput {
  /** Instead of the normal salary, for example after unpaid leave. */
  basicCents: number | null;
  hours: Partial<Record<HourKind, number>>;
  extras: Partial<Record<(typeof EXTRAS)[number], number>>;
  loanCents: number;
  otherCents: number;
  otherLabel: string | null;
}

export const NO_INPUT: PeriodInput = { basicCents: null, hours: {}, extras: {}, loanCents: 0, otherCents: 0, otherLabel: null };

export function periodInputFrom(p: Record<string, unknown>): PeriodInput | string {
  const basicCents = blank(p.basic) ? null : moneyFrom(p.basic);
  if (!blank(p.basic) && basicCents === null) return 'Basic pay must be an amount like 1500 or 1 500.50.';
  const hours: PeriodInput['hours'] = {};
  for (const [k, label] of Object.entries(HOUR_LABELS) as [HourKind, string][]) {
    if (blank(p[k])) continue;
    const h = numberFrom(p[k]);
    if (!(h >= 0 && h <= 400)) return `${label}: give the hours as a number, like 8 or 7.5.`;
    if (h > 0) hours[k] = h;
  }
  const extras: PeriodInput['extras'] = {};
  for (const k of EXTRAS) {
    if (blank(p[k])) continue;
    const c = moneyFrom(p[k]);
    if (c === null) return `${EARNINGS[k].label} must be an amount like 1500 or 1 500.50.`;
    if (c > 0) extras[k] = c;
  }
  const money = amounts(p, { loan: 'The loan repayment', other: 'The other deduction' });
  if (typeof money === 'string') return money;
  const otherLabel = blank(p.otherLabel) ? null : String(p.otherLabel).trim().slice(0, 60);
  if (money.otherCents > 0 && !otherLabel) return 'Say what the other deduction is for. The payslip must show it.';
  return { basicCents, hours, extras, ...money, otherLabel: money.otherCents > 0 ? otherLabel : null };
}

/** Pay of this tax year from before eFundaHR, as on the last payslip. Null when everything is empty: remove it. */
export function openingFrom(p: Record<string, unknown>): YearSums | null | string {
  const money = amounts(p, {
    gross: 'Gross pay', taxable: 'Taxable pay', once: 'Bonus', paye: 'PAYE', uif: 'UIF', medicalCredit: 'The medical credit',
  });
  if (typeof money === 'string') return money;
  if (blank(p.months) && sum(Object.values(money)) === 0) return null;
  const months = numberFrom(p.months);
  if (!(months > 0 && months <= 12)) return 'Give the number of months, like 9 or 4.5. For weeks, divide by 4.33.';
  if (money.onceCents > money.taxableCents) return 'The bonus is part of the taxable pay, so it cannot be more.';
  return {
    ...NOTHING, units: unitsOf({ part: Math.round(months * 100), whole: 1200 }), grossCents: money.grossCents,
    regularBalanceCents: money.taxableCents - money.onceCents, onceBalanceCents: money.onceCents,
    medicalCreditCents: money.medicalCreditCents, payeCents: money.payeCents, uifCents: money.uifCents,
  };
}
