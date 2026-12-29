# Workflows

Each one says who does what, which status comes next, and which functions do it. The full lists are under [Statuses](/reference/statuses) and [Cloud Functions](/reference/functions).

## The big picture

<ol class="flow">
<li><b>Hire</b>Job, panel, interview, offer</li>
<li><b>Onboard</b>Papers and bank details</li>
<li><b>Work</b>Clock, shifts, proof</li>
<li><b>Pay run</b>Prepare and approve</li>
<li><b>Bank and SARS</b>File, payslips, EMP201</li>
</ol>

A person who comes from another app starts at **Onboard**. A supplier has a road of its own: [payments](#_6-paying-a-supplier-or-a-refund).

## 1. Hiring somebody

<ol class="flow">
<li><b>Administrator</b>Writes the advert, chooses a panel, publishes</li>
<li><b>Applicant</b>Applies with papers and consent</li>
<li><b>Panel</b>Everybody scores alone, then they compare</li>
<li><b>Administrator</b>Shortlist, interview, offer</li>
<li><b>Applicant</b>Accepts: the record is made</li>
</ol>

| | |
| --- | --- |
| Statuses | Job: `draft` → `open` → `closed` → `filled`. Application: `submitted` → `shortlisted` → `interview` → `offered` → `hired` |
| Second person | The offer needs the score of somebody else |
| What can go wrong | A member of the panel knows the applicant: that person is out for this job |
| Functions | `saveJob`, `setJobStatus`, `saveApplication`, `saveReview`, `planInterview`, `makeOffer`, `answerOffer` |
| Forgotten after | One year after the answer |

More: [Jobs](/overview/jobs).

## 2. From a name to somebody who may start

<ol class="flow">
<li><b>Administrator or other app</b>Sends name, email and role</li>
<li><b>The person</b>Adds ID number, papers and bank details</li>
<li><b>Administrator</b>Accepts each paper, or says what is wrong</li>
<li><b>Second person</b>Compares the account with the bank letter</li>
<li><b>Administrator</b>Fills in the pay, changes to Active</li>
</ol>

| | |
| --- | --- |
| Statuses | Employee: `draft` → `onboarding` → `active`. Paper and bank details: `missing` → `pending` → `verified` or `rejected` |
| Needed for Active | Occupation, start date, ID number, ID, signed contract, bank letter, checked bank details. A permit with a last day for somebody on a passport |
| Second person | Bank details. Changing them starts the check again |
| Does not stop it | A missing tax number. It only warns |
| Functions | `saveEmployee`, `inviteEmployee`, `saveEmployeePrivate`, `documentUploaded`, `decideDocument`, `saveBank`, `decideBank`, `setEmployeeStatus` |

## 3. Hours

<ol class="flow">
<li><b>Payroll</b>Plans shifts</li>
<li><b>Employee</b>Clocks in and out</li>
<li><b>eFundaHR</b>Compares plan, clock and work done</li>
<li><b>Approver</b>Approves, changes with a reason, or refuses</li>
<li><b>Pay run</b>Takes the approved time once</li>
</ol>

| | |
| --- | --- |
| Statuses | Time: `running` → `waiting` → `approved` or `rejected`. The employee can object: `disputed` |
| For whom | People paid per hour. For a salary it is only a check, when an administrator wants that |
| Rule | The app never takes off time by itself. A quiet day is a question, not an accusation |
| Functions | `saveShifts`, `clock`, `hoursReview`, `decideTime`, `objectToTime` |

More: [Hours](/overview/hours).

## 4. A pay run

<ol class="flow">
<li><b>Payroll</b>New pay run, fills in what is different</li>
<li><b>eFundaHR</b>Works out PAYE, UIF, SDL and net pay</li>
<li><b>Payroll</b>Sends it for approval</li>
<li><b>Second person</b>Approves, or sends it back with a reason</li>
<li><b>eFundaHR</b>Makes payslips, adds to the EMP201</li>
<li><b>Payroll</b>Downloads the bank file</li>
<li><b>Your bank</b>Releases the money</li>
</ol>

| | |
| --- | --- |
| Statuses | `draft` → `submitted` → `approved`. Sent back: `draft`. Stopped: `cancelled` |
| Second person | Nobody who worked on it approves it |
| Never changes | After approval. Correct a mistake in the next run |
| What can go wrong | A salary changed after the draft: the new figures are shown first. A person without checked bank details stays out of the bank file |
| Functions | `createPayRun`, `savePayRunLine`, `submitPayRun`, `decidePayRun`, `makeBankFile`, `openPayslip` |

More: [Payroll](/overview/payroll), [Bank files](/overview/bank-files).

## 5. SARS, every month

<ol class="flow">
<li><b>eFundaHR</b>Adds up all approved pay runs of the month</li>
<li><b>Payroll</b>Types the amounts on eFiling</li>
<li><b>Payroll</b>Marks it as sent, with the reference</li>
<li><b>Payroll</b>Pays, by the 7th</li>
<li><b>Payroll</b>Marks it as paid</li>
</ol>

| | |
| --- | --- |
| Statuses | `open` → `declared` → `paid`. A pay run was added later: `changed`, send it again |
| Last day | The 7th of the next month, or the last business day before it |
| Not built yet | The EMP501 and IRP5 certificates |
| Functions | `declareEmp201`, `payEmp201` |

## 6. Paying a supplier or a refund

<ol class="flow">
<li><b>Procurement or other app</b>Asks for the payment</li>
<li><b>Supplier or person</b>Gives the bank details</li>
<li><b>Administrator</b>Checks the account</li>
<li><b>Second person</b>Approves the payment</li>
<li><b>Payroll</b>Makes the bank file</li>
<li><b>Payroll</b>Says that it is paid, adds the proof</li>
</ol>

| | |
| --- | --- |
| Statuses | `draft` → `submitted` → `approved` → `paid`. The bank sent it back: `approved` |
| Second person | Not who prepared it, and not who chose the supplier |
| What it stops | The same invoice twice. It shows the same amount twice, no invoice, or more than was agreed |
| With a contract | Work first: the supplier sends it, somebody confirms it, and then the payment is made |
| Functions | `savePayee`, `savePayeeBank`, `decidePayeeBank`, `savePayment`, `submitPayment`, `decidePayment`, `makePaymentFile`, `closePaymentFile` |

More: [Payments](/overview/payments).

## 7. Buying something

| | Quick quote | Tender |
| --- | --- | --- |
| For | Something small, up to R30 000 unless you change it | Something big, or for a long time |
| Who gives a price | Suppliers you send a link to | Everybody, or who you invite |
| Who sees a price before the end | Nobody | Nobody, not even who bids |
| Who opens it | It opens after the last day, or when you compare | Two people together |
| Who chooses | The buyer, with a reason when it is not the lowest | The panel scores, one person proposes, another approves |

<ol class="flow">
<li><b>Procurement</b>Writes what is needed</li>
<li><b>Suppliers</b>Send a price in time</li>
<li><b>Two people</b>Open the bids</li>
<li><b>Panel</b>Scores the quality, then the price counts</li>
<li><b>Administrator</b>Approves the winner</li>
<li><b>Procurement</b>Makes the contract</li>
</ol>

Functions of a tender: `saveTender`, `setTenderStatus`, `saveBid`, `openBids`, `scoreBid`, `proposeAward`, `decideAward`. Of a quick quote: `saveQuote`, `createQuoteLink`, `answerQuote`, `compareQuote`, `chooseQuote`.

More: [Tenders](/overview/tenders).

## 8. When somebody leaves

<ol class="flow">
<li><b>Other app or administrator</b>The role ends</li>
<li><b>eFundaHR</b>Tells the administrators, red line on the record</li>
<li><b>Administrator</b>Changes to Left, with the last day</li>
<li><b>Payroll</b>Last pay, for the days worked</li>
<li><b>Administrator</b>Suspends the login</li>
</ol>

Another app can never make somebody leave: it only asks. Until an administrator decides, the person **stays in the pay run**. The records stay for as long as the law asks.
