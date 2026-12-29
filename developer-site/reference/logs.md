# Logs and audit

Two different things, kept apart.

| | Audit log | Error log |
| --- | --- | --- |
| Answers | Who did what? | What went wrong? |
| Where | `tenants/{t}/auditLog` | `appLogs` |
| Written by | Functions only | The app (`AppLog` in efunda_core) |
| Read by | Administrators of the business | eFundaHR staff |
| Can be cleared | Never | Yes |

This differs from CatholicSA on purpose. There a super admin can clear the audit log. Here it is evidence about money and personal data, so nobody can.

## Audit entries

`{action, actorUid, targetId, details, at}`. `actorUid` is a person, or `api:<keyId>` for another app.

| Action | Details |
| --- | --- |
| `tenant.create`, `tenant.update`, `tenant.status` | first administrator; from, to, reason |
| `member.add`, `member.update` | roles, status, employeeId |
| `employee.create`, `employee.update`, `employee.status` | number and app; names of changed fields; from, to |
| `employee.invite`, `employee.link` | roles, whether the login is new; the app |
| `employee.link.make`, `employee.link.use` | an invitation as a link |
| `employee.role.ended` | the app and the role |
| `job.save`, `job.status` | title; from, to |
| `application.view`, `application.score`, `application.decide`, `application.interview`, `application.offer`, `application.offer.answer` | kind of file, conflict, status, dates. Never a score or a reason |
| `tenant.modules` | modules |
| `tender.save`, `tender.status`, `tender.file`, `tender.answer` | title, status, name of a document. Never that somebody bid |
| `tender.open`, `tender.view`, `tender.score`, `tender.setaside`, `tender.propose`, `tender.award` | who opened, kind of file, conflict, company, reason. Never a score or a price |
| `payee.save`, `payee.status`, `payee.link`, `payee.bank.save`, `payee.bank.view`, `payee.bank.decide` | changed fields, status, how it was checked, last 4 digits |
| `payment.save`, `payment.file`, `payment.view`, `payment.submit`, `payment.decide`, `payment.cancel`, `payment.bankfile`, `payment.paid`, `payment.returned` | who gets it, amount, number of payments, reason |
| `payment.slip`, `payment.proof` | which document |
| `contract.save`, `contract.status` | supplier, price, from, to, reason |
| `work.save`, `work.file`, `work.view`, `work.decide` | contract, amount, dates, reason |
| `quote.save`, `quote.link`, `quote.answer`, `quote.compare`, `quote.choose`, `quote.cancel`, `quote.limit` | supplier, dates, reason. A price only when it is chosen. `actorUid` is `link` for a supplier |
| `driver.save`, `vehicle.save`, `fleet.status`, `fleet.paper`, `fleet.paper.view`, `fleet.paper.decide` | name or registration, kind, last day, reason |
| `trip.save`, `trip.status`, `trip.pickup` | date, driver, number of people, who rode as a number. Never where somebody lives |
| `tenant.start`, `tenant.billing`, `tenant.subscription` | parts, dates, stop |
| `invoice.make`, `invoice.paid`, `invoice.void` | amount, how it was paid, reason |
| `time.settings`, `time.save`, `time.decide`, `time.object`, `time.shifts` | days and minutes, never the reason |
| `employee.private.save`, `employee.private.view` | whether the ID changed, whether there is a tax number |
| `document.upload`, `document.view`, `document.decide` | kind, result |
| `bank.save`, `bank.view`, `bank.decide` | bank and last 4 digits before and after; result |
| `pay.details` | names of changed fields, never the amounts |
| `pay.earlier` | tax year; added, changed or removed, never the amounts |
| `payslip.view` | run number; only when it is someone else's |
| `bank.paying` | bank, last 4 digits, layout |
| `payrun.bankfile` | run and file number, people, total, `again` |
| `emp201.declare`, `emp201.pay` | month, amount, day of payment; `again` for a correction |
| `payrun.create`, `payrun.line`, `payrun.submit`, `payrun.decide`, `payrun.cancel` | run number, people, net total; result and reason; `ownPayIncluded` when the approver is in the run |
| `apiKey.create`, `apiKey.revoke` | name, app |
| `partner.connect`, `partner.signin`, `partner.link` | app |

`soleAdminOverride: true` marks a check that someone did on their own work.

Never put an ID number, tax number, full account number or file contents in `details`.

## Chat

Messages, reports and what a moderator does are not in the audit log of the business. The package writes what a moderator did in the chat itself, and keeps `chatReports` with the outcome.

## Error log

`AppLog.install` in `main.dart` catches crashes. Pages that use `Loaded` and calls through `HrApi` add their own entries. The same message is sent at most once a minute.

Staff read them under **eFundaHR staff → Error logs**, with filters and a copy button.

Server errors are in Google Cloud Logging: `firebase functions:log`.
