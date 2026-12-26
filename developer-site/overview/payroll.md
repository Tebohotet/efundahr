# Payroll

`functions/src/payroll/` turns the earnings of one person for one pay period into net pay. It uses no database and no clock, so the same input always gives the same payslip.

::: warning
A payroll practitioner must check it before anybody is paid with it.
:::

| File | What |
| --- | --- |
| `payRuns.ts` | The Cloud Functions: pay details, pay runs, approval |
| `line.ts` | One person in a pay run: who belongs in it, days worked, warnings, totals |
| `payDetails.ts` | Checks what was typed: salary, hours, extra pay, deductions |
| `calculate.ts` | `calculatePay(input)`: the whole calculation. Returns a result, or a text that says what is wrong |
| `tax.ts` | PAYE, age groups, medical credit, `settleYear` for the end of the tax year |
| `year.ts` | Totals of the tax year, which pay is the last one, missing days |
| `payslip.ts`, `payslipPdf.ts` | What is on a payslip, and the PDF (pdfkit) |
| `emp201.ts`, `declarations.ts` | The monthly declaration to SARS: [EMP201](/overview/emp201) |
| `payslips.ts` | The Cloud Functions `openPayslip` and `saveEarlierPay` |
| `taxTables.ts` | The official figures per tax year, with their sources |
| `wages.ts` | Hours to money: overtime, Sundays, public holidays |
| `money.ts` | Whole cents, rounded once |

## Pay runs

`draft` → `submitted` → `approved`. See [Statuses](/reference/statuses).

- **Figures are stored, not worked out on screen.** Each `lines/{employeeId}` has the input, the result and how the tax was found.
- **`version` goes up with every change.** `decidePayRun` needs the version that was looked at.
- **`preparedBy` lists everybody who touched the figures.** None of them may approve, unless nobody else has the role.
- **`submitPayRun` works everything out again.** When a figure changed, the run stays a draft and answers `{changed: true}`.
- **Approval freezes the run**, with the legal name, address and references of the business as they were.
- Two runs with the same frequency cannot overlap. A cancelled one does not count.
- Only worker type `employee` is in a pay run. Drivers on commission, contractors and clergy are not (decision D5).

## The steps of the calculation

1. **Taxable pay.** Earnings, 80% of a travel allowance (20% when it is mostly for work), and what the employer pays into a retirement fund or medical scheme.
2. **Balance.** Less retirement contributions, at most 27.5% of the pay and R430 000 a year.
3. **PAYE.** The balance becomes a yearly amount. The tax of that year, less the rebates, is divided back to the period. Then the medical credit comes off.
4. **Bonus and leave paid out.** Added on top of the yearly amount. The extra tax is taken at once, because this pay does not come every month.
5. **UIF.** 1% from the employee and 1% from the employer, up to R17 712 a month. Commission does not count.
6. **SDL.** 1% of the balance, from the employer, only when the business owes it.
7. **Net pay.** Pay in money, less all deductions, plus costs paid back.

Someone who starts or leaves inside a period gives `brokenPeriod` (calendar days). Without it, half a month of pay would be taxed as a low salary.

## Payslips and the tax year

- **Approval does three things in one transaction:** it freezes the run, writes `payslips/{runId}_{employeeId}`, and adds the run to `yearTotals/{taxYear}_{employeeId}`.
- **A payslip is a copy**, not a link. It has what section 33 of the Basic Conditions of Employment Act asks for. The PDF is made from it each time and not stored.
- **Time is counted in `YEAR_UNITS`**, a number that 12, 26, 27, 52 and 53 all divide, so that months and weeks add up exactly.
- **`settleYear` runs by itself** in the last pay of the tax year (`isLastPay`) and in the last pay of someone with status `left`.
- **It refuses to guess.** When more than 5 days between the start of the tax year (or of the job) and now have no pay (`gapDays`), or a part had a fixed percentage, the tax is worked out normally and the line has a warning.
- **`yearBefore`** on a line is what the settlement was based on. If the totals changed since, approval stops.
- **Tax is never paid back.** SARS lets an employer lower the tax of a later month in the same year, to R0 at the lowest. What is left is `tooMuchCents`, and SARS returns it.

## Rules that are easy to get wrong

- The tax year follows the pay date or the end of the period, **whichever is earlier**.
- Someone who turns 65 or 75 before the end of February gets the larger rebate from March.
- A tax directive is a percentage of the pay **before** deductions. The 25% for people who work less than 22 hours a week is on the balance.
- A month with much overtime is taxed as if every month were like that. `settleYear` corrects it in the last pay.

## Every year

The rates end on 28 February 2027. After that date the calculation refuses, on purpose: old rates would give wrong pay without anyone noticing. When SARS publishes the new rates after the Budget speech, add an entry to `taxTables.ts` (the steps are at the top of the file).

The figures are in code and not in the database, so that a change goes through the tests and stays in Git.

## Not included yet

- Tshivenda letters such as ṱ on the PDF: they lose their mark, because the built-in fonts do not have them
- Working out the Employment Tax Incentive (ETI). The amount can be typed on the [EMP201](/overview/emp201)
- Donations through payroll, and lump sums such as severance pay, which need a directive
- IRP5 source codes, needed for the yearly EMP501
- Repayment of too much UIF when one person is paid more than once in a month

## Sources

- [SARS: rates of tax for individuals](https://www.sars.gov.za/tax-rates/income-tax/rates-of-tax-for-individuals/)
- [SARS: guide for employers, employees' tax 2027](https://www.sars.gov.za/guide-for-employers-in-respect-of-employees-tax-2027/)
- [SARS: employer reconciliation guide](https://www.sars.gov.za/guide-to-the-employer-reconciliation-process/): no refunds by employers
- [SARS: UIF](https://www.sars.gov.za/types-of-tax/unemployment-insurance-fund/) and [SDL](https://www.sars.gov.za/types-of-tax/skills-development-levy/)
- [Unemployment Insurance Contributions Act, definition of remuneration](https://www.acts.co.za/unemployment-insurance-contributions-act-2002/1_definitions_1.php)
