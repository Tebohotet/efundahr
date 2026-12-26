// Asks a person to fill in their own details. They get a login that sees only their own record, and add their ID number,
// papers and bank details themselves. So the person who gave them a role in another app never sees those.
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { accountFor } from '../lib/accounts';
import { auditIn } from '../lib/audit';
import { db } from '../lib/db';
import { requireAuth, requireEditor, type MemberDoc } from '../lib/guards';
import { ROLES } from '../lib/roles';
import { id } from '../lib/validate';

/** People who left are not invited again by accident: first change their status back. */
export const mayInvite = (status: string): boolean => status !== 'left' && status !== 'archived';

/**
 * Gives the employee a login, or connects the one they already have in this business. Safe to call again.
 * Uses the email of the record, so the invitation can only go to the address that an administrator sees there.
 */
export async function invite(tenantId: string, employeeId: string, by: string): Promise<{ uid: string; email: string; needsPassword: boolean }> {
  const ref = db.doc(`tenants/${tenantId}/employees/${employeeId}`);
  const first = (await ref.get()).data();
  if (!first) throw new HttpsError('not-found', 'Employee not found.');
  if (!first.email) throw new HttpsError('failed-precondition', 'Add the email address of this person first.');
  if (!mayInvite(first.status)) throw new HttpsError('failed-precondition', 'This person has left. Change the status first.');
  const mail = first.email as string;
  const name = `${first.firstName} ${first.lastName}`;
  const { uid, created } = await accountFor(mail, name);
  const memberRef = db.doc(`tenants/${tenantId}/members/${uid}`);
  await db.runTransaction(async (tx) => {
    const [e, m] = [(await tx.get(ref)).data(), (await tx.get(memberRef)).data() as MemberDoc | undefined];
    if (!e || e.email !== mail) throw new HttpsError('aborted', 'This record was just changed. Try again.');
    if (e.loginUid && e.loginUid !== uid) throw new HttpsError('already-exists', 'This employee already has another login.');
    if (m?.employeeId && m.employeeId !== employeeId) throw new HttpsError('already-exists', 'This email address already belongs to another employee.');
    if (m && m.status !== 'active') throw new HttpsError('failed-precondition', 'The access of this person is suspended. Give access again first, under Access.');
    if (e.loginUid === uid && m) return;
    const link = { employeeId, roles: ROLES.filter((r) => r === 'employee' || m?.roles.includes(r)) };
    if (m) tx.update(memberRef, { ...link, updatedBy: by, updatedAt: FieldValue.serverTimestamp() });
    else tx.create(memberRef, { uid, email: mail, displayName: name, status: 'active', addedBy: by, addedAt: FieldValue.serverTimestamp(), ...link });
    tx.update(ref, { loginUid: uid, invitedAt: FieldValue.serverTimestamp(), ...(e.status === 'draft' ? { status: 'onboarding', statusAt: FieldValue.serverTimestamp(), statusBy: by } : {}) });
    auditIn(tx, tenantId, { action: 'employee.invite', actorUid: by, targetId: employeeId, details: { roles: link.roles, newLogin: created } });
  });
  return { uid, email: mail, needsPassword: created };
}

export const inviteEmployee = onCall(async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const tenantId = id(p.tenantId, 'tenantId');
  await requireEditor(tenantId, by, ['admin']);
  return invite(tenantId, id(p.employeeId, 'employeeId'), by);
});
