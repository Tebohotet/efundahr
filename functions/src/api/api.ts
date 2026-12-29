// The HTTP API for other apps, server to server. Documented in developer-site/api and developer-site/public/openapi.yaml.
// It never accepts or returns ID numbers, tax numbers or bank details.
import { createHash } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { HttpsError, onRequest, type Request } from 'firebase-functions/v2/https';
import { appUrl } from '../config';
import { findAccount } from '../lib/accounts';
import { db } from '../lib/db';
import { DEMO_API_LIMIT, demoCount, isDemo } from '../lib/demoMode';
import { auditIn } from '../lib/audit';
import { requireOpenTenant, type MemberDoc } from '../lib/guards';
import { todaySA } from '../lib/time';
import { saveWork } from '../hours/hours';
import { optDate, str } from '../lib/validate';
import { requireModule } from '../lib/modules';
import { createEmployeeIn, employeeFields } from '../people/createEmployee';
import { refundFromApp, refundView } from '../payments/refunds';
import { tellRecord } from '../chat/notices';
import { invite, mayInvite } from '../people/invite';
import { readiness } from '../rules/employee';
import { STATUSES } from '../status/statuses';
import { partnerEmployer, partnerOf } from '../partners/partners';
import { parseKey, secretMatches } from './keys';

export interface Caller { keyId: string; tenantId: string; app: string }
export interface Reply { status: number; body: unknown }

const EMPLOYEE_KEYS = ['externalRef', 'firstName', 'lastName', 'workerType', 'email', 'phone', 'occupation', 'department', 'startDate', 'invite'];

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
  const externalRef = !e ? undefined : e.source?.app === c.app ? e.source.externalRef : e.appRefs?.[c.app];
  if (!e || externalRef === undefined) throw new HttpsError('not-found', 'Employee not found.');
  const r = readiness(e, todaySA());
  return {
    id: employeeId, externalRef, employeeNumber: e.employeeNumber, status: e.status, workerType: e.workerType,
    ready: r.open.length === 0, openItems: r.open.length,
    forPerson: r.open.filter((o) => o.who === 'person').length, forBusiness: r.open.filter((o) => o.who === 'business').length,
    invited: !!e.loginUid, link: isDemo() ? `${appUrl()}/#/try/${c.tenantId}/${employeeId}` : appUrl(),
  };
}

/** The record of somebody who already works here, found by their login: from another app, or added by hand. */
async function knownRecord(tenantId: string, mail: string): Promise<string | null> {
  const uid = await findAccount(mail);
  if (!uid) return null;
  const m = (await db.doc(`tenants/${tenantId}/members/${uid}`).get()).data() as MemberDoc | undefined;
  return m?.employeeId ?? null;
}

async function createEmployee(c: Caller, body: unknown): Promise<Reply> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new HttpsError('invalid-argument', 'Send a JSON object.');
  const p = body as Record<string, unknown>;
  const unknown = Object.keys(p).filter((k) => !EMPLOYEE_KEYS.includes(k));
  if (unknown.length) throw new HttpsError('invalid-argument', `Not accepted: ${unknown.join(', ')}. ID, tax and bank numbers are only captured inside eFundaHR.`);
  const externalRef = str(p.externalRef, 'externalRef', 1, 128);
  const fields = employeeFields(p);
  const inviting = p.invite === true;
  if (inviting && !fields.email) throw new HttpsError('invalid-argument', 'To invite somebody, send their email address.');
  await requireOpenTenant(c.tenantId);
  await requireModule(c.tenantId, 'hr');
  const link = refDoc(c, externalRef);
  // One person with a role in two apps is one employee, and gets one salary.
  const known = inviting ? await knownRecord(c.tenantId, fields.email!) : null;
  // Sending the same externalRef again returns the first record, so a retry never makes a second employee.
  const { employeeId, created } = await db.runTransaction(async (tx) => {
    const seen = (await tx.get(link)).data();
    if (seen) {
      const e = db.doc(`tenants/${c.tenantId}/employees/${seen.employeeId}`);
      // A role again, after the last one ended.
      if ((await tx.get(e)).data()?.roleEnded?.app === c.app) tx.update(e, { roleEnded: null });
      return { employeeId: seen.employeeId as string, created: false };
    }
    if (known) {
      const e = db.doc(`tenants/${c.tenantId}/employees/${known}`);
      const now = (await tx.get(e)).data();
      if (now) {
        if (now.source?.app !== c.app) tx.update(e, { [`appRefs.${c.app}`]: externalRef });
        tx.create(link, { employeeId: known, at: FieldValue.serverTimestamp() });
        auditIn(tx, c.tenantId, { action: 'employee.link', actorUid: `api:${c.keyId}`, targetId: known, details: { app: c.app } });
        return { employeeId: known, created: false };
      }
    }
    const { ref } = await createEmployeeIn(tx, c.tenantId, fields, { app: c.app, externalRef }, `api:${c.keyId}`);
    tx.create(link, { employeeId: ref.id, at: FieldValue.serverTimestamp() });
    return { employeeId: ref.id, created: true };
  });
  if (inviting) {
    const e = (await db.doc(`tenants/${c.tenantId}/employees/${employeeId}`).get()).data();
    if (e && mayInvite(e.status) && !e.loginUid) {
      // Suspended access, for example: an administrator has to decide. The answer then says invited: false.
      await invite(c.tenantId, employeeId, `api:${c.keyId}`).catch((x: unknown) => {
        if (!(x instanceof HttpsError) || x.code === 'internal') throw x;
      });
    }
  }
  return { status: created ? 201 : 200, body: await publicView(c, employeeId) };
}

/** Work that somebody did on a day in the other app, as proof next to the clocked time. Sending it again replaces it. */
async function putWork(c: Caller, body: unknown): Promise<Reply> {
  const p = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  const unknown = Object.keys(p).filter((k) => !['externalRef', 'date', 'count', 'what', 'first', 'last'].includes(k));
  if (unknown.length) throw new HttpsError('invalid-argument', `Not accepted: ${unknown.join(', ')}.`);
  const time = (k: 'first' | 'last') => {
    if (p[k] === undefined || p[k] === null) return null;
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(p[k]))) throw new HttpsError('invalid-argument', `${k} looks like 08:30.`);
    return String(p[k]);
  };
  const date = optDate(p.date, 'date');
  if (!date || date > todaySA()) throw new HttpsError('invalid-argument', 'Give the date, today or earlier.');
  if (!Number.isInteger(p.count) || (p.count as number) < 0 || (p.count as number) > 100_000) throw new HttpsError('invalid-argument', 'count is a whole number.');
  const work = { count: p.count as number, what: str(p.what, 'what', 2, 60), first: time('first'), last: time('last') };
  await requireOpenTenant(c.tenantId);
  const seen = (await refDoc(c, str(p.externalRef, 'externalRef', 1, 128)).get()).data();
  if (!seen) throw new HttpsError('not-found', 'Employee not found.');
  await saveWork(c.tenantId, seen.employeeId, date, c.app, () => work);
  return { status: 200, body: { ok: true } };
}

/** The last role of somebody ended in the other app. That app cannot decide that somebody left, so administrators are asked. */
async function roleEnded(c: Caller, body: unknown): Promise<Reply> {
  const p = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  const unknown = Object.keys(p).filter((k) => !['externalRef', 'role'].includes(k));
  if (unknown.length) throw new HttpsError('invalid-argument', `Not accepted: ${unknown.join(', ')}.`);
  const role = str(p.role, 'role', 2, 80);
  await requireOpenTenant(c.tenantId);
  const seen = (await refDoc(c, str(p.externalRef, 'externalRef', 1, 128)).get()).data();
  if (!seen) throw new HttpsError('not-found', 'Employee not found.');
  const ref = db.doc(`tenants/${c.tenantId}/employees/${seen.employeeId}`);
  const tell = await db.runTransaction(async (tx) => {
    const e = (await tx.get(ref)).data();
    if (!e || e.status === 'left' || e.status === 'archived' || e.roleEnded?.app === c.app) return false;
    tx.update(ref, { roleEnded: { app: c.app, role, on: todaySA() } });
    auditIn(tx, c.tenantId, { action: 'employee.role.ended', actorUid: `api:${c.keyId}`, targetId: ref.id, details: { app: c.app, role } });
    return true;
  });
  if (tell) await tellRecord(c.tenantId, ref.id, `api:${c.keyId}`, `The role "${role}" ended in another app. Does the work stop too? Then an administrator changes the status to Left. Until then the person stays in the pay run.`, 'Look');
  return { status: 200, body: await publicView(c, ref.id) };
}

export async function route(method: string, path: string, query: Record<string, unknown>, auth: unknown, body: unknown): Promise<Reply> {
  const parts = path.split('/').filter(Boolean);
  if (parts[0] !== 'v1') throw new HttpsError('not-found', 'Unknown address. Every address starts with /v1.');
  const [, area, item, extra] = parts;
  if (method === 'GET' && area === 'health' && !item) return { status: 200, body: { ok: true } };
  if (method === 'GET' && area === 'statuses' && !item) return { status: 200, body: STATUSES };
  // For the other app: is this key right, and for which business?
  if (method === 'GET' && area === 'business' && !item) {
    const c = await callerOf(auth);
    return { status: 200, body: { name: (await requireOpenTenant(c.tenantId)).name, app: c.app } };
  }
  if (method === 'POST' && area === 'partner' && item === 'employers' && !extra) return partnerEmployer(await partnerOf(auth), body);
  if (method === 'PUT' && area === 'ended' && !item) return roleEnded(await callerOf(auth), body);
  if (method === 'PUT' && area === 'work' && !item) return putWork(await callerOf(auth), body);
  if (area === 'payments' && !extra) {
    const c = await callerOf(auth);
    const seenOf = (v: unknown) => refDoc(c, `payment:${str(v, 'externalRef', 1, 128)}`);
    if (method === 'POST' && !item) {
      await demoCount(c.keyId, 'payments', DEMO_API_LIMIT);
      return refundFromApp(c.tenantId, c.app, `api:${c.keyId}`, seenOf((body as { externalRef?: unknown } | null)?.externalRef), body);
    }
    if (method === 'GET') {
      const found = item ?? ((await seenOf(query.externalRef).get()).data()?.paymentId as string | undefined);
      if (!found || !/^[A-Za-z0-9_-]{1,128}$/.test(found)) throw new HttpsError('not-found', 'Payment not found.');
      return { status: 200, body: await refundView(c.tenantId, c.app, found) };
    }
  }
  if (area === 'employees' && !extra) {
    const c = await callerOf(auth);
    if (method === 'POST' && !item) {
      await demoCount(c.keyId, 'people', DEMO_API_LIMIT);
      return createEmployee(c, body);
    }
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
