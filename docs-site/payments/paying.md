# Paying suppliers and refunds

For everything that is not pay: an invoice, a refund, the rent. Find it in the account menu under **Payments**. Is it not there? An administrator switches on **Suppliers and refunds** under [Company](/admin/company-details#parts-you-use).

::: warning eFundaHR never sends money
It makes a file. You load it into your own bank and release it there.
:::

## The steps

1. **Ask.** An administrator or procurement officer chooses **New payment**, adds the invoice and chooses **Send for approval**.
2. **Approve.** An administrator or approver opens the invoice and chooses **Approve** or **Send back**.
3. **Make a bank file.** An administrator or payroll officer. All approved payments with [checked bank details](/payments/suppliers#checking-bank-details) are in it.
4. **Release it in your bank.**
5. **Say that it is paid.** Choose **It is paid** on the bank file. A supplier who won a tender gets a message.
6. **Keep the proof.** Open the payment for the [payment slip](/payments/contracts#proof-that-it-was-paid), and add the proof of your bank.

## Who may approve

Somebody who did not prepare the payment, and did not help to choose the supplier in a tender. When there is really nobody else, one person can confirm that, and the activity log shows it.

## What eFundaHR looks at

| It sees | It does |
| --- | --- |
| The same invoice number for the same supplier | Refuses it |
| The same amount for the same supplier | Shows it in red |
| Together more than the tenders were awarded for | Shows it in red |
| No invoice with it | Shows it in red |
| A running [contract](/payments/contracts), but no confirmed work | Shows it in red |

## When something goes wrong

- **The file got lost:** choose **Download again**. It has the same payments.
- **The file was never released:** choose **Not used**. The payments wait for a new file. Be sure: if the bank did pay, people get their money twice.
- **The bank sent the money back:** open the payment and choose **The bank sent it back**. The bank details must be checked again before the next file.

## Refunds from iLapha

When iLapha is connected, a refund that must be paid by hand comes here by itself. The rider gets a [link](/payments/getting-money) to fill in a bank account. Refunds that Paystack pays back to a card do not come here.

## Not possible

- Paying from the app, or seeing whether the bank paid
- A part of an invoice, or a credit note. Make one payment for the amount that is left
- VAT reports, accounts, or a link with your accounting program
- Payments outside South Africa
- Claims of employees for costs. Use "costs paid back" in the pay run
