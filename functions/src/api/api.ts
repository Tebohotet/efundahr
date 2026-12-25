// The HTTP API for other apps, server to server. Documented in developer-site/api and developer-site/public/openapi.yaml.
// It never accepts or returns ID numbers, tax numbers or bank details.
import { createHash } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { HttpsError, onRequest, type Request } from 'firebase-functions/v2/https';
import { db } from '../lib/db';
import { requireOpenTenant } from '../lib/guards';
import { todaySA } from '../lib/time';
import { str } from '../lib/validate';
import { createEmployeeIn, employeeFields } from '../people/createEmployee';
import { readiness } from '../rules/employee';
import { STATUSES } from '../status/statuses';
import { parseKey, secretMatches } from './keys';

export interface Caller { keyId: string; tenantId: string; app: string }
export interface Reply { status: number; body: unknown }

const EMPLOYEE_KEYS = ['externalRef', 'firstName', 'lastName', 'workerType', 'email', 'phone', 'occupation', 'department', 'startDate'];

async function callerOf(header: unknown): Promise<Caller> {
  const denied = new HttpsError('unauthenticated', 'Missing or invalid API key.');
  const k = parseKey(header);
  if (!k) throw denied;
  const d = (await db.doc(`apiKeyHashes/${k.keyId}`).get()).data();
  if (!d || d.active !== true || !secretMatches(k.secret, d.hash)) throw denied;
  return { keyId: k.keyId, tenantId: d.tenantId, app: d.app };
}

const refDoc = (c: Caller, externalRef: string) =>
  db.doc(`tenants/${c.tenantId}/externalRefs/${c.app}_${createHash('sha256').update(externalRef).digest('hex')}`);

/** What another app may know about a person it sent: where they stand, not what is on their papers. */
async function publicView(c: Caller, employeeId: string): Promise<Record<string, unknown>> {
  const e = (await db.doc(`tenants/${c.tenantId}/employees/${employeeId}`).get()).data();
  if (!e || e.source?.app !== c.app) throw new HttpsError('not-found', 'Employee not found.');
  const r = readiness(e, todaySA());
  return {
    id: employeeId, externalRef: e.source.externalRef, employeeNumber: e.employeeNumber, status: e.status, workerType: e.workerType,
    ready: r.blockers.length === 0, openItems: r.blockers.length,
  };
}

async function createEmployee(c: Caller, body: unknown): Promise<Reply> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new HttpsError('invalid-argument', 'Send a JSON object.');
  const p = body as Record<string, unknown>;
  const unknown = Object.keys(p).filter((k) => !EMPLOYEE_KEYS.includes(k));
  if (unknown.length) throw new HttpsError('invalid-argument', `Not accepted: ${unknown.join(', ')}. ID, tax and bank numbers are only captured inside eFundaHR.`);
  const externalRef = str(p.externalRef, 'externalRef', 1, 128);
  const fields = employeeFields(p);
  await requireOpenTenant(c.tenantId);
  const link = refDoc(c, externalRef);
  // Sending the same externalRef again returns the first record, so a retry never makes a second employee.
  const { employeeId, created } = await db.runTransaction(async (tx) => {
    const seen = (await tx.get(link)).data();
    if (seen) return { employeeId: seen.employeeId as string, created: false };
    const { ref } = await createEmployeeIn(tx, c.tenantId, fields, { app: c.app, externalRef }, `api:${c.keyId}`);
    tx.create(link, { employeeId: ref.id, at: FieldValue.serverTimestamp() });
    return { employeeId: ref.id, created: true };
  });
  return { status: created ? 201 : 200, body: await publicView(c, employeeId) };
}

export async function route(method: string, path: string, query: Record<string, unknown>, auth: unknown, body: unknown): Promise<Reply> {
  const parts = path.split('/').filter(Boolean);
  if (parts[0] !== 'v1') throw new HttpsError('not-found', 'Unknown address. Every address starts with /v1.');
  const [, area, item, extra] = parts;
  if (method === 'GET' && area === 'health' && !item) return { status: 200, body: { ok: true } };
  if (method === 'GET' && area === 'statuses' && !item) return { status: 200, body: STATUSES };
  if (area === 'employees' && !extra) {
    const c = await callerOf(auth);
    if (method === 'POST' && !item) return createEmployee(c, body);
    if (method === 'GET' && item) {
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(item)) throw new HttpsError('invalid-argument', 'That is not a valid id.');
      return { status: 200, body: await publicView(c, item) };
    }
    if (method === 'GET') {
      const seen = (await refDoc(c, str(query.externalRef, 'externalRef', 1, 128)).get()).data();
      if (!seen) throw new HttpsError('not-found', 'Employee not found.');
      return { status: 200, body: await publicView(c, seen.employeeId) };
    }
  }
  throw new HttpsError('not-found', 'Unknown address or method.');
}

export const api = onRequest({ invoker: 'public', cors: false }, async (req: Request, res) => {
  try {
    const r = await route(req.method, req.path, req.query as Record<string, unknown>, req.headers.authorization, req.body);
    res.set('Cache-Control', 'no-store').status(r.status).json(r.body);
  } catch (e) {
    if (e instanceof HttpsError) {
      res.status(e.httpErrorCode.status).json({ error: { code: e.code, message: e.message } });
      return;
    }
    logger.error('api failed', { method: req.method, path: req.path, error: String(e) });
    res.status(500).json({ error: { code: 'internal', message: 'Something went wrong on our side. Try again.' } });
  }
});
