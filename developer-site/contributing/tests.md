# Tests

Every part has its own tests. GitHub runs all of them before a deploy.

| What | Where | Needs | Tests |
| --- | --- | --- | --- |
| Server functions and rules | `functions` | Node | 163 |
| Security rules (Firestore, Storage) | `firestore-tests` | Node and Java | 30 |
| App | `app` | Flutter | 36 |
| Look of the app | `packages/efunda_style` | Flutter | 8 |
| Documentation sites | `docs-site`, `developer-site` | Node | 1 check, then the build |

## Run them

```bash
cd /c/eFundaSA/efundahr/functions && npm test
cd ../firestore-tests && npm test
cd ../app && flutter analyze && flutter test
cd ../packages/efunda_style && flutter pub get && flutter test
cd ../../docs-site && npm run build
cd ../developer-site && npm run build
```

Run `npm install` once in each Node folder first.

The security rules tests start their own emulators on their own ports (`firebase.test.json`), so they also run while the app and its emulators are open. `free-ports.mjs` runs first: it stops emulators that an earlier test run left behind on those ports, and nothing else.

## What they prove

### Server functions

They call the real functions with a small database in memory (`src/testing/fakeDb.ts`).

- **Access:** only staff add a business; staff cannot open its people; payroll cannot add people; nobody changes their own access; a suspended business cannot be changed.
- **Private data:** ID, tax and account numbers never reach the employee record or the activity log.
- **Second person:** you cannot approve bank details you saved. A lone administrator must confirm, and the log says so. A change made after opening must be looked at again.
- **Papers:** a renamed file is refused; an employee reaches only their own papers.
- **Statuses:** nobody becomes active while something required is missing. A missing tax number is allowed.
- **Invitations:** a person sees only their own record, types their own ID number and cannot change it after the check. A role in two apps is one employee. Nobody who left or was suspended comes back by themselves.
- **API:** sending twice makes one person; extra fields are refused; an app cannot see another app's people; a stopped key stops working.
- **Copies:** the app and these docs have the same statuses and papers as the server.

### Payroll

- **PAYE:** 69 rows of the SARS monthly, fortnightly and weekly tables, each for three age groups. SARS prints whole rands, so up to 52 cents difference is rounding.
- **Starting or leaving inside a period:** the worked examples in the SARS guide.
- **UIF, SDL, retirement, medical credit:** ceilings, limits, and who does not pay.
- **Bonus and the end of the tax year:** a bonus is taxed once, and the year is right in the end.
- **Pay runs:** who is in them, days worked, problems that stop a run, one run per period.
- **Approval:** nobody who worked on a run approves it, an older version is refused, and nothing changes after approval.
- **Payslips:** made at approval with everything the law asks for, never changed afterwards, and opened only by the person or payroll.
- **Tax year:** only approved runs count. February and the last pay settle the tax. With missing months it is not settled, and the reason is shown. The tax never goes below R0.
- **Bank files:** the layout per bank, a published FNB example, leading zeros, no formulas in names, nobody in two files, only checked accounts.
- **EMP201:** pay runs of all frequencies add up per month, the due date before weekends and Easter, the incentive and its limits, a pay run after the declaration, and a month without pay.
- **Wrong input:** explained, never guessed. A tax year without rates is refused.

### Plans and fees

- A business starts only when sign-up is open, with a proven address, and gets one invoice a month after the trial.
- Not paid is read-only after four weeks. Paying opens it at once, but not when staff closed it.
- A false message, a wrong amount and a second payment change nothing.
- New prices need 30 days when somebody has a plan.

### Quick quotes

- Before the comparison a price is nowhere: not in the request, a message or the activity log. A supplier never sees who else was asked.
- Not the lowest, too few prices, or the same supplier again and again needs a reason. Above the limit is refused.
- After the last day the prices open by themselves.

### Staff transport

- A paper is checked by somebody else and has a last day. Licence, disc and insurance can never be left out.
- No trip with papers that are over on the day it ends, too few seats, or somebody at two places. Also over midnight.
- The driver sees only the own trips, and a passenger never sees where others live. A change needs a new answer.
- Every night: one message for papers that end, and places are erased after 90 days.

### Payments

- Who prepared a payment or chose the supplier approves neither the payment nor the account.
- The same invoice is refused; a known account, amount or a total above the award is shown.
- A payment is in one bank file. Not used and sent back by the bank both make it free again.
- A link works once, and only without accepted bank details. The API takes and gives no account numbers, and never makes a second refund.

### Tenders

- A module that is off starts nothing new, and what exists can be finished.
- Before the opening the name of a bidder is nowhere: not in the review, the list, the log, the questions or a message.
- Late, incomplete and not declared bids are refused; a bid can change until the closing time.
- Two people open. The panel sees no price before it scored everything. A conflict is for the whole tender.
- Everybody must score, somebody else approves, and every bidder gets an answer.

### Jobs

- An advert is public only while it is open, and the points stay the same.
- Applying needs the papers and consent, once, before the closing date.
- The panel scores alone first. Somebody with a conflict sees and decides nothing.
- Nobody appoints alone. Accepting makes one employee record, and lost access does not come back.
- Stopping deletes the files at once, and old applications are deleted with scores and reasons.

### Hours

- Public holidays of 2026, night shifts, overtime for a day and a week, Sundays.
- The questions work both ways, and a quiet day is not an accusation.
- Nobody approves their own time. A change needs a reason, and an objection must be looked at again.
- Approved time is paid once, also when it was approved too late, and a change stops the approval of the pay run.
- A link works once, only for an empty record, and shows nothing private.

### Chat

- Nobody writes to somebody of another business. Employees reach administrators and payroll.
- A chat stops when one of the two loses access, or the business is suspended.
- A request goes to the administrators, and from the only administrator to eFundaHR.
- A reported message goes to the administrators of that business, never to the person it is about or to eFundaHR staff.

### Security rules

They try to go around the app and talk to the database directly.

- Each role reads only what it should. Nobody reads ID numbers, bank details or key hashes.
- Salaries are for administrators and payroll, pay runs also for the approver.
- An employee reads only their own payslips and year totals.
- The accountant reads the declarations to SARS, but no people or pay runs.
- Nobody changes anything directly, administrators included. The activity log cannot be changed or deleted.
- Adverts are for everybody; an application only for the applicant; scores for nobody. Files only for an open job.
- Open tenders are for everybody, others only for a proven address that was invited. A bid only for the bidder, and files only before the closing time.
- Our prices for everybody, an invoice for the business and staff, our counters for nobody.
- Suppliers and payments only for the roles that work with them; account numbers and links for nobody.
- An employee reads only their own time, shifts and work, and changes nothing. Invitation links are for the server.
- Only the people in a chat read it or add a file to it. Nobody writes a message or replaces a file. A chat record never gives access to a business.
- Papers can be added, but not read, replaced or deleted.

`PERMISSION_DENIED` lines in the output are normal: those are the attempts that must fail. So is one `Null value error` for a stranger without access. Only a line with ✖ is a failure.

### App and look

- Money is shown and typed back correctly, and a pay run line shows net pay, warnings and cost.
- A payslip fits on a narrow phone and explains the settled tax.
- The EMP201 has the fields of SARS, and months without pay are in the list.
- The list of what is left before somebody can be paid is the same as on the server.
- Clocking on a narrow phone, the streak, and approving a week without questions.
- Every help text fits in the panel, and every address of the chat has help.
- Help and chat open at the sides and in the bar of a phone, and the page does not move.
- Statuses load from the generated file, and an unknown one does not crash the app.
- A form asks for required fields before it calls the server.
- The app name is in the middle of the header, the menu is spread evenly over the full width, and nothing overflows on a narrow phone.

### Documentation sites

`docs-shared/check-sites.mjs` runs before each build. Every menu link must open a page, every page must be in the side menu, and logos and colors must match the app. Every page of the app must have help, and every link in the help must open a page. The build itself stops on a dead link inside a page.

## A bug these tests found

On 25 December 2026 the test "nobody reads, replaces or deletes a paper from the app" failed. Storage treats replacing a file as a new upload, so the rule `allow update: if false` did not stop it, and an accepted paper could have been swapped. The rule now also requires `resource == null`: nothing may be there yet.

## Not tested automatically

- Loading a bank file into a real bank: see [Bank files](/overview/bank-files)
- The chat between two real people, and putting the courses into the LMS
- Real emails, Google sign-in and the deployed project
- How pages look; try them with the checklist in `PROGRESS.md`
