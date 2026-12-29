# Scenarios

Seven stories with made-up people. Use them to understand the app, to show it to somebody, or to test it. The amounts come from the real calculation. Most of them you can do yourself in [the demo](https://efundahr-demo.web.app).

## 1. A driver on a wage, from iLapha

**Demo Cabs** has a new driver, Bongani. He gets R 9 800 a month.

| Day | Who | What happens |
| --- | --- | --- |
| Monday | Owner, in iLapha | Gives Bongani the role of driver. At **Is this person paid?** she chooses Yes. iLapha sends his name, email and role |
| Monday | Bongani | Sees "3 things before you can be paid" in iLapha, opens eFundaHR, types his ID number, and adds his ID and bank letter |
| Tuesday | Owner | The ID is not readable: **Not accepted**, with the reason |
| Tuesday | Bongani | Takes a new photo |
| Wednesday | Owner | Accepts the papers, adds the signed contract and fills in the salary |
| Wednesday | Second administrator | Compares the account with the bank letter, and accepts it |
| Wednesday | Owner | Changes him to **Active** |
| End of the month | Payroll | He is in the pay run by himself |

**His payslip**

| | |
| --- | --- |
| Basic pay | R 9 800.00 |
| PAYE | R 279.00 |
| UIF | R 98.00 |
| **Paid to him** | **R 9 423.00** |

**What iLapha never saw:** the ID number, the papers, the account number and the salary.

**Try it:** in the demo, open **People** as Employer. Bongani waits for a check.

## 2. The pay run of November

**Demo Cabs** pays four people. Zanele prepares, Musa approves.

| Person | Gross | PAYE | UIF | Paid |
| --- | --- | --- | --- | --- |
| Themba, dispatcher | R 12 000.00 | R 675.00 | R 120.00 | R 11 205.00 |
| Johan, driver on a wage | R 9 800.00 | R 279.00 | R 98.00 | R 9 423.00 |
| Nadia, bookkeeper | R 18 500.00 | R 1 845.00 | R 177.12 | R 16 477.88 |
| Willem, driver on a wage | R 9 800.00 | R 279.00 | R 98.00 | R 9 423.00 |
| **Together** | **R 50 100.00** | **R 3 078.00** | **R 493.12** | **R 46 528.88** |

Nadia pays less than 1% UIF, because UIF counts only up to a limit.

1. Zanele makes the run and sends it for approval.
2. She cannot approve it herself. The server says no, also when somebody calls the function without the app.
3. Musa looks and approves. In that same moment there are four payslips, and November gets its amounts for SARS.
4. Zanele downloads the bank file, and the owner releases it at the bank.
5. On 7 December at the latest, SARS gets R 4 565.24: PAYE R 3 078.00, UIF R 986.24 (both sides) and SDL R 501.00.

**What is written down:** `payrun.create`, `payrun.submit`, `payrun.decide` and `payrun.bankfile`, each with who and when.

## 3. A trip paid in cash, that never came

Anna paid R 120 in cash. The driver did not come.

| Who | What happens |
| --- | --- |
| Anna | Asks for her money back in iLapha |
| Demo Cabs, in iLapha | Approves it, and chooses **Pay by bank** |
| iLapha | Sends name, amount and reason to eFundaHR. Gets a link back |
| Anna | Opens the link and types her bank account. She needs no account in eFundaHR |
| Administrator | Checks the account. For a small refund, a name that matches is enough |
| Approver | Approves the payment |
| Payroll | Puts it in the next bank file, and says that it is paid |
| iLapha | Asks once a day, and shows Anna that it was paid |

**Why the link?** An account number in a chat or email can be changed by somebody else. Here only Anna types it.

**Never sent this way:** a card payment. The card company pays that back, and Anna would get it twice.

## 4. A parish that pays its secretary

A parish in CatholicSA has twelve people with a role. Eleven are volunteers.

1. The Super Admin gives Maria the role of secretary, and is asked **Is this person paid?**
2. For the volunteers the answer is **No**, and nothing leaves CatholicSA.
3. For Maria it is **Yes**. She fills in the rest in eFundaHR.
4. Two years later she stops. Her role is removed in CatholicSA.
5. The administrators of eFundaHR see a red line on her record. **She is still in the pay run**, because maybe she only changed to another job in the parish.
6. The administrator changes her to **Left**, with her last day. The last pay counts only the days she worked.

## 5. A school that must be painted

**Sunrise Academy** wants twelve classrooms painted in the holiday.

| Step | What happens |
| --- | --- |
| The tender | Lerato writes it. Points: experience 30, plan of work 10, price 60. After publishing they cannot change |
| Two suppliers | Ben bids R 64 000, Zandi R 58 500. Lerato sees that people are interested, but not who or how much |
| Closing time | Two people open the bids together |
| A conflict | Pieter knows Ben. He says so, and is out for this whole tender |
| Scoring | The others score the quality alone, before they see a price |
| The choice | Lerato proposes the winner with a reason. The administrator approves |
| The answer | Everybody who bid gets an answer |
| The work | The contract is made from the tender. Work is paid after somebody confirms that it was done |

Two years later somebody asks why that supplier was chosen. The reason, the points of the winner and who decided are still there. The bids themselves are deleted one year after the answer.

## 6. Somebody who is paid per hour

Johan is a gardener for R 48.50 an hour, Monday to Friday, 08:00 to 16:30.

| What happens | What eFundaHR does |
| --- | --- |
| He clocks in at 07:58 and out at 16:31 | Waits for approval |
| On Wednesday he forgets to clock out | Asks him the next time when he stopped, and marks it for the supervisor |
| He was planned on Thursday, but did not clock | A question for the supervisor: absent, ill, or forgot? |
| The supervisor takes off half an hour | Must give a reason. Johan gets a message, and can object |
| He works on Heritage Day | Counted apart, as a public holiday |
| Payroll makes the run | Approved hours are filled in by themselves, and never paid twice |

## 7. Somebody tries to steal

An email says: "We are Coast Plumbers, and we have a new bank account."

| What somebody tries | What stops it |
| --- | --- |
| Change the account of a supplier | It goes back to **Waiting for a check**. Nothing is paid until a second person says how they checked it |
| Change it and approve it alone | Refused: who saved it cannot accept it |
| Send the same invoice again | Refused: the number is known for this supplier |
| Send it with another number | The approver sees the same amount in red |
| Use the account of somebody who works there | The administrator sees a warning when opening the account |
| Send a lower invoice for approval, then raise it | Refused: a payment that was sent cannot change |
| Clean up the log afterwards | Not possible. Nobody can change or delete it in the app |

What it **cannot** stop: two people who work together, or somebody who releases another file at the bank. Look at the bank statement every month.

## Use these as a test

| Scenario | Try as, in the demo | You should see |
| --- | --- | --- |
| 1 | Employer, **People**, Bongani | Papers that wait for a check |
| 2 | Employer, **Pay runs** | Three approved runs, and one that waits |
| 2 | Employee | A payslip with DEMO across it |
| 2 | Accountant | The declarations of the last months |
| 3 | Employer, **Payments** | A refund for Anna Rider, waiting for approval |
| 7 | New colleague, then a real ID number | Refused. In the demo only made-up numbers work |
