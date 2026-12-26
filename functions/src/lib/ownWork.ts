import { HttpsError } from 'firebase-functions/v2/https';
import { db } from './db';
import type { Role } from './roles';

/**
 * Nobody checks their own work. When there is nobody else with one of the [roles], that person may go on with
 * override = true, and the audit log says so.
 */
export async function assertSecondPerson(tenantId: string, isOwn: boolean, override: unknown, roles: Role[] = ['admin']): Promise<{ override: boolean }> {
  if (!isOwn) return { override: false };
  const checkers = new Set<string>();
  for (const role of roles) {
    const found = await db.collection(`tenants/${tenantId}/members`).where('status', '==', 'active').where('roles', 'array-contains', role).limit(2).get();
    found.docs.forEach((d) => checkers.add(d.id));
  }
  if (checkers.size > 1) throw new HttpsError('permission-denied', 'Someone else must check this: it is your own work or your own record.');
  if (override !== true) throw new HttpsError('failed-precondition', 'Nobody else can check this. Confirm that you checked it yourself.', { needsOverride: true });
  return { override: true };
}

/**
 * The same rule when more than one person was involved, for example in choosing a supplier. Somebody who was, may go on only
 * when nobody else with one of the [roles] can do it.
 */
export async function assertNotInvolved(tenantId: string, by: string, involved: string[], override: unknown, roles: Role[]): Promise<{ override: boolean }> {
  if (!involved.includes(by)) return { override: false };
  const active = (await db.collection(`tenants/${tenantId}/members`).where('status', '==', 'active').get()).docs.map((d) => d.data() as { uid: string; roles: Role[] });
  if (active.some((m) => !involved.includes(m.uid) && m.roles.some((r) => roles.includes(r)))) {
    throw new HttpsError('permission-denied', 'Somebody else must do this: you prepared it, or you helped to choose this supplier.');
  }
  if (override !== true) throw new HttpsError('failed-precondition', 'Nobody else can check this. Confirm that you checked it yourself.', { needsOverride: true });
  return { override: true };
}
