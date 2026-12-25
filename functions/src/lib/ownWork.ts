import { HttpsError } from 'firebase-functions/v2/https';
import { db } from './db';

/**
 * Nobody checks their own work. In a business with a single administrator there is nobody else, so that person may
 * go on with override = true, and the audit log says so.
 */
export async function assertSecondPerson(tenantId: string, isOwn: boolean, override: unknown): Promise<{ override: boolean }> {
  if (!isOwn) return { override: false };
  const admins = await db.collection(`tenants/${tenantId}/members`).where('status', '==', 'active').where('roles', 'array-contains', 'admin').limit(2).get();
  if (admins.size > 1) throw new HttpsError('permission-denied', 'Someone else must check this: it is your own work or your own record.');
  if (override !== true) throw new HttpsError('failed-precondition', 'You are the only administrator. Confirm that you checked this yourself.', { needsOverride: true });
  return { override: true };
}
