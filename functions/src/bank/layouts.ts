// The file with payments that a business loads into its own internet banking. Every bank has its own layout, so a
// layout is a list of columns and a few choices. Pure: no database, no clock. No money moves here.
import { xlsx, type Cell } from './xlsx';

export const COLUMNS = {
  name: 'Account holder', account: 'Account number', branch: 'Branch code', type: 'Account type (1 current, 2 savings)', amount: 'Amount',
  theirRef: 'Reference for the employee', ownRef: 'Reference for the business', date: 'Payment date', bank: 'Bank name', empty: 'Empty column',
} as const;
export type Column = keyof typeof COLUMNS;

export const DATE_FORMATS = ['YYYYMMDD', 'YYYY-MM-DD', 'DD-MM-YYYY', 'DD/MM/YYYY'] as const;

export interface Layout {
  columns: Column[];
  headings: boolean;
  file: 'csv' | 'xlsx';
  separator: ',' | ';';
  date: (typeof DATE_FORMATS)[number];
  /** The longest text the bank takes. */
  max?: Partial<Record<Column, number>>;
  /** The largest amount of one payment. */
  maxCents?: number;
}

const csv = { headings: false, file: 'csv', separator: ',', date: 'YYYYMMDD' } as const;
/** FNB's template has 36 columns: 7 for the payment, the rest for messages by email, fax and SMS. */
const FNB_WIDTH = 36;
const FNB_HEADINGS = [
  'RECIPIENT NAME', 'RECIPIENT ACCOUNT', 'RECIPIENT ACCOUNT TYPE', 'BRANCHCODE', 'AMOUNT', 'OWN REFERENCE', 'RECIPIENT REFERENCE',
  ...[1, 2, 3, 4, 5].flatMap((n) => ['NOTIFY', 'ADDRESS', 'SUBJECT'].map((w) => `EMAIL ${n} ${w}`)),
  ...[1, 2].flatMap((n) => ['NOTIFY', 'CODE', 'NUMBER', 'SUBJECT'].map((w) => `FAX ${n} ${w}`)),
  ...[1, 2].flatMap((n) => ['NOTIFY', 'CODE', 'NUMBER'].map((w) => `SMS ${n} ${w}`)),
];

/** Where each layout comes from is in developer-site/overview/bank-files.md. */
export const LAYOUTS = {
  fnb: { ...csv, columns: ['name', 'account', 'type', 'branch', 'amount', 'ownRef', 'theirRef'], date: 'DD-MM-YYYY', max: { name: 20 } },
  // Business Online reads a spreadsheet, and the business says once which column is what.
  standardBank: { ...csv, file: 'xlsx', headings: true, columns: ['account', 'name', 'branch', 'amount', 'theirRef', 'date'], max: { account: 13, name: 30 } },
  absa: { ...csv, columns: ['account', 'name', 'branch', 'amount', 'theirRef'], max: { name: 30 } },
  capitec: { ...csv, columns: ['branch', 'account', 'amount', 'theirRef', 'ownRef', 'name'], max: { name: 16 }, maxCents: 999_999_99 },
  general: { ...csv, headings: true, columns: ['name', 'bank', 'branch', 'account', 'type', 'amount', 'theirRef', 'ownRef', 'date'], date: 'YYYY-MM-DD' },
} as const satisfies Record<string, Layout>;
export type LayoutId = keyof typeof LAYOUTS | 'own';

/** A layout the business describes itself: Nedbank and Investec, for example, show each customer which columns they expect. */
export function ownLayoutFrom(p: Record<string, unknown>): Layout | string {
  const picked = Array.from({ length: 9 }, (_, i) => String(p[`col${i + 1}`] ?? '').trim());
  const columns = picked.slice(0, picked.findLastIndex((c) => c !== '') + 1);
  if (columns.some((c) => !Object.hasOwn(COLUMNS, c))) return 'Fill in the columns without a gap. Use "Empty column" for one that stays empty.';
  for (const c of ['account', 'branch', 'amount'] as const) if (!columns.includes(c)) return `The file needs the column "${COLUMNS[c]}".`;
  if (new Set(columns.filter((c) => c !== 'empty')).size !== columns.filter((c) => c !== 'empty').length) return 'A column is chosen twice.';
  const date = DATE_FORMATS.find((d) => d === p.dateFormat) ?? 'YYYYMMDD';
  return { columns: columns as Column[], headings: p.headings === 'yes', file: p.fileType === 'xlsx' ? 'xlsx' : 'csv', separator: p.separator === 'semicolon' ? ';' : ',', date };
}

export interface Payment {
  name: string;
  bank: string;
  branchCode: string;
  account: string;
  type: 'cheque' | 'savings';
  cents: number;
  theirRef: string;
  ownRef: string;
}

/** Banks refuse or damage other letters. It also keeps a name from becoming a formula or an extra column. */
export const bankText = (s: string, max: number): string =>
  s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^A-Za-z0-9 .-]/g, ' ').replace(/\s+/g, ' ').replace(/^[ .-]+/, '').slice(0, max).trim();
/** A decimal point, no spaces, no R. */
const rand = (cents: number): string => `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
function dateText(d: string, format: Layout['date']): string {
  const [y, m, day] = d.split('-');
  return format.replace('YYYY', y).replace('MM', m).replace('DD', day);
}

/** FNB adds up all account numbers, its own included, and compares the last 12 digits. */
export const fnbHash = (own: string, accounts: string[]): string =>
  accounts.reduce((sum, a) => sum + BigInt(a), BigInt(own)).toString().slice(-12).padStart(12, '0');

export interface BankFile {
  extension: 'csv' | 'xlsx';
  type: string;
  bytes: Buffer;
}

/** The file, or a text that says why it cannot be made. */
export function bankFile(id: LayoutId, layout: Layout, ownAccount: string, date: string, payments: Payment[]): BankFile | string {
  for (const p of payments) {
    if (layout.max?.account && p.account.length > layout.max.account) return `The account number of ${p.name} is too long for this bank file.`;
    if (layout.maxCents && p.cents > layout.maxCents) return `The amount for ${p.name} is more than this bank file allows. Pay it by hand.`;
  }
  const value = (p: Payment, c: Column): Cell => {
    if (c === 'amount') return layout.file === 'xlsx' ? p.cents / 100 : rand(p.cents);
    const text = { name: p.name, account: p.account, branch: p.branchCode, type: p.type === 'savings' ? '2' : '1', theirRef: p.theirRef, ownRef: p.ownRef, bank: p.bank, empty: '', date: '' }[c];
    return c === 'date' ? dateText(date, layout.date) : bankText(text, layout.max?.[c] ?? (c === 'name' ? 30 : 20));
  };
  const rows: Cell[][] = payments.map((p) => layout.columns.map((c) => value(p, c)));
  if (id === 'fnb') {
    rows.unshift(['BInSol - U ver 1.00'], [dateText(date, layout.date)], [ownAccount, fnbHash(ownAccount, payments.map((p) => p.account))], FNB_HEADINGS);
    rows.forEach((r) => r.push(...Array<string>(FNB_WIDTH - r.length).fill('')));
  } else if (layout.headings) rows.unshift(layout.columns.map((c) => COLUMNS[c]));
  return layout.file === 'xlsx'
    ? { extension: 'xlsx', type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', bytes: xlsx(rows) }
    : { extension: 'csv', type: 'text/csv', bytes: Buffer.from(rows.map((r) => `${r.join(layout.separator)}\r\n`).join('')) };
}
