// Hours to money, with the minimum rates of the Basic Conditions of Employment Act (sections 10, 16, 18 and 35).
import { mulDiv } from './money';

export const HOUR_RATES = {
  ordinary: 1000,
  overtime: 1500,
  /** Sunday, for someone who normally does not work on Sundays. */
  sunday: 2000,
  /** Sunday, for someone who normally does. */
  sundayOrdinary: 1500,
  publicHoliday: 2000,
} as const;
export type HourKind = keyof typeof HOUR_RATES;

/** The hourly rate behind a monthly salary. The law counts a month as 52/12 weeks. */
export const hourlyRate = (monthlyCents: number, hoursPerWeek: number): number => mulDiv(monthlyCents, 1200, Math.round(hoursPerWeek * 100) * 52);

/** Pay for hours worked. Hours may have 2 decimals (7.5, 0.25). */
export const hoursPay = (rateCents: number, hours: number, kind: HourKind): number => mulDiv(rateCents, Math.round(hours * 100) * HOUR_RATES[kind], 100_000);
