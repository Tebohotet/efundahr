import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { tellRecord } from '../chat/notices';
import { audit, auditIn } from '../lib/audit';
import { db } from '../lib/db';
import { demoLimit, isDemo } from '../lib/demoMode';
import { requireAuth, requireEditor, requireMember } from '../lib/guards';
import { requireModule } from '../lib/modules';
import { todaySA } from '../lib/time';
import { id, ok, oneOf, optDate, optStr } from '../lib/validate';
import { readiness } from '../rules/employee';
import { privateFrom } from '../rules/identity';
import { changeProblem, STATUSES, type StatusOf } from '../status/statuses';
import { createEmployeeIn, employeeFields } from './createEmployee';

/** Adds an employee (no employeeId) or changes the ordinary details of one. */
export const saveEmployee = onCall(async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const tenantId = id(p.tenantId, 'tenantId');
  await requireEditor(tenantId, by, ['admin']);
  const fields = employeeFields(p);
  if (!p.employeeId) {
    await requireModule(tenantId, 'hr');
    await demoLimit(by, 'people');
    return db.runTransaction(async (tx) => {
      const { ref, employeeNumber } = await createEmployeeIn(tx, tenantId, fields, { app: 'manual', externalRef: null }, by);
      return { employeeId: ref.id, employeeNumber };
    });
  }
  const ref = db.doc(`tenants/${tenantId}/employees/${id(p.employeeId, 'employeeId')}`);
  await db.runTransaction(async (tx) => {
    const e = (await tx.get(ref)).data();
    if (!e) throw new HttpsError('not-found', 'Employee not found.');
    const changed = Object.entries(fields).filter(([k, v]) => (e[k] ?? null) !== v).map(([k]) => k);
    if (changed.length === 0 && !e.roleEnded) return;
    // Saving the details means: an administrator looked, and this person stays.
    tx.update(ref, { ...fields, ...(e.roleEnded ? { roleEnded: null } : {}), updatedAt: FieldValue.serverTimestamp(), updatedBy: by });
    auditIn(tx, tenantId, { action: 'employee.update', actorUid: by, targetId: ref.id, details: { changed } });
  });
  return { employeeId: ref.id };
});

/** Moves an employee to another status. Becoming active needs everything on the readiness list. */
export const setEmployeeStatus = onCall(async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const tenantId = id(p.tenantId, 'tenantId');
  await requireEditor(tenantId, by, ['admin']);
  const to = oneOf(p.status, 'status', Object.keys(STATUSES.employee) as StatusOf<'employee'>[]);
  const reason = optStr(p.reason, 'Reason', 300);
  const endDate = optDate(p.endDate, 'Last day');
  if ((to === 'left' || to === 'suspended') && !reason) throw new HttpsError('invalid-argument', 'Give a reason.');
  if (to === 'left' && !endDate) throw new HttpsError('invalid-argument', 'Give the last day of work.');
  const ref = db.doc(`tenants/${tenantId}/employees/${id(p.employeeId, 'employeeId')}`);
  await db.runTransaction(async (tx) => {
    const e = (await tx.get(ref)).data();
    if (!e) throw new HttpsError('not-found', 'Employee not found.');
    const problem = changeProblem('employee', e.status, to);
    if (problem) throw new HttpsError('failed-precondition', problem);
    if (to === 'active') {
      const { blockers } = readiness(e, todaySA());
      if (blockers.length) throw new HttpsError('failed-precondition', `Not ready yet. ${blockers.join(' ')}`, { blockers });
    }
    if (to === 'left' && e.startDate && endDate! < e.startDate) throw new HttpsError('invalid-argument', 'The last day is before the start date.');
    tx.update(ref, {
      status: to, statusReason: reason, ...(e.roleEnded ? { roleEnded: null } : {}), statusAt: FieldValue.serverTimestamp(), statusBy: by, updatedAt: FieldValue.serverTimestamp(),
      ...(to === 'left' ? { endDate } : to === 'onboarding' ? { endDate: null } : {}),
    });
    auditIn(tx, tenantId, { action: 'employee.status', actorUid: by, targetId: ref.id, details: { from: e.status, to } });
  });
  if (to === 'active') await tellRecord(tenantId, ref.id, by, 'Everything is in order. You are active, and can be in a pay run.', 'Active');
  return { ok: true };
});

/**
 * Saves the ID or passport number and the tax number. Administrators for everybody, a person for themselves. A changed ID number means the ID paper is checked again.
 */
export const saveEmployeePrivate = onCall(async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const tenantId = id(p.tenantId, 'tenantId');
  const employeeId = id(p.employeeId, 'employeeId');
  const member = await requireEditor(tenantId, by, ['admin', 'employee']);
  const self = !member.roles.includes('admin');
  if (self && member.employeeId !== employeeId) throw new HttpsError('permission-denied', 'You can only add your own numbers.');
  const details = ok(privateFrom(p, todaySA(), isDemo()));
  const ref = db.doc(`tenants/${tenantId}/employees/${employeeId}`);
  const privateRef = db.doc(`tenants/${tenantId}/employeePrivate/${employeeId}`);
  const others = db.collection(`tenants/${tenantId}/employeePrivate`).where('idNumber', '==', details.idNumber).limit(2);
  await db.runTransaction(async (tx) => {
    const [e, before, same] = [(await tx.get(ref)).data(), (await tx.get(privateRef)).data(), await tx.get(others)];
    if (!e) throw new HttpsError('not-found', 'Employee not found.');
    // The person cannot see the numbers, so leaving the tax number empty means "not now", not "remove it".
    if (self) details.taxNumber ??= before?.taxNumber ?? null;
    if (same.docs.some((d) => d.id !== employeeId && d.data().idCountry === details.idCountry)) {
      throw new HttpsError('already-exists', 'Another employee in this business already has this ID number.');
    }
    const idChanged = !before || before.idNumber !== details.idNumber || before.idCountry !== details.idCountry;
    // After an administrator compared the number with the ID, the person can only add a tax number that was missing.
    if (self && e.checks?.id === 'verified' && (idChanged || (before?.taxNumber && before.taxNumber !== details.taxNumber))) {
      throw new HttpsError('permission-denied', 'Your ID was already checked. Ask an administrator to change these numbers.');
    }
    tx.set(privateRef, { ...details, updatedAt: FieldValue.serverTimestamp(), updatedBy: by });
    tx.update(ref, {
      idType: details.idType, hasTaxNumber: details.taxNumber !== null, updatedAt: FieldValue.serverTimestamp(), updatedBy: by,
      ...(idChanged && e.checks?.id === 'verified' ? { 'checks.id': 'pending' } : {}),
    });
    auditIn(tx, tenantId, { action: 'employee.private.save', actorUid: by, targetId: employeeId, details: { idChanged, hasTaxNumber: details.taxNumber !== null } });
  });
  return { ok: true };
});

/** Shows the ID and tax numbers. Written to the audit log before the numbers leave the server. */
export const openEmployeePrivate = onCall(async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const tenantId = id(p.tenantId, 'tenantId');
  const employeeId = id(p.employeeId, 'employeeId');
  await requireMember(tenantId, by, ['admin']);
  const d = (await db.doc(`tenants/${tenantId}/employeePrivate/${employeeId}`).get()).data();
  if (!d) return { saved: false };
  await audit(tenantId, { action: 'employee.private.view', actorUid: by, targetId: employeeId });
  return { saved: true, idType: d.idType, idNumber: d.idNumber, idCountry: d.idCountry, taxNumber: d.taxNumber, birthDate: d.birthDate ?? null };
});
