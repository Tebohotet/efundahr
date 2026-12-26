// One A4 page in the colours of the app: our invoices and payment slips.
import { print } from '../payroll/pdfText';

const [INK, STONE, BRASS, PAPER, SOFT] = ['#26241F', '#232C3A', '#A9822F', '#F4F0E4', '#6B6558'];
const [LEFT, WIDTH] = [50, 495];
export interface Party { name: string; address: string | null; regNo: string | null; vatNo: string | null }
export interface Sheet {
  /** Who it comes from, what it is, and lines on the right. */
  head(from: Party, kind: string, right: string): void;
  party(label: string, p: Party): void;
  title(s: string): void;
  row(label: string, value: string, bold?: boolean): void;
  text(s: string): void;
}

export async function sheet(title: string, author: string, fill: (s: Sheet) => void): Promise<Buffer> {
  const { default: Pdf } = await import('pdfkit');
  const doc = new Pdf({ size: 'A4', margin: LEFT, info: { Title: title, Author: print(author) } });
  const parts: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (b: Buffer) => parts.push(b));
    doc.on('end', () => resolve(Buffer.concat(parts)));
    doc.on('error', reject);
  });
  const put = (s: string, at: number, y: number, width: number, o: { size?: number; bold?: boolean; serif?: boolean; color?: string; right?: boolean } = {}) => {
    doc.font(o.serif ? 'Times-Bold' : o.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(o.size ?? 9.5).fillColor(o.color ?? INK).text(s.split('\n').map(print).join('\n'), at, y, { width, align: o.right ? 'right' : 'left' });
    return doc.y;
  };
  const lines = (p: Party) => [p.name, p.address, p.regNo && `Registration ${p.regNo}`, p.vatNo && `VAT ${p.vatNo}`].filter(Boolean).join('\n');
  doc.rect(0, 0, 595.28, 6).fill(BRASS);
  fill({
    head(from, kind, right) {
      const end = put(lines(from), LEFT, 40, 280);
      put(kind, 345, 40, 200, { size: 16, serif: true, color: BRASS, right: true });
      put(right, 345, doc.y + 4, 200, { right: true });
      doc.y = Math.max(end, doc.y) + 20;
    },
    party(label, p) {
      put(label, LEFT, doc.y, 280, { size: 8, color: SOFT });
      put(lines(p), LEFT, doc.y + 2, 280);
      doc.y += 18;
    },
    title(s) {
      put(s, LEFT, doc.y, WIDTH, { size: 12, serif: true, color: STONE });
      doc.rect(LEFT, doc.y + 2, WIDTH, 0.8).fill(BRASS);
      doc.y += 10;
    },
    row(label, value, bold = false) {
      const y = doc.y;
      if (bold) doc.rect(LEFT, y - 2, WIDTH, 16).fill(PAPER);
      const a = put(label, LEFT + 4, y, 240, { bold });
      doc.y = Math.max(a, put(value, LEFT + 250, y, WIDTH - 254, { bold, right: true })) + 7;
    },
    text(s) {
      put(s, LEFT, doc.y + 12, WIDTH);
    },
  });
  doc.end();
  return done;
}
