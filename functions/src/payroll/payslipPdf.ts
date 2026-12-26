// The payslip as a PDF: the name of the business, in the colours of the app.
import { BUSINESS, datesIn, dayText, openSheet, RIGHT } from '../lib/sheet';
import { payslipFacts, rands, type Payslip } from './payslip';

const AMOUNTS = [{ label: '', width: 375 }, { label: 'Amount', width: 120.28, right: true }];
const named = (label: string) => [{ ...AMOUNTS[0], label }, AMOUNTS[1]];
const tight = { tight: true };
/** Two small tables next to each other. */
const half = (label: string) => [{ label, width: 160 }, { label: 'Amount', width: 80, right: true }];

export async function payslipPdf(p: Payslip): Promise<Buffer> {
  const s = await openSheet({ title: `Payslip ${p.periodEnd} ${p.name}`, author: p.employer.name, theme: BUSINESS, footer: 'Made with eFundaHR. Keep this payslip: you may need it for a loan, UIF or your tax return.' });
  const facts = payslipFacts(p);
  // The pay date is on top already.
  facts.paid = facts.paid.filter(([k]) => k !== 'Pay date');
  const refs = ([['PAYE', p.employer.payeRef], ['UIF', p.employer.uifRef], ['SDL', p.employer.sdlRef]] as const).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`);
  s.head({ name: p.employer.name, address: [p.employer.address, refs.join('  ·  ')].filter(Boolean).join('\n') || null }, 'Payslip', [['Pay date', dayText(p.payDate)], ['Pay run', p.runNumber]]);

  // Who and what, in two columns on the light colour.
  const rows = Math.ceil(facts.paid.length / 2);
  const top = s.doc.y;
  const nameH = s.height(p.name, RIGHT - 80, { head: true, size: 14 });
  s.doc.rect(50, top, RIGHT - 50, 18 + nameH + rows * 27).fill(s.theme.tint);
  s.doc.rect(50, top, 3, 18 + nameH + rows * 27).fill(s.theme.sheets[1]);
  const y0 = s.text(p.name, 64, top + 11, RIGHT - 80, { head: true, size: 14 }) + 5;
  facts.paid.forEach(([k, v], i) => {
    const [x, y] = [64 + (i % 2) * 245, y0 + Math.floor(i / 2) * 27];
    s.text(k, x, y, 230, { size: 8, color: s.theme.soft });
    s.text(datesIn(v), x, y + 10, 230, { bold: true });
  });
  s.doc.y = top + 18 + nameH + rows * 27 + 16;

  s.table(named('Pay'), [
    ...p.earnings.map((e) => ({ cells: [e.label, rands(e.cents)] })),
    ...p.hours.map((h) => ({ cells: [`${h.label}: ${h.hours} hours at ${rands(h.rateCents)}`, ''], color: s.theme.soft })),
    { cells: ['Gross pay', rands(p.grossCents)], bold: true },
  ], tight);
  s.table(named('Deductions'), [...p.deductions.map((d) => ({ cells: [d.label, rands(d.cents)] })), { cells: ['Total deductions', rands(p.deductionsCents)], bold: true }], tight);
  if (p.costsPaidBackCents) s.table(named('Costs paid back'), [{ cells: ['Not pay, and not taxed', rands(p.costsPaidBackCents)] }], tight);
  s.big('Paid to you', rands(p.netCents));

  const year = [
    { cells: ['Gross pay', rands(p.year.grossCents)] }, { cells: ['Taxable (after retirement)', rands(p.year.taxableCents)] },
    { cells: ['PAYE', rands(p.year.payeCents)] }, { cells: ['UIF', rands(p.year.uifCents)] },
  ];
  // Room for both, so that they stay on one page.
  s.room(24 + Math.max(year.length, p.employerPays.length) * 20);
  const start = s.doc.y;
  s.table(half(`Tax year ${p.taxYear} so far`), year, tight);
  const end = s.doc.y;
  if (p.employerPays.length) {
    s.doc.y = start;
    s.table(half('Your employer pays on top'), p.employerPays.map((e) => ({ cells: [e.label, rands(e.cents)] })), { tight: true, x: RIGHT - 240 });
    s.doc.y = Math.max(end, s.doc.y);
  }
  if (facts.settled) s.note(facts.settled);
  return s.done();
}
