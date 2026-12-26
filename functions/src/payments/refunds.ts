// Money back to somebody without a login. Another app, such as Ilapha, sends who and how much. The person types the bank details
// on a page of eFundaHR that opens with a link, so no account number ever passes through the other app, a chat or an email.
import { createHash, randomBytes } from 'node:crypto';
import { FieldValue, type Transaction } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { tellPayment } from '../chat/notices';
import { appUrl } from '../config';
import { auditIn } from '../lib/audit';
import { db } from '../lib/db';
import { requireOpenTenant } from '../lib/guards';
import { requireModule } from '../lib/modules';
import { id, optEmail, optPhone, str } from '../lib/validate';
import { isMoney } from '../payroll/money';
import { begin, newPayee, payeeRef, saveBankOf, type Params, type PayeeDoc } from './payees';
import { payments, type PaymentDoc } from './payments';

const DAYS = 14;
interface LinkDoc { tenantId: string; payeeId: string; expiresAt: number }
const linkRef = (token: string) => db.doc(`payLinks/${createHash('sha256').update(token).digest('hex')}`);
const gone = () => new HttpsError('not-found', 'This link does not work any more. Ask for a new one.');
/** Only while there is nothing to see or to replace, or after the details were not accepted. */
const mayLink = (s: PayeeDoc | undefined) => s?.status === 'active' && (s.bank.status === 'missing' || s.bank.status === 'rejected');

/** Makes a new link and stops the older ones. Give the older ones, read in the same transaction. */
function putLink(tx: Transaction, tenantId: string, payeeId: string, older: FirebaseFirestore.QueryDocumentSnapshot[]): string {
  const token = randomBytes(32).toString('base64url');
  older.filter((d) => d.data().tenantId === tenantId).forEach((d) => tx.delete(d.ref));
  tx.create(linkRef(token), { tenantId, payeeId, expiresAt: Date.now() + DAYS * 86_400_000 } satisfies LinkDoc);
  return token;
}
const olderLinks = async (tx: Transaction, payeeId: string) => (await tx.get(db.collection('payLinks').where('payeeId', '==', payeeId))).docs;

export const createPayLink = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, ['admin', 'buyer']);
  const payeeId = id(p.payeeId, 'payeeId');
  const token = await db.runTransaction(async (tx) => {
    const s = (await tx.get(payeeRef(tenantId, payeeId))).data() as PayeeDoc | undefined;
    if (!mayLink(s)) throw new HttpsError('failed-precondition', 'There are bank details already. A link is only for somebody who has none.');
    const t = putLink(tx, tenantId, payeeId, await olderLinks(tx, payeeId));
    auditIn(tx, tenantId, { action: 'payee.link', actorUid: by, targetId: payeeId });
    return t;
  });
  return { token, base: appUrl(), days: DAYS };
});

async function linkOf(v: unknown): Promise<{ token: string; link: LinkDoc; s: PayeeDoc; business: string }> {
  const token = String(v ?? '');
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw gone();
  const link = (await linkRef(token).get()).data() as LinkDoc | undefined;
  if (!link || link.expiresAt < Date.now()) throw gone();
  const tenant = await requireOpenTenant(link.tenantId);
  const s = (await payeeRef(link.tenantId, link.payeeId).get()).data() as PayeeDoc | undefined;
  if (!mayLink(s)) throw gone();
  return { token, link, s: s!, business: tenant.name as string };
}
/** What the page of the link shows: the business, and what will be paid. */
export const openPayLink = onCall(async (req) => {
  const { link, s, business } = await linkOf((req.data as Params | undefined)?.token);
  const open = (await payments(link.tenantId).where('payeeId', '==', link.payeeId).get()).docs.map((d) => d.data() as PaymentDoc).filter((x) => x.status !== 'cancelled' && x.status !== 'paid');
  return { business, name: s.name, payments: open.map((x) => ({ amountCents: x.amountCents, reference: x.reference })) };
});
export const savePayLinkBank = onCall(async (req) => {
  const p = (req.data ?? {}) as Params;
  const { token, link } = await linkOf(p.token);
  await saveBankOf(link.tenantId, link.payeeId, 'link', p, async (s, tx) => {
    if (!(await tx.get(linkRef(token))).exists || !mayLink(s)) throw gone();
    tx.delete(linkRef(token));
  });
  return { ok: true };
});

const KEYS = ['externalRef', 'name', 'amountCents', 'reference', 'reason', 'email', 'phone'];
/** What the other app may know: how far it is. Never a bank or an account number. */
const view = (paymentId: string, x: PaymentDoc, s: PayeeDoc, token: string | null) => ({
  id: paymentId, externalRef: x.source?.externalRef ?? null, number: x.number, status: x.status, amountCents: x.amountCents, paidOn: x.paidOn, bankDetails: s.bank.status,
  // Only in the answer to POST: eFundaHR keeps no copy of a link.
  ...(token ? { link: `${appUrl() ?? ''}/#/bank/${token}`, linkDays: DAYS } : {}),
});

/** POST /v1/payments. The same externalRef again gives the same payment, with a new link while there are no bank details. */
export async function refundFromApp(tenantId: string, app: string, actor: string, seenRef: FirebaseFirestore.DocumentReference, body: unknown) {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new HttpsError('invalid-argument', 'Send a JSON object.');
  const p = body as Params;
  const unknown = Object.keys(p).filter((k) => !KEYS.includes(k));
  if (unknown.length) throw new HttpsError('invalid-argument', `Not accepted: ${unknown.join(', ')}. The person types the bank details on the page of the link.`);
  if (!isMoney(p.amountCents) || p.amountCents < 100) throw new HttpsError('invalid-argument', 'amountCents is a whole number of cents, at least 100.');
  const amountCents = p.amountCents;
  const externalRef = str(p.externalRef, 'externalRef', 1, 128);
  const name = str(p.name, 'name', 2, 150);
  const [reference, reason] = [str(p.reference, 'reference', 1, 40), str(p.reason, 'reason', 5, 500)];
  const [mail, phone] = [optEmail(p.email), optPhone(p.phone)];
  await requireOpenTenant(tenantId);
  await requireModule(tenantId, 'payments');
  const paymentRef = payments(tenantId).doc();
  const payeeId = `r_${paymentRef.id}`;
  const out = await db.runTransaction(async (tx) => {
    const seen = (await tx.get(seenRef)).data() as { paymentId: string } | undefined;
    if (seen) {
      const x = (await tx.get(payments(tenantId).doc(seen.paymentId))).data() as PaymentDoc;
      const s = (await tx.get(payeeRef(tenantId, x.payeeId))).data() as PayeeDoc;
      if (x.amountCents !== amountCents) throw new HttpsError('already-exists', 'This externalRef was sent before with another amount.');
      const token = mayLink(s) && x.status !== 'cancelled' && x.status !== 'paid' ? putLink(tx, tenantId, x.payeeId, await olderLinks(tx, x.payeeId)) : null;
      return { created: false, paymentId: seen.paymentId, body: view(seen.paymentId, x, s, token) };
    }
    const ref = db.doc(`tenants/${tenantId}/system/counters`);
    const c = (await tx.get(ref)).data();
    const [s, n] = [Number(c?.payees ?? 0) + 1, Number(c?.payments ?? 0) + 1];
    tx.set(ref, { payees: s, payments: n }, { merge: true });
    const payee = newPayee(`S${String(s).padStart(4, '0')}`, { type: 'person', name, email: mail, phone });
    // Somebody in the other app said yes already. An approver here still looks, because this is where the money leaves.
    const x: PaymentDoc = {
      number: `P${String(n).padStart(4, '0')}`, kind: 'refund', payeeId, payeeName: name, amountCents, reference, reason, dueDate: null, files: [], status: 'submitted', preparedBy: [actor], warnings: [], note: null,
      fileId: null, paidOn: null, source: { app, externalRef },
    };
    tx.create(payeeRef(tenantId, payeeId), { ...payee, createdBy: actor, createdAt: FieldValue.serverTimestamp() });
    tx.create(paymentRef, { ...x, createdAt: FieldValue.serverTimestamp() });
    tx.create(seenRef, { paymentId: paymentRef.id, at: FieldValue.serverTimestamp() });
    const token = putLink(tx, tenantId, payeeId, []);
    auditIn(tx, tenantId, { action: 'payment.save', actorUid: actor, targetId: paymentRef.id, details: { payee: name, amountCents, new: true, app } });
    return { created: true, paymentId: paymentRef.id, body: view(paymentRef.id, x, payee, token) };
  });
  if (out.created) await tellPayment(tenantId, out.paymentId, actor, `A refund of R${(amountCents / 100).toFixed(2)} for ${name} waits for approval.`, 'Approve');
  return { status: out.created ? 201 : 200, body: out.body };
}
export async function refundView(tenantId: string, app: string, paymentId: string) {
  const x = (await payments(tenantId).doc(paymentId).get()).data() as PaymentDoc | undefined;
  if (!x || x.source?.app !== app) throw new HttpsError('not-found', 'Payment not found.');
  return view(paymentId, x, (await payeeRef(tenantId, x.payeeId).get()).data() as PayeeDoc, null);
}
