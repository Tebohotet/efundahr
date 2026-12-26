import assert from 'node:assert/strict';
import { test } from 'node:test';
import { birthDateFromSaId } from '../rules/identity';
import { calculatePay, type PayInput, type PayResult } from './calculate';
import { mulDiv, percentOf } from './money';
import { ageGroup, settleYear, taxOn } from './tax';
import { TAX_TABLES, taxTableFor, type TaxTable } from './taxTables';
import { hourlyRate, hoursPay } from './wages';

const t2027 = taxTableFor('2026-12-31')!;
const AGES = ['1990-06-15', '1960-06-15', '1950-06-15']; // under 65, 65 to 74, 75 and older

const base: PayInput = {
  frequency: 'monthly', periodEnd: '2026-12-31', payDate: '2026-12-25', birthDate: AGES[0],
  tax: { method: 'tables' }, sdlLiable: true, earnings: [{ kind: 'basic', cents: 2_000_000 }],
};
const pay = (change: Partial<PayInput> = {}): PayResult => {
  const r = calculatePay({ ...base, ...change });
  if (typeof r === 'string') assert.fail(r);
  return r;
};
const basic = (rands: number) => [{ kind: 'basic' as const, cents: Math.round(rands * 100) }];

// Rows copied from the SARS deduction tables for 2027 (PAYE-GEN-01-G01-A01, A02 and A03).
// from, to, then the tax for under 65, 65 to 74, 75 and older. SARS works with the middle of the row and whole rands.
const MONTHLY = `
4980 5080 0 0 0|7707 7807 0 0 0|8212 8312 2 0 0|9020 9120 148 0 0|9828 9928 293 0 0|12757 12857 820 6 0|14878 14978 1202 388 118
14979 15129 1225 411 140|16036 16186 1415 601 330|18150 18300 1795 982 711|20113 20263 2149 1335 1064|22378 22528 2719 1905 1634
22529 22679 2758 1944 1674|24945 25095 3386 2572 2302|27965 28115 4171 3358 3087|30079 30229 4721 3907 3637|33250 33400 5615 4802 4531
37629 37779 6973 6159 5888|40800 40950 7956 7142 6871|45179 45329 9367 8553 8282|48350 48500 10509 9695 9424|52729 52879 12085 11271 11000
56051 56201 13281 12467 12196|60279 60429 14874 14060 13790|67829 67979 17819 17005 16734|75379 75529 20794 19980 19709
82929 83079 23889 23076 22805|90479 90629 26985 26171 25900|98029 98179 30080 29267 28996|105579 105779 33186 32372 32102
115629 115829 37307 36493 36222|125679 125879 41427 40613 40343|135729 135929 45548 44734 44463|145779 145979 49668 48854 48584
155829 156029 53789 52975 52704|165879 166079 58286 57473 57202|175929 176129 62809 61995 61724|185979 186179 67331 66518 66247
196029 196229 71854 71040 70769|206079 206279 76376 75563 75292|216129 216329 80899 80085 79814|225978 226178 85331 84517 84246`;
const FORTNIGHTLY = '4900 4950 201 0 0|7450 7500 660 285 160';
const WEEKLY = `
1150 1165 0 0 0|1598 1613 0 0 0|1902 1917 1 0 0|1918 1933 4 0 0|2734 2754 151 0 0|2944 2964 189 1 0|3301 3321 253 65 3|3763 3783 336 149 86
4834 4854 540 352 289|5884 5904 813 625 562|6934 6959 1086 899 836|8234 8259 1468 1280 1218|9534 9559 1871 1683 1621|10834 10859 2307 2119 2057
12134 12164 2776 2588 2525|13684 13714 3343 3155 3093|15234 15269 3949 3761 3698|17034 17069 4651 4463 4400|18834 18874 5390 5202 5139
20884 20924 6230 6042 5980|23016 23066 7106 6918 6856|25566 25616 8152 7964 7902|28218 28268 9239 9051 8989|30718 30768 10264 10076 10014
33268 33318 11310 11122 11059`;

for (const [frequency, rows] of [['monthly', MONTHLY], ['fortnightly', FORTNIGHTLY], ['weekly', WEEKLY]] as const) {
  test(`PAYE is the same as the SARS ${frequency} table`, () => {
    for (const row of rows.trim().split(/[|\n]/)) {
      const [from, to, ...expected] = row.trim().split(' ').map(Number);
      AGES.forEach((birthDate, i) => {
        const cents = pay({ frequency, birthDate, earnings: basic((from + to) / 2) }).payeCents;
        // SARS prints whole rands, so up to 50 cents is only rounding. 2 cents more, because SARS also rounds in between.
        assert.ok(Math.abs(cents - expected[i] * 100) <= 52, `${frequency} R${from} to R${to}, born ${birthDate}: ${cents} cents, SARS R${expected[i]}`);
      });
    }
  });
}

test('the tax brackets follow on each other, and no tax is due up to the SARS threshold', () => {
  for (const t of TAX_TABLES) {
    t.brackets.slice(1).forEach((b, i) => {
      const prev = t.brackets[i];
      // SARS rounds the base amounts to whole rands.
      assert.ok(Math.abs(prev.base + percentOf(b.above - prev.above, prev.bps) - b.base) <= 100, `${t.version} bracket ${i + 2}`);
    });
  }
  const year = { part: 1, whole: 1 };
  assert.equal(taxOn(99_000_00, 0, year, 'under65', t2027).regularTax, 0);
  assert.equal(taxOn(99_100_00, 0, year, 'under65', t2027).regularTax, 18_00);
  assert.equal(taxOn(153_250_00, 0, year, '65to74', t2027).regularTax, 0);
  assert.equal(taxOn(171_300_00, 0, year, '75plus', t2027).regularTax, 0);
});

test('the tax year: no rates means no pay run, and the earlier of earned and paid counts', () => {
  assert.equal(taxTableFor('2026-02-28'), undefined);
  assert.equal(taxTableFor('2026-03-01')?.version, '2026-2027');
  assert.equal(taxTableFor('2027-02-28')?.version, '2026-2027');
  assert.match(String(calculatePay({ ...base, periodEnd: '2027-03-31', payDate: '2027-03-25' })), /no tax rates for 2027-03-25/);
  assert.equal(pay({ periodEnd: '2027-02-28', payDate: '2027-03-02' }).taxTable, '2026-2027');
  assert.equal(pay({ frequency: 'weekly', periodEnd: '2027-03-05', payDate: '2027-02-26' }).taxTable, '2026-2027');
});

test('age counts on the last day of the tax year', () => {
  assert.equal(ageGroup('1962-02-28', t2027), '65to74');
  assert.equal(ageGroup('1962-03-01', t2027), 'under65');
  assert.equal(ageGroup('1952-02-28', t2027), '75plus');
  assert.equal(birthDateFromSaId('8001015009087', '2026-12-25'), '1980-01-01');
  assert.equal(birthDateFromSaId('0506155009087', '2026-12-25'), '2005-06-15');
  assert.equal(birthDateFromSaId('1112265009087', '2026-12-25'), '1911-12-26'); // as 2011 he would be 14, and 15 only tomorrow
});

test('starting or leaving inside a period: the SARS method and its examples', () => {
  // The guide for 2026 prints these answers, so they need the 2026 rates.
  const t2026: TaxTable = {
    ...t2027,
    brackets: [{ above: 0, base: 0, bps: 1800 }, { above: 237_100_00, base: 42_678_00, bps: 2600 }],
    rebates: { primary: 17_235_00, age65: 9_444_00, age75: 3_145_00 },
  };
  const tax = (rands: number, part: number, whole: number) => taxOn(rands * 100, 0, { part, whole }, 'under65', t2026).regularTax / 100;
  assert.equal(Math.round(tax(1090, 3, 7 * 52)), 54);
  assert.equal(Math.round(tax(3244, 8, 14 * 26)), 205);
  // For these two SARS reads the yearly tax from its printed table, which goes in steps. Allow 0.3%.
  for (const [got, sars] of [[tax(6500, 15, 30 * 12), 453], [tax(110_000, 7, 12), 9766]]) assert.ok(Math.abs(got - sars) / sars < 0.003, `${got} / ${sars}`);
  // Half a month at half the pay is half the tax.
  const half = pay({ earnings: basic(10_000), brokenPeriod: { days: 15, ofDays: 30 } });
  assert.equal(half.working.yearlyCents, 240_000_00);
  assert.equal(half.payeCents, mulDiv(pay().payeCents, 1, 2));
});

test('a normal month adds up to the cent', () => {
  const r = pay({
    earnings: [
      { kind: 'basic', cents: 30_000_00 }, { kind: 'overtime', cents: 1_000_00 }, { kind: 'travel', cents: 2_000_00 },
      { kind: 'costsPaidBack', cents: 350_00 },
    ],
    retirement: { employeeCents: 1_500_00, employerCents: 1_500_00 },
    medical: { people: 3, employeeCents: 1_000_00, employerCents: 2_000_00 },
    deductions: [{ label: 'Uniform', cents: 200_00 }],
  });
  // Taxed: 30 000 + 1 000 + 80% of 2 000 + 1 500 + 2 000 = 36 100. Less 3 000 for retirement = 33 100, a year is 397 200.
  // Tax: 79 998 + 31% of 14 100 - 17 820 = 66 549, a month is 5 545.75. Less the medical credit of 376 + 376 + 254.
  assert.equal(r.working.taxableCents, 36_100_00);
  assert.equal(r.working.yearlyCents, 397_200_00);
  assert.equal(r.working.medicalCreditCents, 1_006_00);
  assert.equal(r.payeCents, 4_539_75);
  assert.equal(r.uif.employeeCents, 177_12);
  assert.equal(r.sdlCents, 331_00);
  assert.equal(r.grossCents, 33_000_00);
  assert.equal(r.deductionsCents, 4_539_75 + 177_12 + 1_500_00 + 1_000_00 + 200_00);
  assert.equal(r.netCents, 33_000_00 - r.deductionsCents + 350_00);
  assert.equal(r.costToCompanyCents, 33_000_00 + 350_00 + 3_500_00 + 177_12 + 331_00);
});

test('a bonus is taxed once, not as if it came every month', () => {
  const r = pay({ earnings: [...basic(28_000), { kind: 'bonus', cents: 14_800_00 }] });
  // R28 000 a month is R336 000 a year; the bonus stays in the 26% bracket.
  assert.equal(r.payeCents - pay({ earnings: basic(28_000) }).payeCents, 3_848_00);
  assert.equal(r.working.yearlyCents, 336_000_00);
  // Someone below the threshold pays only on the part above it: 96 000 + 8 000 - 99 000 = 5 000.
  assert.equal(pay({ earnings: [...basic(8_000), { kind: 'bonus', cents: 8_000_00 }] }).payeCents, 900_00);
});

test('UIF: ceiling, commission and people who work a few hours', () => {
  assert.equal(pay({ earnings: basic(17_712) }).uif.employeeCents, 177_12);
  assert.equal(pay({ earnings: basic(50_000) }).uif.employerCents, 177_12);
  assert.equal(pay({ earnings: basic(5_000) }).uif.employeeCents, 50_00);
  assert.equal(pay({ earnings: [...basic(5_000), { kind: 'commission', cents: 4_000_00 }] }).uif.employeeCents, 50_00);
  assert.equal(pay({ uifExempt: true }).uif.employeeCents, 0);
  assert.equal(pay({ frequency: 'weekly', earnings: basic(10_000) }).working.uifBaseCents, 4_087_38);
});

test('SDL: only when the business owes it, after retirement contributions', () => {
  assert.equal(pay().sdlCents, 200_00);
  assert.equal(pay({ sdlLiable: false }).sdlCents, 0);
  assert.equal(pay({ retirement: { employeeCents: 1_000_00, employerCents: 0 } }).sdlCents, 190_00);
});

test('retirement: at most 27.5% of the pay and R430 000 a year comes off before tax', () => {
  assert.equal(pay({ retirement: { employeeCents: 8_000_00, employerCents: 0 } }).working.retirementDeductibleCents, 5_500_00);
  assert.equal(pay({ earnings: basic(200_000), retirement: { employeeCents: 50_000_00, employerCents: 0 } }).working.retirementDeductibleCents, 35_833_33);
});

test('medical credit: per person, more from 65, never below zero tax', () => {
  const credit = (people: number, birthDate = AGES[0], employeeCents = 3_000_00) => pay({ birthDate, medical: { people, employeeCents, employerCents: 0 } }).working.medicalCreditCents;
  assert.equal(credit(1), 376_00);
  assert.equal(credit(2), 752_00);
  assert.equal(credit(4), 1_260_00);
  assert.equal(credit(1, AGES[1]), 376_00 + percentOf(3_000_00 - 3 * 376_00, 3330));
  assert.equal(credit(1, AGES[0], 0), 0);
  assert.equal(pay({ earnings: basic(8_500), medical: { people: 4, employeeCents: 1_000_00, employerCents: 0 } }).payeCents, 0);
});

test('fixed percentages: 25% on the balance, a directive on the pay before deductions', () => {
  const retirement = { employeeCents: 1_000_00, employerCents: 0 };
  assert.equal(pay({ tax: { method: 'nonStandard' }, retirement }).payeCents, 4_750_00);
  assert.equal(pay({ tax: { method: 'directive', bps: 1850 }, retirement }).payeCents, 3_700_00);
});

test('end of the tax year: too much tax on a busy month comes off the last pay', () => {
  const normal = pay();
  const busy = pay({ earnings: [...basic(20_000), { kind: 'overtime', cents: 12_000_00 }] });
  const months = [...Array<PayResult>(11).fill(normal), busy];
  const all = (f: (r: PayResult) => number) => months.reduce((s, r) => s + f(r), 0);
  const year = (payeDeductedCents: number) => settleYear({
    birthDate: AGES[0], regularCents: all((r) => r.working.regularBalanceCents), onceCents: 0, worked: { part: 12, whole: 12 }, medicalCreditCents: 0, payeDeductedCents,
  }, t2027);
  // R252 000 in the year: 44 118 + 26% of 6 900 - 17 820 = 28 092.
  assert.equal(year(0).taxCents, 28_092_00);
  assert.ok(year(all((r) => r.payeCents)).differenceCents < 0);
  // The same pay every month leaves nothing to settle, also for someone who worked 7 months.
  for (const n of [7, 12]) {
    const s = settleYear({ birthDate: AGES[0], regularCents: n * 20_000_00, onceCents: 0, worked: { part: n, whole: 12 }, medicalCreditCents: 0, payeDeductedCents: n * normal.payeCents }, t2027);
    assert.ok(Math.abs(s.differenceCents) <= n, `${n} months: ${s.differenceCents} cents`);
  }
});

test('hours: overtime, Sundays and public holidays', () => {
  assert.equal(hourlyRate(19_500_00, 45), 100_00);
  assert.equal(hoursPay(100_00, 2.5, 'overtime'), 375_00);
  assert.equal(hoursPay(100_00, 8, 'sunday'), 1_600_00);
  assert.equal(hoursPay(100_00, 8, 'sundayOrdinary'), 1_200_00);
  assert.equal(hoursPay(33_33, 0.25, 'ordinary'), 8_33);
});

test('wrong input is explained, never guessed', () => {
  const wrong = (change: object, words: RegExp) => assert.match(String(calculatePay({ ...base, ...change } as PayInput)), words);
  wrong({ earnings: [{ kind: 'basic', cents: 10.5 }] }, /whole cents/);
  wrong({ earnings: [{ kind: 'basic', cents: -1 }] }, /not negative/);
  wrong({ earnings: [{ kind: 'toString', cents: 1 }] }, /Unknown kind/);
  wrong({ birthDate: '' }, /date of birth/);
  wrong({ periodsPerYear: 13 }, /cannot have 13/);
  wrong({ brokenPeriod: { days: 31, ofDays: 30 } }, /days worked/);
  wrong({ tax: { method: 'directive', bps: 10_001 } }, /directive/);
  wrong({ deductions: [{ label: 'Loan', cents: 19_000_00 }] }, /more than the pay/);
  assert.equal(pay({ earnings: [] }).netCents, 0);
});
