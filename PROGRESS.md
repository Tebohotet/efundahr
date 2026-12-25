# eFundaHR: progress and testing checklist

Nothing counts as working until you have tried it in the running app.

✅ tested by an automated test · 🟡 built, try it by hand · ⚠️ known gap

## Step 2: payroll (started 2026-12-25)

- 🟡 Calculation: PAYE, UIF, SDL, net pay, end of the tax year. 17 tests, with figures from the SARS tables. Run
  `npm test` in `functions`: 37 of 37 is expected.
- ⚠️ A payroll practitioner has not checked it yet. Do not pay anybody with it before that.
- ⚠️ The rates end on 28 February 2027. Add the new ones after the Budget speech.
- ⚠️ No Employment Tax Incentive (ETI), donations or lump sums. See `developer-site/overview/payroll.md`.
- ⚠️ A person with a passport needs a date of birth for the tax rebate. It cannot be saved yet.
- Next: pay runs, approval, payslips, bank file and EMP201.

## Step 1: foundation (2026-12-25)

### Tests

All commands are in `developer-site/contributing/tests.md`.

- ✅ Server functions: 20 of 20 on Teboho's computer (2026-12-25)
- ✅ App: `flutter analyze` clean, 3 of 3 tests (2026-12-25, with the new design)
- ✅ Security rules: 11 of 11 (2026-12-25). They found a real gap, now closed: an accepted paper could be swapped.
- ✅ Look of the app: 4 of 4 tests in `packages/efunda_style` (2026-12-25)
- ✅ Documentation sites: menu, logo and color check passes, both build

### Then try

- 🟡 Start the emulators and the app: `developer-site/setup/run-locally.md`.
- 🟡 Put eFundaHR and CatholicSA next to each other: same header with the name in the middle, same bar at the bottom,
  same sign-in page, same documentation sites.
- 🟡 Choose **Use email and password instead** and sign in as `hr@demo.test`.
- 🟡 People: add someone, search, filter by status, edit.
- ✅🟡 Limpho: try **Change to Active**. The app lists what is missing.
- ✅🟡 Papers: upload a PDF and a photo, view them (watermark), accept one, turn one down.
- ✅🟡 Bank details: save as `hr`, then try to approve as `hr`. It must refuse. Approve as `boss@demo.test`.
- ✅🟡 ID number: type a wrong one, then a right one. **Show** must appear in the activity log.
- 🟡 Access: add a person, change roles, suspend. The change works without signing out.
- 🟡 `limpho@demo.test` sees only their own record. `payroll@demo.test` sees people but cannot open papers or ID numbers.
- 🟡 `staff@demo.test`: add a business, suspend it, read error logs, open the Developer Hub.
- ✅🟡 Connected apps: create a key and send someone with it (developer site, API).
- 🟡 Make the window narrow like a phone: the bottom bar and header still fit.
- 🟡 Both documentation sites: `npm install && npm run dev`.

### Known gaps

- ⚠️ No reminder when a work permit is about to expire; it only shows on the page.
- ⚠️ No callbacks: another app must ask for a status.
- ⚠️ Suspending or removing someone who left is a separate step under Access.
- ⚠️ The activity log shows the last 200 entries and has no filter or export.
- ⚠️ All people of a business are loaded at once. Fine for hundreds, not for many thousands.
- ⚠️ The API has no limit per key on the number of requests.
- ⚠️ No designed logo.
- ⚠️ CatholicSA's Help and Chat side panels are not in eFundaHR yet.
