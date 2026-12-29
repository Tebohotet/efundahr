# Data model

All times are server times. "Server only" means the rules refuse every read and write from the app.

## `tenants/{tenantId}`

| Field | Notes |
| --- | --- |
| `name`, `legalName`, `address` | Legal name and address are for payslips |
| `regNo`, `payeRef`, `uifRef`, `sdlRef` | Or null |
| `sdlLiable` | `true` or `false`; missing until answered, and then no pay run can start |
| `payingAccount` | `{bank, last4, layout}`. The full number is server only |
| `status`, `statusReason` | Group `tenant` |

### `members/{uid}`

`uid`, `email`, `displayName`, `roles` (list), `status` (group `member`), `employeeId` (when the login belongs to an employee).

### `employees/{employeeId}`

| Field | Notes |
| --- | --- |
| `employeeNumber` | E0001, counted per business |
| `firstName`, `lastName`, `workerType`, `occupation`, `department`, `email`, `phone`, `startDate`, `endDate` | Dates are `YYYY-MM-DD` text |
| `status`, `statusReason`, `statusAt`, `statusBy` | Group `employee` |
| `source` | `{app, externalRef}` |
| `idType`, `hasTaxNumber` | What is saved, never the number |
| `bank` | `{status, name, last4, note}`, group `bank` |
| `checks`, `checkExpires`, `checkNotes`, `docs` | One entry per paper. Same shape as iLapha, read by `DocRecord.fromMaps`. Group `document` |
| `loginUid`, `invitedAt` | The login of this employee |
| `time` | `{clock, proof, sundays}`: how the hours are kept |
| `appRefs` | `{app: externalRef}`: other apps where the same person has a role |

### `payDetails/{employeeId}`

Read by administrators and payroll. `payType`, `frequency`, `amountCents` (salary per period or rate per hour), `hoursPerWeek`, `allowanceCents`, `travelCents`, `travelKind`, `taxMethod`, `directiveBps`, `uifExempt`, `retirement…Cents`, `medicalPeople`, `medical…Cents`. All money is whole cents.

### `payRuns/{runId}`

Read by administrators, payroll and approvers.

| Field | Notes |
| --- | --- |
| `number` | PR0001, counted per business |
| `frequency`, `periodStart`, `periodEnd`, `payDate` | |
| `status`, `note` | Group `payRun`; why it was sent back |
| `totals` | People, gross, PAYE, UIF, SDL, net, cost, problems, warnings |
| `missing` | Who is not in the run and why |
| `preparedBy`, `version` | See [Payroll](/overview/payroll) |
| `employer` | Set at approval: legal name, address and references of that day |

`lines/{employeeId}`: `name`, `employeeNumber`, `occupation`, `included`, `input`, `hours`, `rateCents`, `yearBefore`, `result`, `problem`, `warnings`.

`bankFiles/{n}`: `people` (employee ids), `count`, `totalCents`, `layout`, `createdBy`. No account numbers.

### `emp201/{YYYY-MM}`

Read by administrators, payroll, approvers and viewers. `status` (group `emp201`), `dueDate`, `runs` (what each pay run added), `payeCents`, `sdlCents`, `uifCents`, `liabilityCents`, `eti`, `payablePayeCents`, `payableCents`, `paidCents`, `paidOn`, `reference`, `version`.

### `times/{id}`, `shifts/{employeeId}_{date}`, `workDone/{employeeId}_{date}`

Read by the employee; supervisors use `hoursReview`. See [Hours](/overview/hours).

### `payslips/{runId}_{employeeId}`

Read by the employee, administrators and payroll. Written once, at approval. The fields are in `functions/src/payroll/payslip.ts`.

### `yearTotals/{taxYear}_{employeeId}`

Read by the same people. `runs` (approved pay runs), `opening` (earlier pay) and `total`, each with `units`, `grossCents`, `regularBalanceCents`, `onceBalanceCents`, `medicalCreditCents`, `payeCents`, `uifCents`, `sdlCents`, `netCents`. Also `otherTax` and `settledIn`.

### Server only

| Path | What |
| --- | --- |
| `employeePrivate/{employeeId}` | ID or passport number, country, tax number, date of birth |
| `bankAccounts/{employeeId}` | Full bank details, who saved and who checked |
| `system/payingAccount` | The account the business pays from, and its bank file layout |
| `externalRefs/{app}_{hash}` | Links another app's id to an employee |
| `system/counters` | The last employee and pay run numbers |

### `auditLog/{id}` and `apiKeys/{keyId}`

Administrators read them, only the server writes them. `apiKeys` has the name, app and last 4 characters.

## `apiKeyHashes/{keyId}`

Server only. Which business and app a key belongs to, and the hash of its secret.

## `chats/{id}` and the other `chat…` collections

Of the chat package: see [Chat](/overview/chat#what-is-stored). `chats/{id}/members` has the same name as the members of a business, so check the path.

## `inviteLinks/{hash}`

Server only. `tenantId`, `employeeId`, `by`, `expiresAt`. The id is the hash of the link, so the link itself is nowhere.

## `publicJobs`, `applications`, `people`, `limits`

And `tenants/{t}/jobs`. See [Jobs](/overview/jobs).

## `platform`, `platformLog`, `feePayments`

And `tenants/{t}/invoices`, and the fields `billing` and `suspendedFor` of a business. See [Plans and fees](/overview/billing).

## `payees`, `payeeBanks`, `payments`, `paymentFiles`, `contracts`, `work`, `payLinks`

All but the last are under `tenants/{t}`. See [Payments](/overview/payments).

## `drivers`, `vehicles`, `trips`, `pickups`

Under `tenants/{t}`. See [Staff transport](/overview/transport).

## `publicTenders`, `tenderInvites`, `bids`, `quoteLinks`

And `tenants/{t}/tenders`, `tenants/{t}/quotes`, and the field `modules` of a business. See [Tenders](/overview/tenders).

## `partners`, `partnerEmployers`, `partnerPeople`, `ssoUsed`, `ssoPending`

Only the server reads them. A partner with the hash of its key; which business is which there; which person is which account; tickets that were used; and who still has to sign in once. The last two are cleaned every night. See [Partner apps](/api/partner-apps).

## `appLogs/{id}`

Errors from the app. See [Logs and audit](/reference/logs).

## Storage

`tenants/{t}/employees/{e}/documents/{kind}-{milliseconds}.{pdf|jpg|png}`: the app may add a file, nothing else.
