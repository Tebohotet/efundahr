# Security and POPIA

Not legal advice. A privacy lawyer must review the agreements before real people are added.

## Who can read what

| Data | App reads it directly | Through a function (logged) |
| --- | --- | --- |
| Employee details and statuses | Administrator, payroll, the employee (own) | |
| Salaries (`payDetails`) | Administrator, payroll | |
| Pay runs | Administrator, payroll, approver | |
| ID and tax numbers | Nobody | Administrator |
| Full bank details | Nobody | Administrator |
| Papers | Nobody | Administrator, the employee (own) |
| Audit log | Administrator | |
| Chats | The people in the chat | |
| Reported messages | Nobody | Administrator, not about themselves |
| Applications | The applicant | Administrator, the panel of that job |
| Scores and reasons | Nobody | Administrator, the panel after their own score |
| Bids and prices | The bidder | Administrator, procurement officer and panel, after two people opened the bids |
| Bank details of suppliers and refunds | Nobody; last 4 digits for administrator, procurement, payroll | Administrator, logged |
| Our invoices to a business | Administrator, viewer, eFundaHR staff | The same. They have a number of people, no names |
| API key hashes | Nobody | |

## Rules we do not break

1. **Nobody checks their own work.** Bank details need a second administrator, and a pay run needs someone who did not work on it. A lone administrator must confirm, and the log records it.
2. **A check belongs to one version.** `decideDocument`, `decideBank` and `decidePayRun` refuse when the paper, the account or the run changed after it was opened.
3. **Private numbers never go into logs**, error messages, the API or the employee record. Tests check this.
4. **No download links for papers.** A link works for anyone who has it.
5. **No device cache.** Firestore persistence is off, because the computer may be shared.

6. **A chat stays inside its business.** See [Chat](/overview/chat). Whoever manages the Firebase project can read messages in the console, so keep that group small.

7. **People type their own private numbers.** They cannot read them back, and after the ID was checked they cannot change them.
8. **An API key can invite people**, so a leaked key can make a login. That login sees one empty record and can chat with administrators and payroll, but cannot be paid without the checks of two people. Stop a leaked key at once.

9. **An invitation link opens only an empty record**, once, for 7 days. The server keeps a hash. Whoever used it still needs the checks of two people before they can be paid, and the administrators see the email address.
10. **Location is never used for hours.**

11. **A partner app says who somebody is, never what they may do.** Its ticket works once, for 2 minutes, and opens one business for 8 hours. An account that was used before is joined only after its owner signed in here. See [Partner apps](/api/partner-apps).

## Still to decide

- How long to keep records of people who left. Applications are deleted after one year: a lawyer must confirm it. The same for bids
- The operator agreement between eFundaHR and each business
- Whether checks on criminal records will be done, and by which authorised company
- App Check (stops other programs from calling the functions): switch it on before going live
