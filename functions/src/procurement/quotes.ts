// Quick quotes: a price from a few suppliers for something small. Each gets a link, for example on WhatsApp, and answers without
// a login. Nobody of the business sees a price before the prices are compared, so that nobody can tell one supplier what
// another asks. Above the limit of the business it needs a tender.
import { createHash, randomBytes } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { tellQuote } from '../chat/notices';
import { appUrl } from '../config';
import { addDays } from '../hours/time';
import { auditIn } from '../lib/audit';
import { db } from '../lib/db';
import { requireOpenTenant } from '../lib/guards';
import { requireModule } from '../lib/modules';
import { todaySA } from '../lib/time';
import { id, ok, optDate, optStr, str } from '../lib/validate';
import { begin, newPayee, nextNumber, payeeRef, type Params, type PayeeDoc, type StoredFile } from '../payments/payees';
import { moneyFrom } from '../payroll/money';
import { changeProblem, type StatusOf } from '../status/statuses';
import { linesToSuppliers, MAX_SUPPLIERS, QUOTE_LIMIT, whyNeeded } from './quoteRules';

export interface Asked {
  key: string;
  name: string;
  phone: string | null;
  payeeId: string | null;
  state: 'asked' | 'answered' | 'declined';
  /** Somebody of the business typed the answer, for example after a phone call. */
  typedBy: string | null;
}
export interface Answer {
  key: string;
  /** With VAT, for everything. Null: does not want to. */
  priceCents: number | null;
  ready: string | null;
  note: string | null;
}
export interface QuoteDoc {
  number: string;
  title: string;
  what: string;
  location: string;
  answerBy: string;
  status: StatusOf<'quote'>;
  suppliers: Asked[];
  /** Empty until the prices are compared. Before that they are in quotes/{id}/answers, which nobody can read. */
  answers: Answer[];
  choice: { key: string; name: string; priceCents: number; payeeId: string; reason: string | null; by: string; on: string } | null;
  /** Why it was cancelled. */
  reason: string | null;
  files: StoredFile[];
  preparedBy: string;
  /** The day that the prices are compared by themselves. */
  wakeOn: string | null;
}
interface LinkDoc { tenantId: string; quoteId: string; key: string }
const quotes = (t: string) => db.collection(`tenants/${t}/quotes`);
const linkRef = (token: string) => db.doc(`quoteLinks/${createHash('sha256').update(token).digest('hex')}`);
const gone = () => new HttpsError('not-found', 'This link does not work any more. Ask the business.');
const no = (m: string): never => {
  throw new HttpsError('failed-precondition', m);
};
const lastDay = (v: unknown): string => {
  const d = optDate(v, 'Answer before the end of');
  const today = todaySA();
  if (!d || d < today || d > addDays(today, 60)) throw new HttpsError('invalid-argument', 'Give the last day to answer, from today to 60 days from now.');
  return d;
};

/** Known suppliers by id, and new ones as "name, phone" on each line. */
async function suppliersFrom(tenantId: string, p: Params, have: Asked[]): Promise<Asked[]> {
  const known = [...new Set(Array.isArray(p.known) ? p.known.map((x) => id(x, 'known')) : [])];
  const out: Asked[] = [];
  const add = (name: string, phone: string | null, payeeId: string | null) => {
    if ([...have, ...out].some((s) => (payeeId && s.payeeId === payeeId) || s.name.toLowerCase() === name.toLowerCase() || (phone && s.phone === phone))) throw new HttpsError('invalid-argument', `${name} is on the list twice, or has the same number as another.`);
    out.push({ key: randomBytes(6).toString('hex'), name, phone, payeeId, state: 'asked', typedBy: null });
  };
  for (const k of known) {
    const s = (await payeeRef(tenantId, k).get()).data() as PayeeDoc | undefined;
    if (!s || s.status !== 'active' || s.type !== 'supplier') return no('One of the suppliers does not exist, or is blocked.');
    add(s.name, s.phone, k);
  }
  for (const s of ok(linesToSuppliers(p.others))) add(s.name, s.phone, null);
  if (have.length + out.length > MAX_SUPPLIERS) throw new HttpsError('invalid-argument', `At most ${MAX_SUPPLIERS} suppliers. For more, publish a tender.`);
  return out;
}

export const saveQuote = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, ['admin', 'buyer']);
  await requireModule(tenantId, 'procurement');
  const fields = { title: str(p.title, 'What you need', 3, 100), what: str(p.what, 'The details', 10, 2000), location: str(p.location, 'Place', 2, 100), answerBy: lastDay(p.answerBy) };
  const suppliers = await suppliersFrom(tenantId, p, []);
  if (!suppliers.length) throw new HttpsError('invalid-argument', 'Choose or type at least one supplier. Three is better.');
  const ref = quotes(tenantId).doc();
  await db.runTransaction(async (tx) => {
    const n = await nextNumber(tx, tenantId, 'quotes', 'Q');
    n.save();
    const doc: QuoteDoc = { ...fields, number: n.number, status: 'open', suppliers, answers: [], choice: null, reason: null, files: [], preparedBy: by, wakeOn: addDays(fields.answerBy, 1) };
    tx.create(ref, { ...doc, createdAt: FieldValue.serverTimestamp() });
    auditIn(tx, tenantId, { action: 'quote.save', actorUid: by, targetId: ref.id, details: { number: n.number, title: fields.title, suppliers: suppliers.map((s) => s.name) } });
  });
  return { quoteId: ref.id };
});

/** More suppliers, or more time. The text stays the same, so that everybody prices the same thing. */
export const extendQuote = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, ['admin', 'buyer']);
  const ref = quotes(tenantId).doc(id(p.quoteId, 'quoteId'));
  const answerBy = lastDay(p.answerBy);
  const seen = (await ref.get()).data() as QuoteDoc | undefined;
  if (!seen) throw new HttpsError('not-found', 'This request does not exist.');
  const more = await suppliersFrom(tenantId, p, seen.suppliers);
  await db.runTransaction(async (tx) => {
    const q = (await tx.get(ref)).data() as QuoteDoc;
    if (q.status !== 'open') no('The prices were compared already, so nobody can answer any more.');
    if (q.suppliers.length !== seen.suppliers.length) throw new HttpsError('aborted', 'The list changed. Look at it again.');
    if (answerBy < q.answerBy) no('The last day can only move to later.');
    tx.update(ref, { answerBy, wakeOn: addDays(answerBy, 1), suppliers: [...q.suppliers, ...more] });
    auditIn(tx, tenantId, { action: 'quote.save', actorUid: by, targetId: ref.id, details: { number: q.number, answerBy, added: more.map((s) => s.name) } });
  });
  return { ok: true };
});

/** The link for one supplier. A new one stops the one before. */
export const createQuoteLink = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, ['admin', 'buyer']);
  const [quoteId, key] = [id(p.quoteId, 'quoteId'), id(p.key, 'key')];
  const token = randomBytes(32).toString('base64url');
  await db.runTransaction(async (tx) => {
    const q = (await tx.get(quotes(tenantId).doc(quoteId))).data() as QuoteDoc | undefined;
    const s = q?.suppliers.find((x) => x.key === key);
    if (!q || !s) throw new HttpsError('not-found', 'This supplier was not asked.');
    if (!takes(q)) no('Nobody can answer any more. Give more time first.');
    if (s.payeeId === `b_${by}`) no('This is your own business. Somebody else must ask you for a price.');
    const older = (await tx.get(db.collection('quoteLinks').where('key', '==', key))).docs;
    older.filter((d) => d.data().quoteId === quoteId).forEach((d) => tx.delete(d.ref));
    tx.create(linkRef(token), { tenantId, quoteId, key } satisfies LinkDoc);
    auditIn(tx, tenantId, { action: 'quote.link', actorUid: by, targetId: quoteId, details: { supplier: s.name } });
  });
  return { token, base: appUrl() };
});
const takes = (q: QuoteDoc) => q.status === 'open' && q.answerBy >= todaySA();

async function linkOf(v: unknown): Promise<{ link: LinkDoc; q: QuoteDoc; s: Asked; business: string }> {
  const token = String(v ?? '');
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw gone();
  const link = (await linkRef(token).get()).data() as LinkDoc | undefined;
  if (!link) throw gone();
  const tenant = await requireOpenTenant(link.tenantId);
  const q = (await quotes(link.tenantId).doc(link.quoteId).get()).data() as QuoteDoc | undefined;
  const s = q?.suppliers.find((x) => x.key === link.key);
  if (!q || !s) throw gone();
  return { link, q, s, business: tenant.name as string };
}
const answerRef = (l: LinkDoc) => quotes(l.tenantId).doc(l.quoteId).collection('answers').doc(l.key);

/** What the supplier sees. Never who else was asked, and never what others ask. */
export const openQuoteLink = onCall(async (req) => {
  const { link, q, s, business } = await linkOf((req.data as Params | undefined)?.token);
  const mine = s.typedBy ? undefined : ((await answerRef(link).get()).data() as Answer | undefined);
  return {
    business, name: s.name, number: q.number, title: q.title, what: q.what, location: q.location, answerBy: q.answerBy, open: takes(q), chosen: q.choice ? q.choice.key === s.key : null,
    mine: mine ? { priceCents: mine.priceCents, ready: mine.ready, note: mine.note } : null,
  };
});

function answerFrom(p: Params, key: string): Answer {
  if (p.decline === true) return { key, priceCents: null, ready: null, note: optStr(p.note, 'Why not', 500) };
  const priceCents = moneyFrom(p.price);
  if (!priceCents) throw new HttpsError('invalid-argument', 'The price looks like 1250 or 1250.50.');
  return { key, priceCents, ready: str(p.ready, 'When you can do it', 2, 100), note: optStr(p.note, 'Note', 500) };
}
async function putAnswer(l: LinkDoc, a: Answer, by: string | null): Promise<void> {
  const ref = quotes(l.tenantId).doc(l.quoteId);
  const all = await db.runTransaction(async (tx) => {
    const q = (await tx.get(ref)).data() as QuoteDoc | undefined;
    const s = q?.suppliers.find((x) => x.key === l.key);
    if (!q || !s) throw gone();
    if (!takes(q)) no('The time to answer is over.');
    // What the supplier sent stays what the supplier sent.
    if (by && s.state !== 'asked' && !s.typedBy) no('This supplier answered already, with the link.');
    const suppliers = q.suppliers.map((x) => (x.key === l.key ? { ...x, state: a.priceCents === null ? ('declined' as const) : ('answered' as const), typedBy: by } : x));
    tx.set(answerRef(l), { ...a, at: FieldValue.serverTimestamp() });
    tx.update(ref, { suppliers });
    auditIn(tx, l.tenantId, { action: 'quote.answer', actorUid: by ?? 'link', targetId: ref.id, details: { supplier: s.name, declined: a.priceCents === null } });
    return { name: s.name, first: s.state === 'asked', open: suppliers.filter((x) => x.state === 'asked').length };
  });
  if (all.first) await tellQuote(l.tenantId, l.quoteId, by ?? 'link', `${all.name} answered. ${all.open ? `${all.open} still to answer.` : 'Everybody answered: compare the prices.'}`, all.open ? 'Answer' : 'Compare');
}
/** By the supplier, until the last day. It can be changed until then. */
export const answerQuote = onCall(async (req) => {
  const p = (req.data ?? {}) as Params;
  const { link } = await linkOf(p.token);
  await putAnswer(link, answerFrom(p, link.key), null);
  return { ok: true };
});
/** By the business, for a supplier who called or sent a message. */
export const typeQuote = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, ['admin', 'buyer']);
  const link = { tenantId, quoteId: id(p.quoteId, 'quoteId'), key: id(p.key, 'key') };
  await putAnswer(link, answerFrom({ ...p, decline: p.decline === true || p.decline === 'yes' }, link.key), by);
  return { ok: true };
});

/** Shows the prices and stops the answers. Null when there is no price yet. */
async function compare(tenantId: string, quoteId: string, by: string, due: string | null): Promise<boolean> {
  const ref = quotes(tenantId).doc(quoteId);
  return db.runTransaction(async (tx) => {
    const q = (await tx.get(ref)).data() as QuoteDoc | undefined;
    if (!q) throw new HttpsError('not-found', 'This request does not exist.');
    if (due && (q.status !== 'open' || !q.wakeOn || q.wakeOn > due)) return false;
    const problem = changeProblem('quote', q.status, 'comparing');
    if (problem) no(problem);
    const answers = (await tx.get(ref.collection('answers'))).docs.map((d) => d.data() as Answer).map((a) => ({ key: a.key, priceCents: a.priceCents, ready: a.ready, note: a.note }));
    if (!answers.some((a) => a.priceCents !== null)) {
      if (!due) no('There is no price yet.');
      tx.update(ref, { wakeOn: null });
      return false;
    }
    answers.sort((a, b) => (a.priceCents ?? Infinity) - (b.priceCents ?? Infinity));
    tx.update(ref, { status: 'comparing', answers, wakeOn: null });
    auditIn(tx, tenantId, { action: 'quote.compare', actorUid: by, targetId: quoteId, details: { number: q.number, prices: answers.filter((a) => a.priceCents !== null).length, asked: q.suppliers.length } });
    return true;
  });
}
export const compareQuote = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, ['admin', 'buyer']);
  await compare(tenantId, id(p.quoteId, 'quoteId'), by, null);
  return { ok: true };
});
/** After the last day: compare by itself, or say that nobody gave a price. Runs with the tenders. */
export async function tidyQuotes(today: string): Promise<{ ready: number; empty: number }> {
  let [ready, empty] = [0, 0];
  for (const d of (await db.collectionGroup('quotes').where('wakeOn', '<=', today).limit(200).get()).docs) {
    const tenantId = d.ref.path.split('/')[1];
    const done = await compare(tenantId, d.id, 'system', today);
    if (done) ready += 1;
    else empty += 1;
    await tellQuote(tenantId, d.id, 'system', done ? 'The time to answer is over. Compare the prices.' : 'The time to answer is over, and nobody gave a price. Give more time, ask more suppliers, or cancel it.', done ? 'Compare' : 'No price');
  }
  return { ready, empty };
}

/** Chooses one price. The supplier goes on the list of suppliers, and who chose it cannot approve the payment. */
export const chooseQuote = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, ['admin', 'buyer']);
  const [quoteId, key] = [id(p.quoteId, 'quoteId'), id(p.key, 'key')];
  const reason = optStr(p.reason, 'The reason', 500);
  const today = todaySA();
  const ref = quotes(tenantId).doc(quoteId);
  const out = await db.runTransaction(async (tx) => {
    const q = (await tx.get(ref)).data() as QuoteDoc | undefined;
    if (!q) throw new HttpsError('not-found', 'This request does not exist.');
    const problem = changeProblem('quote', q.status, 'chosen');
    if (problem) no(problem);
    const s = q.suppliers.find((x) => x.key === key);
    const a = q.answers.find((x) => x.key === key);
    if (!s || !a?.priceCents) return no('This supplier gave no price.');
    if (s.payeeId === `b_${by}`) no('This is your own business. Somebody else must choose.');
    const limit = ((await tx.get(db.doc(`tenants/${tenantId}`))).data()?.quoteLimitCents as number | undefined) ?? QUOTE_LIMIT;
    if (a.priceCents > limit) no(`This is more than R${(limit / 100).toFixed(0)}, the limit for a quick quote. Publish a tender.`);
    const recent = (await tx.get(quotes(tenantId).where('status', '==', 'chosen'))).docs.map((d) => d.data() as QuoteDoc).filter((x) => x.choice!.on >= addDays(today, -30) && (x.choice!.payeeId === s.payeeId || x.choice!.name.toLowerCase() === s.name.toLowerCase()));
    const together = recent.reduce((n, x) => n + x.choice!.priceCents, a.priceCents);
    const why = whyNeeded(a.priceCents, q.answers, together, limit, s.typedBy === by);
    if (why.length && !reason) throw new HttpsError('failed-precondition', `Give a reason. ${why.join(' ')}`);
    const payeeId = s.payeeId ?? `q_${quoteId}_${key}`;
    const payee = (await tx.get(payeeRef(tenantId, payeeId))).data() as PayeeDoc | undefined;
    if (payee && payee.status !== 'active') no('This supplier is blocked.');
    const award = { number: q.number, title: q.title, cents: a.priceCents };
    if (payee) {
      tx.update(payeeRef(tenantId, payeeId), { chosenBy: [...new Set([...payee.chosenBy, by])], awards: [...payee.awards, award] });
    } else {
      const n = await nextNumber(tx, tenantId, 'payees', 'S');
      n.save();
      tx.create(payeeRef(tenantId, payeeId), { ...newPayee(n.number, { type: 'supplier', name: s.name, phone: s.phone, chosenBy: [by], awards: [award] }), createdBy: by, createdAt: FieldValue.serverTimestamp() });
    }
    tx.update(ref, { status: 'chosen', choice: { key, name: s.name, priceCents: a.priceCents, payeeId, reason, by, on: today } });
    auditIn(tx, tenantId, { action: 'quote.choose', actorUid: by, targetId: quoteId, details: { number: q.number, supplier: s.name, priceCents: a.priceCents, ...(why.length ? { attention: why } : {}), ...(reason ? { reason } : {}) } });
    return { payeeId, name: s.name, cents: a.priceCents };
  });
  await tellQuote(tenantId, quoteId, by, `${out.name} was chosen, for R${(out.cents / 100).toFixed(2)}.`, 'Chosen');
  return { payeeId: out.payeeId };
});

export const cancelQuote = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, ['admin', 'buyer']);
  const reason = str(p.reason, 'The reason', 3, 300);
  const ref = quotes(tenantId).doc(id(p.quoteId, 'quoteId'));
  await db.runTransaction(async (tx) => {
    const q = (await tx.get(ref)).data() as QuoteDoc | undefined;
    if (!q) throw new HttpsError('not-found', 'This request does not exist.');
    const problem = changeProblem('quote', q.status, 'cancelled');
    if (problem) no(problem);
    tx.update(ref, { status: 'cancelled', reason, wakeOn: null });
    auditIn(tx, tenantId, { action: 'quote.cancel', actorUid: by, targetId: ref.id, details: { number: q.number, reason } });
  });
  return { ok: true };
});

export const saveQuoteLimit = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, ['admin']);
  const cents = moneyFrom(p.limit);
  if (!cents || cents > 1_000_000_00) throw new HttpsError('invalid-argument', 'The limit looks like 30000, and is at most 1000000.');
  const batch = db.batch();
  batch.update(db.doc(`tenants/${tenantId}`), { quoteLimitCents: cents });
  auditIn(batch, tenantId, { action: 'quote.limit', actorUid: by, targetId: tenantId, details: { limitCents: cents } });
  await batch.commit();
  return { ok: true };
});
