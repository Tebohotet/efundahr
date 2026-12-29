import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { accountFor } from '../lib/accounts';
import { auditIn } from '../lib/audit';
import { notInDemo } from '../lib/demoMode';
import { db } from '../lib/db';
import { requireAuth, requireEditor, requirePlatformAdmin } from '../lib/guards';
import { cleanModules } from '../lib/modules';
import { email, id, ok, oneOf, optStr, str } from '../lib/validate';
import { changeProblem } from '../status/statuses';

/** eFundaHR staff: add a business and its first administrator. */
export const createTenant = onCall(async (req) => {
  const by = requirePlatformAdmin(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const name = str(p.name, 'Business name', 2, 100);
  const adminEmail = email(p.adminEmail, 'Administrator email');
  const adminName = str(p.adminName, 'Administrator name', 2, 80);

  const modules = ok(cleanModules(p.modules ?? ['hr']));

  const { uid, created } = await accountFor(adminEmail, adminName);
  const ref = db.collection('tenants').doc();
  const batch = db.batch();
  batch.create(ref, { name, legalName: name, status: 'trial', modules, createdBy: by, createdAt: FieldValue.serverTimestamp() });
  batch.create(ref.collection('members').doc(uid), {
    uid, email: adminEmail, displayName: adminName, roles: ['admin'], status: 'active', addedBy: by, addedAt: FieldValue.serverTimestamp(),
  });
  auditIn(batch, ref.id, { action: 'tenant.create', actorUid: by, targetId: ref.id, details: { firstAdmin: uid } });
  await batch.commit();
  return { tenantId: ref.id, adminEmail, needsPassword: created };
});

/** Company details: they are printed on payslips later, so only administrators change them. */
export const updateTenant = onCall(async (req) => {
  notInDemo();
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const tenantId = id(p.tenantId, 'tenantId');
  await requireEditor(tenantId, by, ['admin']);
  const fields = {
    // Not sent = not changed. A pay run needs an answer.
    ...(p.sdl ? { sdlLiable: oneOf(p.sdl, 'SDL', ['yes', 'no']) === 'yes' } : {}),
    name: str(p.name, 'Business name', 2, 100),
    legalName: str(p.legalName, 'Legal name', 2, 150),
    address: optStr(p.address, 'Address', 300),
    regNo: optStr(p.regNo, 'Registration number', 20),
    vatNo: optStr(p.vatNo, 'VAT number', 10),
    payeRef: optStr(p.payeRef, 'PAYE reference', 10),
    uifRef: optStr(p.uifRef, 'UIF reference', 12),
    sdlRef: optStr(p.sdlRef, 'SDL reference', 10),
  };
  if (fields.vatNo && !/^4\d{9}$/.test(fields.vatNo)) throw new HttpsError('invalid-argument', 'A VAT number is 4 followed by 9 digits.');
  if (fields.regNo && !/^\d{4}\/\d{6}\/\d{2}$/.test(fields.regNo)) throw new HttpsError('invalid-argument', 'A registration number looks like 2019/123456/07.');
  for (const [k, letter, label] of [['payeRef', '7', 'PAYE'], ['sdlRef', 'L', 'SDL']] as const) {
    const v = fields[k];
    if (v && !new RegExp(`^${letter}\\d{9}$`).test(v)) throw new HttpsError('invalid-argument', `The ${label} reference is ${letter} followed by 9 digits.`);
  }
  const batch = db.batch();
  batch.update(db.doc(`tenants/${tenantId}`), { ...fields, updatedAt: FieldValue.serverTimestamp(), updatedBy: by });
  auditIn(batch, tenantId, { action: 'tenant.update', actorUid: by, targetId: tenantId });
  await batch.commit();
  return { ok: true };
});

/** Which parts of the platform the business uses. Switching one off hides it and stops new work; nothing is deleted. */
export const setModules = onCall(async (req) => {
  notInDemo();
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const tenantId = id(p.tenantId, 'tenantId');
  await requireEditor(tenantId, by, ['admin']);
  const modules = ok(cleanModules(p.modules));
  const batch = db.batch();
  batch.update(db.doc(`tenants/${tenantId}`), { modules, updatedAt: FieldValue.serverTimestamp(), updatedBy: by });
  auditIn(batch, tenantId, { action: 'tenant.modules', actorUid: by, targetId: tenantId, details: { modules } });
  await batch.commit();
  return { ok: true };
});

/** eFundaHR staff: trial, active or suspended. */
export const setTenantStatus = onCall(async (req) => {
  const by = requirePlatformAdmin(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const tenantId = id(p.tenantId, 'tenantId');
  const to = oneOf(p.status, 'status', ['trial', 'active', 'suspended']);
  const reason = optStr(p.reason, 'Reason', 300);
  if (to === 'suspended' && !reason) throw new HttpsError('invalid-argument', 'Say why the business is suspended.');
  const ref = db.doc(`tenants/${tenantId}`);
  await db.runTransaction(async (tx) => {
    const t = (await tx.get(ref)).data();
    if (!t) throw new HttpsError('not-found', 'Business not found.');
    const problem = changeProblem('tenant', t.status, to);
    if (problem) throw new HttpsError('failed-precondition', problem);
    tx.update(ref, { status: to, statusReason: reason, suspendedFor: to === 'suspended' ? 'staff' : null, updatedAt: FieldValue.serverTimestamp(), updatedBy: by });
    auditIn(tx, tenantId, { action: 'tenant.status', actorUid: by, targetId: tenantId, details: { from: t.status, to, reason } });
  });
  return { ok: true };
});
