# eFundaHR: progress and testing checklist

Nothing counts as working until you have tried it in the running app.

✅ tested by an automated test · 🟡 built, try it by hand · ⚠️ known gap

## Step 1: foundation (2026-12-25)

### First, in this order

1. `cd functions && npm install && npm test` (20 tests)
2. `cd firestore-tests && npm install && npm test`. **The security rules have never been run yet.** If one fails, stop
   and fix that first.
3. `cd app && flutter analyze && flutter test`
4. Start the emulators and the app: `developer-site/setup/run-locally.md`

### Then try

- 🟡 Sign in as `hr@demo.test`. The look is CatholicSA's: stone bar, parchment, brass buttons.
- 🟡 People: add someone, search, filter by status, edit.
- ✅🟡 Limpho: try **Change to Active**. The app lists what is missing.
- ✅🟡 Papers: upload a PDF and a photo, view them (watermark), accept one, turn one down.
- ✅🟡 Bank details: save as `hr`, then try to approve as `hr`. It must refuse. Approve as `boss@demo.test`.
- ✅🟡 ID number: type a wrong one, then a right one. **Show** must appear in the activity log.
- 🟡 Access: add a person, change roles, suspend. The change works without signing out.
- 🟡 `limpho@demo.test` sees only their own record. `payroll@demo.test` sees people but cannot open papers or ID numbers.
- 🟡 `staff@demo.test`: add a business, suspend it, read error logs, open the Developer Hub.
- ✅🟡 Connected apps: create a key and send someone with it (developer site, API).
- 🟡 Make the window narrow: the side navigation becomes a bottom bar.
- 🟡 Both documentation sites: `npm install && npm run dev`.

### Known gaps

- ⚠️ No reminder when a work permit is about to expire; it only shows on the page.
- ⚠️ No callbacks: another app must ask for a status.
- ⚠️ Suspending or removing someone who left is a separate step under Access.
- ⚠️ The activity log shows the last 200 entries and has no filter or export.
- ⚠️ All people of a business are loaded at once. Fine for hundreds, not for many thousands.
- ⚠️ The API has no limit per key on the number of requests.
- ⚠️ No designed logo.
