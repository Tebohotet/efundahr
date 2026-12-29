// The made-up businesses and people of the demo. Only data: demo.ts writes it. Nothing here may look like a real person,
// ID number or bank account: see the rules for the demo in rules/identity.ts and rules/bank.ts.

export interface DemoPerson {
  id: string;
  first: string;
  last: string;
  job: string;
  /** active: paid every month. checking: everything sent, waiting for an administrator. papers: nothing sent yet. ended: the role ended in iLapha. */
  stage: 'active' | 'checking' | 'papers' | 'ended';
  cents: number;
}
export interface DemoBill { name: string; what: string; reference: string; cents: number; stage: 'submitted' | 'approved' | 'paid'; refund?: boolean }
export interface DemoBusiness { id: string; name: string; legalName: string; address: string; people: DemoPerson[]; bills: DemoBill[] }

export const DEMO_BUSINESSES: DemoBusiness[] = [
  {
    id: 'demo-efundasa', name: 'eFundaSA (iLapha platform)', legalName: 'eFundaSA Demo (made up)', address: '1 Demo Street, Vredenburg',
    people: [
      { id: 'efundasa-1', first: 'Lindiwe', last: 'Demo', job: 'Support agent', stage: 'active', cents: 14_500_00 },
      { id: 'efundasa-2', first: 'Pieter', last: 'Demo', job: 'Compliance officer', stage: 'active', cents: 26_000_00 },
      { id: 'efundasa-3', first: 'Ayanda', last: 'Demo', job: 'Support agent', stage: 'checking', cents: 14_500_00 },
      { id: 'efundasa-4', first: 'Chris', last: 'Demo', job: 'Developer', stage: 'papers', cents: 0 },
      { id: 'efundasa-5', first: 'Fatima', last: 'Demo', job: 'Support agent', stage: 'ended', cents: 14_000_00 },
    ],
    bills: [
      { name: 'Demo Internet', what: 'Internet for the office', reference: 'NET-31', cents: 1_299_00, stage: 'submitted' },
      { name: 'Sipho Rider', what: 'Trip cancelled after paying cash', reference: 'Trip 77', cents: 85_00, stage: 'submitted', refund: true },
      { name: 'Demo Cloud', what: 'Servers of last month', reference: 'CLD-09', cents: 3_480_00, stage: 'approved' },
      { name: 'Demo Printers', what: 'Posters for drivers', reference: 'PRT-12', cents: 2_150_00, stage: 'paid' },
    ],
  },
  {
    id: 'demo-cabs', name: 'Demo Cabs (made up)', legalName: 'Demo Cabs (made up)', address: '2 Demo Street, Saldanha',
    people: [
      { id: 'cabs-1', first: 'Themba', last: 'Demo', job: 'Dispatcher', stage: 'active', cents: 12_000_00 },
      { id: 'cabs-2', first: 'Johan', last: 'Demo', job: 'Driver on a wage', stage: 'active', cents: 9_800_00 },
      { id: 'cabs-3', first: 'Nadia', last: 'Demo', job: 'Bookkeeper', stage: 'active', cents: 18_500_00 },
      { id: 'cabs-4', first: 'Bongani', last: 'Demo', job: 'Driver on a wage', stage: 'checking', cents: 9_800_00 },
      { id: 'cabs-5', first: 'Zandi', last: 'Demo', job: 'Dispatcher', stage: 'papers', cents: 0 },
      { id: 'cabs-6', first: 'Willem', last: 'Demo', job: 'Driver on a wage', stage: 'ended', cents: 9_800_00 },
    ],
    bills: [
      { name: 'Demo Tyres', what: 'Four tyres for the minibus', reference: 'TYR-208', cents: 6_400_00, stage: 'submitted' },
      { name: 'Anna Rider', what: 'The driver did not come, paid cash', reference: 'Trip 41', cents: 120_00, stage: 'submitted', refund: true },
      { name: 'Demo Garage', what: 'Service of two vehicles', reference: 'GAR-55', cents: 4_890_00, stage: 'approved' },
      { name: 'Demo Insurance', what: 'Passenger insurance of last month', reference: 'INS-11', cents: 7_200_00, stage: 'paid' },
    ],
  },
  {
    id: 'demo-spaza', name: 'Corner Spaza (made up)', legalName: 'Corner Spaza (made up)', address: '3 Demo Street, Vredenburg',
    people: [
      { id: 'spaza-1', first: 'Miriam', last: 'Demo', job: 'Shop assistant', stage: 'active', cents: 6_500_00 },
      { id: 'spaza-2', first: 'Kabelo', last: 'Demo', job: 'Packer', stage: 'checking', cents: 5_800_00 },
      { id: 'spaza-3', first: 'Precious', last: 'Demo', job: 'Cashier', stage: 'papers', cents: 0 },
      { id: 'spaza-4', first: 'Sam', last: 'Demo', job: 'Shop assistant', stage: 'ended', cents: 6_500_00 },
    ],
    bills: [
      { name: 'Demo Wholesale', what: 'Bread and milk of this week', reference: 'WHS-77', cents: 3_250_00, stage: 'submitted' },
      { name: 'Demo Electric', what: 'Repair of the fridge', reference: 'ELE-03', cents: 1_450_00, stage: 'paid' },
    ],
  },
];

/** What a visitor can be. */
export const DEMO_AS = ['employer', 'payroll', 'accountant', 'employee', 'newcomer', 'person'] as const;

const pad = (n: number) => String(n).padStart(2, '0');
/** The month that is n later: 2026-11, 2 → 2027-01. */
export function monthAfter(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const at = y * 12 + m - 1 + n;
  return `${Math.floor(at / 12)}-${pad((at % 12) + 1)}`;
}
export const lastDay = (month: string): string => new Date(Date.parse(`${monthAfter(month, 1)}-01T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
/** The three whole months before today, oldest first. */
export const pastMonths = (today: string): string[] => [-3, -2, -1].map((n) => monthAfter(today.slice(0, 7), n));

/** A PDF of one page with DEMO on it: every "upload" in the demo is this one. */
export async function samplePdf(title: string): Promise<Buffer> {
  const { default: Pdf } = await import('pdfkit');
  const doc = new Pdf({ size: 'A4', margin: 60 });
  const parts: Buffer[] = [];
  const done = new Promise<Buffer>((resolve) => {
    doc.on('data', (b: Buffer) => parts.push(b));
    doc.on('end', () => resolve(Buffer.concat(parts)));
  });
  doc.fontSize(90).fillColor('#CCCCCC').text('DEMO', { align: 'center' });
  doc.moveDown().fontSize(20).fillColor('#222222').text(title, { align: 'center' });
  doc.moveDown().fontSize(12).text('This is a made-up paper. Nothing on it is real, and nobody uploaded it.', { align: 'center' });
  doc.end();
  return done;
}
