// Keys that let another app (Ilapha, eFundaSA, CatholicSA) talk to eFundaHR for one business.
// The key is shown once. Only its hash is stored, in apiKeyHashes, which no app can read.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { auditIn } from '../lib/audit';
import { db } from '../lib/db';
import { notInDemo } from '../lib/demoMode';
import { requireAuth, requireEditor, requireMember } from '../lib/guards';
import { id, oneOf, str } from '../lib/validate';

export const API_APPS = ['efundasa', 'catholicsa', 'ilapha', 'other'] as const;

export const hashSecret = (secret: string): string => createHash('sha256').update(secret).digest('hex');
export const formatKey = (keyId: string, secret: string): string => `efhr_${keyId}_${secret}`;

/** Splits "Bearer efhr_<keyId>_<secret>", or null when it does not look like one of our keys. */
export function parseKey(header: unknown): { keyId: string; secret: string } | null {
  const m = /^Bearer efhr_([A-Za-z0-9]{20})_([A-Za-z0-9_-]{43})$/.exec(String(header ?? ''));
  return m ? { keyId: m[1], secret: m[2] } : null;
}

export function secretMatches(secret: string, hash: unknown): boolean {
  if (typeof hash !== 'string') return false;
  const a = Buffer.from(hashSecret(secret), 'hex');
  const b = Buffer.from(hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

export const createApiKey = onCall(async (req) => {
  notInDemo();
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const tenantId = id(p.tenantId, 'tenantId');
  await requireEditor(tenantId, by, ['admin']);
  const name = str(p.name, 'Name', 2, 60);
  const app = oneOf(p.app, 'app', API_APPS);
  const secret = randomBytes(32).toString('base64url');
  const ref = db.collection(`tenants/${tenantId}/apiKeys`).doc();
  const batch = db.batch();
  batch.create(ref, { name, app, active: true, last4: secret.slice(-4), createdBy: by, createdAt: FieldValue.serverTimestamp() });
  batch.create(db.doc(`apiKeyHashes/${ref.id}`), { tenantId, app, active: true, hash: hashSecret(secret) });
  auditIn(batch, tenantId, { action: 'apiKey.create', actorUid: by, targetId: ref.id, details: { name, app } });
  await batch.commit();
  return { keyId: ref.id, key: formatKey(ref.id, secret) };
});

export const revokeApiKey = onCall(async (req) => {
  notInDemo();
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const tenantId = id(p.tenantId, 'tenantId');
  const keyId = id(p.keyId, 'keyId');
  // Not requireEditor: a leaked key must be stoppable even while the business is suspended.
  await requireMember(tenantId, by, ['admin']);
  const ref = db.doc(`tenants/${tenantId}/apiKeys/${keyId}`);
  if (!(await ref.get()).exists) throw new HttpsError('not-found', 'Key not found.');
  const batch = db.batch();
  batch.update(ref, { active: false, revokedBy: by, revokedAt: FieldValue.serverTimestamp() });
  batch.update(db.doc(`apiKeyHashes/${keyId}`), { active: false });
  auditIn(batch, tenantId, { action: 'apiKey.revoke', actorUid: by, targetId: keyId });
  await batch.commit();
  return { ok: true };
});
