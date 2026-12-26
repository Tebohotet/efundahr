// Proof that somebody was paid: our own payment slip, and the proof of the bank that somebody adds to it.
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { tellBidder } from '../chat/notices';
import { audit, auditIn } from '../lib/audit';
import { db } from '../lib/db';
import { checkUpload, readFile } from '../lib/files';
import { requireAuth, requireMember } from '../lib/guards';
import { BUSINESS, datesIn, dayText, openSheet, partyLines } from '../lib/sheet';
import { id, str } from '../lib/validate';
import { rands } from '../payroll/pdfText';
import { begin, payeeRef, type Params, type PayeeDoc, type StoredFile } from './payees';
import { payments, type PaymentDoc } from './payments';
import { supplierUid } from './rules';

type Business = { name: string; legalName?: string | null; address?: string | null; regNo?: string | null; vatNo?: string | null };
export async function slipPdf(x: PaymentDoc, t: Business, payee: Pick<PayeeDoc, 'name' | 'address' | 'regNo' | 'vatNo'>): Promise<Buffer> {
  const from = { ...t, name: t.legalName ?? t.name };
  const s = await openSheet({ title: `Payment slip ${x.number}`, author: from.name, theme: BUSINESS, footer: `${from.name}  ·  Made with eFundaHR` });
  s.head(from, 'Payment slip', [['Number', x.number], ['Paid on', dayText(x.paidOn!)]], { text: 'PAID', good: true });
  s.blocks([
    { label: 'Paid to', name: payee.name, lines: partyLines(payee) },
    { label: 'Into account', name: x.paidTo ? x.paidTo.bank : 'The account of the supplier', lines: [...(x.paidTo ? [`Account ending in ${x.paidTo.last4}`] : []), ...(x.fileId ? [`Bank file ${x.fileId}`] : [])] },
  ]);
  s.table([{ label: 'For', width: 235 }, { label: 'Invoice or reference', width: 150 }, { label: 'Amount', width: 110.28, right: true }], [{ cells: [datesIn(x.reason, true), x.reference, rands(x.amountCents)] }]);
  s.totals([['Paid', rands(x.amountCents)]]);
  s.note('The business confirmed in eFundaHR that its bank paid this. This slip does not come from a bank, and is no tax invoice. The money can take a day or two to arrive.');
  return s.done();
}

/** The slip, or with [proof] a document of the bank. For the business, and for the supplier who got the money. */
export const openPaymentSlip = onCall({ memory: '512MiB' }, async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const [tenantId, paymentId] = [id(p.tenantId, 'tenantId'), id(p.paymentId, 'paymentId')];
  const x = (await payments(tenantId).doc(paymentId).get()).data() as PaymentDoc | undefined;
  if (!x || supplierUid(x.payeeId) !== by) await requireMember(tenantId, by, ['admin', 'buyer', 'approver', 'payroll']);
  if (!x) throw new HttpsError('not-found', 'This payment does not exist.');
  if (x.status !== 'paid') throw new HttpsError('failed-precondition', 'This is not paid yet, so there is no slip.');
  const proof = p.proof === undefined || p.proof === null ? null : x.proofs?.[Number(p.proof)];
  if (proof === undefined) throw new HttpsError('not-found', 'This file does not exist.');
  await audit(tenantId, { action: 'payment.slip', actorUid: by, targetId: paymentId, details: proof ? { proof: proof.name } : {} });
  if (proof) return { name: proof.name, type: proof.type, data: await readFile(proof.path) };
  const [t, payee] = await Promise.all([db.doc(`tenants/${tenantId}`).get(), payeeRef(tenantId, x.payeeId).get()]);
  return { name: `${x.number}_paid_${x.paidOn}.pdf`, type: 'application/pdf', data: (await slipPdf(x, t.data() as Business, payee.data() as PayeeDoc)).toString('base64') };
});

export const addPaymentProof = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, ['admin', 'payroll']);
  const paymentId = id(p.paymentId, 'paymentId');
  const path = str(p.path, 'path', 1, 500);
  const folder = `tenants/${tenantId}/payments/${paymentId}/`;
  if (!path.startsWith(folder) || !/^proof-\d{10,16}\.(pdf|jpg|png)$/.test(path.slice(folder.length))) throw new HttpsError('invalid-argument', 'The file is not in the right folder.');
  const file: StoredFile = { path, name: str(p.name, 'File name', 1, 200), type: await checkUpload(path) };
  const ref = payments(tenantId).doc(paymentId);
  const x = await db.runTransaction(async (tx) => {
    const now = (await tx.get(ref)).data() as PaymentDoc | undefined;
    if (!now) throw new HttpsError('not-found', 'This payment does not exist.');
    if (now.status !== 'paid') throw new HttpsError('failed-precondition', 'Say first that it is paid.');
    if ((now.proofs ?? []).length >= 5) throw new HttpsError('failed-precondition', 'At most 5 files.');
    tx.update(ref, { proofs: [...(now.proofs ?? []), file], updatedAt: FieldValue.serverTimestamp() });
    auditIn(tx, tenantId, { action: 'payment.proof', actorUid: by, targetId: paymentId, details: { name: file.name } });
    return now;
  });
  const bidId = ((await payeeRef(tenantId, x.payeeId).get()).data() as PayeeDoc).bidId;
  if (bidId) await tellBidder(tenantId, bidId, by, `The proof of payment for ${x.reference} is ready under My bids, Contracts and money.`, 'Proof');
  return { ok: true };
});
