// Payments that are not pay: invoices of suppliers, and refunds. Somebody asks, somebody else approves, and the business loads a
// file into its own bank. eFundaHR never sends money.
import { FieldValue, type Transaction } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { bankFile, type Payment } from '../bank/layouts';
import { payingAccountRef, type PayingAccount } from '../bank/bankFiles';
import { tellBidder, tellPayment } from '../chat/notices';
import { addDays } from '../hours/time';
import { auditIn } from '../lib/audit';
import { db } from '../lib/db';
import { demoLimit, isDemo } from '../lib/demoMode';
import { requireModule } from '../lib/modules';
import { assertNotInvolved } from '../lib/ownWork';
import { todaySA } from '../lib/time';
import { id, ok, oneOf, optDate, optStr, str } from '../lib/validate';
import { moneyFrom } from '../payroll/money';
import { changeProblem, type StatusOf } from '../status/statuses';
import { bankRef, begin, nextNumber, payeeRef, type PayeeBank, type PayeeDoc, type StoredFile } from './payees';

export interface PaymentDoc {
  number: string;
  kind: 'supplier' | 'refund' | 'other';
  payeeId: string;
  payeeName: string;
  amountCents: number;
  /** The invoice number, or what the refund is about. Goes to the bank as the reference. */
  reference: string;
  reason: string;
  dueDate: string | null;
  files: StoredFile[];
  status: StatusOf<'payment'>;
  /** uids, or "api:{key}". None of them approves. */
  preparedBy: string[];
  /** Things the approver should look at. Worked out when it was sent. */
  warnings: string[];
  note: string | null;
  fileId: string | null;
  paidOn: string | null;
  source: { app: string; externalRef: string } | null;
  /** Only for confirmed work of a contract (contracts.ts). */
  workId?: string;
  contractId?: string;
  contract?: string;
  /** The account when the bank file was made. */
  paidTo?: { bank: string; last4: string };
  /** Documents of the bank, after it was paid (slip.ts). */
  proofs?: StoredFile[];
}
export const payments = (tenantId: string) => db.collection(`tenants/${tenantId}/payments`);
const files = (tenantId: string) => db.collection(`tenants/${tenantId}/paymentFiles`);
const same = (a: string, b: string) => a.toLowerCase().replace(/[^a-z0-9]/g, '') === b.toLowerCase().replace(/[^a-z0-9]/g, '');
const rand = (cents: number) => `R${(cents / 100).toFixed(2)}`;

type Row = PaymentDoc & { id: string };
/** The number of a contract that runs with this supplier, or null. */
const contractWith = async (tx: Transaction, tenantId: string, payeeId: string): Promise<string | null> =>
  ((await tx.get(db.collection(`tenants/${tenantId}/contracts`).where('payeeId', '==', payeeId))).docs.map((d) => d.data()).find((c) => c.status === 'active')?.number as string | undefined) ?? null;
export const othersOf = async (tx: Transaction, tenantId: string, payeeId: string, but: string): Promise<Row[]> =>
  (await tx.get(payments(tenantId).where('payeeId', '==', payeeId))).docs.map((d) => ({ id: d.id, ...(d.data() as PaymentDoc) })).filter((x) => x.id !== but && x.status !== 'cancelled');

/** The same invoice twice is refused. What only looks strange is shown to the approver. */
export function lookAt(now: Pick<PaymentDoc, 'amountCents' | 'reference' | 'kind' | 'workId'>, others: Row[], payee: PayeeDoc, hasFile: boolean, contract: string | null = null): string[] {
  const twice = others.find((x) => same(x.reference, now.reference));
  if (twice) throw new HttpsError('already-exists', `${twice.number} already has the reference "${twice.reference}" for ${payee.name}. An invoice is paid once.`);
  const out: string[] = [];
  const amount = others.find((x) => x.amountCents === now.amountCents);
  // The same amount every month is what a contract is for.
  if (amount && !(now.workId && amount.workId)) out.push(`${amount.number} is for the same amount. Is this the same invoice with another number?`);
  const awarded = payee.awards.reduce((n, a) => n + a.cents, 0);
  const total = others.reduce((n, x) => n + x.amountCents, now.amountCents);
  if (awarded && total > awarded) out.push(`Together ${rand(total)}, and the tenders were awarded for ${rand(awarded)}.`);
  if (contract && !now.workId && now.kind === 'supplier') out.push(`Contract ${contract} runs with this supplier, but nobody confirmed work for this payment.`);
  if (!hasFile && now.kind === 'supplier') out.push('There is no invoice with it.');
  return out;
}

export const savePayment = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, ['admin', 'buyer']);
  const amountCents = moneyFrom(p.amount);
  if (!amountCents) throw new HttpsError('invalid-argument', 'The amount looks like 12500 or 12500.50.');
  const fields = {
    kind: oneOf(p.kind, 'What it is for', ['supplier', 'refund', 'other']), payeeId: id(p.payeeId, 'payeeId'), amountCents,
    reference: str(p.reference, 'The invoice number or reference', 1, 40), reason: str(p.reason, 'What it is for', 5, 500), dueDate: optDate(p.dueDate, 'Pay before'),
  };
  if (!p.paymentId) {
    await requireModule(tenantId, 'payments');
    await demoLimit(by, 'payments');
  }
  const ref = p.paymentId ? payments(tenantId).doc(id(p.paymentId, 'paymentId')) : payments(tenantId).doc();
  await db.runTransaction(async (tx) => {
    const old = (await tx.get(ref)).data() as PaymentDoc | undefined;
    const payee = (await tx.get(payeeRef(tenantId, fields.payeeId))).data() as PayeeDoc | undefined;
    if (p.paymentId && !old) throw new HttpsError('not-found', 'This payment does not exist.');
    if (!payee || payee.status !== 'active') throw new HttpsError('failed-precondition', 'This supplier does not exist, or is blocked.');
    if (old && old.status !== 'draft') throw new HttpsError('failed-precondition', 'This payment was sent for approval, so it cannot change. Ask the approver to send it back.');
    if (old?.workId) throw new HttpsError('failed-precondition', 'This payment comes from confirmed work, so it cannot change. Cancel it, and look at the work again.');
    lookAt(fields, await othersOf(tx, tenantId, fields.payeeId, ref.id), payee, true);
    if (old) {
      tx.update(ref, { ...fields, payeeName: payee.name, preparedBy: [...new Set([...old.preparedBy, by])], updatedAt: FieldValue.serverTimestamp() });
    } else {
      const n = await nextNumber(tx, tenantId, 'payments', 'P');
      n.save();
      const doc: PaymentDoc = { ...fields, number: n.number, payeeName: payee.name, files: [], status: 'draft', preparedBy: [by], warnings: [], note: null, fileId: null, paidOn: null, source: null };
      tx.create(ref, { ...doc, createdAt: FieldValue.serverTimestamp() });
    }
    auditIn(tx, tenantId, { action: 'payment.save', actorUid: by, targetId: ref.id, details: { payee: payee.name, amountCents, new: !old } });
  });
  return { paymentId: ref.id };
});

export const submitPayment = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, ['admin', 'buyer']);
  const ref = payments(tenantId).doc(id(p.paymentId, 'paymentId'));
  const n = await db.runTransaction(async (tx) => {
    const x = (await tx.get(ref)).data() as PaymentDoc | undefined;
    if (!x) throw new HttpsError('not-found', 'This payment does not exist.');
    const payee = (await tx.get(payeeRef(tenantId, x.payeeId))).data() as PayeeDoc;
    const problem = changeProblem('payment', x.status, 'submitted');
    if (problem) throw new HttpsError('failed-precondition', problem);
    const warnings = lookAt(x, await othersOf(tx, tenantId, x.payeeId, ref.id), payee, x.files.length > 0, x.workId ? null : await contractWith(tx, tenantId, x.payeeId));
    tx.update(ref, { status: 'submitted', warnings, note: null, preparedBy: [...new Set([...x.preparedBy, by])] });
    auditIn(tx, tenantId, { action: 'payment.submit', actorUid: by, targetId: ref.id, details: { payee: x.payeeName, amountCents: x.amountCents } });
    return x;
  });
  await tellPayment(tenantId, ref.id, by, `${rand(n.amountCents)} for ${n.payeeName} waits for approval.`, 'Approve');
  return { ok: true };
});

export const decidePayment = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, ['admin', 'approver']);
  const ref = payments(tenantId).doc(id(p.paymentId, 'paymentId'));
  const approve = p.approve === true;
  const note = approve ? null : str(p.note, 'The reason', 3, 300);
  const seen = (await ref.get()).data() as PaymentDoc | undefined;
  if (!seen) throw new HttpsError('not-found', 'This payment does not exist.');
  const chosenBy = ((await payeeRef(tenantId, seen.payeeId).get()).data() as PayeeDoc).chosenBy;
  // Sending back needs no second person.
  const { override } = approve ? await assertNotInvolved(tenantId, by, [...seen.preparedBy, ...chosenBy], p.override, ['admin', 'approver']) : { override: false };
  await db.runTransaction(async (tx) => {
    const x = (await tx.get(ref)).data() as PaymentDoc;
    const payee = (await tx.get(payeeRef(tenantId, x.payeeId))).data() as PayeeDoc;
    const problem = changeProblem('payment', x.status, approve ? 'approved' : 'draft');
    if (problem) throw new HttpsError('failed-precondition', problem);
    if (approve && payee.status !== 'active') throw new HttpsError('failed-precondition', 'This supplier is blocked.');
    // What was on the screen is what is approved.
    if (x.amountCents !== p.amountCents || x.payeeId !== seen.payeeId || x.preparedBy.length !== seen.preparedBy.length) throw new HttpsError('aborted', 'The payment changed. Look at it again.');
    tx.update(ref, approve ? { status: 'approved', approvedBy: by, approvedAt: FieldValue.serverTimestamp() } : { status: 'draft', note });
    auditIn(tx, tenantId, { action: 'payment.decide', actorUid: by, targetId: ref.id, details: { approve, amountCents: x.amountCents, ...(note ? { note } : {}), ...(override ? { soleAdminOverride: true } : {}) } });
  });
  await tellPayment(tenantId, ref.id, by, approve ? `${rand(seen.amountCents)} for ${seen.payeeName} was approved. It can go into a bank file.` : `Sent back: ${note}`, approve ? 'Approved' : 'Sent back');
  return { ok: true };
});

export const cancelPayment = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, ['admin', 'buyer']);
  const reason = str(p.reason, 'The reason', 3, 300);
  const ref = payments(tenantId).doc(id(p.paymentId, 'paymentId'));
  await db.runTransaction(async (tx) => {
    const x = (await tx.get(ref)).data() as PaymentDoc | undefined;
    if (!x) throw new HttpsError('not-found', 'This payment does not exist.');
    const problem = changeProblem('payment', x.status, 'cancelled');
    if (problem) throw new HttpsError('failed-precondition', problem);
    if (x.fileId) throw new HttpsError('failed-precondition', 'This payment is in a bank file. First say on the file that it was not used.');
    tx.update(ref, { status: 'cancelled', note: reason });
    // The work itself was done, or not: somebody looks at it again.
    if (x.workId) tx.update(db.doc(`tenants/${tenantId}/work/${x.workId}`), { status: 'waiting', paymentId: null });
    auditIn(tx, tenantId, { action: 'payment.cancel', actorUid: by, targetId: ref.id, details: { reason } });
  });
  return { ok: true };
});

/**
 * Without `fileId`: a new file with every approved payment that is not in one yet. With `fileId`: the same payments again, for
 * when the download got lost.
 */
export const makePaymentFile = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, ['admin', 'payroll']);
  const again = p.fileId ? id(p.fileId, 'fileId') : null;
  return db.runTransaction(async (tx) => {
    const from = (await tx.get(payingAccountRef(tenantId))).data() as PayingAccount | undefined;
    if (!from) throw new HttpsError('failed-precondition', 'An administrator must first fill in the account you pay from, under Company.');
    const all = (await tx.get(payments(tenantId).where('status', '==', 'approved'))).docs.map((d) => ({ id: d.id, ...(d.data() as PaymentDoc) }));
    const wanted = all.filter((x) => (again ? x.fileId === again : !x.fileId)).sort((a, b) => a.number.localeCompare(b.number));
    if (!wanted.length) throw new HttpsError('failed-precondition', again ? 'This file was paid, or not used.' : 'No approved payment waits for a bank file.');
    const people = new Map<string, { s: PayeeDoc; b: PayeeBank | undefined }>();
    for (const payeeId of new Set(wanted.map((x) => x.payeeId))) {
      people.set(payeeId, { s: (await tx.get(payeeRef(tenantId, payeeId))).data() as PayeeDoc, b: (await tx.get(bankRef(tenantId, payeeId))).data() as PayeeBank | undefined });
    }
    const n = again ? null : await nextNumber(tx, tenantId, 'paymentFiles', 'F');
    const good = (x: Row) => people.get(x.payeeId)!.b?.status === 'verified' && people.get(x.payeeId)!.s.status === 'active';
    const ready = wanted.filter(good);
    const waiting = [...new Set(wanted.filter((x) => !good(x)).map((x) => x.payeeName))];
    if (!ready.length || (again && waiting.length)) throw new HttpsError('failed-precondition', `Blocked, or the bank details are not checked: ${waiting.join(', ')}.`);
    const lines: Payment[] = ready.map((x) => {
      const b = people.get(x.payeeId)!.b!;
      return { name: b.holder, bank: b.bank, branchCode: b.branchCode, account: b.account, type: b.type, cents: x.amountCents, theirRef: x.reference, ownRef: `${x.number} ${x.payeeName}` };
    });
    const date = todaySA();
    const made = ok(bankFile(from.layoutId, from.layout, from.account, date, lines));
    const fileId = again ?? n!.number;
    const totalCents = lines.reduce((s, l) => s + l.cents, 0);
    n?.save();
    if (!again) {
      tx.create(files(tenantId).doc(fileId), { number: fileId, status: 'made', count: ready.length, totalCents, payments: ready.map((x) => x.id), createdBy: by, createdAt: FieldValue.serverTimestamp() });
      for (const x of ready) {
        const b = people.get(x.payeeId)!.b!;
        tx.update(payments(tenantId).doc(x.id), { fileId, paidTo: { bank: b.bank, last4: b.account.slice(-4) } });
      }
    }
    auditIn(tx, tenantId, { action: 'payment.bankfile', actorUid: by, targetId: fileId, details: { count: ready.length, totalCents, ...(again ? { again: true } : {}) } });
    return { name: `${isDemo() ? 'DEMO_' : ''}${fileId}_${date}.${made.extension}`, type: made.type, data: made.bytes.toString('base64'), fileId, count: ready.length, totalCents, waiting };
  });
});

/** After the bank released it: paid. Or the file was never used, and the payments wait for a new one. */
export const closePaymentFile = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, ['admin', 'payroll']);
  const fileId = id(p.fileId, 'fileId');
  const paid = p.paid === true;
  const paidOn = paid ? optDate(p.paidOn, 'The day') ?? todaySA() : null;
  if (paidOn && (paidOn > todaySA() || paidOn < addDays(todaySA(), -60))) throw new HttpsError('invalid-argument', 'Give the day that the bank paid, today or earlier.');
  const reason = paid ? null : str(p.reason, 'The reason', 3, 300);
  const rows = await db.runTransaction(async (tx) => {
    const f = (await tx.get(files(tenantId).doc(fileId))).data();
    if (!f) throw new HttpsError('not-found', 'This bank file does not exist.');
    if (f.status !== 'made') throw new HttpsError('failed-precondition', f.status === 'paid' ? 'This file was already marked as paid.' : 'This file was not used.');
    const found: Row[] = [];
    for (const x of f.payments as string[]) found.push({ id: x, ...((await tx.get(payments(tenantId).doc(x))).data() as PaymentDoc) });
    const payees = new Map<string, PayeeDoc>();
    for (const x of new Set(found.map((r) => r.payeeId))) payees.set(x, (await tx.get(payeeRef(tenantId, x))).data() as PayeeDoc);
    tx.update(files(tenantId).doc(fileId), { status: paid ? 'paid' : 'unused', paidOn, reason, closedBy: by });
    for (const x of found) tx.update(payments(tenantId).doc(x.id), paid ? { status: 'paid', paidOn } : { fileId: null });
    auditIn(tx, tenantId, { action: 'payment.paid', actorUid: by, targetId: fileId, details: { paid, ...(paidOn ? { paidOn } : { reason }) } });
    return found.map((x) => ({ ...x, bidId: payees.get(x.payeeId)!.bidId }));
  });
  if (paid) for (const x of rows) if (x.bidId) await tellBidder(tenantId, x.bidId, by, `Your invoice ${x.reference} was paid on ${paidOn}: ${rand(x.amountCents)}. It can take a day or two before you see it.`, 'Paid');
  return { ok: true };
});

/** The bank sent the money back, for example because the account is closed. Then it can be paid again. */
export const paymentReturned = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, ['admin']);
  const reason = optStr(p.reason, 'The reason', 300);
  if (!reason) throw new HttpsError('invalid-argument', 'Say what the bank wrote.');
  const ref = payments(tenantId).doc(id(p.paymentId, 'paymentId'));
  await db.runTransaction(async (tx) => {
    const x = (await tx.get(ref)).data() as PaymentDoc | undefined;
    const b = x && ((await tx.get(bankRef(tenantId, x.payeeId))).data() as PayeeBank | undefined);
    if (!x || x.status !== 'paid') throw new HttpsError('failed-precondition', 'This payment is not paid.');
    tx.update(ref, { status: 'approved', fileId: null, paidOn: null, proofs: [], note: `The bank sent it back: ${reason}` });
    // The account has to be looked at again before the next file.
    if (b) {
      tx.update(bankRef(tenantId, x.payeeId), { status: 'rejected' });
      tx.update(payeeRef(tenantId, x.payeeId), { 'bank.status': 'rejected', 'bank.note': `The bank sent a payment back: ${reason}` });
    }
    auditIn(tx, tenantId, { action: 'payment.returned', actorUid: by, targetId: ref.id, details: { reason } });
  });
  return { ok: true };
});
