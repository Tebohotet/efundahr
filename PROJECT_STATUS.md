# eFundaHR: project status

Working memory for whoever picks this up next, human or bot. Update it with every step.

## Now

Step 1 (foundation) is built. Function tests pass (20). The Flutter code was type-checked without errors, but the app
itself, the security rules tests and the deploy workflow have not been run yet.

## Next up

- [ ] Teboho: run the tests and the checklist in `PROGRESS.md`
- [ ] Create `efundahr-dev` (`FIREBASE_SETUP_CHECKLIST.md`)
- [ ] Step 2: payroll engine (pure module, whole cents, dated tax tables), pay runs, approval, payslips, bank CSV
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

## Waiting on

- Lawyer: how long to keep records, the operator agreement, worker types for drivers and clergy
- A payroll practitioner to check the step 2 calculations
