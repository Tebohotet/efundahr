// Who gets money that is not pay: suppliers, and people who get something back. The full account number is in payeeBanks, which
// only the server reads. The person who saves a number never approves it, and neither does who chose the supplier.
import { FieldValue, type Transaction } from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { tellPayee } from '../chat/notices';
import { audit, auditIn } from '../lib/audit';
import { db } from '../lib/db';
import { isDemo } from '../lib/demoMode';
import { checkUpload, readFile } from '../lib/files';
import { requireAuth, requireEditor, requireMember, requireOpenTenant, type MemberDoc } from '../lib/guards';
import { requireModule } from '../lib/modules';
import { assertNotInvolved } from '../lib/ownWork';
import type { Role } from '../lib/roles';
import { id, ok, oneOf, optEmail, optPhone, optStr, str } from '../lib/validate';
import { bankFrom, maskAccount, type BankDetails } from '../rules/bank';
import { changeProblem, type StatusOf } from '../status/statuses';

export type Params = Record<string, unknown>;
export interface StoredFile { path: string; name: string; type: string }
export interface PayeeDoc {
  number: string;
  type: 'supplier' | 'person';
  name: string;
  regNo: string | null;
  vatNo: string | null;
  contact: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  status: StatusOf<'payee'>;
  bank: { status: StatusOf<'bank'>; name?: string; last4?: string; note?: string | null };
  files: StoredFile[];
  /** Who chose this supplier in a tender. They approve no bank details and no payment. */
  chosenBy: string[];
  awards: { number: string; title: string; cents: number }[];
  /** The last bid that won, so that the supplier can add the bank details and hears about payments. */
  bidId: string | null;
}
export type PayeeBank = BankDetails & { status: StatusOf<'bank'>; savedBy: string };
export const payeeRef = (tenantId: string, payeeId: string) => db.doc(`tenants/${tenantId}/payees/${payeeId}`);
export const bankRef = (tenantId: string, payeeId: string) => db.doc(`tenants/${tenantId}/payeeBanks/${payeeId}`);

export async function begin(req: CallableRequest<unknown>, roles: Role[]): Promise<{ by: string; p: Params; tenantId: string; member: MemberDoc }> {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const tenantId = id(p.tenantId, 'tenantId');
  return { by, p, tenantId, member: await requireEditor(tenantId, by, roles) };
}
/** The next number of a list, like S0001. Reads, so call it before the first write of the transaction. */
export async function nextNumber(tx: Transaction, tenantId: string, key: string, letter: string): Promise<{ number: string; save: () => void }> {
  const ref = db.doc(`tenants/${tenantId}/system/counters`);
  const next = Number((await tx.get(ref)).data()?.[key] ?? 0) + 1;
  return { number: `${letter}${String(next).padStart(4, '0')}`, save: () => tx.set(ref, { [key]: next }, { merge: true }) };
}

const EMPTY = { regNo: null, vatNo: null, contact: null, email: null, phone: null, address: null, status: 'active', bank: { status: 'missing' }, files: [], chosenBy: [], awards: [], bidId: null } as const;
export const newPayee = (number: string, fields: Pick<PayeeDoc, 'type' | 'name'> & Partial<PayeeDoc>): PayeeDoc => ({ ...EMPTY, files: [], chosenBy: [], awards: [], bank: { status: 'missing' }, number, ...fields });

export const savePayee = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, ['admin', 'buyer']);
  const fields = {
    name: str(p.name, 'Name', 2, 150), regNo: optStr(p.regNo, 'Registration number', 20), vatNo: optStr(p.vatNo, 'VAT number', 20), contact: optStr(p.contact, 'Contact person', 80),
    email: optEmail(p.email), phone: optPhone(p.phone), address: optStr(p.address, 'Address', 300),
  };
  if (fields.regNo && !/^\d{4}\/\d{6}\/\d{2}$/.test(fields.regNo)) throw new HttpsError('invalid-argument', 'A registration number looks like 2019/123456/07.');
  if (fields.vatNo && !/^4\d{9}$/.test(fields.vatNo)) throw new HttpsError('invalid-argument', 'A VAT number is 4 followed by 9 digits.');
  if (!p.payeeId) await requireModule(tenantId, 'payments');
  const ref = p.payeeId ? payeeRef(tenantId, id(p.payeeId, 'payeeId')) : db.collection(`tenants/${tenantId}/payees`).doc();
  await db.runTransaction(async (tx) => {
    const old = (await tx.get(ref)).data() as PayeeDoc | undefined;
    if (p.payeeId && !old) throw new HttpsError('not-found', 'This supplier does not exist.');
    if (old) {
      const changed = Object.entries(fields).filter(([k, v]) => (old[k as keyof PayeeDoc] ?? null) !== v).map(([k]) => k);
      if (!changed.length) return;
      // Another name on a checked account is another check.
      const again = changed.includes('name') && old.bank.status === 'verified';
      tx.update(ref, { ...fields, ...(again ? { 'bank.status': 'pending', 'bank.note': null } : {}), updatedBy: by, updatedAt: FieldValue.serverTimestamp() });
      if (again) tx.update(bankRef(tenantId, ref.id), { status: 'pending', savedBy: by });
      auditIn(tx, tenantId, { action: 'payee.save', actorUid: by, targetId: ref.id, details: { changed } });
      return;
    }
    const n = await nextNumber(tx, tenantId, 'payees', 'S');
    n.save();
    tx.create(ref, { ...newPayee(n.number, { type: oneOf(p.type ?? 'supplier', 'type', ['supplier', 'person']), ...fields }), createdBy: by, createdAt: FieldValue.serverTimestamp() });
    auditIn(tx, tenantId, { action: 'payee.save', actorUid: by, targetId: ref.id, details: { name: fields.name, new: true } });
  });
  return { payeeId: ref.id };
});

export const setPayeeStatus = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, ['admin']);
  const to = oneOf(p.status, 'status', ['active', 'blocked']);
  const reason = to === 'blocked' ? str(p.reason, 'The reason', 5, 300) : null;
  const ref = payeeRef(tenantId, id(p.payeeId, 'payeeId'));
  await db.runTransaction(async (tx) => {
    const s = (await tx.get(ref)).data() as PayeeDoc | undefined;
    if (!s) throw new HttpsError('not-found', 'This supplier does not exist.');
    const problem = changeProblem('payee', s.status, to);
    if (problem) throw new HttpsError('failed-precondition', problem);
    tx.update(ref, { status: to, blockedReason: reason });
    auditIn(tx, tenantId, { action: 'payee.status', actorUid: by, targetId: ref.id, details: { to, ...(reason ? { reason } : {}) } });
  });
  return { ok: true };
});

/** Saves new bank details and puts them back to "waiting". [by] is a uid, or "link" for somebody without a login. */
export async function saveBankOf(tenantId: string, payeeId: string, by: string, p: Params, check?: (s: PayeeDoc, tx: Transaction) => Promise<void> | void): Promise<void> {
  const details = ok(bankFrom(p, isDemo()));
  await db.runTransaction(async (tx) => {
    const s = (await tx.get(payeeRef(tenantId, payeeId))).data() as PayeeDoc | undefined;
    const before = (await tx.get(bankRef(tenantId, payeeId))).data() as PayeeBank | undefined;
    if (!s) throw new HttpsError('not-found', 'This supplier does not exist.');
    await check?.(s, tx);
    tx.set(bankRef(tenantId, payeeId), { ...details, status: 'pending', savedBy: by, savedAt: FieldValue.serverTimestamp() });
    tx.update(payeeRef(tenantId, payeeId), { bank: { status: 'pending', name: details.bank, last4: details.account.slice(-4), note: null } });
    auditIn(tx, tenantId, {
      action: 'payee.bank.save', actorUid: by, targetId: payeeId,
      details: { from: before ? `${before.bank} ${maskAccount(before.account)}` : null, to: `${details.bank} ${maskAccount(details.account)}` },
    });
  });
  await tellPayee(tenantId, payeeId, by, 'Bank details were added or changed. An administrator must check them before anything is paid. Call a number that you already know, not one from an email.', 'Check');
}

/** By the business, or by the supplier who won a tender (with bidId). */
export const savePayeeBank = onCall(async (req) => {
  const uid = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  if (p.bidId) {
    const b = (await db.doc(`bids/${id(p.bidId, 'bidId')}`).get()).data();
    if (!b || b.uid !== uid || b.status !== 'awarded') throw new HttpsError('not-found', 'This bid does not exist.');
    await requireOpenTenant(b.tenantId);
    await saveBankOf(b.tenantId, `b_${uid}`, uid, p);
    return { ok: true };
  }
  const { tenantId } = await begin(req, ['admin', 'buyer']);
  await saveBankOf(tenantId, id(p.payeeId, 'payeeId'), uid, p);
  return { ok: true };
});

/** The full details, for the administrator who checks them. Also says when the account is known from somewhere else. */
export const openPayeeBank = onCall(async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const [tenantId, payeeId] = [id(p.tenantId, 'tenantId'), id(p.payeeId, 'payeeId')];
  await requireMember(tenantId, by, ['admin']);
  const snap = await bankRef(tenantId, payeeId).get();
  const b = snap.data() as PayeeBank | undefined;
  if (!b) return { saved: false };
  await audit(tenantId, { action: 'payee.bank.view', actorUid: by, targetId: payeeId });
  const warnings: string[] = [];
  for (const d of (await db.collection(`tenants/${tenantId}/bankAccounts`).where('account', '==', b.account).get()).docs) {
    const e = (await db.doc(`tenants/${tenantId}/employees/${d.id}`).get()).data();
    warnings.push(`This is also the account of ${e ? `${e.firstName} ${e.lastName}` : 'somebody'}, who works here.`);
  }
  for (const d of (await db.collection(`tenants/${tenantId}/payeeBanks`).where('account', '==', b.account).get()).docs) {
    if (d.id !== payeeId) warnings.push(`${(await payeeRef(tenantId, d.id).get()).data()?.name ?? 'Another supplier'} has the same account.`);
  }
  return { saved: true, holder: b.holder, bank: b.bank, branchCode: b.branchCode, account: b.account, type: b.type, status: b.status, byLink: b.savedBy === 'link', warnings, version: String(snap.updateTime!.toMillis()) };
});

export const BANK_CHECKS = { letter: 'Compared with a bank letter', call: 'Called a number we already knew', name: 'Small refund: the name matches' } as const;
export const decidePayeeBank = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, ['admin']);
  const payeeId = id(p.payeeId, 'payeeId');
  const to = oneOf(p.status, 'status', ['verified', 'rejected']);
  const how = to === 'verified' ? oneOf(p.how, 'How you checked it', Object.keys(BANK_CHECKS) as (keyof typeof BANK_CHECKS)[]) : null;
  const note = to === 'rejected' ? str(p.note, 'The reason', 3, 300) : null;
  const seen = { s: (await payeeRef(tenantId, payeeId).get()).data() as PayeeDoc | undefined, b: (await bankRef(tenantId, payeeId).get()).data() as PayeeBank | undefined };
  if (!seen.s || !seen.b) throw new HttpsError('not-found', 'No bank details saved.');
  if (how === 'name' && seen.s.type !== 'person') throw new HttpsError('invalid-argument', 'For a supplier, compare with a bank letter or call.');
  const { override } = await assertNotInvolved(tenantId, by, [seen.b.savedBy, ...seen.s.chosenBy], p.override, ['admin']);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(bankRef(tenantId, payeeId));
    const b = snap.data() as PayeeBank | undefined;
    if (!b || b.savedBy !== seen.b!.savedBy || String(snap.updateTime!.toMillis()) !== p.version) throw new HttpsError('aborted', 'The bank details changed meanwhile. Open them and check again.');
    const problem = changeProblem('bank', b.status, to);
    if (problem) throw new HttpsError('failed-precondition', problem);
    tx.update(bankRef(tenantId, payeeId), { status: to, how, note, checkedBy: by, checkedAt: FieldValue.serverTimestamp() });
    tx.update(payeeRef(tenantId, payeeId), { 'bank.status': to, 'bank.note': note });
    auditIn(tx, tenantId, { action: 'payee.bank.decide', actorUid: by, targetId: payeeId, details: { to, ...(how ? { how } : {}), ...(override ? { soleAdminOverride: true } : {}) } });
  });
  await tellPayee(tenantId, payeeId, by, to === 'verified' ? 'The bank details were accepted.' : `The bank details were not accepted: ${note}`, to === 'verified' ? 'Accepted' : 'Not accepted');
  return { ok: true };
});

/** A bank letter with a supplier, an invoice with a payment, the signed contract, or a quotation. */
const AREAS = { payees: 'This supplier does not exist.', payments: 'This payment does not exist.', contracts: 'This contract does not exist.', quotes: 'This request does not exist.' } as const;
const place = (p: Params) => ({ area: oneOf(p.area, 'area', Object.keys(AREAS) as (keyof typeof AREAS)[]), docId: id(p.id, 'id') });
export const addMoneyFile = onCall(async (req) => {
  const { by, p, tenantId } = await begin(req, ['admin', 'buyer']);
  const { area, docId } = place(p);
  const path = str(p.path, 'path', 1, 500);
  const folder = `tenants/${tenantId}/${area}/${docId}/`;
  if (!path.startsWith(folder) || !/^file-\d{10,16}\.(pdf|jpg|png)$/.test(path.slice(folder.length))) throw new HttpsError('invalid-argument', 'The file is not in the right folder.');
  const file: StoredFile = { path, name: str(p.name, 'File name', 1, 200), type: await checkUpload(path) };
  const ref = db.doc(`tenants/${tenantId}/${area}/${docId}`);
  await db.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data();
    if (!d) throw new HttpsError('not-found', AREAS[area]);
    // What somebody approved must stay what they saw.
    if (area === 'payments' && d.status !== 'draft') throw new HttpsError('failed-precondition', 'This payment was sent for approval, so it cannot change. Ask the approver to send it back.');
    if (area === 'contracts' && d.status === 'stopped') throw new HttpsError('failed-precondition', 'This contract was stopped.');
    // A quotation shows a price, and nobody may see one before the comparison.
    if (area === 'quotes' && d.status !== 'comparing' && d.status !== 'chosen') throw new HttpsError('failed-precondition', 'First compare the prices. Then add the quotations.');
    if (d.files.length >= 10) throw new HttpsError('failed-precondition', 'At most 10 files.');
    if ((d.files as StoredFile[]).some((f) => f.path === path)) return;
    tx.update(ref, { files: [...d.files, file] });
    auditIn(tx, tenantId, { action: 'payment.file', actorUid: by, targetId: docId, details: { name: file.name, area } });
  });
  return { ok: true };
});
export const openMoneyFile = onCall({ memory: '512MiB' }, async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const tenantId = id(p.tenantId, 'tenantId');
  const { area, docId } = place(p);
  await requireMember(tenantId, by, area === 'payees' || area === 'quotes' ? ['admin', 'buyer'] : ['admin', 'buyer', 'approver', 'payroll']);
  const f = ((await db.doc(`tenants/${tenantId}/${area}/${docId}`).get()).data()?.files as StoredFile[] | undefined)?.[Number(p.index)];
  if (!f) throw new HttpsError('not-found', 'This file does not exist.');
  await audit(tenantId, { action: 'payment.view', actorUid: by, targetId: docId, details: { name: f.name } });
  return { name: f.name, type: f.type, data: await readFile(f.path) };
});
