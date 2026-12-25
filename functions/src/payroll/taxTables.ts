// The official tax figures, one entry per tax year. Every year, after the Budget speech in February:
//   1. copy the last entry, 2. change the figures and the sources, 3. add rows from the new SARS deduction tables to
//   payroll.test.ts, 4. npm test.
// They are in code and not in the database on purpose: one wrong digit changes everybody's pay, so a change must go
// through the tests and stay in Git.

export interface TaxTable {
  /** Shown on payslips and kept with every calculation. */
  version: string;
  from: string;
  to: string;
  /** Tax on income above `above`: `base` + `bps` of the part above it. All in cents, lowest first. */
  brackets: readonly { above: number; base: number; bps: number }[];
  /** Taken off the tax of a whole year. Someone of 75 gets all three. */
  rebates: { primary: number; age65: number; age75: number };
  /** Medical scheme fees tax credit per month: the member, the first dependant, every other dependant. */
  medicalMonthly: { member: number; firstDependant: number; otherDependant: number };
  /** Pension, provident and annuity contributions: this part of the pay counts, up to the yearly limit. */
  retirement: { bps: number; yearlyLimit: number };
  uif: { bps: number; monthlyCeiling: number };
  /** Employers who pay more than `yearlyThreshold` in 12 months owe the levy. */
  sdl: { bps: number; yearlyThreshold: number };
  /** Work of less than 22 hours a week without a declaration. */
  nonStandardBps: number;
  sources: readonly string[];
}

const R = (rands: number) => rands * 100;

export const TAX_TABLES: readonly TaxTable[] = [
  {
    version: '2026-2027',
    from: '2026-03-01',
    to: '2027-02-28',
    brackets: [
      { above: 0, base: 0, bps: 1800 },
      { above: R(245_100), base: R(44_118), bps: 2600 },
      { above: R(383_100), base: R(79_998), bps: 3100 },
      { above: R(530_200), base: R(125_599), bps: 3600 },
      { above: R(695_800), base: R(185_215), bps: 3900 },
      { above: R(887_000), base: R(259_783), bps: 4100 },
      { above: R(1_878_600), base: R(666_339), bps: 4500 },
    ],
    rebates: { primary: R(17_820), age65: R(9_765), age75: R(3_249) },
    medicalMonthly: { member: R(376), firstDependant: R(376), otherDependant: R(254) },
    retirement: { bps: 2750, yearlyLimit: R(430_000) },
    uif: { bps: 100, monthlyCeiling: R(17_712) },
    sdl: { bps: 100, yearlyThreshold: R(500_000) },
    nonStandardBps: 2500,
    sources: [
      'https://www.sars.gov.za/tax-rates/income-tax/rates-of-tax-for-individuals/',
      'https://www.sars.gov.za/guide-for-employers-in-respect-of-employees-tax-2027/',
      'https://www.sars.gov.za/types-of-tax/unemployment-insurance-fund/',
      'https://www.sars.gov.za/types-of-tax/skills-development-levy/',
    ],
  },
];

/** The table for a date, or undefined. Never falls back to another year: old rates give wrong pay without anyone noticing. */
export const taxTableFor = (date: string): TaxTable | undefined => TAX_TABLES.find((t) => date >= t.from && date <= t.to);
