// A business starts by itself, tries everything for 30 days, and then gets an invoice every month. Who does not pay can still
// read everything, so nobody loses a payslip. Businesses that staff added have no billing until staff switches it on.
import { randomBytes } from 'node:crypto';
import { FieldValue, type Transaction } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { tellBilling } from '../chat/notices';
import { appUrl } from '../config';
import { addDays } from '../hours/time';
import { auditIn } from '../lib/audit';
import { isDemo, notInDemo } from '../lib/demoMode';
import { db } from '../lib/db';
import { requireAuth, requireMember, requirePlatformAdmin } from '../lib/guards';
import { cleanModules, MODULES, modulesOf, type Module } from '../lib/modules';
import { todaySA } from '../lib/time';
import { id, ok, oneOf, optDate, optEmail, optPhone, optStr, str } from '../lib/validate';
import { moneyFrom } from '../payroll/money';
import { invoicePdf, statementPdf } from './invoicePdf';
import { PAYSTACK_SECRET_KEY, provider } from './paystack';
import { statementOf } from './statement';
import { DUE_DAYS, GRACE_DAYS, linesFor, nextMonth, NOTICE_DAYS, pricesOn, totalOf, TRIAL_DAYS, vatIn, type InvoiceLine, type PriceDoc, type Prices } from './plans';

type Params = Record<string, unknown>;
export interface Billing {
  trialEndsOn: string | null;
  /** The day of the next invoice. */
  nextOn: string;
  /** The day of the month that counts. */
  day: number;
  /** The first day that an open invoice must be paid, or null. */
  dueOn: string | null;
  /** The business wants to stop: no invoice after this month. */
  stop: boolean;
}
export interface Seller {
  name: string;
  address: string;
  regNo: string | null;
  vatNo: string | null;
  bank: string;
  /** Missing on invoices from before we printed them. */
  email?: string | null;
  phone?: string | null;
}
export interface InvoiceDoc {
  number: string;
  status: 'open' | 'paid' | 'void';
  issuedOn: string;
  dueOn: string;
  from: string;
  to: string;
  lines: InvoiceLine[];
  totalCents: number;
  vatCents: number;
  /** As they were on that day. */
  seller: Seller;
  buyer: { name: string; address: string | null; regNo: string | null; vatNo: string | null };
  paidOn: string | null;
  paidBy: string | null;
}
const pricesRef = () => db.doc('platform/prices');
const sellerRef = () => db.doc('platform/seller');
const tenantRef = (t: string) => db.doc(`tenants/${t}`);
const invoices = (t: string) => db.collection(`tenants/${t}/invoices`);
const demo = () => (process.env.GCLOUD_PROJECT ?? '').startsWith('demo-') || isDemo();
const rand = (cents: number) => `R${(cents / 100).toFixed(2)}`;

// ---- Starting ----

export const startBusiness = onCall(async (req) => {
  notInDemo();
  const uid = requireAuth(req);
  const mail = String(req.auth?.token.email ?? '').toLowerCase();
  // Otherwise somebody could start a business with the address of somebody else.
  if (!mail || req.auth?.token.email_verified !== true) throw new HttpsError('failed-precondition', 'First prove your email address: sign out, choose "Set or forgot password?" and follow the email.');
  const p = (req.data ?? {}) as Params;
  const prices = (await pricesRef().get()).data() as PriceDoc | undefined;
  if (!prices?.signup) throw new HttpsError('failed-precondition', 'New businesses cannot start by themselves yet. Contact eFundaHR.');
  const name = str(p.name, 'The name of the business', 2, 100);
  const displayName = str(p.adminName, 'Your name', 2, 80);
  const modules = ok(cleanModules(p.modules));
  if (p.agree !== true) throw new HttpsError('invalid-argument', 'Agree to the terms, and confirm that you may do this for the business.');
  const mine = (await db.collection('tenants').where('startedBy', '==', uid).get()).size;
  if (mine >= 3) throw new HttpsError('resource-exhausted', 'You started 3 businesses already. Contact eFundaHR for more.');
  const today = todaySA();
  const trialEndsOn = addDays(today, TRIAL_DAYS);
  const billing: Billing = { trialEndsOn, nextOn: trialEndsOn, day: Number(trialEndsOn.slice(8)), dueOn: null, stop: false };
  const ref = db.collection('tenants').doc();
  const batch = db.batch();
  batch.create(ref, { name, legalName: name, status: 'trial', modules, billing, startedBy: uid, termsUrl: prices.termsUrl, termsAt: FieldValue.serverTimestamp(), createdBy: uid, createdAt: FieldValue.serverTimestamp() });
  batch.create(ref.collection('members').doc(uid), { uid, email: mail, displayName, roles: ['admin'], status: 'active', addedBy: uid, addedAt: FieldValue.serverTimestamp() });
  auditIn(batch, ref.id, { action: 'tenant.start', actorUid: uid, targetId: ref.id, details: { modules, trialEndsOn } });
  await batch.commit();
  return { tenantId: ref.id, trialEndsOn };
});

// ---- Invoices ----

const activePeople = async (tenantId: string) => (await db.collection(`tenants/${tenantId}/employees`).where('status', '==', 'active').get()).size;

/** Makes the invoice of the month that starts on nextOn, or ends the use when the business wanted to stop. */
async function bill(tenantId: string, prices: PriceDoc, seller: Seller): Promise<void> {
  const people = await activePeople(tenantId);
  const done = await db.runTransaction(async (tx) => {
    const t = (await tx.get(tenantRef(tenantId))).data()!;
    const b = t.billing as Billing | null | undefined;
    if (!b || t.status === 'suspended' || b.nextOn > todaySA()) return null;
    if (b.stop) {
      tx.update(tenantRef(tenantId), { status: 'suspended', suspendedFor: 'stopped', statusReason: 'The business stopped.' });
      auditIn(tx, tenantId, { action: 'tenant.status', actorUid: 'system', targetId: tenantId, details: { from: t.status, to: 'suspended', reason: 'stopped' } });
      return { text: 'Your use of eFundaHR ended, as you asked. You can still read and download everything. Want to go on? Choose Start again under Plan and invoices.', status: 'Ended' };
    }
    const from = b.nextOn;
    const next = nextMonth(from, b.day);
    const lines = linesFor(pricesOn(prices, from), modulesOf(t), people);
    const totalCents = totalOf(lines);
    if (!totalCents) {
      tx.update(tenantRef(tenantId), { 'billing.nextOn': next });
      return null;
    }
    const counter = db.doc('platform/counters');
    const n = Number((await tx.get(counter)).data()?.invoices ?? 0) + 1;
    const issuedOn = todaySA();
    const dueOn = addDays(issuedOn, DUE_DAYS);
    const doc: InvoiceDoc = {
      number: `EF${String(n).padStart(5, '0')}`, status: 'open', issuedOn, dueOn, from, to: addDays(next, -1), lines, totalCents, vatCents: prices.vat ? vatIn(totalCents) : 0, seller,
      buyer: { name: t.legalName ?? t.name, address: t.address ?? null, regNo: t.regNo ?? null, vatNo: t.vatNo ?? null }, paidOn: null, paidBy: null,
    };
    tx.set(counter, { invoices: n }, { merge: true });
    tx.create(invoices(tenantId).doc(doc.number), doc);
    tx.update(tenantRef(tenantId), { 'billing.nextOn': next, 'billing.dueOn': b.dueOn ?? dueOn });
    auditIn(tx, tenantId, { action: 'invoice.make', actorUid: 'system', targetId: doc.number, details: { totalCents, dueOn } });
    return { text: `Invoice ${doc.number} from eFundaHR: ${rand(totalCents)}. Please pay before ${dueOn}.`, status: 'Invoice' };
  });
  if (done) await tellBilling(tenantId, done.text, done.status);
}

/** Every night: new invoices, and read-only for who did not pay for four weeks. */
export async function runBilling(today: string): Promise<{ billed: number; paused: number }> {
  const prices = (await pricesRef().get()).data() as PriceDoc | undefined;
  const seller = (await sellerRef().get()).data() as Seller | undefined;
  if (!prices || !seller) return { billed: 0, paused: 0 };
  let [billed, paused] = [0, 0];
  for (const d of (await db.collection('tenants').where('billing.nextOn', '<=', today).get()).docs) {
    if (d.data().status === 'suspended') continue;
    // One business with a problem must not stop the others.
    await bill(d.id, prices, seller).then(() => (billed += 1), (e: unknown) => logger.error('billing failed', { tenantId: d.id, error: String(e) }));
  }
  for (const d of (await db.collection('tenants').where('billing.dueOn', '<=', addDays(today, -GRACE_DAYS)).get()).docs) {
    if (d.data().status === 'suspended') continue;
    const batch = db.batch();
    batch.update(d.ref, { status: 'suspended', suspendedFor: 'billing', statusReason: 'An invoice was not paid.' });
    auditIn(batch, d.id, { action: 'tenant.status', actorUid: 'system', targetId: d.id, details: { from: d.data().status, to: 'suspended', reason: 'billing' } });
    await batch.commit();
    paused += 1;
    await tellBilling(d.id, 'An invoice was not paid, so nothing can be changed any more. Everybody can still read and download. After you pay, everything works again at once.', 'Read only');
  }
  return { billed, paused };
}
export const billingNightly = onSchedule({ schedule: 'every day 02:30', timeZone: 'Africa/Johannesburg', region: 'europe-west1', timeoutSeconds: 540 }, async () => {
  await runBilling(todaySA());
});

/** The first day that something must be paid after this invoice is closed. Reads, so call it before writing. */
async function dueAfter(tx: Transaction, tenantId: string, but: string): Promise<string | null> {
  const open = (await tx.get(invoices(tenantId).where('status', '==', 'open'))).docs.filter((d) => d.id !== but).map((d) => d.data().dueOn as string);
  return open.sort()[0] ?? null;
}

/** Closes an invoice. Everything works again when nothing is long overdue. Returns false when it was not open. */
async function settle(tenantId: string, number: string, actor: string, how: { status: 'paid'; paidOn: string; paidBy: string } | { status: 'void'; reason: string }): Promise<boolean> {
  const x = await db.runTransaction(async (tx) => {
    const inv = (await tx.get(invoices(tenantId).doc(number))).data() as InvoiceDoc | undefined;
    const t = (await tx.get(tenantRef(tenantId))).data();
    if (!inv || !t) throw new HttpsError('not-found', 'This invoice does not exist.');
    if (inv.status !== 'open') return null;
    const dueOn = await dueAfter(tx, tenantId, number);
    const back = t.suspendedFor === 'billing' && (!dueOn || dueOn > addDays(todaySA(), -GRACE_DAYS));
    const active = back || (how.status === 'paid' && t.status === 'trial');
    tx.update(invoices(tenantId).doc(number), how.status === 'paid' ? { status: 'paid', paidOn: how.paidOn, paidBy: how.paidBy } : { status: 'void', voidReason: how.reason });
    // The time that nothing worked is not charged: a new month starts today.
    const late = back && t.billing && t.billing.nextOn < todaySA();
    tx.update(tenantRef(tenantId), {
      'billing.dueOn': dueOn, ...(active ? { status: 'active', suspendedFor: null, statusReason: null } : {}), ...(late ? { 'billing.nextOn': todaySA(), 'billing.day': Number(todaySA().slice(8)) } : {}),
    });
    auditIn(tx, tenantId, { action: how.status === 'paid' ? 'invoice.paid' : 'invoice.void', actorUid: actor, targetId: number, details: how.status === 'paid' ? { totalCents: inv.totalCents, by: how.paidBy } : { reason: how.reason } });
    return inv;
  });
  if (!x) return false;
  await tellBilling(tenantId, how.status === 'paid' ? `Thank you. Invoice ${number} is paid: ${rand(x.totalCents)}.` : `Invoice ${number} was cancelled. You do not have to pay it.`, how.status === 'paid' ? 'Paid' : 'Cancelled');
  return true;
}

// ---- The business ----

export const billingOverview = onCall({ secrets: [PAYSTACK_SECRET_KEY] }, async (req) => {
  const uid = requireAuth(req);
  const tenantId = id((req.data as Params | undefined)?.tenantId, 'tenantId');
  await requireMember(tenantId, uid, ['admin']);
  const t = (await tenantRef(tenantId).get()).data()!;
  const prices = (await pricesRef().get()).data() as PriceDoc | undefined;
  const seller = (await sellerRef().get()).data() as Seller | undefined;
  const b = (t.billing ?? null) as Billing | null;
  const lines = b && prices ? linesFor(pricesOn(prices, b.nextOn), modulesOf(t), await activePeople(tenantId)) : [];
  return { billing: b, status: t.status, suspendedFor: t.suspendedFor ?? null, lines, totalCents: totalOf(lines), vat: prices?.vat === true, next: prices?.next ?? null, online: demo() || provider.ready(), eft: seller?.bank ?? null };
});

export const setSubscription = onCall(async (req) => {
  const uid = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const tenantId = id(p.tenantId, 'tenantId');
  await requireMember(tenantId, uid, ['admin']);
  const stop = p.stop === true;
  await db.runTransaction(async (tx) => {
    const t = (await tx.get(tenantRef(tenantId))).data()!;
    const b = t.billing as Billing | null | undefined;
    if (!b) throw new HttpsError('failed-precondition', 'This business has no plan. Contact eFundaHR.');
    const ended = t.status === 'suspended';
    if (stop && ended) throw new HttpsError('failed-precondition', 'It is already stopped.');
    if (ended && t.suspendedFor !== 'stopped') throw new HttpsError('failed-precondition', 'First pay the open invoice, or contact eFundaHR.');
    if (ended && b.dueOn && b.dueOn < todaySA()) throw new HttpsError('failed-precondition', 'First pay the open invoice.');
    // After a pause a new month starts today. The trial does not start again.
    tx.update(tenantRef(tenantId), { 'billing.stop': stop, ...(ended ? { status: 'active', suspendedFor: null, statusReason: null, 'billing.nextOn': todaySA(), 'billing.day': Number(todaySA().slice(8)) } : {}) });
    auditIn(tx, tenantId, { action: 'tenant.subscription', actorUid: uid, targetId: tenantId, details: { stop } });
  });
  return { ok: true };
});

/** The page of the provider, where an administrator pays an invoice. On the emulators it is paid at once. */
export const payInvoice = onCall({ secrets: [PAYSTACK_SECRET_KEY] }, async (req) => {
  const uid = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const [tenantId, number] = [id(p.tenantId, 'tenantId'), id(p.invoiceId, 'invoiceId')];
  const m = await requireMember(tenantId, uid, ['admin']);
  const x = (await invoices(tenantId).doc(number).get()).data() as InvoiceDoc | undefined;
  if (x?.status !== 'open') throw new HttpsError('failed-precondition', 'This invoice does not have to be paid.');
  if (demo() && !provider.ready()) {
    await settle(tenantId, number, uid, { status: 'paid', paidOn: todaySA(), paidBy: 'demo' });
    return { demo: true };
  }
  if (!provider.ready()) throw new HttpsError('failed-precondition', 'Paying online is not possible yet. Pay by EFT with the invoice number as the reference.');
  // Somebody who paid and came back should not pay again.
  if (await settleFromProvider(tenantId, number)) return { paid: true };
  const reference = `${number}-${randomBytes(6).toString('hex')}`;
  await db.doc(`feePayments/${reference}`).create({ tenantId, invoiceId: number, amountCents: x.totalCents, status: 'started', by: uid, at: FieldValue.serverTimestamp() });
  return { url: await provider.start({ email: m.email, amountCents: x.totalCents, reference, returnUrl: `${appUrl() ?? 'http://localhost'}/` }) };
});

/** Asks the provider about one payment. Nothing that a browser or a webhook says is believed. */
async function check(reference: string): Promise<boolean> {
  const ref = db.doc(`feePayments/${reference}`);
  const f = (await ref.get()).data();
  if (!f || f.status === 'paid') return f?.status === 'paid';
  const seen = await provider.look(reference);
  if (!seen.paid) return false;
  if (seen.amountCents !== f.amountCents || seen.currency !== 'ZAR') {
    logger.error('fee payment does not match', { reference, expected: f.amountCents, got: seen.amountCents, currency: seen.currency });
    return false;
  }
  const first = await settle(f.tenantId, f.invoiceId, 'system', { status: 'paid', paidOn: todaySA(), paidBy: `Paystack ${reference}` });
  await ref.update({ status: 'paid', ...(first ? {} : { twice: true }) });
  if (!first) logger.error('invoice paid twice: pay this one back in Paystack', { reference, invoiceId: f.invoiceId });
  return true;
}
async function settleFromProvider(tenantId: string, number: string): Promise<boolean> {
  const started = (await db.collection('feePayments').where('invoiceId', '==', number).get()).docs.filter((d) => d.data().tenantId === tenantId && d.data().status === 'started');
  // A payment page that nobody finished is unknown to the provider: that is not a problem.
  for (const d of started) if (await check(d.id).catch(() => false)) return true;
  return false;
}
export const checkInvoice = onCall({ secrets: [PAYSTACK_SECRET_KEY] }, async (req) => {
  const uid = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const [tenantId, number] = [id(p.tenantId, 'tenantId'), id(p.invoiceId, 'invoiceId')];
  await requireMember(tenantId, uid, ['admin']);
  if (provider.ready()) await settleFromProvider(tenantId, number);
  return { status: (await invoices(tenantId).doc(number).get()).data()?.status ?? null };
});

/**
 * Paystack says that something happened. We take only the reference from it, and ask Paystack itself. So a false message can do
 * nothing, and we do not depend on how Paystack signs its messages.
 */
export async function hookFrom(body: unknown): Promise<void> {
  const b = body as { event?: unknown; data?: { reference?: unknown } } | null;
  const reference = String(b?.data?.reference ?? '');
  if (b?.event === 'charge.success' && /^EF\d{5,}-[0-9a-f]{12}$/.test(reference)) await check(reference);
}
export const paystackHook = onRequest({ invoker: 'public', cors: false, secrets: [PAYSTACK_SECRET_KEY] }, async (req, res) => {
  try {
    if (req.method === 'POST' && provider.ready()) await hookFrom(req.body);
    res.status(200).send('ok');
  } catch (e) {
    // Paystack tries again later.
    logger.error('paystack hook', { error: String(e) });
    res.status(500).send('again');
  }
});

/** The PDF: for an administrator or the accountant of the business, and for eFundaHR staff. */
export const openInvoice = onCall(async (req) => {
  const uid = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const [tenantId, number] = [id(p.tenantId, 'tenantId'), id(p.invoiceId, 'invoiceId')];
  if (req.auth?.token.platformAdmin !== true) await requireMember(tenantId, uid, ['admin', 'viewer']);
  const x = (await invoices(tenantId).doc(number).get()).data() as InvoiceDoc | undefined;
  if (!x) throw new HttpsError('not-found', 'This invoice does not exist.');
  return { name: `${number}.pdf`, type: 'application/pdf', data: (await invoicePdf(x)).toString('base64') };
});

/** Every invoice and payment in a period, also while the business is read-only. */
export const openStatement = onCall(async (req) => {
  const uid = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const tenantId = id(p.tenantId, 'tenantId');
  if (req.auth?.token.platformAdmin !== true) await requireMember(tenantId, uid, ['admin', 'viewer']);
  const today = todaySA();
  const [from, until] = [optDate(p.from, 'From'), optDate(p.to, 'Until')];
  if (!from || !until || from > until) throw new HttpsError('invalid-argument', 'Give the first and the last day. The last day comes after the first.');
  // Nobody knows yet what is paid after today.
  const to = until > today ? today : until;
  if (from > to) throw new HttpsError('invalid-argument', 'The first day is in the future.');
  const [t, seller, all] = await Promise.all([tenantRef(tenantId).get(), sellerRef().get(), invoices(tenantId).get()]);
  if (!t.exists || !seller.exists) throw new HttpsError('failed-precondition', 'There are no invoices yet.');
  const b = t.data()!;
  const x = statementOf(all.docs.map((d) => d.data() as InvoiceDoc), from, to);
  const pdf = await statementPdf(x, seller.data() as Seller, { name: b.legalName ?? b.name, address: b.address, regNo: b.regNo, vatNo: b.vatNo });
  return { name: `Statement_${from}_${to}.pdf`, type: 'application/pdf', data: pdf.toString('base64'), closingCents: x.closingCents };
});

// ---- eFundaHR staff ----

export const savePrices = onCall(async (req) => {
  const by = requirePlatformAdmin(req);
  const p = (req.data ?? {}) as Params;
  const cents = (k: string, label: string) => {
    const v = moneyFrom(p[k]);
    if (v === null) throw new HttpsError('invalid-argument', `${label} looks like 250 or 249.50. Free is 0.`);
    return v;
  };
  // A part that is newer than the app of the person who saves is free.
  const prices: Prices = { companyCents: cents('company', 'The price for each business'), modules: Object.fromEntries(MODULES.map((m) => [m, p[m] === undefined ? 0 : cents(m, 'A price')])) as Record<Module, number>, perPersonCents: cents('perPerson', 'The price for each person') };
  const seller: Seller = { name: str(p.sellerName, 'Our name', 2, 150), address: str(p.sellerAddress, 'Our address', 5, 300), regNo: optStr(p.sellerRegNo, 'Registration number', 20), vatNo: optStr(p.sellerVatNo, 'VAT number', 20), bank: str(p.sellerBank, 'Our bank account', 10, 300), email: optEmail(p.sellerEmail), phone: optPhone(p.sellerPhone) };
  if (seller.vatNo && !/^4\d{9}$/.test(seller.vatNo)) throw new HttpsError('invalid-argument', 'A VAT number is 4 followed by 9 digits.');
  const signup = oneOf(p.signup, 'Sign-up', ['yes', 'no']) === 'yes';
  const termsUrl = optStr(p.termsUrl, 'The terms', 300);
  if (signup && !/^https:\/\/\S+$/.test(termsUrl ?? '')) throw new HttpsError('invalid-argument', 'Businesses can only start by themselves when there are terms. Give the link, starting with https://');
  const today = todaySA();
  const from = optDate(p.from, 'New prices from');
  await db.runTransaction(async (tx) => {
    const old = (await tx.get(pricesRef())).data() as PriceDoc | undefined;
    const now = old ? pricesOn(old, today) : null;
    const plain = (x: Prices) => JSON.stringify([x.companyCents ?? 0, MODULES.map((m) => x.modules[m] ?? 0), x.perPersonCents]);
    let next = old?.next && old.next.from > today ? old.next : null;
    let current: Prices = now ? { companyCents: now.companyCents ?? 0, modules: now.modules, perPersonCents: now.perPersonCents } : prices;
    if (now && plain(prices) !== plain(now)) {
      // Before anybody has a plan a price can change at once.
      const customers = (await tx.get(db.collection('tenants').where('billing.nextOn', '>=', ''))).size;
      if (!customers) [current, next] = [prices, null];
      else {
        if (!from || from < addDays(today, NOTICE_DAYS)) throw new HttpsError('failed-precondition', `Businesses have a plan already. Give a day from ${addDays(today, NOTICE_DAYS)} for the new prices, and tell them.`);
        next = { ...prices, from };
      }
    }
    tx.set(pricesRef(), { current, next, signup, termsUrl, vat: !!seller.vatNo } satisfies PriceDoc);
    tx.set(sellerRef(), seller);
    tx.set(db.collection('platformLog').doc(), { action: 'prices.save', actorUid: by, at: FieldValue.serverTimestamp(), details: { current, next, signup } });
  });
  return { ok: true };
});

/** Staff: start or stop charging a business, or give it more time to try. */
export const setBilling = onCall(async (req) => {
  const by = requirePlatformAdmin(req);
  const p = (req.data ?? {}) as Params;
  const tenantId = id(p.tenantId, 'tenantId');
  const charge = oneOf(p.charge, 'charge', ['yes', 'no']) === 'yes';
  const first = charge ? optDate(p.nextOn, 'The day of the first invoice') : null;
  if (charge && (!first || first < todaySA())) throw new HttpsError('invalid-argument', 'Give the day of the first invoice, today or later.');
  await db.runTransaction(async (tx) => {
    const t = (await tx.get(tenantRef(tenantId))).data();
    if (!t) throw new HttpsError('not-found', 'Business not found.');
    const old = t.billing as Billing | null | undefined;
    const billing: Billing | null = first ? { trialEndsOn: t.status === 'trial' ? first : old?.trialEndsOn ?? null, nextOn: first, day: Number(first.slice(8)), dueOn: old?.dueOn ?? null, stop: false } : null;
    tx.update(tenantRef(tenantId), { billing });
    auditIn(tx, tenantId, { action: 'tenant.billing', actorUid: by, targetId: tenantId, details: { charge, ...(first ? { firstInvoice: first } : {}) } });
  });
  return { ok: true };
});

/** Staff: an EFT arrived, or the invoice was a mistake. */
export const closeInvoice = onCall(async (req) => {
  const by = requirePlatformAdmin(req);
  const p = (req.data ?? {}) as Params;
  const [tenantId, number] = [id(p.tenantId, 'tenantId'), id(p.invoiceId, 'invoiceId')];
  const paid = oneOf(p.what, 'what', ['paid', 'void']) === 'paid';
  const paidOn = optDate(p.paidOn, 'Paid on') ?? todaySA();
  if (paid && paidOn > todaySA()) throw new HttpsError('invalid-argument', 'Give the day that the money arrived, today or earlier.');
  const done = await settle(tenantId, number, by, paid ? { status: 'paid', paidOn, paidBy: `EFT ${optStr(p.reference, 'Reference', 60) ?? ''}`.trim() } : { status: 'void', reason: str(p.reason, 'The reason', 3, 300) });
  if (!done) throw new HttpsError('failed-precondition', 'This invoice is not open any more.');
  return { ok: true };
});
