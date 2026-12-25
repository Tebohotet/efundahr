# Data model

All times are server times. "Server only" means the rules refuse every read and write from the app.

## `tenants/{tenantId}`

| Field | Notes |
| --- | --- |
| `name`, `legalName`, `address` | Legal name and address are for payslips |
| `regNo`, `payeRef`, `uifRef`, `sdlRef` | Or null |
| `sdlLiable` | `true` or `false`; missing until answered, and then no pay run can start |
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
| `checks`, `checkExpires`, `checkNotes`, `docs` | One entry per paper. Same shape as Ilapha, read by `DocRecord.fromMaps`. Group `document` |
| `loginUid` | The login of this employee |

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

`lines/{employeeId}`: `name`, `employeeNumber`, `occupation`, `included`, `input`, `hours`, `rateCents`, `result`, `problem`, `warnings`.

### Server only

| Path | What |
| --- | --- |
| `employeePrivate/{employeeId}` | ID or passport number, country, tax number, date of birth |
| `bankAccounts/{employeeId}` | Full bank details, who saved and who checked |
| `externalRefs/{app}_{hash}` | Links another app's id to an employee |
| `system/counters` | The last employee and pay run numbers |

### `auditLog/{id}` and `apiKeys/{keyId}`

Administrators read them, only the server writes them. `apiKeys` has the name, app and last 4 characters.

## `apiKeyHashes/{keyId}`

Server only. Which business and app a key belongs to, and the hash of its secret.

## `appLogs/{id}`

Errors from the app. See [Logs and audit](/reference/logs).

## Storage

`tenants/{t}/employees/{e}/documents/{kind}-{milliseconds}.{pdf|jpg|png}`: the app may add a file, nothing else.
