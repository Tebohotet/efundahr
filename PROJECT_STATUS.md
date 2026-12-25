# eFundaHR: project status

Working memory for whoever picks this up next, human or bot. Update it with every step.

## Now

Step 1 (foundation) passes all tests on Teboho's computer (2026-12-25). Still to do there: try every page, and set up
the Firebase projects. Step 2: calculation, pay details, pay runs and approval are built (server, app, docs).
To do there: run all tests again and try the pay run steps in `PROGRESS.md`.

## Next up

- [ ] Teboho: the "Then try" checklist in `PROGRESS.md`
- [ ] Create `efundahr-dev` (`FIREBASE_SETUP_CHECKLIST.md`)
- [x] Step 2a: payroll calculation
- [x] Step 2b: pay details per person, pay runs, approval
- [ ] Step 2c: payslips (PDF), totals of the tax year, settling the year, bank CSV, EMP201
- [ ] Step 3: payment requests, starting with Ilapha refunds
- [ ] Step 4: job applications, offers, contracts (needs a decision on `efunda_sign`)
- [ ] Step 5: connect eFundaSA, CatholicSA and Ilapha to the API

## Decisions

- **D1. Own app and own Firebase project.** HR data does not mix with CatholicSA, eFundaSA or Ilapha data.
- **D2. The app never writes; functions do.** Otherwise there is no trustworthy audit log.
- **D3. Roles in Firestore, not in claims.** They change at once, and one person can have several.
- **D4. A missing tax number is a warning.** SARS lets people start without one, and wages must still be paid on time.
  It will be blocked at the EMP501 export.
- **D5. Commission drivers are not employees by default.** Each person has a worker type that can be changed.
- **D6. Nobody checks their own work.** A lone administrator can, after confirming, and the log says so.
- **D7. The audit log cannot be cleared.** Different from CatholicSA on purpose.
- **D8. ID, tax and bank numbers are server only**, and every look is logged.
- **D9. The CatholicSA look is a package here** (`packages/efunda_style`). CatholicSA itself was not changed.
- **D10. eFundaHR looks the same as CatholicSA**, so that people who use both are not confused: same header, bottom bar,
  sign-in page, colors and documentation sites. Only the name and icon differ. In the sites' top bar the links are
  centered and light, because dark on stone could not be read.
- **D11. Papers are never replaced in Storage.** A new copy gets a new name; the rule requires `resource == null`.
- **D12. Tax rates are in code, not in `system/taxTables`** as the first specification said. One wrong digit changes
  everybody's pay, so a change goes through tests and Git. A year without rates is refused.
- **D13. PAYE per period is the SARS table method**, and the year is settled in the last pay (`settleYear`).
- **D14. Administrators set salaries, payroll prepares, someone else approves.** Payroll cannot give anyone a raise.
- **D15. An approver may approve a run with their own pay in it**, because in a small business everybody is in it. The
  log says `ownPayIncluded`.

## Waiting on

- Lawyer: how long to keep records, the operator agreement, worker types for drivers and clergy
- A payroll practitioner to check the step 2 calculations
- Which bank each business pays from, for the bank file
- Whether each business pays more than R500 000 in wages a year (SDL)
