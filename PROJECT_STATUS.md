# eFundaHR: project status

Working memory for whoever picks this up next, human or bot. Update it with every step.

## Now

Step 1 (foundation) passes all tests on Teboho's computer (2026-12-25). Still to do there: try every page, and set up
the Firebase projects. Step 2: calculation, pay runs, payslips, tax year, bank files and EMP201 are built (server, app, docs).
To do there: run all tests again and try the pay run steps in `PROGRESS.md`.

## Next up

- [ ] Teboho: the "Then try" checklist in `PROGRESS.md`
- [x] Create `efundahr-dev` (`FIREBASE_SETUP_CHECKLIST.md`), first deploy on 2026-12-26
- [x] Step 2a: payroll calculation
- [x] Step 2b: pay details per person, pay runs, approval
- [x] Step 2c: payslips (PDF), totals of the tax year, settling the year
- [x] Step 2d: bank files for all banks
- [ ] Test a bank file with one small payment in each bank that is used
- [x] Step 2e: EMP201
- [x] Help and chat on every page, training courses, plug-and-play guide
- [ ] Notifications of the chat (Firebase Messaging)
- [ ] Step 2f: IRP5 and EMP501, before May 2027
- [x] Step 3a: invitation, people fill in their own details, what is left before they can be paid
- [x] Step 3b, CatholicSA: "Is this person paid?" with a key for each parish or for CatholicSA itself, and `PUT /v1/ended`
- [ ] Step 3b, eFundaSA and Ilapha: the same (Teboho allows changes in both)
- [x] Step 3c: hours: shifts, clocking, proof of work from the helpdesk, approved hours into the pay run
- [x] Invitation as a link for WhatsApp; cards in the chat when something waits
- [x] Step 4: jobs: public advert, application, panel, interview, offer, employee record
- [ ] Step 4b: leave. Step 4c: sign the contract in the app (needs a decision on `efunda_sign`)
- [ ] Step 5: totals of Ilapha drivers for the record; Ilapha keeps calculating and paying the commission
- [x] Step 6a: modules (HR, procurement), the role Procurement officer, tenders from draft to award
- [x] Step 6b: suppliers, payment requests, refunds with a link, bank file, `POST /v1/payments`
- [ ] Step 6c: Ilapha sends its hand-paid refunds (needs `efundahr-dev`)
- [x] Step 8a: contracts, finished work, payment slip and proof of the bank, one price for each business
- [x] Step 8b: drivers and vehicles with papers that expire, and a transport roster for each shift
- [x] Step 8c: quick quotes without a tender
- [x] Step 7: a business signs up by itself, plans, invoices, our fees through Paystack or EFT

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

- **D16. Tax is never paid back by the business.** SARS forbids it. The last pay can go down to R0 tax, the rest comes
  from SARS. The specification of `settleYear` in step 2a was wrong about this.
- **D17. A payslip is a copy made at approval**; the PDF is made from it when someone opens it.
- **D18. Bank layouts are data, with an own column order for every other bank.** Only FNB and Standard Bank publish
  theirs. Nobody can be in two files of one run.
- **D19. The bank file has full account numbers, and payroll may download it.** That is the exception to D8. It is logged.
- **D20. The month of the EMP201 is the month of the tax year date** (earned or paid, whichever is first), so that twelve
  declarations equal the year. A practitioner must confirm this for businesses that pay after month end.
- **D21. The accountant (viewer) sees the declarations**, because they have no names.
- **D22. Help is one file** (`app/assets/help.json`) for the app and the LMS courses. The site check fails when a page has none.
- **D23. Employees chat with administrators and payroll only.** Teboho did not say who may write to whom; change `mayTalk`
  if employees should also write to each other.
- **D24. Reports of the chat go to the administrators of the business**, not to eFundaHR staff, as the package would do.
- **D25. No voice notes, videos or groups, and messages are kept for 90 days.** Less private data to look after. All are
  one line in `chat.ts` and `chat_setup.dart`.
- **D26. On a phone, Help and Chat are a bar at the bottom**, not round buttons as in CatholicSA, which cover the page.
- **D27. People type their own private numbers**, so nobody has to send them in a chat. They cannot read them back.
- **D28. One email address is one employee in a business**, also with roles in more apps. Otherwise somebody gets two salaries.
- **D29. Paid per hour or a salary with hours as a check: the administrator decides**, per person (Teboho, 2026-12-26).
- **D30. Ilapha: a cash ride and a trip cancelled by the rider are recorded, and pay nothing** (Teboho, 2026-12-26). Keep the
  time and distance until the cancellation, so that this can change without new software.
- **D31. Anybody may apply for a job.** They make one account and keep it for life. A login, its streak and the person's own
  applications belong to the person; people, chats and history belong to the business and never move to another one. The
  same person can also start a business of their own (Teboho, 2026-12-26).
- **D32. Being logged in is not proof of work, and a streak never decides pay.** The app shows the difference between planned,
  clocked and done. A person approves the hours, and the employee can dispute them.
- **D33. An invitation can be a link** (Teboho: people use WhatsApp). It opens only an empty record, once, for 7 days, and the
  administrators see which email address was used. Signing in still needs an email address. Signing in with a phone number is
  possible in Firebase, but every SMS costs money: not built.
- **D34. The chat tells, the page decides.** Cards say what waits; approving is done where the figures are.
- **D35. Overtime starts after 9 hours a day or the ordinary hours of the week**, and hours are rounded up for the worker.
- **D36. Sign-up stays off; `makeAccount` makes accounts without a password.** Anybody can apply, and every account still
  belongs to somebody who can read the mailbox.
- **D37. The panel scores alone first, and a conflict of interest is final** for that applicant.
- **D38. Applications are deleted after one year**, and at once when the applicant stops. A lawyer must confirm the year.
- **D39. Interviews by video use a link** (Meet, Teams), because the shared chat has no calls yet.
- **D40. HR and procurement are modules of one platform**, not two systems. A business switches each on or off. Access is what is separate.
- **D41. Bids are sealed** until two people open them after the closing time. Nobody in the business sees who bids before that.
- **D42. The panel scores quality before it sees prices.** The price counts as lowest price ÷ price.
- **D43. Private businesses first.** The rules of government tenders are not built in.
- **D44. Payments are a third module**, "Suppliers and refunds". An HR-only business can use it without tenders.
- **D45. Bank details never pass through another app, a chat or an email.** The person types them on a page that opens once.
- **D46. Who chose a supplier approves neither the account nor a payment**, as long as somebody else can.
- **D47. Prices are a setting of staff, not code.** Until they are filled in, sign-up is closed and nothing is charged.
- **D48. Not paid means read-only, never closed.** An employee can always open a payslip.
- **D49. Paystack is only believed after we ask Paystack itself.** Its messages and the browser only start that question.
- **D50. Businesses that staff added pay nothing** until staff switch charging on: eFundaSA, CatholicSA and Ilapha.
- **D51. Work makes the payment.** A supplier says it is done, somebody confirms, somebody else approves. The amount comes from
  the contract. A payment beside a contract is possible, with a red line, because life is not always in a contract.
- **D52. Our payment slip says that it is not from a bank.** The proof of the bank is added next to it.
- **D53. One price for each business, R500 a month for now** (Teboho, 2026-12-26). Extras for parts or people stay possible, at 0.
- **D54. Our own documents have the brand of eFundaSA; payslips and payment slips have the name of the business** in the colours
  of the app, because they come from that business.
- **D55. The sign-in page only signs in** (Teboho, 2026-12-26). What everybody may see is in the bottom bar, and Log out in the person
  menu, as in CatholicSA.
- **D56. Transport is a module of its own, and a driver needs no role** (2026-12-26). The proven email address opens the trips, because
  most drivers work for a transport company. Places where people live are erased after 90 days.
- **D57. An administrator may say that a permit is not needed, with a reason** (2026-12-26), because the law asks other papers of a
  company that carries people for money than of a business with its own small car. Licence, disc and insurance are always needed.
- **D58. A quick quote has a limit, R30 000 until the business changes it** (2026-12-26), and the prices stay closed until they are
  compared, also for the person who asks. Otherwise somebody can tell one supplier what another asks.

## Waiting on

- Teboho: the prices, a Paystack account, and whether eFundaSA is registered for VAT
- Lawyer: terms for businesses, how long to keep applications, bids and paid refunds, worker status of e-hailing drivers under the proposed labour law changes, the notice of the chat, how long to keep records, the operator agreement, worker types for drivers and clergy
- A payroll practitioner to check the step 2 calculations and the overtime rules of step 3c
- Which bank CatholicSA, eFundaSA and Ilapha pay from (each sets it under Company), and a test there
- Whether each business pays more than R500 000 in wages a year (SDL)
