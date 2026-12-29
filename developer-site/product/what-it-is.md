# What is eFundaHR?

eFundaHR is a system for HR, payroll, buying and payments, for small and medium businesses in South Africa. It runs in the browser, on Windows and on Android. One system serves many businesses, and none of them can see another.

## Who it was made for

| Business | Why it needs this |
| --- | --- |
| **iLapha**: rides and deliveries | Has staff on a salary, transport businesses with drivers on a wage, and cash refunds that somebody must pay by hand |
| **CatholicSA**: parishes | Most people are volunteers, but a secretary or cleaner is paid. A parish asks for prices for a roof or a year of cleaning |
| **eFundaSA**: learning for schools | Has teachers and support people, whose work in the app can be counted |
| **Any other business** | Can start by itself, without one of these apps |

## The four parts

A business switches on what it uses. The names are the ones in the app, under **Company**.

| Part | In the code | What it does |
| --- | --- | --- |
| People and pay | `hr` | Jobs, people, papers, hours, pay runs, payslips, SARS |
| Tenders | `procurement` | Quick quotes for something small, tenders for something big |
| Suppliers and refunds | `payments` | Suppliers, contracts, finished work, invoices, refunds |
| Staff transport | `transport` | Who is picked up for work, by which driver, with papers that are in order |

## What goes in and what comes out

| Goes in | Comes out |
| --- | --- |
| Applications, IDs, contracts, permits | People who may start work, and a warning when a paper ends |
| Salary, hours, overtime, bonus | Payslips, and a file for the bank |
| Approved pay runs | The amounts for the EMP201 of each month |
| Prices from suppliers | A choice with a reason, that can be explained later |
| Invoices and finished work | Payments that somebody else approved, with proof |

## Three ideas behind everything

1. **Nobody does it alone.** Who prepares a pay run, a payment or an award does not approve it. When there is really nobody else, one person may confirm that, and the log shows it.
2. **What was approved never changes.** A payslip looks the same in five years. A mistake is corrected in the next pay run.
3. **Private numbers stay in one place.** ID numbers, tax numbers and bank accounts are typed into eFundaHR by the person they belong to. No other app sends or gets them, and every look at them is written down.

## How it fits with the other apps

```
iLapha, CatholicSA, eFundaSA           eFundaHR                       Outside
----------------------------           --------                       -------
"This person is paid"        ------->  record, papers, bank details
"The role ended"             ------->  an administrator decides
"This refund is owed"        ------->  approval, then a payment
                             <-------  how far the person is
                                       bank file          --------->  your bank
                                       amounts of a month --------->  SARS eFiling
```

The last two arrows are people: they load the file at the bank, and type the amounts on eFiling.

## What it is not

- **Not a bank.** It never sends money.
- **Not a tax adviser or a lawyer.** Let a payroll practitioner check the first pay run.
- **Not finished.** It has no leave, no IRP5 certificates and EMP501, and no signing of contracts in the app. IRP5 and EMP501 are needed before May 2027.
- **Not tested with real people yet.** So far only with made-up data. See [Limits](/plug-and-play/limits).

## Words we use

| Word | Meaning |
| --- | --- |
| Pay run | The list of everybody who is paid for one period |
| Bank file | A file with many payments, that you load into your bank |
| PAYE | Income tax that the employer takes off the pay |
| UIF | Unemployment insurance. The person and the business both pay |
| SDL | Skills levy. Only the business pays, and only when it must |
| EMP201 | The declaration of PAYE, UIF and SDL to SARS, every month |
| EMP501, IRP5 | The declaration of the year, and the certificate for each person |
| Tender | Asking suppliers for a price in a formal way, with a panel that scores |
| Tenant | The word in the code for one business |
