# Jobs

From advert to employee. The code is in `functions/src/jobs` and `app/lib/features/jobs`.

| Path | What | Who reads it |
| --- | --- | --- |
| `tenants/{t}/jobs/{id}` | The job, the points and the panel | Administrators, and the panel of that job |
| `tenants/{t}/jobs/{id}/reviews/{applicant}_{uid}` | Scores | Nobody directly |
| `tenants/{t}/jobs/{id}/decisions/{applicant}` | The reason | Nobody directly |
| `publicJobs/{id}` | The advert while it is open | Everybody, also without an account |
| `applications/{job}_{uid}` | The application | The applicant |
| `people/{uid}` | Name, phone and town, for the next application | The person |
| `limits/{hash}` | New accounts for each network and day | Nobody |
| Storage `applications/{job}/{uid}/` | Files | Nobody; `openApplicationPaper` |

Statuses: groups `job` and `application`.

## Rules that must stay

1. **Nothing internal in `applications`.** The applicant reads that document. Scores and reasons are under the job.
2. **`jobReview` decides what somebody sees.** No scores of others before your own, and nothing after a conflict. The app only shows what it gets.
3. **Nobody appoints alone.** `makeOffer` needs a score of somebody else.
4. **Points and papers are fixed after publishing.**
5. **One account for each person**, for life. Access to a business is a separate record, so nothing moves with somebody who leaves.

## Accounts for everybody

Signing up stays switched off in Firebase. `makeAccount` makes an account without a password, and the app sends the email to set one. So every account belongs to somebody who can read that mailbox, and nobody can take the address of a future administrator. The answer is always the same, so it does not tell who has an account. At most 20 a day from one network.

Before going live, switch on App Check. The limit alone does not stop a determined robot.

## From offer to employee

`answerOffer` does it in one transaction: the employee record, the login with the role Employee, the number of people found, and the status. Somebody who already has an employee record keeps it, and access that was suspended does not come back.

## Every night

`tidyJobsNightly` closes adverts after the last day, and deletes applications whose `forgetOn` is over: files, scores, reasons and the application. `KEEP_DAYS` is 365 and must be confirmed by a lawyer. Schedules do not exist in Johannesburg, so it is started from Belgium (`europe-west1`); the data does not move.

The emulators do not run schedules.

## Limits

- `jobReview` reads all applications of a job at once. Fine for hundreds
- `publicJobs` shows at most 500 jobs, and the search is in the app
- A web page of a job cannot be found by Google, because the address has a `#`
