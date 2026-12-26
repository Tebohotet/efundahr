# Payments

Money that is not pay: suppliers and refunds. The code is in `functions/src/payments` and `app/lib/features/payments`. No provider is called and no money moves: the result is a file for the bank, with the same [layouts](/overview/bank-files) as payroll.

| Path | What | Who reads it |
| --- | --- | --- |
| `tenants/{t}/payees/{id}` | A supplier or person, with the last 4 digits | Administrator, procurement, payroll |
| `tenants/{t}/payeeBanks/{id}` | The full account | Nobody directly: `openPayeeBank`, logged |
| `tenants/{t}/payments/{id}` | One invoice or refund | Those roles and the approver |
| `tenants/{t}/paymentFiles/{F0001}` | Which payments are in which bank file | The same |
| `payLinks/{hash}` | A link to type bank details | Nobody |

Ids of payees: `b_{uid}` for who won a tender, so that a second award is the same supplier, and `r_{payment}` for a refund from another app.

## Rules that must stay

1. **Three people:** who prepares, who approves, and who chose the supplier. `assertNotInvolved` knows all of them, and lets somebody go on alone only when nobody else has the role.
2. **What was seen is what is approved.** `decidePayment` gets the amount from the screen, and `decidePayeeBank` the version of the account.
3. **Nobody twice.** A payment has one `fileId`; a new file takes only payments without one. The same reference for the same payee is refused.
4. **Changed bank details are unchecked bank details**, also after a new name or a payment that came back.
5. **A link never shows or replaces an account.** It works only while the details are missing or not accepted, and once.
6. **No account number in a log, a notice, an API answer or an error.** Tests look for it.

## The interface for a provider

Paying through a provider can replace steps 3 to 5 for the user later. Keep `makePaymentFile` and `closePaymentFile` as the only two places where a payment leaves "approved". Paystack and PayGate stay for our own fees.

## Limits

- The page reads all payments of a business. Fine for a few thousand
- Records of paid refunds, with the account number, are not deleted yet. A lawyer and an accountant must say after how long
