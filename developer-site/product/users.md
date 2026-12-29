# Who uses it

## In a business

One person can have more than one role. An administrator gives them under **Access**.

| Role | In the code | A normal day |
| --- | --- | --- |
| **Administrator** | `admin` | Adds people, checks papers and bank details, sets salaries, approves |
| **Payroll officer** | `payroll` | Plans shifts, prepares the pay run, makes the bank file, sends the EMP201 |
| **Approver** | `approver` | Looks at what somebody else prepared, and approves it or sends it back |
| **Procurement officer** | `buyer` | Asks for prices, keeps suppliers and contracts, asks for payments |
| **Employee** | `employee` | Opens a payslip, adds papers, clocks in and out |
| **Viewer (accountant)** | `viewer` | Opens the monthly declarations to SARS |

## Outside the business

| Who | What they do | Do they need an account? |
| --- | --- | --- |
| **Applicant** | Finds a job, applies, answers an interview or an offer | Yes, their own. It is theirs for life |
| **Supplier** | Bids for a tender, sends finished work, sees what was paid | Yes for a tender. No for a quick quote: a link is enough |
| **Driver** | Accepts trips for staff transport, and says who rode | Yes |
| **Somebody who gets money back** | Types a bank account on a page that opens with a link | No |

## Our own staff

eFundaHR staff (`platformAdmin`) add businesses, set prices and read error logs. They **cannot** see the people, pay or chats of a business.

## Who may do what

✓ means yes. **2nd** means: only when somebody else prepared it.

| | Admin | Payroll | Approver | Procurement | Employee | Viewer |
| --- | --- | --- | --- | --- | --- | --- |
| Add a person | ✓ | | | | | |
| See the list of people | ✓ | ✓ | | | own record | |
| Open an ID number or paper | ✓, logged | | | | own | |
| Check bank details | 2nd | | | | | |
| Set a salary | ✓ | | | | | |
| Prepare a pay run | ✓ | ✓ | | | | |
| Approve a pay run | 2nd | | 2nd | | | |
| Plan shifts | ✓ | ✓ | | | | |
| Approve hours | ✓, not own | | ✓, not own | | | |
| Open a payslip | ✓, logged | ✓, logged | | | own | |
| Mark the EMP201 as sent and paid | ✓ | ✓ | looks | | | looks |
| Ask for a payment | ✓ | | | ✓ | | |
| Approve a payment | 2nd | | 2nd | | | |
| Make a bank file | ✓ | ✓ | | | | |
| Write a tender | ✓ | | | ✓ | | |
| Approve the winner | 2nd | | | | | |
| Plan trips for staff | ✓ | | ✓ | | | |
| Drivers, vehicles and their papers | ✓ | | looks | ✓ | | |
| Change access, company, plan | ✓ | | | | | |

The server checks this for every change: `requireEditor` for the role, and `assertSecondPerson` or `assertNotInvolved` for the second person (`functions/src/lib`). The app only hides what somebody may not do.

## How many people do you need?

| Size | Who | What happens |
| --- | --- | --- |
| One person | The owner | Can do everything. Must confirm each time that nobody else can approve, and the log shows it |
| Two people | Both administrator | One prepares, the other approves. **This is what we advise as a minimum** |
| Bigger | Payroll, approver and procurement apart | The owner only looks and approves |
