# Bank files

An approved pay run becomes a file for the business's own internet banking. eFundaHR has no connection to a bank and moves no money.

| File | What |
| --- | --- |
| `bank/bankFiles.ts` | `savePayingAccount`, `makeBankFile` |
| `bank/layouts.ts` | The layouts and the file itself. Pure |
| `bank/xlsx.ts` | The smallest possible Excel file, no package |

## Layouts

A layout is data: a list of columns, headings, separator, date format and limits. A new bank is a new entry in `LAYOUTS`, its name in `bankLayouts` in the app, and a test.

| Layout | Where it comes from | Certain? |
| --- | --- | --- |
| `fnb` | FNB's payment CSV guide: 36 columns, `BInSol - U ver 1.00`, hash total | Structure yes, not loaded into FNB yet |
| `standardBank` | Business Online help, column mapping: lengths and `YYYYMMDD`. The business maps the columns | Fields yes, not loaded yet |
| `absa` | How another payroll product fills Business Integrator Online. The business maps the columns | Not from Absa itself |
| `capitec` | Described by a Capitec customer | Not from Capitec itself. Capitec publishes no layout |
| `own` | Nedbank and Investec show or send each customer their columns | Depends on what was typed |
| `general` | Our own list with headings | For paying by hand |

::: warning
No layout was tested in a real bank yet. When one was, write it here with the date.
:::

### FNB hash total

All account numbers in the file plus the paying account, last 12 digits, filled with zeros in front. The test uses a published example.

## Rules

- Only an approved run, and only people with verified bank details.
- **Nobody twice.** `payRuns/{runId}/bankFiles/{n}` lists who is in each file. A new file takes only the others. The check and the new entry are one transaction.
- A file can be made again with `fileId`. It uses the bank details of that moment, which are always checked by a second person.
- Names keep only letters, digits, space, `.` and `-`. A name can therefore not become a formula or an extra column.
- The full paying account is in `system/payingAccount` (server only). The business record has the bank and the last 4 digits.
- `sameAccount` in the answer names people who share an account.

## Sources

- [FNB: Payment CSV import guide](https://www.online.fnb.co.za/rhelp_0_15/OBE_SA_Downloads/Downloads/Payments/Payment_CSV_Import_Guide_SA.pdf) and a [worked example](https://ezeflow.co.za/guides/fnb-bulk-payment-csv)
- [Standard Bank: column mapping](https://secure.businessonline.standardbank.co.za/bebhelp/Funds_Transfer/excel_help_col_mapping.html)
- [AllWage: Absa BIO](https://help.allwage.com/modules/payroll/bank-payments/absa-bio)
- [Xero community: Capitec columns](https://productideas.xero.com/forums/967139-purchase-orders-bills-inventory/suggestions/50591132-batch-payment-export-payment-file-into-fnb-forma)
- [Nedbank: importing batch payments](https://businessbanking.nedsecure.co.za/TrainingPages/steps/Import%20batch%20paym%20CSV%20format/Import%20batch%20paym%20CSV%20format.htm)
