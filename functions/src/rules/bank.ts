// Bank details. bankFrom and maskAccount come from Ilapha (functions/src/rules/payouts.ts).

export const SA_BANKS = [
  'Absa', 'Access Bank', 'African Bank', 'Al Baraka Bank', 'Bank Zero', 'Bidvest Bank', 'Capitec', 'Capitec Business', 'Discovery Bank', 'FNB', 'HBZ Bank',
  'Investec', 'Nedbank', 'Old Mutual', 'Postbank', 'Sasfin', 'Standard Bank', 'TymeBank', 'Other bank',
] as const;

export interface BankDetails {
  holder: string;
  bank: string;
  branchCode: string;
  account: string;
  type: 'cheque' | 'savings';
}

/** Checks bank details. Returns them cleaned, or why they cannot be saved. Kept as text: leading zeros matter. */
export function bankFrom(p: Record<string, unknown>, demo = false): BankDetails | string {
  const holder = String(p.holder ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);
  if (holder.length < 2) return 'Whose name is the account in?';
  const bank = String(p.bank ?? '');
  if (!(SA_BANKS as readonly string[]).includes(bank)) return 'Choose the bank.';
  const branchCode = String(p.branchCode ?? '').replace(/\D/g, '');
  if (!/^\d{6}$/.test(branchCode)) return 'The branch code has 6 digits.';
  const account = String(p.account ?? '').replace(/\D/g, '');
  if (!/^\d{7,13}$/.test(account)) return 'The account number has 7 to 13 digits.';
  if (demo && !account.startsWith('0000')) return 'This is the demo: never type a real account number. Use one that starts with 0000, like 0000123456.';
  return { holder, bank, branchCode, account, type: p.type === 'savings' ? 'savings' : 'cheque' };
}

/** "****1234" for screens, messages and the audit log. */
export const maskAccount = (account: string): string => `****${account.slice(-4)}`;
