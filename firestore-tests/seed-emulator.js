// Fills the LOCAL emulators with a demo business, so the app can be tried end to end.
// Two terminals, from firestore-tests:  1) npm run emulators   2) npm run seed
//
// Demo logins (password for all: Demo-Pass-2026):
//   staff@demo.test (eFundaHR staff), hr@demo.test and boss@demo.test (administrators), payroll@demo.test,
//   limpho@demo.test and thandi@demo.test (employees; Thandi gets payslips), johan@demo.test (per hour, clocks in and out),
//   zandi@demo.test (no business: applies for the demo job, and bids for the demo tender), ben@demo.test (another bidder),
//   buyer@demo.test (procurement officer), approver@demo.test (approver),
//   driver@demo.test (drives the staff bus), accountant@demo.test (viewer)
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';

initializeApp({ projectId: 'demo-efundahr' }); // a demo- project can never be a real one
const auth = getAuth();
const db = getFirestore();
const now = FieldValue.serverTimestamp();

// Without this, a forgotten first window gives a page of red text.
await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/`).catch(() => {
  console.error('\nThe emulators are not running. Open another Git Bash window, keep it open, and type there:\n\n  cd /c/eFundaSA/efundahr/firestore-tests && npm run emulators\n\nWait for "All emulators ready". Then come back here and try again.\n');
  process.exit(1);
});

async function ensureUser(email, displayName) {
  try {
    return (await auth.getUserByEmail(email)).uid;
  } catch {
    return (await auth.createUser({ email, displayName, password: 'Demo-Pass-2026', emailVerified: true })).uid;
  }
}

const staff = await ensureUser('staff@demo.test', 'eFundaHR Staff');
await auth.setCustomUserClaims(staff, { platformAdmin: true });

const t = db.doc('tenants/sunrise');
await t.set({ name: 'Sunrise Academy', legalName: 'Sunrise Academy NPC', address: '1 Demo Street, Vredenburg', status: 'active', modules: ['hr', 'procurement', 'payments', 'transport'], sdlLiable: true, createdAt: now });
await t.collection('system').doc('counters').set({ employees: 5 }, { merge: true });

const employee = (id, n, data) => t.collection('employees').doc(id).set({
  employeeNumber: `E000${n}`, workerType: 'employee', email: null, phone: null, department: null, source: { app: 'manual', externalRef: null },
  hasTaxNumber: false, bank: { status: 'missing' }, checks: {}, checkExpires: {}, checkNotes: {}, docs: {}, createdAt: now, updatedAt: now, ...data,
});
await employee('limpho', 1, { firstName: 'Limpho', lastName: 'Demo', occupation: 'Teacher', startDate: '2026-01-05', status: 'onboarding' });
await employee('sipho', 2, { firstName: 'Sipho', lastName: 'Demo', email: 'sipho@demo.test', occupation: 'Caretaker', startDate: '2026-03-01', status: 'draft' });
await employee('anna', 3, { firstName: 'Anna', lastName: 'Demo', occupation: 'Driver', startDate: null, status: 'draft', workerType: 'commission_driver', source: { app: 'ilapha', externalRef: 'driver-77' } });

// Two people who can be paid, for the first pay run. A passport and a date of birth, so that no real-looking ID is needed.
const paid = async (id, n, data, pay) => {
  await employee(id, n, {
    status: 'active', idType: 'passport', hasTaxNumber: true, bank: { status: 'verified', name: 'FNB', last4: `000${n}` },
    checks: { id: 'verified', contract: 'verified', bankLetter: 'verified', workPermit: 'verified' }, checkExpires: { id: '2030-12-31', workPermit: '2030-12-31' }, ...data,
  });
  await t.collection('employeePrivate').doc(id).set({ idType: 'passport', idNumber: `DEMO000${n}`, idCountry: 'LS', taxNumber: '0000000000', birthDate: '1988-05-20' });
  await t.collection('bankAccounts').doc(id).set({ holder: `${data.firstName} ${data.lastName}`, bank: 'FNB', branchCode: '250655', account: `000000000${n}`, type: 'cheque', status: 'verified' });
  await t.collection('payDetails').doc(id).set({
    hoursPerWeek: 40, allowanceCents: 0, travelCents: 0, travelKind: 'travel', taxMethod: 'tables', directiveBps: null, uifExempt: false,
    retirementEmployeeCents: 0, retirementEmployerCents: 0, medicalPeople: 0, medicalEmployeeCents: 0, medicalEmployerCents: 0, ...pay,
  });
};
await paid('thandi', 4, { firstName: 'Thandi', lastName: 'Demo', occupation: 'Principal', startDate: '2026-01-05' }, { payType: 'salary', frequency: 'monthly', amountCents: 32_000_00, retirementEmployeeCents: 1_600_00, retirementEmployerCents: 1_600_00 });
await paid('johan', 5, { firstName: 'Johan', lastName: 'Demo', occupation: 'Gardener', startDate: '2026-06-01' }, { payType: 'hourly', frequency: 'monthly', amountCents: 48_50 });

// Johan is paid per hour and clocks. His shifts of this week and the next, Monday to Friday.
await t.collection('employees').doc('johan').update({ time: { clock: true, proof: false, sundays: false } });
await t.collection('employees').doc('limpho').update({ time: { clock: true, proof: true, sundays: false } });
const day = (n) => new Date(Date.now() + 2 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
const monday = -((new Date(`${day(0)}T00:00:00Z`).getUTCDay() + 6) % 7);
for (const n of [0, 1, 2, 3, 4, 7, 8, 9, 10, 11]) {
  const date = day(monday + n);
  await t.collection('shifts').doc(`johan_${date}`).set({ employeeId: 'johan', name: 'Johan Demo', date, week: day(monday + (n < 7 ? 0 : 7)), start: '08:00', end: '16:30', breakMinutes: 30 });
}

// An open job, and somebody without a business who can apply.
const zandi = await ensureUser('zandi@demo.test', 'Zandi Demo');
await db.doc(`people/${zandi}`).set({ firstName: 'Zandi', lastName: 'Demo', phone: '+27820000000', city: 'Saldanha' });
const advert = {
  number: 'J0001', title: 'Teacher grade 7', department: 'Primary school', location: 'Vredenburg', contract: 'permanent', description: 'Teach grade 7, and help with sport twice a week.',
  requirements: 'A teaching qualification, and patience.', pay: 'From R 18 500 a month', closes: day(14), positions: 1, papers: ['cv'],
};

const people = [
  ['hr@demo.test', 'Nomsa HR', ['admin']],
  ['boss@demo.test', 'Pieter Boss', ['admin', 'approver']],
  ['payroll@demo.test', 'Zanele Payroll', ['payroll']],
  ['buyer@demo.test', 'Lerato Buyer', ['buyer']],
  ['approver@demo.test', 'Musa Approver', ['approver']],
  ['accountant@demo.test', 'Aisha Accountant', ['viewer']],
  ['limpho@demo.test', 'Limpho Demo', ['employee'], { employeeId: 'limpho' }],
  ['thandi@demo.test', 'Thandi Demo', ['employee'], { employeeId: 'thandi' }],
  ['johan@demo.test', 'Johan Demo', ['employee'], { employeeId: 'johan' }],
];
for (const [email, displayName, roles, extra = {}] of people) {
  const uid = await ensureUser(email, displayName);
  await t.collection('members').doc(uid).set({ uid, email, displayName, roles, status: 'active', addedAt: now, ...extra });
  if (extra.employeeId) await t.collection('employees').doc(extra.employeeId).update({ loginUid: uid });
}
const uidOf = async (email) => (await auth.getUserByEmail(email)).uid;
await t.collection('jobs').doc('demojob').set({
  ...advert, workerType: 'employee', status: 'open', hired: 0, criteria: ['Experience', 'Works well with children'], panel: [await uidOf('boss@demo.test'), await uidOf('approver@demo.test')], createdAt: now,
});
await db.doc('publicJobs/demojob').set({ ...advert, tenantId: 'sunrise', business: 'Sunrise Academy' });
await t.collection('system').doc('counters').set({ jobs: 1 }, { merge: true });

// An open tender, and two suppliers. Zandi can bid; Ben already did. For a quick try: `npm run seed -- close` ends the closing time.
const ben = await ensureUser('ben@demo.test', 'Ben Demo');
const company = { name: 'Ben Painters', regNo: null, vatNo: null, contact: 'Ben Demo', phone: '+27820000001', address: '2 Demo Street, Vredenburg' };
await db.doc(`people/${ben}`).set({ firstName: 'Ben', lastName: 'Demo', company });
const closesAt = process.argv.includes('close') ? Date.now() - 60_000 : Date.parse(`${day(7)}T09:00:00Z`);
const tender = {
  number: 'T0001', title: 'Paint 12 classrooms', kind: 'works', location: 'Vredenburg', description: 'Paint the inside of 12 classrooms in the school holiday.', requirements: 'Own tools, insurance and two references.',
  briefing: null, closesAt, access: 'open', papers: [], criteria: [{ name: 'Experience', weight: 30 }, { name: 'Plan of work', weight: 10 }], priceWeight: 60, files: [],
};
await t.collection('tenders').doc('demotender').set({ ...tender, invited: [], panel: [await uidOf('boss@demo.test'), await uidOf('approver@demo.test')], status: 'open', openedBy: [], setAside: {}, award: null, createdAt: now });
await db.doc('publicTenders/demotender').set({ ...tender, tenantId: 'sunrise', business: 'Sunrise Academy' });
const bidOf = async (uid, email, c, priceCents) => db.doc(`bids/demotender_${uid}`).set({
  uid, email, tenantId: 'sunrise', business: 'Sunrise Academy', tenderId: 'demotender', tenderTitle: tender.title, number: tender.number, closesAt, company: c, priceCents, note: 'We can start in January.', worksHere: false,
  papers: {}, status: 'submitted', message: null, asked: 0, forgetOn: null,
});
await bidOf(ben, 'ben@demo.test', company, 64_000_00);
if (process.argv.includes('close')) {
  // Keeps what Zandi typed, when she did.
  const own = await db.doc(`bids/demotender_${zandi}`).get();
  if (own.exists) await own.ref.update({ closesAt });
  else await bidOf(zandi, 'zandi@demo.test', { ...company, name: 'Zandi Colours', contact: 'Zandi Demo', phone: '+27820000000', address: '3 Demo Street, Saldanha' }, 58_500_00);
}
await t.collection('system').doc('counters').set({ tenders: 1 }, { merge: true });

// A supplier with checked bank details, one invoice that waits for approval, and a refund that Ilapha would send.
await t.collection('payees').doc('demosupplier').set({
  number: 'S0001', type: 'supplier', name: 'West Coast Stationery', regNo: null, vatNo: null, contact: 'Demo', email: null, phone: '+27820000002', address: null, status: 'active',
  bank: { status: 'verified', name: 'Capitec', last4: '0009', note: null }, files: [], chosenBy: [], awards: [], bidId: null, createdAt: now,
});
await t.collection('payeeBanks').doc('demosupplier').set({ holder: 'West Coast Stationery', bank: 'Capitec', branchCode: '470010', account: '0000000009', type: 'cheque', status: 'verified', savedBy: 'demo' });
const buyer = await uidOf('buyer@demo.test');
const payment = { files: [], warnings: [], note: null, fileId: null, paidOn: null, dueDate: null, source: null, createdAt: now };
await t.collection('payments').doc('demoinvoice').set({ ...payment, number: 'P0001', kind: 'supplier', payeeId: 'demosupplier', payeeName: 'West Coast Stationery', amountCents: 1_850_00, reference: 'INV-104', reason: 'Exercise books for term 1', status: 'submitted', preparedBy: [buyer], warnings: ['There is no invoice with it.'] });
await t.collection('payees').doc('demorefund').set({
  number: 'S0002', type: 'person', name: 'Sipho Rider', regNo: null, vatNo: null, contact: null, email: null, phone: '+27820000003', address: null, status: 'active', bank: { status: 'missing' }, files: [], chosenBy: [], awards: [], bidId: null, createdAt: now,
});
await t.collection('payments').doc('demorefund').set({ ...payment, number: 'P0002', kind: 'refund', payeeId: 'demorefund', payeeName: 'Sipho Rider', amountCents: 85_00, reference: 'Trip 77', reason: 'Trip cancelled after paying', status: 'submitted', preparedBy: ['api:demo'], source: { app: 'ilapha', externalRef: 'refund/9' } });
await t.collection('system').doc('payingAccount').set({
  holder: 'Sunrise Academy NPC', bank: 'FNB', branchCode: '250655', account: '00000000001', type: 'cheque', layoutId: 'general',
  layout: { columns: ['name', 'bank', 'branch', 'account', 'type', 'amount', 'theirRef', 'ownRef', 'date'], headings: true, file: 'csv', separator: ',', date: 'YYYY-MM-DD' },
});
await t.update({ payingAccount: { bank: 'FNB', last4: '0001', layout: 'general' } });
// Ben won an earlier tender: a running contract, and work of last month that somebody must confirm.
const boss = await uidOf('boss@demo.test');
const [first, last] = [`${day(-31).slice(0, 7)}-01`, new Date(Date.parse(`${day(0).slice(0, 7)}-01T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)];
const clean = { title: 'Clean the school every day', number: 'T0002' };
const award = { bidId: `oldtender_${ben}`, company: company.name, reason: 'The best plan of work', by: buyer, approvedBy: boss, priceCents: 8_500_00, points: { total: 90, price: 60, criteria: [] }, highest: true };
await t.collection('tenders').doc('oldtender').set({ ...tender, ...clean, kind: 'services', description: 'Clean all classrooms and toilets on school days.', closesAt: Date.parse(`${day(-60)}T09:00:00Z`), invited: [], panel: [boss], status: 'awarded', openedBy: [buyer, boss], openedAt: now, setAside: {}, award, createdAt: now });
await db.doc(`bids/oldtender_${ben}`).set({
  uid: ben, email: 'ben@demo.test', tenantId: 'sunrise', business: 'Sunrise Academy', tenderId: 'oldtender', tenderTitle: clean.title, number: clean.number, closesAt: Date.parse(`${day(-60)}T09:00:00Z`), company, priceCents: 8_500_00, note: null,
  worksHere: false, papers: {}, status: 'awarded', message: null, asked: 0, forgetOn: null,
});
await t.collection('payees').doc(`b_${ben}`).set({
  number: 'S0003', type: 'supplier', ...company, email: 'ben@demo.test', status: 'active', bank: { status: 'verified', name: 'FNB', last4: '0003', note: null }, files: [], chosenBy: [buyer, boss], awards: [{ number: clean.number, title: clean.title, cents: 102_000_00 }], bidId: `oldtender_${ben}`, createdAt: now,
});
await t.collection('payeeBanks').doc(`b_${ben}`).set({ holder: company.name, bank: 'FNB', branchCode: '250655', account: '00000000003', type: 'cheque', status: 'verified', savedBy: ben });
await t.collection('contracts').doc('democontract').set({
  number: 'C0001', payeeId: `b_${ben}`, payeeName: company.name, tender: clean.number, title: clean.title, what: 'All classrooms and toilets, every school day before 07:00. Soap and mops are in the price.', startsOn: first, endsOn: day(330), unit: 'month', priceCents: 8_500_00, limitCents: 102_000_00,
  status: 'active', preparedBy: [buyer], approvedBy: boss, note: null, files: [], wakeOn: day(300), reminded: false, createdAt: now,
});
await t.collection('work').doc('demowork').set({
  contractId: 'democontract', contract: 'C0001', title: clean.title, payeeId: `b_${ben}`, payeeName: company.name, unit: 'month', from: first, to: last, quantity: 1, amountCents: 8_500_00, invoiceNo: 'BEN-01', note: 'Every school day, and the hall twice.', files: [],
  status: 'waiting', by: ben, bySupplier: true, reason: null, paymentId: null, createdAt: now,
});
await t.collection('system').doc('counters').set({ tenders: 2, contracts: 1 }, { merge: true });
await t.collection('system').doc('counters').set({ payees: 3, payments: 2 }, { merge: true });

// Quick quotes: one to compare, and one that is still open.
const asked = (key, name, phone, state = 'answered', payeeId = null) => ({ key, name, phone, payeeId, state, typedBy: null });
const quote = { location: 'Vredenburg', choice: null, reason: null, files: [], preparedBy: buyer, wakeOn: null, createdAt: now };
await t.collection('quotes').doc('demoquote1').set({
  ...quote, number: 'Q0001', title: 'Fix the front gate', what: 'The motor of the sliding gate at the front does not work. Fix it, or replace it.', answerBy: day(-1), status: 'comparing',
  suppliers: [asked('demoa', company.name, company.phone, 'answered', `b_${ben}`), asked('demob', 'Demo Gates', '+27820000021'), asked('democ', 'Demo Motors', null)],
  answers: [{ key: 'demob', priceCents: 2_450_00, ready: 'Within 3 days', note: 'New motor, 1 year guarantee' }, { key: 'demoa', priceCents: 2_900_00, ready: 'Tomorrow', note: null }, { key: 'democ', priceCents: 41_000_00, ready: 'In 2 weeks', note: 'A whole new gate' }],
});
await t.collection('quotes').doc('demoquote2').set({ ...quote, number: 'Q0002', title: '20 chairs for the hall', what: '20 stacking chairs, black, with delivery to the school.', answerBy: day(5), wakeOn: day(6), status: 'open', suppliers: [asked('demod', 'West Coast Stationery', '+27820000002', 'asked', 'demosupplier'), asked('demoe', 'Demo Chairs', '+27820000022', 'asked')], answers: [] });
await t.collection('system').doc('counters').set({ quotes: 2 }, { merge: true });

// Staff transport: a driver with a login, two buses (one disc ends soon, one insurance is over), and two trips tomorrow.
await ensureUser('driver@demo.test', 'Dan Driver');
const paper = (expires) => ({ status: 'verified', expires, path: null, name: null, type: null, savedBy: 'demo', note: null });
await t.collection('drivers').doc('demodriver').set({ name: 'Dan Driver', phone: '+27820000010', email: 'driver@demo.test', uid: null, payeeId: `b_${ben}`, payeeName: company.name, status: 'active', papers: { licence: paper(day(900)), pdp: paper(day(300)) }, wakeOn: null, createdAt: now });
await t.collection('vehicles').doc('demobus').set({ registration: 'DEMO1WC', what: 'White bus', seats: 15, payeeId: `b_${ben}`, payeeName: company.name, status: 'active', papers: { disc: paper(day(20)), insurance: paper(day(300)), roadworthy: paper(day(300)), operating: paper(day(300)) }, wakeOn: null, createdAt: now });
await t.collection('vehicles').doc('demobus2').set({ registration: 'DEMO2WC', what: 'Blue bus', seats: 8, payeeId: null, payeeName: null, status: 'active', papers: { disc: paper(day(300)), insurance: paper(day(-2)), roadworthy: paper(day(300)), operating: { ...paper(null), status: 'not_needed', note: 'Our own bus for our own staff' } }, wakeOn: null, createdAt: now });
const [tomorrow, sa] = [day(1), 2 * 3_600_000];
const tripWeek = new Date(Date.parse(`${tomorrow}T00:00:00Z`) - ((new Date(`${tomorrow}T00:00:00Z`).getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
for (const [tripId, direction, start, end] of [['demotrip1', 'work', '07:00', '07:45'], ['demotrip2', 'home', '16:45', '17:30']]) {
  const at = (time) => Date.parse(`${tomorrow}T${time}:00Z`) - sa;
  await t.collection('trips').doc(tripId).set({
    date: tomorrow, week: tripWeek, start, end, from: at(start), to: at(end), direction, site: 'Sunrise Academy, 1 Demo Street', driverId: 'demodriver', driverName: 'Dan Driver', vehicleId: 'demobus', vehicleName: 'DEMO1WC, White bus', payeeId: `b_${ben}`,
    riderIds: ['johan', 'thandi'], riders: [['johan', 'Johan Demo', '5 Demo Street, Saldanha', '07:05'], ['thandi', 'Thandi Demo', 'Demo Corner Shop, Vredenburg', '07:20']].map(([employeeId, name, place, time]) => ({ employeeId, name, place, time: direction === 'work' ? time : null, state: 'planned' })),
    status: 'planned', note: null, reason: null, acceptedAt: null, savedBy: 'demo', cleanOn: day(91),
  });
}
for (const [e, place] of [['johan', '5 Demo Street, Saldanha'], ['thandi', 'Demo Corner Shop, Vredenburg']]) await t.collection('pickups').doc(e).set({ place, savedBy: 'demo' });

// Made-up prices, so that a business can start by itself, and one invoice of eFundaHR for Sunrise Academy.
const seller = { name: 'eFundaSA (demo)', address: '9 Demo Street, Vredenburg', regNo: null, vatNo: null, bank: 'Demo Bank 0000000000, branch 000000', email: 'accounts@example.com', phone: '+27820000009' };
await db.doc('platform/prices').set({ current: { companyCents: 500_00, modules: { hr: 0, procurement: 0, payments: 0, transport: 0 }, perPersonCents: 0 }, next: null, signup: true, termsUrl: 'https://example.com/terms', vat: false });
await db.doc('platform/seller').set(seller);
await db.doc('platform/counters').set({ invoices: 1 });
await t.update({ billing: { trialEndsOn: null, nextOn: day(27), day: Number(day(27).slice(8)), dueOn: day(11), stop: false } });
await t.collection('invoices').doc('EF00001').set({
  number: 'EF00001', status: 'open', issuedOn: day(-3), dueOn: day(11), from: day(-3), to: day(26), seller, vatCents: 0, paidOn: null, paidBy: null,
  lines: [{ label: 'eFundaHR, 1 month', cents: 500_00 }], totalCents: 500_00,
  buyer: { name: 'Sunrise Academy NPC', address: '1 Demo Street, Vredenburg', regNo: null, vatNo: null },
});
console.log('Ready. Sign in as hr@demo.test with Demo-Pass-2026.');
