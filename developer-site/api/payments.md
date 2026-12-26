# API: payments

For a refund that your app cannot pay back by itself, such as a cash trip in Ilapha. eFundaHR gets the approval, the bank details and the payment. Needs the part **Suppliers and refunds**.

## Send one

`POST /v1/payments`

```json
{
  "externalRef": "refund/9",
  "name": "Sipho Rider",
  "amountCents": 8500,
  "reference": "Trip 77",
  "reason": "Trip cancelled after paying",
  "phone": "0821234567"
}
```

| Field | Needed | Notes |
| --- | --- | --- |
| `externalRef` | Yes | Your own id of the refund |
| `name` | Yes | Who gets the money |
| `amountCents` | Yes | A whole number of cents, at least 100. R85 is `8500` |
| `reference` | Yes | At most 40 characters. The person sees it at the bank |
| `reason` | Yes | The approver reads it |
| `email`, `phone` | No | To reach the person |

Bank details are refused: the person types them in eFundaHR.

```json
{
  "id": "Zt4...", "externalRef": "refund/9", "number": "P0002", "status": "submitted", "amountCents": 8500, "paidOn": null,
  "bankDetails": "missing",
  "link": "https://efundahr-prod.web.app/#/bank/...", "linkDays": 14
}
```

**Show `link` only to the person who gets the money.** Whoever has it can type an account number. Do not write it in a log.

Sending the same `externalRef` again never makes a second payment. While there are no bank details the answer has a **new** link, and the older one stops. Another amount gives [409](/api/errors).

## Ask how far it is

`GET /v1/payments/{id}` or `GET /v1/payments?externalRef=refund/9`

| `status` | Do this in your app |
| --- | --- |
| `submitted`, `draft`, `approved` | Show "being paid" |
| `paid` | Mark the refund as paid, with `paidOn` |
| `cancelled` | Somebody stopped it. Ask the business |

`paid` can go back to `approved` when the bank returns the money. Ask once a day for open refunds; there are no messages to your app yet.

## Do not send

- A refund that Paystack or another provider pays back to the card. Then the person gets it twice.
- Commission of drivers. Ilapha pays that itself.
