# Hours

Three records of a day, kept apart, so that a supervisor can compare them:

| Record | Where | Written by |
| --- | --- | --- |
| Planned | `shifts/{employeeId}_{date}` | `saveShifts` |
| Clocked | `times/{id}` | `clock`, or `saveTime` when it was typed |
| Done | `workDone/{employeeId}_{date}` | `countHelpdeskWork` and the [API](/api/work) |

`questionsAbout` in `functions/src/hours/time.ts` compares them. A question is never a reason to pay less: a person decides, with a reason that the employee sees.

## Decisions

- **Being logged in is not used.** Somebody can leave an app open all day.
- **The time of the server counts**, not that of the phone.
- **What was changed is kept** in `original`. The employee can object, also twice.
- **No location.** It is not needed for this, and it is private.
- **The streak is worked out in the app** (`shiftStreak`), only for the person. No supervisor sees it.

## Into the pay run

`approvedTime` in `functions/src/hours/payTime.ts` takes everything with `unpaid: true` and status `approved`, up to the last day of the period. The line keeps `timeEntries`, a list of `id:minutes`. When the run is approved, `payTime` checks that every time is still the same, and marks it as paid in the same transaction. So nothing is paid twice, and nothing that was approved late is forgotten.

`splitTime` divides the minutes: 9 ordinary hours a day, the ordinary hours of the week, then overtime. Sundays and public holidays are apart. Hours are rounded up to 2 decimals.

| Field of `times` | Notes |
| --- | --- |
| `from`, `to`, `breakMinutes`, `breakFrom` | Moments in milliseconds. `to` is null while somebody works |
| `date`, `week` | The day it belongs to, and the Monday. Over midnight: the day with most of it |
| `status` | Group `time` |
| `unpaid`, `runId` | `unpaid` is false once it is in an approved run or not accepted |
| `source` | `clock` or `typed` |
| `original`, `decisionNote`, `objection`, `note` | |

## Limits for developers

- Public holidays are in code. A day that the president declares for one year is not known
- `hoursReview` reads all employees and one week of everybody. Fine for hundreds
- At most 50 times are approved at once
- A pay run and its times are one transaction, so thousands of times in one run become slow
