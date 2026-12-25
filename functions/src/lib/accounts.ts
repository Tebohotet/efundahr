import { adminAuth } from './db';

/**
 * The sign-in account for an email. When there is none yet it is made without a password; the app then sends the
 * "set your password" email, which also proves the person owns the address.
 */
export async function accountFor(email: string, displayName: string): Promise<{ uid: string; created: boolean }> {
  try {
    return { uid: (await adminAuth.getUserByEmail(email)).uid, created: false };
  } catch (e) {
    if ((e as { code?: string }).code !== 'auth/user-not-found') throw e;
  }
  return { uid: (await adminAuth.createUser({ email, displayName })).uid, created: true };
}
