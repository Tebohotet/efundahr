# Plans and fees

How a business starts by itself, and how we charge it. The code is in `functions/src/billing` and `app/lib/features/billing`. This is only what businesses owe **us**. Salaries, suppliers and refunds go through the bank of the business and never through Paystack.

| Path | What | Who reads it |
| --- | --- | --- |
| `platform/prices` | Prices, planned prices, whether sign-up is open, the terms | Everybody |
| `platform/seller` | Who we are on an invoice | Staff |
| `platform/counters` | The last invoice number, for all businesses together | Nobody |
| `platformLog/{id}` | Changes of prices | Staff |
| `tenants/{t}.billing` | `trialEndsOn`, `nextOn`, `day`, `dueOn`, `stop`. Without it a business pays nothing | Members |
| `tenants/{t}.suspendedFor` | `billing`, `stopped` or `staff` | Members |
| `tenants/{t}/invoices/{EF00001}` | The invoice as it was sent | Administrator, viewer, staff |
| `feePayments/{reference}` | A payment page that was opened | Nobody |

A price has `companyCents` (for every business), `modules` (extra for a part) and `perPersonCents` (extra for each active person). Zero is not on the invoice.

No price is in the code. Staff fill them in under **Prices**. Until then nothing is charged and sign-up is closed.

## Every night

`billingNightly` runs at 02:30 from `europe-west1`:

1. `nextOn` is today or earlier: an invoice for that month, or the end when the business wanted to stop. The number and the date move in one transaction, so running it twice makes one invoice.
2. `dueOn` is 14 days ago: `suspended` with `suspendedFor: billing`.

`TRIAL_DAYS`, `DUE_DAYS`, `GRACE_DAYS` and `NOTICE_DAYS` are in `plans.ts`. The emulators do not run schedules.

## Rules that must stay

1. **Suspended is read-only, never closed.** An employee must always reach a payslip.
2. **Only `settle` closes an invoice.** It opens a business again when billing closed it, and never when staff did.
3. **Believe only the provider.** `paystackHook` takes just the reference from a message and asks Paystack with `transaction/verify`. The amount and currency must be the same as ours. So a false message does nothing. It also means that we do not use the signature: Paystack is replacing [the header it uses for that](https://paystack.com/docs/v2/developer-tools/integration/webhooks).
4. **Starting needs a proven email address.** Otherwise somebody could start with the address of somebody else.
5. **An invoice never changes.** A mistake is cancelled, and a new one is made.

## The PDFs

`functions/src/lib/sheet.ts` has the look of every PDF: the head, blocks, tables, totals and the foot of each page. It has two looks:

| Look | For | Colours |
| --- | --- | --- |
| `EFUNDASA` | Our invoices and statements | The brand of eFundaSA, with the logo from `functions/assets` |
| `BUSINESS` | Payslips and payment slips | The eFundaHR app, with the name of the business |

The brand comes from `developer-site/design/brand-and-logo.md` in the efundasa repo. Change it there first. A business cannot add its own logo yet.

## Another provider

`paystack.ts` has the interface `PaymentProvider`: `start` gives a page, `look` says whether it is paid. PayGate can be a second file with the same two functions.

## Trying it

- **On the emulators** the key is `none`, and **Pay online** marks the invoice as paid at once. That works only in a project that starts with `demo-`.
- **With the test mode of Paystack:** put your `sk_test_` key in `functions/.secret.local`. The hook cannot reach your computer, so choose **I have paid** after paying.

## Limits

- No card that is charged every month, no discounts, no yearly plan, no part of a month
- An invoice that is paid twice is written in the error logs. Pay it back by hand in Paystack
- Notices are in the chat only. A business that never opens the app does not see an invoice, so phone them
- A credit note for a paid tax invoice is made outside eFundaHR
