import { createHash } from 'node:crypto';
import { adminAuth } from './db';
import { isDemo } from './demoMode';

/** In the demo no account is made for an email address that somebody typed, so nothing can ever be sent to it. */
const demoUid = (email: string) => `mail_${createHash('sha256').update(email).digest('hex').slice(0, 24)}`;

/** The account of an email address, or null. */
export async function findAccount(email: string): Promise<string | null> {
  if (isDemo()) return demoUid(email);
  return adminAuth.getUserByEmail(email).then((u) => u.uid, (e: { code?: string }) => {
    if (e.code !== 'auth/user-not-found') throw e;
    return null;
  });
}

/**
 * The sign-in account for an email. When there is none yet it is made without a password; the app then sends the
 * "set your password" email, which also proves the person owns the address.
 */
export async function accountFor(email: string, displayName: string): Promise<{ uid: string; created: boolean }> {
  const uid = await findAccount(email);
  if (uid) return { uid, created: false };
  return { uid: (await adminAuth.createUser({ email, displayName })).uid, created: true };
}
