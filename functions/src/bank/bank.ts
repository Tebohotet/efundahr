// Bank details of an employee. Same safety as Ilapha payouts: the full number is server-only, every change goes back
// to "waiting", and the person who saved it cannot be the one who approves it.
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { tellRecord } from '../chat/notices';
import { audit, auditIn } from '../lib/audit';
import { db } from '../lib/db';
import { isDemo } from '../lib/demoMode';
import { requireAuth, requireEditor, requireMember } from '../lib/guards';
import { assertSecondPerson } from '../lib/ownWork';
import { id, ok, oneOf, optStr } from '../lib/validate';
import { bankFrom, maskAccount } from '../rules/bank';
import { changeProblem } from '../status/statuses';

const refs = (tenantId: string, employeeId: string) => ({
  employee: db.doc(`tenants/${tenantId}/employees/${employeeId}`),
  bank: db.doc(`tenants/${tenantId}/bankAccounts/${employeeId}`),
});

export const saveBank = onCall(async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const tenantId = id(p.tenantId, 'tenantId');
  const employeeId = id(p.employeeId, 'employeeId');
  const member = await requireEditor(tenantId, by, ['admin', 'employee']);
  if (!member.roles.includes('admin') && member.employeeId !== employeeId) throw new HttpsError('permission-denied', 'You can only change your own bank details.');
  const details = ok(bankFrom(p, isDemo()));
  const { employee, bank } = refs(tenantId, employeeId);
  await db.runTransaction(async (tx) => {
    const [e, before] = [await tx.get(employee), (await tx.get(bank)).data()];
    if (!e.exists) throw new HttpsError('not-found', 'Employee not found.');
    tx.set(bank, { ...details, status: 'pending', savedBy: by, savedAt: FieldValue.serverTimestamp() });
    tx.update(employee, { bank: { status: 'pending', name: details.bank, last4: details.account.slice(-4) }, updatedAt: FieldValue.serverTimestamp() });
    auditIn(tx, tenantId, {
      action: 'bank.save', actorUid: by, targetId: employeeId,
      details: { from: before ? `${before.bank} ${maskAccount(before.account)}` : null, to: `${details.bank} ${maskAccount(details.account)}` },
    });
  });
  await tellRecord(tenantId, employeeId, by, 'Bank details were added or changed. A second person must compare them with the bank letter.', 'Waiting');
  return { status: 'pending' };
});

/** The full details, for the person who compares them with the bank letter. Every view is logged. */
export const openBank = onCall(async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const tenantId = id(p.tenantId, 'tenantId');
  const employeeId = id(p.employeeId, 'employeeId');
  await requireMember(tenantId, by, ['admin']);
  const snap = await refs(tenantId, employeeId).bank.get();
  const b = snap.data();
  if (!b) return { saved: false };
  await audit(tenantId, { action: 'bank.view', actorUid: by, targetId: employeeId });
  // version: which copy was looked at, so a change made meanwhile cannot be approved by accident.
  return { saved: true, holder: b.holder, bank: b.bank, branchCode: b.branchCode, account: b.account, type: b.type, status: b.status, version: String(snap.updateTime!.toMillis()) };
});

export const decideBank = onCall(async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const tenantId = id(p.tenantId, 'tenantId');
  const employeeId = id(p.employeeId, 'employeeId');
  const member = await requireEditor(tenantId, by, ['admin']);
  const to = oneOf(p.status, 'status', ['verified', 'rejected']);
  const note = optStr(p.note, 'Reason', 300);
  if (to === 'rejected' && !note) throw new HttpsError('invalid-argument', 'Say what does not match.');
  const { employee, bank } = refs(tenantId, employeeId);
  const savedBy = (await bank.get()).data()?.savedBy;
  const { override } = await assertSecondPerson(tenantId, savedBy === by || member.employeeId === employeeId, p.override);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(bank);
    const b = snap.data();
    if (!b) throw new HttpsError('not-found', 'No bank details saved.');
    if (b.savedBy !== savedBy || String(snap.updateTime!.toMillis()) !== p.version) throw new HttpsError('aborted', 'The bank details changed meanwhile. Open them and check again.');
    const problem = changeProblem('bank', b.status, to);
    if (problem) throw new HttpsError('failed-precondition', problem);
    tx.update(bank, { status: to, note, checkedBy: by, checkedAt: FieldValue.serverTimestamp() });
    tx.update(employee, { 'bank.status': to, 'bank.note': note, updatedAt: FieldValue.serverTimestamp() });
    auditIn(tx, tenantId, { action: 'bank.decide', actorUid: by, targetId: employeeId, details: { to, ...(override ? { soleAdminOverride: true } : {}) } });
  });
  await tellRecord(tenantId, employeeId, by, to === 'verified' ? 'The bank details were accepted.' : `The bank details were not accepted: ${note}`, to === 'verified' ? 'Accepted' : 'Not accepted');
  return { ok: true };
});
