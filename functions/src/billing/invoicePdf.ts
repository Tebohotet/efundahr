// Our invoice and statement as a PDF, in the brand of eFundaSA. With the words, numbers and VAT that SARS asks for on a tax invoice.
import { datesIn, dayText, EFUNDASA, openSheet, partyLines, type Party } from '../lib/sheet';
import { rands } from '../payroll/pdfText';
import type { InvoiceDoc, Seller } from './billing';
import type { Statement } from './statement';

const foot = (s: Seller) => [s.name, s.regNo && `Reg no ${s.regNo}`, s.email, s.phone].filter(Boolean).join('  ·  ');
const months = (from: string, to: string) => `${dayText(from, true)} to ${dayText(to, true)}`;
const buyer = (p: Party) => ({ name: p.name, lines: partyLines(p) });

export async function invoicePdf(x: InvoiceDoc): Promise<Buffer> {
  const kind = x.seller.vatNo ? 'Tax invoice' : 'Invoice';
  const s = await openSheet({ title: `${kind} ${x.number}`, author: x.seller.name, theme: EFUNDASA, footer: foot(x.seller) });
  s.head(x.seller, kind, [
    ['Number', x.number], ['Date', dayText(x.issuedOn)], x.status === 'paid' && x.paidOn ? ['Paid on', dayText(x.paidOn)] : ['Pay before', dayText(x.dueOn)],
  ], x.status === 'paid' ? { text: 'PAID', good: true } : x.status === 'void' ? { text: 'CANCELLED', good: null } : undefined);
  s.blocks([{ label: 'For', ...buyer(x.buyer) }, { label: 'What it is for', name: 'eFundaHR', lines: ['People, pay, tenders and payments', months(x.from, x.to)] }]);
  s.table(
    [{ label: 'Description', width: 235 }, { label: 'From', width: 80 }, { label: 'To', width: 80 }, { label: 'Amount', width: 100.28, right: true }],
    x.lines.map((l) => ({ cells: [l.label, dayText(x.from, true), dayText(x.to, true), rands(l.cents)] })),
  );
  s.totals([
    ...(x.vatCents ? [['Without VAT', rands(x.totalCents - x.vatCents)], ['VAT 15%', rands(x.vatCents)]] as [string, string][] : []),
    [x.vatCents ? 'Total with VAT' : 'Total', rands(x.totalCents)],
  ]);
  if (x.status === 'open') {
    s.box('How to pay', [['Online', 'In eFundaHR, under Plan and invoices'], ['By EFT', x.seller.bank], ['Reference', x.number]], 'Use the reference exactly like this, so that we see that it is yours. We never send new bank details in an email: call us when you are not sure.');
  }
  s.note(x.status === 'void' ? 'This invoice was cancelled. You do not have to pay it.' : 'Thank you for your business.');
  return s.done();
}

export async function statementPdf(x: Statement, seller: Seller, to: Party): Promise<Buffer> {
  const s = await openSheet({ title: `Statement ${x.from} to ${x.to}`, author: seller.name, theme: EFUNDASA, footer: foot(seller) });
  s.head(seller, 'Statement', [['From', dayText(x.from)], ['Until', dayText(x.to)]], x.closingCents <= 0 ? { text: 'NOTHING TO PAY', good: true } : x.lateCents ? { text: 'PAYMENT IS LATE', good: false } : undefined);
  s.blocks([{ label: 'For', ...buyer(to) }, { label: 'To pay', name: rands(x.closingCents), lines: [x.lateCents ? `Of this, ${rands(x.lateCents)} is late` : 'Nothing is late'] }]);
  s.table(
    [{ label: 'Date', width: 74 }, { label: 'Description', width: 183 }, { label: 'Invoice', width: 60 }, { label: 'Charged', width: 59, right: true }, { label: 'Paid', width: 59, right: true }, { label: 'Balance', width: 60.28, right: true }],
    [
      { cells: [dayText(x.from, true), 'Balance from before', '', '', '', plain(x.openingCents)], bold: true },
      ...x.rows.map((r) => ({ cells: [dayText(r.date, true), datesIn(r.what, true), r.number, r.chargeCents ? plain(r.chargeCents) : '', r.paidCents ? plain(r.paidCents) : '', plain(r.balanceCents)] })),
    ], { tight: true },
  );
  s.totals([['Charged', rands(x.rows.reduce((n, r) => n + r.chargeCents, 0))], ['Paid', rands(x.rows.reduce((n, r) => n + r.paidCents, 0))], ['To pay', rands(x.closingCents)]]);
  if (x.closingCents > 0) s.box('How to pay', [['Online', 'In eFundaHR, under Plan and invoices'], ['By EFT', seller.bank], ['Reference', 'The number of the invoice']]);
  s.note('All amounts are in rand. Do you see something that is not right? Tell us, and we look at it together.');
  return s.done();
}
/** In a column of amounts, without the R on every line. */
const plain = (cents: number) => rands(cents).replace('R ', '');
