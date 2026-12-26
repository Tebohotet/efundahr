// Our invoice as a PDF, in the colours of the app. With the words, numbers and VAT that SARS asks for on a tax invoice.
import type { InvoiceDoc } from './billing';
import { print, rands } from '../payroll/pdfText';

const [INK, STONE, BRASS, PAPER] = ['#26241F', '#232C3A', '#A9822F', '#F4F0E4'];
const [LEFT, WIDTH] = [50, 495];

export async function invoicePdf(x: InvoiceDoc): Promise<Buffer> {
  const { default: Pdf } = await import('pdfkit');
  const doc = new Pdf({ size: 'A4', margin: LEFT, info: { Title: x.number, Author: print(x.seller.name) } });
  const parts: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (b: Buffer) => parts.push(b));
    doc.on('end', () => resolve(Buffer.concat(parts)));
    doc.on('error', reject);
  });
  const text = (s: string, at: number, y: number, width: number, o: { size?: number; bold?: boolean; serif?: boolean; color?: string; right?: boolean } = {}) => {
    doc.font(o.serif ? 'Times-Bold' : o.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(o.size ?? 9.5).fillColor(o.color ?? INK).text(s.split('\n').map(print).join('\n'), at, y, { width, align: o.right ? 'right' : 'left' });
    return doc.y;
  };
  const row = (label: string, value: string, bold = false) => {
    const y = doc.y;
    if (bold) doc.rect(LEFT, y - 2, WIDTH, 16).fill(PAPER);
    text(label, LEFT + 4, y, 340, { bold });
    text(value, LEFT + 350, y, WIDTH - 354, { bold, right: true });
    doc.y = y + 18;
  };
  const party = (p: { name: string; address: string | null; regNo: string | null; vatNo: string | null }) => [p.name, p.address, p.regNo && `Registration ${p.regNo}`, p.vatNo && `VAT ${p.vatNo}`].filter(Boolean).join('\n');

  doc.rect(0, 0, 595.28, 6).fill(BRASS);
  const end = text(party(x.seller), LEFT, 40, 280);
  text(x.seller.vatNo ? 'TAX INVOICE' : 'INVOICE', 345, 40, 200, { size: 16, serif: true, color: BRASS, right: true });
  text(`${x.number}\nDate ${x.issuedOn}\n${x.status === 'paid' ? `Paid ${x.paidOn}` : x.status === 'void' ? 'CANCELLED' : `Pay before ${x.dueOn}`}`, 345, doc.y + 4, 200, { right: true });
  doc.y = Math.max(end, doc.y) + 20;
  text('For', LEFT, doc.y, 280, { size: 8, color: '#6B6558' });
  text(party(x.buyer), LEFT, doc.y + 2, 280);
  doc.y += 18;
  text(`eFundaHR, ${x.from} to ${x.to}`, LEFT, doc.y, WIDTH, { size: 12, serif: true, color: STONE });
  doc.rect(LEFT, doc.y + 2, WIDTH, 0.8).fill(BRASS);
  doc.y += 10;
  for (const l of x.lines) row(l.label, rands(l.cents));
  if (x.vatCents) {
    row('Without VAT', rands(x.totalCents - x.vatCents));
    row('VAT 15%', rands(x.vatCents));
  }
  row(x.vatCents ? 'Total with VAT' : 'Total', rands(x.totalCents), true);
  if (x.status === 'open') text(`Pay in the app under Plan and invoices, or by EFT with ${x.number} as the reference:\n${x.seller.bank}`, LEFT, doc.y + 16, WIDTH);
  doc.end();
  return done;
}
