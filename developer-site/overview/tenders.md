# Tenders

From a need to the chosen supplier. The code is in `functions/src/procurement` and `app/lib/features/tenders`.

## One system, two modules

HR and procurement are modules of the same platform, not two systems. They share accounts, businesses, papers, second-person checks, chat and logs. `tenants/{t}.modules` says what is on (`functions/src/lib/modules.ts`); a business without the field has `hr`.

`requireModule` is in every function that **starts** something: a new employee, job, pay run or tender. Finishing what exists always works, so switching off never blocks somebody's pay.

What is separate is the access. The role `buyer` opens no employee, salary or ID number, and payroll opens no tender. Test both when you add something.

## Where it is

| Path | What | Who reads it |
| --- | --- | --- |
| `tenants/{t}/tenders/{id}` | The tender, who opened it, bids set aside, the award | Nobody directly: `listTenders`, `tenderReview` |
| `.../questions/{q}` | Questions, without who asked | Nobody directly |
| `.../reviews/{uid}` | Scores of one panel member for all bids, or a conflict | Nobody directly |
| `publicTenders/{id}` | The tender while it is open, with answered questions | Everybody, or only invited suppliers |
| `tenderInvites/{tender}_{email}` | One invited supplier | That person, with a proven email address |
| `bids/{tender}_{uid}` | A bid with the price | The bidder |
| `people/{uid}.company` | The business of the bidder, for the next bid | The person |
| Storage `tenants/{t}/tenders/{id}/`, `bids/{tender}/{uid}/` | Files | Nobody: `openTenderFile`, `openBidPaper` |

## Rules that must stay

1. **Sealed until opened.** Before `openedAt` is set, no function, notice or log entry of a business may contain the name, uid or price of a bidder. That is why a question is stored without a person, why sending a bid is not in the activity log, and why the business is not in the chat of a bid. A test looks for the name everywhere.
2. **The server clock decides.** `saveBid` checks `closesAt` inside the transaction. The schedule that closes tenders is only for the lists.
3. **Two people open.** `openedBy` needs two, unless there is nobody else.
4. **Quality before price.** A panel member gets no price and no quotation until they scored every bid.
5. **A conflict is for the whole tender**, because bids are compared with each other. Being a bidder counts as one.
6. **Proposing and approving are two people**, and approval names the bid that was on the screen.
7. **The points are fixed after publishing**, and the closing time only moves to later.

Sealed means closed by the rules and functions. Somebody with owner access to the Firebase project can still read the database. Keep that to as few people as possible.

## Quick quotes

`quotes.ts` and `quoteRules.ts`: a price from at most 10 suppliers, with a link and without a login.

| Path | What | Who reads it |
| --- | --- | --- |
| `tenants/{t}/quotes/{id}` | The request, who was asked, and later the prices | Administrator, procurement |
| `.../answers/{key}` | A price before the comparison | Nobody |
| `quoteLinks/{hash}` | The link of one supplier | Nobody |

- `compare` copies `answers` into the request and changes the status in one transaction. Before that no notice, log entry or function answer has a price. A test looks for it everywhere.
- `tidyQuotes` runs with `tidyTendersOften`. `wakeOn` is the day after the last day.
- `chooseQuote` checks `tenants/{t}.quoteLimitCents`, asks for a reason with `whyNeeded`, and makes the supplier with `chosenBy`, so the rules of [Payments](/overview/payments) hold.
- A link works until somebody makes a new one. It shows only the own answer and whether it was chosen.

## Often

`tidyTendersOften` runs every 15 minutes from `europe-west1`: it closes tenders and deletes bids whose `forgetOn` is over. `KEEP_BIDS_DAYS` is 365 and must be confirmed by a lawyer. The emulators do not run schedules.

## Limits

- `tenderReview` and `listTenders` read everything at once. Fine for tens of bids and hundreds of tenders
- One account is one supplier. More people in one supplier needs a record of its own
- A file that was uploaded, but never sent with a bid, stays in Storage
- No preference points of the government, no order or contract. The winner goes on as a supplier in [Payments](/overview/payments)
