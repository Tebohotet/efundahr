// A statement of account: every invoice and payment of a business in a period, and what is still open. Pure, no database.
import type { InvoiceDoc } from './billing';

export interface StatementRow { date: string; what: string; number: string; chargeCents: number; paidCents: number; balanceCents: number }
export interface Statement { from: string; to: string; openingCents: number; rows: StatementRow[]; closingCents: number; lateCents: number }

/** What was paid on or before that day. */
const paidBy = (x: InvoiceDoc, date: string) => x.status === 'paid' && !!x.paidOn && x.paidOn <= date;

/** A cancelled invoice is not on it: nobody has to pay it. */
export function statementOf(all: InvoiceDoc[], from: string, to: string): Statement {
  const invoices = all.filter((x) => x.status !== 'void' && x.issuedOn <= to);
  const moves = invoices.flatMap((x) => [
    { date: x.issuedOn, what: `Invoice, ${x.from} to ${x.to}`, number: x.number, chargeCents: x.totalCents, paidCents: 0 },
    ...(paidBy(x, to) ? [{ date: x.paidOn!, what: 'Payment, thank you', number: x.number, chargeCents: 0, paidCents: x.totalCents }] : []),
  // On one day the invoice comes before its payment.
  ]).sort((a, b) => a.date.localeCompare(b.date) || a.paidCents - b.paidCents || a.number.localeCompare(b.number));
  let balance = 0;
  let openingCents = 0;
  const rows: StatementRow[] = [];
  for (const m of moves) {
    balance += m.chargeCents - m.paidCents;
    if (m.date < from) openingCents = balance;
    else rows.push({ ...m, balanceCents: balance });
  }
  const lateCents = invoices.filter((x) => !paidBy(x, to) && x.dueOn < to).reduce((n, x) => n + x.totalCents, 0);
  return { from, to, openingCents, rows, closingCents: balance, lateCents };
}
