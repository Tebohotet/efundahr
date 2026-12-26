# eFundaHR: progress and testing checklist

Nothing counts as working until you have tried it in the running app.

✅ tested by an automated test · 🟡 built, try it by hand · ⚠️ known gap

## CatholicSA connected (2026-12-26)

- 🟡 Expected on your computer: 163 server, 30 rules, 36 app, 8 look
- 🟡 After the deploy of both apps to dev: connect a parish in CatholicSA, say that somebody is paid, and see the draft here under People.
- 🟡 Take the role away in CatholicSA: a red line on the record here, and a message.
- ⚠️ The live CatholicSA cannot connect before there is a live eFundaHR (`efundahr-prod`).

## Step 8c: quick quotes (2026-12-26)

- 🟡 Expected on your computer: 162 server, 30 rules, 36 app, 8 look
- 🟡 `buyer@demo.test`: **Tenders**, **Quick quotes**. Q0001 has three prices to compare. Q0002 is still open: make a link and open it in a private window.
- 🟡 Choose a price that is not the lowest: it asks for a reason.
- 🟡 `hr@demo.test`: **Change the limit**.
- ⚠️ No file with the link, and one price for everything.

## Step 8b: staff transport (2026-12-26)

- 🟡 Expected on your computer: 158 server, 29 rules, 34 app, 8 look
- 🟡 `approver@demo.test`: **Transport** in the account menu, tomorrow. Two demo trips. Plan one more, and repeat it.
- 🟡 `driver@demo.test`: **My trips**. Accept, or say **I cannot**.
- 🟡 `johan@demo.test`: **Hours**. The pick-up is on top.
- 🟡 `buyer@demo.test`: **Transport**. One bus has a disc that ends soon, the other an insurance that is over.
- ⚠️ No routes, no map, no driving hours. Papers are not checked at the traffic department.

## Signing in and the bottom bar (2026-12-26)

- ✅ Tested on Teboho's computer and deployed to dev: 151 server, 31 app, 8 look
- 🟡 Signed out: the first page only signs you in. **Jobs**, **Tenders** and **Business** are in the bar at the bottom.
- 🟡 The person icon: **Sign in** and **Help**. After signing in: your name, your things and **Log out**, also on Jobs and Tenders.
- 🟡 `zandi@demo.test` (no business): **Home** at the bottom, and Log out goes back to signing in.

## New look of the documents, and statements (2026-12-26)

- ✅ 151 server tests here. 🟡 Expected on your computer: 151 server, 28 rules, 29 app, 7 look
- 🟡 `hr@demo.test`: **Plan and invoices**, **Download** and **Statement**: the brand of eFundaSA.
- 🟡 `thandi@demo.test`: a payslip. `payroll@demo.test`: a payment slip. Both have the name of the business.
- ⚠️ A business cannot add its own logo yet.

## Step 8a: contracts, finished work, proof of payment, one price (2026-12-26)

- ✅ 149 server tests, 28 rules tests and 29 app tests on Teboho's computer (2026-12-26)

### Then try

Stop the emulators, start them again and run `npm run seed`. Ben has a contract, and sent the work of last month.

- 🟡 `ben@demo.test`: **My bids**, **Contracts and money**. Add a photo to the work. Send the same month again: it is refused.
- 🟡 `hr@demo.test`: account menu, **Payments**, **Contracts and work**, the work of Ben, **Yes, it was done**.
- 🟡 `approver@demo.test`: approve that payment. `buyer` and `boss` cannot: they chose Ben.
- 🟡 `payroll@demo.test`: **Make a bank file**, **It is paid**, open the payment, **Payment slip**, **Add the proof**.
- 🟡 `ben@demo.test`: **Contracts and money**: the slip and the proof are there.
- 🟡 `buyer@demo.test`: a new contract for West Coast Stationery, **Send for approval**. `hr` approves it. `buyer`: **Write down work**.
- 🟡 `staff@demo.test`: **Prices** shows R500 for each business.
- ⚠️ No signing in the app, deposits, or prices that go up by themselves.

## Step 7: sign-up, plans and our own fees (2026-12-26)

- ✅ 142 server tests here. 🟡 Expected on your computer: 142 server, 27 rules, 27 app, 7 look

### Then try

Stop the emulators, start them again and run `npm run seed`. All prices are made up.

- 🟡 `hr@demo.test`: account menu, **Plan and invoices**. **Download**, then **Pay online**: on the emulators it is paid at once.
- 🟡 `ben@demo.test`: **Start with your business**, start a trial, and look around as the first administrator.
- 🟡 `staff@demo.test`: **Prices**, and **Businesses**, a business, **Plan and invoices**: **Start charging**.
- 🟡 With a test key of Paystack in `functions/.secret.local`: pay with a test card, then **I have paid**.
- ⚠️ No card that is charged every month, no email about an invoice, no credit notes.
- ⚠️ Before sign-up opens: real prices, terms from a lawyer, and a Paystack account.

## Step 6b: suppliers, payments and refunds (2026-12-26)

- ✅ 132 server tests, 26 rules tests and 25 app tests on Teboho's computer (2026-12-26)
- ✅ `npm test` in `firestore-tests` stops a leftover emulator of an earlier test run by itself

### Then try

Stop the emulators, start them again and run `npm run seed`: an invoice and a refund wait for approval.

- 🟡 `approver@demo.test`: **Overview**, **Payments**. Approve both. The invoice shows a red line.
- 🟡 `buyer@demo.test`: account menu, **Payments**, **Suppliers and people**, Sipho Rider, **Ask with a link**, **Copy**.
- 🟡 Open the link in a private window and fill in a bank account. Open it again: it does not work.
- 🟡 `hr@demo.test`: Sipho Rider, **Check**, **It is right**.
- 🟡 `payroll@demo.test`: **Make a bank file**, then **It is paid**.
- 🟡 `buyer`: a new payment for West Coast Stationery with INV-104 again: it is refused.
- 🟡 After the award of the demo tender: the winner is a supplier, and can add bank details under **My bids**.
- ⚠️ Ilapha is not connected yet. No VAT report, part payments or credit notes.

## Step 6a: modules, and tenders from draft to award (2026-12-26)

- ✅ 122 server tests and 23 app tests on Teboho's computer (2026-12-26)
- 🟡 The rules tests did not run: port 8180 was still taken. They are in the 26 of the next step

### Then try

Stop the emulators, start them again and run `npm run seed`: there is an open tender with one bid, from Ben.

- 🟡 Without signing in: **Tenders** at the bottom. Open the demo tender.
- 🟡 `zandi@demo.test`: **Tenders**, **Bid**, **I plan to bid**. Then **Ask a question** on the tender. Then send a bid.
- 🟡 `buyer@demo.test` sees Tenders, and no people or pay. Answer the question. There is no name of a bidder anywhere.
- 🟡 Run `npm run seed -- close`. `buyer`: **Open the bids**. Then `boss@demo.test` the same.
- 🟡 `boss` and `approver@demo.test` (account menu, **Tender panels**): no prices before you scored both bids.
- 🟡 `buyer`: **Propose**. `hr@demo.test`: **Approve**. `zandi` and `ben` get an answer in the chat and under **My bids**.
- 🟡 `hr`: **Company**, **Parts you use**: switch People and pay off, look, and on again.
- 🟡 Write a new tender only for `zandi@demo.test`. `ben` must not find it.
- ⚠️ Not for government tenders. No order or contract.
- ⚠️ A lawyer must confirm one year for bids that were not chosen.

## Step 4: jobs, from advert to employee (2026-12-26)

- ✅ 109 server tests and 20 app tests on Teboho's computer (2026-12-26)
- 🟡 The rules tests of this step did not run: port 8180 was taken. They are in the 24 of the next step

### Then try

Stop the emulators, start them again and run `npm run seed`: there is an open job, and Zandi has no business.

- 🟡 Without signing in: **Jobs** at the bottom. Open the demo job.
- 🟡 `zandi@demo.test`: **Look for a job**, **Apply**, add a CV, send it.
- 🟡 `boss@demo.test`: account menu, **Jobs**: score Zandi. `approver@demo.test`: **Job panels**: no scores of others before your own.
- 🟡 `hr@demo.test`: shortlist, plan an interview, make an offer. Before somebody scored, the offer is refused.
- 🟡 `zandi`: the chat has every step. **Another time**, then **I will be there**, then **Accept**.
- 🟡 `zandi` goes to the first page: **Before you can be paid**. `hr` sees Zandi under People as Onboarding, and the job is Filled.
- 🟡 Make a new job as `hr`, publish it and share it on WhatsApp.
- 🟡 Make a new account from **Apply**. The link to set a password is in window 1.
- ⚠️ No video in the app, no signing of contracts.
- ⚠️ A lawyer must confirm that one year is right for keeping applications.

## Step 3c: hours, links for WhatsApp, workflow in the chat (2026-12-26)

- ✅ 100 server tests and 19 rules tests on Teboho's computer (2026-12-26)
- ✅ 17 app tests. One found a button that was too wide for a narrow phone; it now has its own line

### Then try

Stop the emulators, start them again and run `npm run seed`.

- 🟡 `hr@demo.test`: People, Sipho, **Invite to fill in their details**, **Send a link**. Copy it, open it in an Incognito window, type an email address.
- 🟡 `hr`: the chat about Sipho says which address was used. **Invite again** makes a new link while nobody signed in.
- 🟡 Send a link to your own WhatsApp from the web app.
- 🟡 `johan@demo.test`: **Hours**, **Clock in**, **Take a break**, **Back to work**, **Clock out**. **Add missing time** for yesterday.
- 🟡 `payroll@demo.test`: Pay runs, **Hours**: Johan is planned Monday to Friday, with questions. No approve buttons. **Plan shifts**.
- 🟡 `approver@demo.test`: approve one, change one with a reason, refuse one.
- 🟡 `johan`: a message in the chat; the card opens Hours. **I do not agree**.
- 🟡 `payroll`: a new pay run: Johan's approved hours are filled in. Send it: `approver` gets a card in the chat, and it opens the pay run.
- 🟡 `limpho@demo.test` uploads a paper: `hr` and `boss` see it in the chat. `payroll` does not.
- ⚠️ No leave, no pay for a public holiday that somebody did not work, no notification when the app is closed.
- ⚠️ Overtime rules must be checked by a payroll practitioner.

## Step 3a: people fill in their own details (2026-12-26)

- 🟡 Expected: 89 server tests, 18 rules tests, 13 app tests, 7 tests of the look

### Then try

Run `npm run seed` again: Sipho now has an email address.

- 🟡 `hr@demo.test`: People, Sipho: the list **Before this person can be paid**. Choose **Invite to fill in their details**.
- 🟡 The link to set a password is printed in window 1. Open it and set one. Sign in as `sipho@demo.test`.
- 🟡 Sipho: **Fill in my details**: ID or passport number, papers, bank details. The list gets shorter by itself.
- 🟡 `hr` accepts the papers. Sipho cannot change the ID number any more.
- 🟡 `boss` checks the bank details, `hr` uploads the contract, then **Change to Active**: the list is gone.
- ⚠️ The API sends no email. The other app must show the link.
- ⚠️ eFundaHR does not know that a role in another app ended. An administrator must change the status.

## Help and chat on every page (2026-12-26)

- ✅ 84 server, 18 rules, 7 look and 11 app tests on Teboho's computer (2026-12-26)

### Then try

Stop the emulators, start them again and run `npm run seed`.

- 🟡 A wide window: **Help** on the left and **Chat** on the right of every page. Open Help and walk through the pages: it stays open and the text changes.
- 🟡 A phone-size window: both are in a bar above the menu. While you type, the bar is gone.
- 🟡 The sign-in page has only Help.
- 🟡 `limpho@demo.test`: **New message** shows only administrators and payroll. Write to `hr`, with a photo and a PDF.
- 🟡 `hr@demo.test` in another browser: a number on the Chat tab, and the panel opens. Answer.
- 🟡 Limpho: **Get help**. It is in the Helpdesk of `hr` and `boss`. Pick it up, answer, **Pass to app support**: `staff@demo.test` sees it.
- 🟡 Limpho reports a message of `hr`: `boss` sees it under **Chat reports**, `hr` and `staff` do not.
- 🟡 Suspend Limpho under Access: Limpho cannot send any more.
- 🟡 `cd training && npm install && npm run build`, then read one lesson.
- 🟡 Import into the dev project of the LMS with `--dry-run` first.
- ⚠️ No notifications when the app is closed. English only. All limits: `developer-site/plug-and-play/limits.md`.

## Step 2: payroll (started 2026-12-25)

- ✅ Calculation: PAYE, UIF, SDL, net pay, end of the tax year (2026-12-25)
- 🟡 Pay details and pay runs
- ✅ Payslips, tax year, bank files: 69 server, 14 rules and 6 app tests on Teboho's computer (2026-12-26)
- 🟡 EMP201: expected are 78 server tests, 15 rules tests, 8 app tests

### Then try

Start the emulators again and run `npm run seed`: the demo data has new people.

- 🟡 `hr@demo.test`: People, Sipho, **Pay**: add a salary. Payroll can look but not change.
- 🟡 `payroll@demo.test`: Pay runs, **New**. Thandi and Johan are in it. Fill in hours for Johan. Send for approval.
- 🟡 Still as payroll: there is no **Approve** button.
- 🟡 `approver@demo.test`: open the run, send it back with a reason. Payroll sees the reason, sends it again, approve it.
- 🟡 After approval there are no buttons any more, also not for `hr@demo.test`.
- 🟡 Activity log: every step is there, without salaries.
- 🟡 Company: **Pays the skills levy (SDL)** shows Yes.
- 🟡 `thandi@demo.test`: the payslip is on the first page. Open it, **Download PDF**.
- 🟡 `limpho@demo.test` has no payslips and cannot see Thandi's.
- 🟡 `hr@demo.test`: Company, **Account you pay from**: add one, bank file for FNB.
- 🟡 `payroll@demo.test`: the approved run, **Bank file**. Number and total are right. Choose it again: everybody is already in a file.
- 🟡 A pay run for February 2027: Thandi has a warning about missing days. As `hr`, fill in **Earlier pay**, then Refresh: the tax is settled.
- 🟡 `payroll@demo.test`: Pay runs, **SARS**: the month of the approved run, with PAYE, SDL and UIF equal to its totals. **I sent it on eFiling**, then **SARS was paid**.
- 🟡 Approve another run (every week) in the same month: the status becomes **Send again**, with only the difference to pay.
- 🟡 `accountant@demo.test` sees the declarations and nothing else.
- ⚠️ Load a file with one small payment into every bank that is used, before a real one.
- 🟡 A phone-size window: six places in the bottom bar still fit.

### Known gaps

- ⚠️ A payroll practitioner has not checked it yet. Do not pay anybody with it before that.
- ⚠️ No bank file was loaded into a real bank yet. The Absa and Capitec layouts do not come from the banks themselves.
- ⚠️ No IRP5 or EMP501 yet.
- ⚠️ Nothing is sent to eFiling; people type the EMP201 there.
- ⚠️ The rates end on 28 February 2027. Add the new ones after the Budget speech.
- ⚠️ The Employment Tax Incentive (ETI) is typed, not calculated. No donations or lump sums. See `developer-site/overview/payroll.md`.
- ⚠️ Days for someone who starts or leaves are calendar days; working days must be typed as an amount.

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
