# Bank file

A bank file has all payments of one approved pay run. You load it into your bank, so nobody has to type account numbers. **eFundaHR never sends money.** The payments only go out when you release them in the bank.

::: warning
Test with your bank first: load a file with one small payment to an account of your own. Banks change their import screens, and only your bank can confirm the layout.
:::

## Once: the account you pay from

An administrator opens **Company**, **Account you pay from**, and chooses the bank file.

| Your bank | Choose | In the bank |
| --- | --- | --- |
| FNB, Online Banking Enterprise | FNB | Import payments, CSV |
| Standard Bank, Business Online | Standard Bank | Set up the columns once: A account number, B account name, C branch number, D amount, E statement reference, F date. Tick that the file has headings |
| Absa, Business Integrator Online | Absa | Set up the columns once: account number, name, branch code, amount, description. No headings |
| Capitec Business | Capitec | Import payments, CSV. If it is refused, ask Capitec for the column order and use **Another bank** |
| Nedbank, Investec and every other bank | Another bank | The import screen or your banker shows the columns. Fill in the same order |
| A bank that cannot import a file | A plain list | Pay by hand from the list |

With **Another bank** you choose up to 9 columns, CSV or Excel, headings or not, and how dates look.

The people you pay can be at any South African bank.

## For every pay run

1. Open the approved pay run and choose **Bank file**.
2. Load it into your bank.
3. Compare: the bank must show **the same number of payments and the same total** as eFundaHR. If not, do not release it.
4. Release the payments in the bank. Best is that somebody else does this.

Do not open and save a CSV file in Excel. Excel removes the zeros at the start of account and branch numbers.

## Who is in it

- Only people whose [bank details](/people/bank-details) are verified. The others are named. When theirs are checked, choose **Bank file** again: the new file has only them.
- Nobody is in two files of the same run. To get a lost file again, choose it in the list. Never load the same file twice.
- eFundaHR warns when two people have the same account number.

Administrators and payroll officers can make a bank file. It contains full account numbers, so delete it after use. The activity log shows who made it.
