// Who may do what. Every function starts with one of these. Based on the LMS guards; roles are a list here because
// one person can be, for example, both payroll and approver (they still may not approve their own work).
import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import { db } from './db';
import { demoLimit } from './demoMode';
import type { Role } from './roles';

export interface MemberDoc {
  uid: string;
  email: string;
  displayName: string;
  roles: Role[];
  status: 'active' | 'suspended';
  /** Set when this login belongs to an employee record. */
  employeeId?: string;
}

export function requireAuth(req: CallableRequest<unknown>): string {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  // A session that another app started (partners/partners.ts) is for one business, and for one working day.
  const { only, until } = req.auth!.token as { only?: string; until?: number };
  if (only) {
    if (!(Number(until) > Date.now())) throw new HttpsError('unauthenticated', 'Your session is over. Open eFundaHR again from the other app.');
    const asked = (req.data as { tenantId?: unknown } | null | undefined)?.tenantId;
    if (asked !== undefined && asked !== null && asked !== only) throw new HttpsError('permission-denied', 'You came from another app, for one business. Sign in to eFundaHR itself for the others.');
  }
  return uid;
}

/** eFundaHR's own staff: a claim that only the server-side script can set. */
export function requirePlatformAdmin(req: CallableRequest<unknown>): string {
  const uid = requireAuth(req);
  if (req.auth?.token.platformAdmin !== true) throw new HttpsError('permission-denied', 'Only eFundaHR staff can do this.');
  return uid;
}

/** The business must exist and not be suspended (used for every change). */
export async function requireOpenTenant(tenantId: string): Promise<FirebaseFirestore.DocumentData> {
  const t = (await db.doc(`tenants/${tenantId}`).get()).data();
  if (!t) throw new HttpsError('not-found', 'Business not found.');
  if (t.status === 'suspended') throw new HttpsError('failed-precondition', t.suspendedFor === 'billing' ? 'An invoice of eFundaHR was not paid, so nothing can be changed. An administrator can pay it under Plan and invoices.' : t.suspendedFor === 'stopped' ? 'This business stopped using eFundaHR. An administrator can start again under Plan and invoices.' : 'This business is suspended. Contact eFundaHR support.');
  return t;
}

/** The caller must be an active member with one of the roles. */
export async function requireMember(tenantId: string, uid: string, roles: Role[]): Promise<MemberDoc> {
  const m = (await db.doc(`tenants/${tenantId}/members/${uid}`).get()).data() as MemberDoc | undefined;
  if (!m || m.status !== 'active' || !m.roles.some((r) => roles.includes(r))) {
    throw new HttpsError('permission-denied', 'You do not have permission to do this in this business.');
  }
  return m;
}

/** Membership check plus "business is open", for functions that change something. */
export async function requireEditor(tenantId: string, uid: string, roles: Role[]): Promise<MemberDoc> {
  const m = await requireMember(tenantId, uid, roles);
  await demoLimit(uid, 'changes');
  await requireOpenTenant(tenantId);
  return m;
}
