# Cloud Functions

The app calls these with `HrApi.call(name, data)`. All of them check the role first, and every change is in the audit log.

| Function | Who | What |
| --- | --- | --- |
| `createTenant` | Staff | Adds a business and its first administrator |
| `setTenantStatus` | Staff | Trial, active or suspended |
| `updateTenant` | Admin | Company details |
| `addMember`, `updateMember` | Admin | Access, roles, suspend. Never your own |
| `saveEmployee` | Admin | Adds (no `employeeId`) or changes details |
| `inviteEmployee` | Admin | Gives the person a login for their own record, or connects the one they have. Answers `{uid, email, needsPassword}` |
| `createInviteLink` | Admin | A link for WhatsApp. Works once, 7 days, only for an empty record. Answers `{token, base, days}` |
| `openInviteLink`, `acceptInviteLink` | Anybody with the link | The business and first name; then the email address |
| `setEmployeeStatus` | Admin | Checks the allowed steps. `active` needs everything in order |
| `saveEmployeePrivate` | Admin, own | ID and tax numbers. After the ID was checked, the person can only add a missing tax number |
| `openEmployeePrivate` | Admin | Shows them. Logged |
| `documentUploaded` | Admin, own | After an upload: checks the real file type, marks it waiting |
| `openDocument` | Admin, own | Returns the file and logs the view |
| `decideDocument` | Admin, not own | Verified, rejected or not needed |
| `saveBank` | Admin, own | Status goes back to waiting |
| `openBank` | Admin | Full details and a `version` |
| `decideBank` | Admin, not the one who saved | Needs the `version` that was looked at |
| `savePayingAccount` | Admin | The account the business pays from, and the [bank file layout](/overview/bank-files) |
| `savePayDetails` | Admin | Salary or rate, tax, fixed deductions |
| `saveJob`, `setJobStatus` | Admin | Adverts. See [Jobs](/overview/jobs) |
| `makeAccount` | Anybody | An account for an applicant |
| `saveApplication`, `withdrawApplication`, `answerInterview`, `answerOffer` | The applicant | Their own application |
| `jobReview`, `saveReview` | Admin, panel | Applications and scores |
| `openApplicationPaper` | Applicant, admin, panel | A file. Logged for the business |
| `decideApplications`, `planInterview`, `makeOffer` | Admin, not with a conflict | Shortlist, interview, offer |
| `tidyJobsNightly` | Every night | Closes adverts, deletes old applications |
| `setModules` | Admin | Which [modules](/overview/tenders#one-system-two-modules) are on |
| `saveTender`, `setTenderStatus`, `addTenderFile`, `removeTenderFile`, `answerQuestion` | Admin, buyer | A tender until it closes. See [Tenders](/overview/tenders) |
| `saveBid`, `withdrawBid`, `askQuestion` | The bidder | Until the closing time |
| `listTenders`, `tenderReview` | Admin, buyer, panel | What they may see now |
| `openBids` | Two of admin, buyer, panel | After the closing time |
| `scoreBid` | Panel | Scores, or a conflict of interest |
| `setBidAside`, `proposeAward` | Admin, buyer | Comparing |
| `decideAward` | Another admin | The award |
| `openTenderFile` | Everybody, or who was invited | A document of a tender |
| `openBidPaper` | The bidder; admin, buyer, panel after the opening | A file of a bid. Logged for the business |
| `tidyTendersOften` | Every 15 minutes | Closes tenders, deletes old bids, compares quick quotes after the last day |
| `saveQuote`, `extendQuote`, `createQuoteLink`, `typeQuote`, `compareQuote`, `chooseQuote`, `cancelQuote` | Admin, buyer | [Quick quotes](/overview/tenders#quick-quotes) |
| `openQuoteLink`, `answerQuote` | Who has the link | The request, and the own price |
| `saveQuoteLimit` | Admin | The highest amount of a quick quote |
| `savePayee`, `savePayeeBank`, `createPayLink`, `addMoneyFile` | Admin, buyer | [Suppliers and people](/overview/payments). `savePayeeBank` also for who won a tender |
| `openPayeeBank`, `decidePayeeBank`, `setPayeeStatus` | Admin | The full account, the check, blocking |
| `openPayLink`, `savePayLinkBank` | Who has the link | Typing bank details, once |
| `savePayment`, `submitPayment`, `cancelPayment` | Admin, buyer | Asking for a payment |
| `decidePayment` | Admin, approver, not involved | Approve or send back |
| `makePaymentFile`, `closePaymentFile` | Admin, payroll | The bank file, and whether it was paid |
| `paymentReturned` | Admin | The bank sent it back |
| `saveContract` | Admin, buyer | A draft [contract](/overview/payments#contracts-and-work) |
| `setContract` | Admin; sending also buyer | For approval, approve (not who made it), send back, stop |
| `saveWork`, `addWorkFile` | The supplier, admin, buyer | Finished work |
| `openWorkFile` | The supplier; admin, buyer, approver, payroll | A document of work. Logged |
| `decideWork` | Admin, buyer, not who sent it | Confirmed (makes the payment), or not |
| `myContracts` | Signed in | Contracts, work and payments of this supplier |
| `openPaymentSlip` | The supplier; admin, buyer, approver, payroll | The slip, or a proof of the bank. Only when paid |
| `addPaymentProof` | Admin, payroll | The proof of the bank |
| `contractsNightly` | Every night | Warns before the end, and closes |
| `saveDriver`, `saveVehicle`, `setFleetStatus`, `addFleetPaper`, `openFleetPaper` | Admin, buyer | [Drivers and vehicles](/overview/transport) |
| `decideFleetPaper` | Admin, buyer, not who added it | Accepted with the last day, or not. "Not needed": admin |
| `saveTrip`, `repeatTrip`, `transportPeople` | Admin, approver | Planning trips |
| `stepTrip` | The driver; admin, approver | Accept, decline, who rode, finish. Cancel: not the driver |
| `myTrips` | Signed in, with a proven email address | The trips of a driver |
| `myTransport`, `savePickup` | Employee | The own transport, and the own pick-up place |
| `countTrips` | Admin, buyer, approver | Finished trips of a company, to compare with its invoice |
| `transportNightly` | Every night | Papers that end, and erasing places |
| `openMoneyFile` | Admin, buyer; invoices also approver, payroll | A document. Logged |
| `startBusiness` | Signed in, with a proven email address | A trial of 30 days. See [Plans and fees](/overview/billing) |
| `billingOverview`, `payInvoice`, `checkInvoice`, `setSubscription` | Admin | Also while the business is read-only |
| `openInvoice`, `openStatement` | Admin, viewer, staff | The PDF of an invoice, or of a period |
| `savePrices`, `setBilling`, `closeInvoice` | eFundaHR staff | Prices, who pays, an EFT |
| `paystackHook` | Paystack | Only a reason to ask Paystack |
| `billingNightly` | Every night | Invoices, and read-only |
| `saveTimeSettings` | Admin | Who clocks. See [Hours](/overview/hours) |
| `clock`, `objectToTime` | Own | In, break, back, out; and not agreeing |
| `saveTime` | Admin, own | Time that was not clocked |
| `decideTime` | Admin, approver, not own | Approved, changed or not accepted. Up to 50 at once |
| `saveShifts` | Admin, payroll | Plans or removes shifts |
| `hoursReview` | Admin, payroll, approver | One week of everybody, with questions |
| `countHelpdeskWork` | Trigger | Counts answers in the helpdesk |
| `createPayRun`, `refreshPayRun`, `cancelPayRun` | Admin, payroll | Draft only, except for making a new one |
| `savePayRunLine` | Admin, payroll | Hours, extra pay, deductions, or leave someone out |
| `submitPayRun` | Admin, payroll | To the approver. Answers `{status, changed}` |
| `decidePayRun` | Admin, approver, not who prepared it | Approved (makes the payslips), or back to draft with a reason |
| `makeBankFile` | Admin, payroll | The file with payments. Answers `{name, type, data, count, totalCents, date, waiting, sameAccount}` |
| `declareEmp201`, `payEmp201` | Admin, payroll | The [EMP201](/overview/emp201) of a month was sent, and SARS was paid |
| `openPayslip` | Admin, payroll, own | The PDF. Logged when it is not your own |
| `saveEarlierPay` | Admin | Pay of this tax year from before eFundaHR |
| `createApiKey`, `revokeApiKey` | Admin | Keys for other apps |
| `listPartners`, `savePartner`, `makePartnerKey` | Staff | [Partner apps](/api/partner-apps) |
| `ssoStart` | Anybody with a ticket | Checks the ticket of a partner. Answers with a session, or with a code for signing in once |
| `ssoLink` | The person | After signing in here once: joins this account to the person in the partner app |
| `chatPeople` | Every member | The people this person may start a chat with |
| `chatReportToBusiness` | Trigger | Gives a reported message to the administrators of the right business |
| `chatSend`, `chatStart` and the other `chat…` functions | See [Chat](/overview/chat) | From `efunda_chat_functions`. Not in the audit log |
| `api` | API key | The [HTTP API](/api/overview) |

"Own" is the employee the login belongs to. "Staff" is eFundaHR staff.

## When a lone administrator checks their own work

The function answers `failed-precondition` with details `{needsOverride: true}`. The app asks for confirmation and calls again with `override: true`. When someone else has the role, the answer is always no.

## Adding a function

1. Put pure rules in `src/rules` with a test.
2. Write the function in `src/<feature>`: guard first, then checks, then one transaction with `auditIn`.
3. Export it in `src/index.ts`.
4. Test it in `src/functions.test.ts`, including who may **not** use it.
5. Add the action to `auditLabels` in the app and to the [list of actions](/reference/logs).
