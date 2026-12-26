// The payslip as a PDF, in the colours of the app.
import { payslipFacts, rands, type Payslip } from './payslip';

const [INK, STONE, BRASS, LINE, PAPER] = ['#26241F', '#232C3A', '#A9822F', '#DDD3BA', '#F4F0E4'];
const [LEFT, WIDTH] = [50, 495];

/** The built-in PDF fonts miss a few letters, such as those of Tshivenda. Those lose their mark, the rest stays. */
const print = (s: string): string => [...s.normalize('NFC')].map((c) => (/[\x20-\x7e\xa0-\xffŒœŠšŽžŸ‘’“”–—]/.test(c) ? c : c.normalize('NFD').replace(/\p{M}/gu, ''))).map((c) => (/^[\x20-\xffŒœŠšŽžŸ‘’“”–—]*$/.test(c) ? c : '?')).join('');

export async function payslipPdf(p: Payslip): Promise<Buffer> {
  // Loaded here, so that the other functions do not start slower.
  const { default: Pdf } = await import('pdfkit');
  const doc = new Pdf({ size: 'A4', margin: LEFT, info: { Title: print(`Payslip ${p.periodEnd} ${p.name}`), Author: print(p.employer.name) } });
  const parts: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (b: Buffer) => parts.push(b));
    doc.on('end', () => resolve(Buffer.concat(parts)));
    doc.on('error', reject);
  });
  const text = (s: string, x: number, y: number, width: number, o: { size?: number; bold?: boolean; serif?: boolean; color?: string; right?: boolean } = {}) => {
    doc.font(o.serif ? 'Times-Bold' : o.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(o.size ?? 9.5).fillColor(o.color ?? INK)
      .text(print(s), x, y, { width, align: o.right ? 'right' : 'left' });
    return doc.y;
  };
  const room = (h: number) => {
    if (doc.y + h > 790) doc.addPage();
  };
  const heading = (s: string) => {
    room(60);
    const y = text(s, LEFT, doc.y + 14, WIDTH, { size: 12, serif: true, color: STONE });
    doc.rect(LEFT, y + 2, WIDTH, 0.8).fill(BRASS);
    doc.y = y + 7;
  };
  const row = (label: string, value: string, bold = false) => {
    room(18);
    const y = doc.y;
    if (bold) doc.rect(LEFT, y - 2, WIDTH, 16).fill(PAPER);
    const end = text(label, LEFT + 4, y, 340, { bold });
    text(value, LEFT + 350, y, WIDTH - 354, { bold, right: true });
    doc.y = Math.max(end, y + 11) + 4;
  };

  doc.rect(0, 0, 595.28, 6).fill(BRASS);
  text(p.employer.name, LEFT, 40, 320, { size: 16, serif: true, color: STONE });
  if (p.employer.address) text(p.employer.address, LEFT, doc.y + 2, 320, { size: 9 });
  const refs = ([['PAYE', p.employer.payeRef], ['UIF', p.employer.uifRef], ['SDL', p.employer.sdlRef]] as const).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`);
  if (refs.length) text(refs.join('  ·  '), LEFT, doc.y + 2, 320, { size: 8 });
  const below = doc.y;
  text('PAYSLIP', 400, 40, 145, { size: 16, serif: true, color: BRASS, right: true });
  text(p.runNumber, 400, doc.y + 2, 145, { size: 9, right: true });
  doc.y = Math.max(below, doc.y) + 6;

  const facts = payslipFacts(p);
  heading(p.name);
  const top = doc.y;
  facts.paid.forEach(([k, v], i) => {
    const [x, y] = [LEFT + 4 + (i % 2) * 250, top + Math.floor(i / 2) * 26];
    text(k, x, y, 235, { size: 8, color: '#6B6558' });
    text(v, x, y + 10, 235);
  });
  doc.y = top + Math.ceil(facts.paid.length / 2) * 26 - 6;

  heading('Pay');
  for (const e of p.earnings) row(e.label, rands(e.cents));
  for (const h of p.hours) row(`   ${h.label}: ${h.hours} hours at ${rands(h.rateCents)}`, '');
  row('Gross pay', rands(p.grossCents), true);
  heading('Deductions');
  for (const d of p.deductions) row(d.label, rands(d.cents));
  row('Total deductions', rands(p.deductionsCents), true);
  if (p.costsPaidBackCents) row('Costs paid back (not pay, not taxed)', rands(p.costsPaidBackCents));

  room(50);
  const y = doc.y + 12;
  doc.rect(LEFT, y, WIDTH, 30).fill(STONE);
  text('Paid to you', LEFT + 10, y + 9, 250, { size: 12, bold: true, color: '#FFFFFF' });
  text(rands(p.netCents), LEFT + 260, y + 8, WIDTH - 270, { size: 14, bold: true, color: '#FFFFFF', right: true });
  doc.y = y + 32;

  if (p.employerPays.length) {
    heading('Paid by your employer on top');
    for (const e of p.employerPays) row(e.label, rands(e.cents));
  }
  heading(`Tax year ${p.taxYear} so far`);
  row('Gross pay', rands(p.year.grossCents));
  row('Taxable pay (after retirement contributions)', rands(p.year.taxableCents));
  row('PAYE', rands(p.year.payeCents));
  row('UIF', rands(p.year.uifCents));
  if (facts.settled) {
    room(40);
    text(facts.settled, LEFT + 4, doc.y + 6, WIDTH - 8, { size: 8.5 });
  }
  room(30);
  doc.rect(LEFT, doc.y + 14, WIDTH, 0.6).fill(LINE);
  text('Made with eFundaHR. Keep this payslip: you may need it for a loan, UIF or your tax return.', LEFT, doc.y + 20, WIDTH, { size: 8, color: '#6B6558' });
  doc.end();
  return done;
}
