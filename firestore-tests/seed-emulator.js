// Fills the LOCAL emulators with a demo business, so the app can be tried end to end.
// Two terminals, from firestore-tests:  1) npm run emulators   2) npm run seed
//
// Demo logins (password for all: Demo-Pass-2026):
//   staff@demo.test (eFundaHR staff), hr@demo.test and boss@demo.test (administrators), payroll@demo.test,
//   limpho@demo.test and thandi@demo.test (employees; Thandi gets payslips), johan@demo.test (per hour, clocks in and out),
//   zandi@demo.test (no business: applies for the demo job), approver@demo.test (approver),
//   accountant@demo.test (viewer)
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';

initializeApp({ projectId: 'demo-efundahr' }); // a demo- project can never be a real one
const auth = getAuth();
const db = getFirestore();
const now = FieldValue.serverTimestamp();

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
await t.set({ name: 'Sunrise Academy', legalName: 'Sunrise Academy NPC', address: '1 Demo Street, Vredenburg', status: 'active', sdlLiable: true, createdAt: now });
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
console.log('Ready. Sign in as hr@demo.test with Demo-Pass-2026.');
