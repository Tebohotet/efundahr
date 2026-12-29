// The look of every PDF that we make. Our own invoices and statements have the brand of eFundaSA (efundasa repo:
// app/lib/brand.dart and developer-site/design/brand-and-logo.md). What a business gives to its people and suppliers has the
// name of that business, in the colours of the eFundaHR app.
import { join } from 'node:path';
import { print } from '../payroll/pdfText';
import { isDemo } from './demoMode';

export interface Theme {
  /** Big words and numbers. White on it can be read. */
  main: string;
  /** Three sheets of paper at the top right, from back to front. */
  sheets: [string, string, string];
  /** The bar of a table. */
  band: string;
  tint: string;
  line: string;
  ink: string;
  soft: string;
  head: string;
  logo?: string;
}
export const EFUNDASA: Theme = {
  main: '#007DAD', sheets: ['#008837', '#0094CB', '#006A93'], band: '#007DAD', tint: '#EEF7FB', line: '#CFE6F0', ink: '#1E2A33', soft: '#565656', head: 'Helvetica-Bold',
  logo: join(__dirname, '../../assets/efundasa-logo.png'),
};
export const BUSINESS: Theme = { main: '#8A6A24', sheets: ['#4C7A5E', '#A9822F', '#324054'], band: '#324054', tint: '#F4F0E4', line: '#DDD3BA', ink: '#26241F', soft: '#6B6558', head: 'Times-Bold' };

const [GOOD, BAD] = ['#2E7D4F', '#9B3B32'];
const [LEFT, WIDTH, PAGE, BOTTOM] = [50, 495.28, 595.28, 784];
export const RIGHT = LEFT + WIDTH;
export interface Party { name: string; address?: string | null; regNo?: string | null; vatNo?: string | null; email?: string | null; phone?: string | null }
export interface Column { label: string; width: number; right?: boolean }
interface TextStyle { size?: number; bold?: boolean; head?: boolean; color?: string; right?: boolean }

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** 2027-01-05 → "5 January 2027", or "5 Jan 2027". */
export function dayText(date: string, short = false): string {
  const [y, m, d] = date.split('-').map(Number);
  return `${d} ${short ? MONTHS[m - 1].slice(0, 3) : MONTHS[m - 1]} ${y}`;
}
/** Every 2027-01-05 in a text as a day that people read. */
export const datesIn = (s: string, short = false): string => s.replace(/\d{4}-\d{2}-\d{2}/g, (d) => dayText(d, short));
export const partyLines = (p: Party): string[] => [p.address, p.regNo && `Reg no ${p.regNo}`, p.vatNo && `VAT no ${p.vatNo}`, p.email, p.phone].filter((x): x is string => !!x);

export type Sheet = Awaited<ReturnType<typeof openSheet>>;
export async function openSheet(o: { title: string; author: string; theme: Theme; footer: string }) {
  // Loaded here, so that the other functions do not start slower.
  const { default: Pdf } = await import('pdfkit');
  const t = o.theme;
  const doc = new Pdf({ size: 'A4', margins: { top: 50, left: LEFT, right: LEFT, bottom: 40 }, bufferPages: true, info: { Title: print(o.title), Author: print(o.author) } });
  const parts: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (b: Buffer) => parts.push(b));
    doc.on('end', () => resolve(Buffer.concat(parts)));
    doc.on('error', reject);
  });
  const style = (x: TextStyle) => doc.font(x.head ? t.head : x.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(x.size ?? 9.5).fillColor(x.color ?? t.ink);
  const clean = (s: string) => s.split('\n').map(print).join('\n');
  /** Writes at a place, and gives where it ends. */
  const text = (s: string, x: number, y: number, width: number, st: TextStyle = {}) => {
    style(st).text(clean(s), x, y, { width, align: st.right ? 'right' : 'left', lineGap: 1.5 });
    return doc.y;
  };
  const height = (s: string, width: number, st: TextStyle = {}) => style(st).heightOfString(clean(s), { width, lineGap: 1.5 });
  /** Goes to a new page when this does not fit. */
  const room = (h: number) => {
    if (doc.y + h <= BOTTOM) return false;
    doc.addPage();
    doc.y = 50;
    return true;
  };
  // Sheets of paper that lie over each other, as in the open book of the logo. The logo itself stays free of them.
  const corner = () => {
    const [back, middle, front] = t.sheets;
    doc.polygon([330, 0], [PAGE, 0], [PAGE, 74]).fill(back);
    doc.polygon([392, 0], [PAGE, 0], [PAGE, 58]).fill(middle);
    doc.polygon([470, 0], [PAGE, 0], [PAGE, 40]).fill(front);
  };

  const s = {
    doc, theme: t, text, height, room,
    /** The first lines: who it comes from, what it is, and a few facts on the right. */
    head(from: Party, kind: string, facts: [string, string][], pill?: { text: string; good: boolean | null }) {
      corner();
      let y: number;
      if (t.logo) {
        doc.image(t.logo, LEFT - 4, 30, { width: 150 });
        y = text(from.name, LEFT, 92, 260, { bold: true, size: 10.5 });
      } else {
        y = text(from.name, LEFT, 44, 290, { head: true, size: 19 });
      }
      for (const l of partyLines(from)) y = text(l, LEFT, y, 260, { size: 8.5, color: t.soft });
      let r = text(kind, 320, 84, RIGHT - 320, { head: true, size: 25, color: t.main, right: true });
      if (pill) {
        const w = style({ size: 9, bold: true }).widthOfString(pill.text) + 20;
        doc.roundedRect(RIGHT - w, r + 2, w, 18, 9).fill(pill.good === null ? t.soft : pill.good ? GOOD : BAD);
        text(pill.text, RIGHT - w, r + 7, w - 10, { size: 9, bold: true, color: '#FFFFFF', right: true });
        r += 24;
      }
      r += 4;
      for (const [k, v] of facts) {
        text(k, 340, r, 95, { size: 9, color: t.soft, right: true });
        r = Math.max(text(v, 440, r, RIGHT - 440, { size: 9, bold: true, right: true }), r + 13);
      }
      doc.y = Math.max(y, r) + 22;
    },
    /** One or two blocks next to each other, on the light colour. */
    blocks(items: { label: string; name: string; lines: string[] }[]) {
      const w = (WIDTH - 15 * (items.length - 1)) / items.length;
      const top = doc.y;
      const h = Math.max(...items.map((b) => 32 + height(b.name, w - 24, { bold: true, size: 11 }) + b.lines.reduce((n, l) => n + height(l, w - 24, { size: 9 }), 0)));
      items.forEach((b, i) => {
        const x = LEFT + i * (w + 15);
        doc.rect(x, top, w, h).fill(t.tint);
        doc.rect(x, top, 3, h).fill(t.sheets[1]);
        text(b.label.toUpperCase(), x + 14, top + 10, w - 24, { size: 7.5, bold: true, color: t.main });
        let y = text(b.name, x + 14, top + 21, w - 24, { bold: true, size: 11 });
        for (const l of b.lines) y = text(l, x + 14, y, w - 24, { size: 9, color: t.soft });
      });
      doc.y = top + h + 18;
    },
    title(label: string) {
      room(70);
      const y = text(label, LEFT, doc.y + 6, WIDTH, { head: true, size: 12.5 });
      doc.y = y + 5;
    },
    /** A table with a coloured bar. The bar comes again on every page. A row can be bold. */
    table(columns: Column[], rows: { cells: string[]; bold?: boolean; color?: string }[], { x = LEFT, tight = false }: { x?: number; tight?: boolean } = {}) {
      const full = columns.reduce((n, c) => n + c.width, 0);
      const [side, air] = tight ? [8, 4] : [10, 6];
      const at = columns.map((_, i) => x + columns.slice(0, i).reduce((n, c) => n + c.width, 0));
      const bar = () => {
        const y = doc.y;
        doc.rect(x, y, full, 22).fill(t.band);
        columns.forEach((c, i) => text(c.label, at[i] + side, y + 7, c.width - side * 2, { size: 9, bold: true, color: '#FFFFFF', right: c.right }));
        doc.y = y + 22;
      };
      room(60);
      bar();
      for (const r of rows) {
        const st = { size: tight ? 9 : 9.5, bold: r.bold, color: r.color };
        const h = Math.max(...r.cells.map((c, i) => (c ? height(c, columns[i].width - side * 2, st) : 0))) + air * 2;
        if (room(h)) bar();
        const y = doc.y;
        if (r.bold) doc.rect(x, y, full, h).fill(t.tint);
        r.cells.forEach((c, i) => c && text(c, at[i] + side, y + air + 1, columns[i].width - side * 2, { ...st, right: columns[i].right }));
        doc.rect(x, y + h - 0.6, full, 0.6).fill(t.line);
        doc.y = y + h;
      }
      doc.y += 12;
    },
    /** Amounts under a table, on the right. The last one is the big one. */
    totals(rows: [string, string][]) {
      room(rows.length * 20 + 30);
      const [x, w] = [RIGHT - 250, 250];
      rows.slice(0, -1).forEach(([k, v]) => {
        const y = doc.y;
        text(k, x + 12, y + 3, 110, { size: 9.5, color: t.soft });
        text(v, x + 120, y + 3, w - 130, { size: 9.5, bold: true, right: true });
        doc.y = y + 19;
      });
      s.big(rows[rows.length - 1][0], rows[rows.length - 1][1], x, w);
    },
    /** The amount that the document is about. */
    big(label: string, value: string, x = LEFT, w = WIDTH) {
      room(48);
      const y = doc.y + 3;
      doc.rect(x, y, w, 34).fill(t.main);
      text(label, x + 12, y + 12, w * 0.5, { size: 11, bold: true, color: '#FFFFFF' });
      text(value, x + w * 0.4, y + 10, w * 0.6 - 12, { size: 15, bold: true, color: '#FFFFFF', right: true });
      doc.y = y + 50;
    },
    /** A box with a title and lines, for example how to pay. */
    box(label: string, lines: [string, string][], note?: string) {
      const noteH = note ? height(note, WIDTH - 28, { size: 9 }) + 6 : 0;
      const h = 34 + lines.reduce((n, [, v]) => n + Math.max(15, height(v, WIDTH - 150, { bold: true }) + 3), 0) + noteH;
      room(h + 10);
      const top = doc.y;
      doc.roundedRect(LEFT, top, WIDTH, h, 6).lineWidth(0.8).strokeColor(t.line).stroke();
      let y = text(label, LEFT + 14, top + 11, WIDTH - 28, { bold: true, size: 10.5, color: t.main }) + 4;
      for (const [k, v] of lines) {
        text(k, LEFT + 14, y, 110, { size: 9.5, color: t.soft });
        y = Math.max(text(v, LEFT + 130, y, WIDTH - 150, { bold: true }), y + 12) + 3;
      }
      if (note) text(note, LEFT + 14, y + 2, WIDTH - 28, { size: 9, color: t.soft });
      doc.y = top + h + 14;
    },
    note(n: string) {
      room(height(n, WIDTH, { size: 9 }) + 8);
      doc.y = text(n, LEFT, doc.y + 2, WIDTH, { size: 9, color: t.soft }) + 6;
    },
    /** Writes the foot of every page, and gives the file. */
    async done(): Promise<Buffer> {
      const { start, count } = doc.bufferedPageRange();
      for (let i = start; i < start + count; i++) {
        doc.switchToPage(i);
        // Otherwise a text this low starts a new page.
        doc.page.margins.bottom = 0;
        doc.rect(LEFT, 794, WIDTH, 0.6).fill(t.line);
        text(o.footer, LEFT, 801, WIDTH - 90, { size: 7.5, color: t.soft });
        text(`Page ${i - start + 1} of ${count}`, RIGHT - 80, 801, 80, { size: 7.5, color: t.soft, right: true });
        doc.rect(0, 834, PAGE * 0.72, 8).fill(t.sheets[1]);
        doc.rect(PAGE * 0.72, 834, PAGE * 0.28, 8).fill(t.sheets[0]);
      }
      if (isDemo()) {
        const { start, count } = doc.bufferedPageRange();
        for (let i = start; i < start + count; i++) {
          doc.switchToPage(i);
          doc.save().rotate(-45, { origin: [PAGE / 2, 421] }).fillOpacity(0.12).font('Helvetica-Bold').fontSize(150).fillColor('#9B3B32').text('DEMO', 0, 350, { width: PAGE, align: 'center', lineBreak: false }).restore();
        }
      }
      doc.end();
      return done;
    },
  };
  return s;
}
