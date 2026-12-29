// Who may sign in to a business, and with which roles. Roles live here and not in custom claims, so a change works
// at once and one person can have different roles in different businesses.
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { accountFor } from '../lib/accounts';
import { auditIn } from '../lib/audit';
import { notInDemo } from '../lib/demoMode';
import { db } from '../lib/db';
import { requireAuth, requireEditor } from '../lib/guards';
import { cleanRoles } from '../lib/roles';
import { email, id, ok, oneOf, optStr, str } from '../lib/validate';
import { changeProblem } from '../status/statuses';

export const addMember = onCall(async (req) => {
  notInDemo();
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const tenantId = id(p.tenantId, 'tenantId');
  await requireEditor(tenantId, by, ['admin']);
  const mail = email(p.email);
  const displayName = str(p.displayName, 'Name', 2, 80);
  const roles = ok(cleanRoles(p.roles));
  const employeeId = optStr(p.employeeId, 'employeeId', 128);
  if (employeeId) id(employeeId, 'employeeId');
  if (roles.includes('employee') && !employeeId) throw new HttpsError('invalid-argument', 'Choose which employee this login belongs to.');

  const { uid, created } = await accountFor(mail, displayName);
  const memberRef = db.doc(`tenants/${tenantId}/members/${uid}`);
  const employeeRef = employeeId ? db.doc(`tenants/${tenantId}/employees/${employeeId}`) : null;
  await db.runTransaction(async (tx) => {
    const member = await tx.get(memberRef);
    const employee = employeeRef ? await tx.get(employeeRef) : null;
    if (member.exists) throw new HttpsError('already-exists', 'This person already has access. Change their roles instead.');
    if (employee && !employee.exists) throw new HttpsError('not-found', 'Employee not found.');
    if (employee?.data()?.loginUid) throw new HttpsError('already-exists', 'This employee already has a login.');
    tx.create(memberRef, {
      uid, email: mail, displayName, roles, status: 'active', addedBy: by, addedAt: FieldValue.serverTimestamp(), ...(employeeId ? { employeeId } : {}),
    });
    if (employeeRef) tx.update(employeeRef, { loginUid: uid });
    auditIn(tx, tenantId, { action: 'member.add', actorUid: by, targetId: uid, details: { roles, employeeId } });
  });
  return { uid, email: mail, needsPassword: created };
});

export const updateMember = onCall(async (req) => {
  notInDemo();
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const tenantId = id(p.tenantId, 'tenantId');
  const uid = id(p.uid, 'uid');
  await requireEditor(tenantId, by, ['admin']);
  // Also keeps at least one administrator: the caller is one and cannot change themselves.
  if (uid === by) throw new HttpsError('permission-denied', 'You cannot change your own access. Ask another administrator.');
  const ref = db.doc(`tenants/${tenantId}/members/${uid}`);
  await db.runTransaction(async (tx) => {
    const m = (await tx.get(ref)).data();
    if (!m) throw new HttpsError('not-found', 'This person has no access here.');
    const change: Record<string, unknown> = {};
    if (p.roles !== undefined) {
      const roles = ok(cleanRoles(p.roles));
      if (roles.includes('employee') && !m.employeeId) throw new HttpsError('invalid-argument', 'The employee role needs a linked employee record.');
      change.roles = roles;
    }
    if (p.status !== undefined && p.status !== m.status) {
      const status = oneOf(p.status, 'status', ['active', 'suspended']);
      const problem = changeProblem('member', m.status, status);
      if (problem) throw new HttpsError('failed-precondition', problem);
      change.status = status;
    }
    if (Object.keys(change).length === 0) throw new HttpsError('invalid-argument', 'Nothing to change.');
    tx.update(ref, { ...change, updatedBy: by, updatedAt: FieldValue.serverTimestamp() });
    auditIn(tx, tenantId, { action: 'member.update', actorUid: by, targetId: uid, details: change });
  });
  return { ok: true };
});
