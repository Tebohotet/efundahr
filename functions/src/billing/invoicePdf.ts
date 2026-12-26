// Our invoice as a PDF, with the words, numbers and VAT that SARS asks for on a tax invoice.
import { sheet } from '../lib/sheet';
import { rands } from '../payroll/pdfText';
import type { InvoiceDoc } from './billing';

export const invoicePdf = (x: InvoiceDoc): Promise<Buffer> =>
  sheet(x.number, x.seller.name, (s) => {
    s.head(x.seller, x.seller.vatNo ? 'TAX INVOICE' : 'INVOICE', `${x.number}\nDate ${x.issuedOn}\n${x.status === 'paid' ? `Paid ${x.paidOn}` : x.status === 'void' ? 'CANCELLED' : `Pay before ${x.dueOn}`}`);
    s.party('For', x.buyer);
    s.title(`eFundaHR, ${x.from} to ${x.to}`);
    for (const l of x.lines) s.row(l.label, rands(l.cents));
    if (x.vatCents) {
      s.row('Without VAT', rands(x.totalCents - x.vatCents));
      s.row('VAT 15%', rands(x.vatCents));
    }
    s.row(x.vatCents ? 'Total with VAT' : 'Total', rands(x.totalCents), true);
    if (x.status === 'open') s.text(`Pay in the app under Plan and invoices, or by EFT with ${x.number} as the reference:\n${x.seller.bank}`);
  });
