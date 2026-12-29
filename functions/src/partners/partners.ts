// Partner apps (iLapha): they set up a business here for their customer, and hand people over without a second sign-in.
// A partner says who somebody is. What that person may do is decided here, and only in the one business of the ticket.
import { randomBytes } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { API_APPS, formatKey, hashSecret, parseKey, secretMatches } from '../api/keys';
import { accountFor, findAccount } from '../lib/accounts';
import { auditIn } from '../lib/audit';
import { adminAuth, db } from '../lib/db';
import { notInDemo, projectId } from '../lib/demoMode';
import { requireAuth, requirePlatformAdmin, type MemberDoc } from '../lib/guards';
import { todaySA } from '../lib/time';
import { email, oneOf, optStr, str } from '../lib/validate';
import { invite, mayInvite } from '../people/invite';
import { issuerOf, readTicket, sha, type Ticket } from './tickets';

type Params = Record<string, unknown>;
type App = (typeof API_APPS)[number];
export interface PartnerDoc { name: string; keysUrl: string; origins: string[]; active: boolean; hash: string | null; last4: string | null }
interface EmployerDoc { app: string; externalRef: string; tenantId: string; keyId: string; made: boolean }
const PARTNER_APPS = API_APPS.filter((a) => a !== 'other');
const NAMES: Record<string, string> = { ilapha: 'iLapha', efundasa: 'eFundaSA', catholicsa: 'CatholicSA' };
const at = () => FieldValue.serverTimestamp();
const partnerRef = (app: string) => db.doc(`partners/${app}`);
const employerRef = (app: string, externalRef: string) => db.doc(`partnerEmployers/${app}_${sha(externalRef)}`);
const personRef = (app: string, sub: string) => db.doc(`partnerPeople/${app}_${sha(sub)}`);
/** A session of a partner ends after this. Then the person opens eFundaHR from the partner app again. */
export const SESSION_HOURS = 8;
const LINK_MINUTES = 15;
export const PARTNER_PER_HOUR = 60;
const PERSON_PER_HOUR = 60;

async function hourly(who: string, max: number): Promise<void> {
  const ref = db.doc(`limits/${sha(`${who}|${new Date().toISOString().slice(0, 13)}`)}`);
  await db.runTransaction(async (tx) => {
    const n = Number((await tx.get(ref)).data()?.count ?? 0);
    if (n >= max) throw new HttpsError('resource-exhausted', 'Too many requests. Try again in an hour.');
    tx.set(ref, { count: n + 1, day: todaySA() });
  });
}

// ---- eFundaHR staff ----

const httpsUrl = (v: unknown, field: string): URL => {
  const s = str(v, field, 10, 300);
  if (!URL.canParse(s) || new URL(s).protocol !== 'https:') throw new HttpsError('invalid-argument', `${field} starts with https://`);
  return new URL(s);
};

/** Adds a partner, or changes it. Switching it off works at once, for its key and for its tickets. */
export const savePartner = onCall(async (req) => {
  const by = requirePlatformAdmin(req);
  const p = (req.data ?? {}) as Params;
  const app = oneOf(p.app, 'app', PARTNER_APPS);
  const active = oneOf(p.active, 'Working', ['yes', 'no']) === 'yes';
  const keysUrl = httpsUrl(p.keysUrl, 'The address of the public keys').href;
  const origins = [...new Set(str(p.origins, 'The addresses of the app', 10, 1000).split(/[\s,]+/).filter(Boolean).map((o) => httpsUrl(o, 'An address of the app').origin))];
  await db.runTransaction(async (tx) => {
    const now = (await tx.get(partnerRef(app))).data() as PartnerDoc | undefined;
    tx.set(partnerRef(app), { name: NAMES[app], keysUrl, origins, active, hash: now?.hash ?? null, last4: now?.last4 ?? null, updatedBy: by, updatedAt: at() });
    tx.set(db.collection('platformLog').doc(), { action: 'partner.save', actorUid: by, at: at(), details: { app, active, keysUrl, origins } });
  });
  return { ok: true };
});

/** A new key for the server of the partner, shown once. The one before it stops. */
export const makePartnerKey = onCall(async (req) => {
  const by = requirePlatformAdmin(req);
  const app = oneOf((req.data as Params | undefined)?.app, 'app', PARTNER_APPS);
  const secret = randomBytes(32).toString('base64url');
  await db.runTransaction(async (tx) => {
    if (!(await tx.get(partnerRef(app))).exists) throw new HttpsError('not-found', 'Add the partner first.');
    tx.update(partnerRef(app), { hash: hashSecret(secret), last4: secret.slice(-4), keyBy: by, keyAt: at() });
    tx.set(db.collection('platformLog').doc(), { action: 'partner.key', actorUid: by, at: at(), details: { app } });
  });
  return { key: `efhp_${app}_${secret}` };
});

export const listPartners = onCall(async (req) => {
  requirePlatformAdmin(req);
  const partners = (await db.collection('partners').get()).docs.map((d) => {
    const p = d.data() as PartnerDoc;
    return { app: d.id, name: p.name, keysUrl: p.keysUrl, origins: p.origins, active: p.active, last4: p.last4 };
  });
  return { partners, aud: projectId() };
});

// ---- The server of the partner ----

export async function partnerOf(header: unknown): Promise<{ app: App; name: string }> {
  const denied = new HttpsError('unauthenticated', 'Missing or invalid partner key.');
  const m = /^Bearer efhp_([a-z]{2,20})_([A-Za-z0-9_-]{43})$/.exec(String(header ?? ''));
  const p = m ? ((await partnerRef(m[1]).get()).data() as PartnerDoc | undefined) : undefined;
  if (!m || !p?.active || !secretMatches(m[2], p.hash)) throw denied;
  return { app: m[1] as App, name: p.name };
}

const only = (p: Params, allowed: string[]) => {
  const unknown = Object.keys(p).filter((k) => !allowed.includes(k));
  if (unknown.length) throw new HttpsError('invalid-argument', `Not accepted: ${unknown.join(', ')}.`);
};
const STOPPED = () => new HttpsError('failed-precondition', 'The business stopped this connection. An administrator can make a new key under Connected apps; send it as apiKey.', { why: 'stopped' });

/** Writes a new API key of this business, made by the partner. */
function newKey(w: FirebaseFirestore.Transaction, tenantId: string, partner: { app: App; name: string }): { keyId: string; key: string } {
  const secret = randomBytes(32).toString('base64url');
  const ref = db.collection(`tenants/${tenantId}/apiKeys`).doc();
  const by = `partner:${partner.app}`;
  w.create(ref, { name: `Made by ${partner.name}`, app: partner.app, active: true, last4: secret.slice(-4), createdBy: by, createdAt: at() });
  w.create(db.doc(`apiKeyHashes/${ref.id}`), { tenantId, app: partner.app, active: true, hash: hashSecret(secret) });
  auditIn(w, tenantId, { action: 'apiKey.create', actorUid: by, targetId: ref.id, details: { app: partner.app } });
  return { keyId: ref.id, key: formatKey(ref.id, secret) };
}

/**
 * POST /v1/partner/employers. Three uses: make a business; connect one that exists, with a key that its administrator made
 * (apiKey); or get a new key for one that is connected (newKey).
 */
export async function partnerEmployer(partner: { app: App; name: string }, body: unknown): Promise<{ status: number; body: unknown }> {
  notInDemo('In the demo the businesses exist already. Use the demo keys, and the link that the API gives for a person.');
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new HttpsError('invalid-argument', 'Send a JSON object.');
  const p = body as Params;
  only(p, ['externalRef', 'name', 'regNo', 'owner', 'agreed', 'apiKey', 'newKey']);
  const externalRef = str(p.externalRef, 'externalRef', 1, 128);
  await hourly(`partner:${partner.app}`, PARTNER_PER_HOUR);
  const { app } = partner;
  const by = `partner:${app}`;
  const ref = employerRef(app, externalRef);
  const hashes = (keyId: string) => db.doc(`apiKeyHashes/${keyId}`);
  const view = (status: number, tenantId: string, t: FirebaseFirestore.DocumentData, key: string | null) =>
    ({ status, body: { id: tenantId, externalRef, name: t.name, status: t.status, apiKey: key } });

  if (p.apiKey !== undefined) {
    const k = parseKey(`Bearer ${String(p.apiKey)}`);
    return db.runTransaction(async (tx) => {
      const h = k ? (await tx.get(hashes(k.keyId))).data() : undefined;
      if (!k || !h || h.active !== true || h.app !== app || !secretMatches(k.secret, h.hash)) throw new HttpsError('permission-denied', `This key does not work, or was not made for ${partner.name}.`);
      const seen = (await tx.get(ref)).data() as EmployerDoc | undefined;
      const others = (await tx.get(db.collection('partnerEmployers').where('tenantId', '==', h.tenantId))).docs.filter((d) => d.data().app === app && d.id !== ref.id);
      const t = (await tx.get(db.doc(`tenants/${h.tenantId}`))).data()!;
      if ((seen && seen.tenantId !== h.tenantId) || others.length) throw new HttpsError('already-exists', 'This business, or this externalRef, is connected to another one already.');
      tx.set(ref, { app, externalRef, tenantId: h.tenantId, keyId: k.keyId, made: false } satisfies EmployerDoc);
      auditIn(tx, h.tenantId, { action: 'partner.connect', actorUid: by, targetId: h.tenantId, details: { app } });
      return view(seen ? 200 : 201, h.tenantId, t, null);
    });
  }

  // Everything is checked before the lookup, so a wrong request never looks right only because it is a repeat.
  const name = str(p.name, 'name', 2, 100);
  const regNo = optStr(p.regNo, 'regNo', 20);
  if (regNo && !/^\d{4}\/\d{6}\/\d{2}$/.test(regNo)) throw new HttpsError('invalid-argument', 'A registration number looks like 2019/123456/07.');
  const o = (typeof p.owner === 'object' && p.owner !== null ? p.owner : {}) as Params;
  only(o, ['externalRef', 'email', 'emailVerified', 'name']);
  const owner = { sub: str(o.externalRef, 'owner.externalRef', 1, 128), mail: email(o.email, 'owner.email'), name: str(o.name, 'owner.name', 2, 80) };
  if (o.emailVerified !== true) throw new HttpsError('failed-precondition', 'The owner must confirm their email address in your app first (owner.emailVerified).');
  if (p.agreed !== true) throw new HttpsError('failed-precondition', 'The owner must agree that you set up eFundaHR for the business (agreed).');

  const before = (await ref.get()).data() as EmployerDoc | undefined;
  // Outside the transaction, because it makes an account. Not needed for a business that exists.
  const uid = before ? null : (((await personRef(app, owner.sub).get()).data()?.uid as string | undefined) ?? (await accountFor(owner.mail, owner.name)).uid);
  const linkable = uid ? await neverUsed(uid) : false;
  return db.runTransaction(async (tx) => {
    const seen = (await tx.get(ref)).data() as EmployerDoc | undefined;
    if (seen) {
      const [t, h] = [(await tx.get(db.doc(`tenants/${seen.tenantId}`))).data()!, (await tx.get(hashes(seen.keyId))).data()];
      if (h?.active !== true) throw STOPPED();
      if (p.newKey !== true) return view(200, seen.tenantId, t, null);
      const made = newKey(tx, seen.tenantId, partner);
      tx.update(hashes(seen.keyId), { active: false });
      tx.update(db.doc(`tenants/${seen.tenantId}/apiKeys/${seen.keyId}`), { active: false, revokedBy: by, revokedAt: at() });
      tx.update(ref, { keyId: made.keyId });
      return view(200, seen.tenantId, t, made.key);
    }
    if (!uid) throw new HttpsError('aborted', 'Try again.');
    const known = await tx.get(personRef(app, owner.sub));
    const t = db.collection('tenants').doc();
    // No billing: like a business that eFundaHR staff add, until staff switch it on.
    const doc = { name, legalName: name, regNo, status: 'trial', modules: ['hr', 'payments'], partner: app, agreedAt: at(), createdBy: by, createdAt: at() };
    tx.create(t, doc);
    tx.create(t.collection('members').doc(uid), { uid, email: owner.mail, displayName: owner.name, roles: ['admin'], status: 'active', addedBy: by, addedAt: at() });
    if (!known.exists && linkable) tx.create(personRef(app, owner.sub), { uid, app, at: at() });
    auditIn(tx, t.id, { action: 'tenant.create', actorUid: by, targetId: t.id, details: { firstAdmin: uid, app } });
    const made = newKey(tx, t.id, partner);
    tx.create(ref, { app, externalRef, tenantId: t.id, keyId: made.keyId, made: true } satisfies EmployerDoc);
    return view(201, t.id, doc, made.key);
  });
}

// ---- The hand-over ----

/** Nobody signed in to this account yet, so there is nothing in it that a partner could open for the wrong person. */
async function neverUsed(uid: string): Promise<boolean> {
  const u = await adminAuth.getUser(uid);
  return !u.metadata?.lastSignInTime && u.customClaims?.platformAdmin !== true;
}
async function notStaff(uid: string): Promise<void> {
  if ((await adminAuth.getUser(uid)).customClaims?.platformAdmin === true) throw new HttpsError('permission-denied', 'eFundaHR staff sign in to eFundaHR itself.');
}

const NO_ACCESS = () => new HttpsError('permission-denied', 'This business has not given you access to eFundaHR yet. Ask the owner or an administrator.', { why: 'no access' });

/** The account of this person, when they have a place in this business. Somebody the partner sent as an employee gets a login now. */
async function placeIn(app: string, tenantId: string, t: Ticket, linked: string | null): Promise<string> {
  const uid = linked ?? (await findAccount(t.email));
  const m = uid ? ((await db.doc(`tenants/${tenantId}/members/${uid}`).get()).data() as MemberDoc | undefined) : undefined;
  if (m) {
    if (m.status !== 'active') throw NO_ACCESS();
    return uid!;
  }
  const sent = (await db.doc(`tenants/${tenantId}/externalRefs/${app}_${sha(t.sub)}`).get()).data();
  const e = sent ? (await db.doc(`tenants/${tenantId}/employees/${sent.employeeId}`).get()).data() : undefined;
  // The email of the record counts: an administrator can see that one.
  if (!e || e.email !== t.email || e.loginUid || !mayInvite(e.status)) throw NO_ACCESS();
  const made = await invite(tenantId, sent!.employeeId, `partner:${app}`);
  if (linked && made.uid !== linked) throw NO_ACCESS();
  return made.uid;
}

/**
 * /#/sso/{ticket}. Answers with a session for one business, or with a code when somebody has used eFundaHR without the partner:
 * that person signs in here once, and never again.
 */
export const ssoStart = onCall(async (req) => {
  notInDemo('In the demo there is nothing to sign in to. Choose who you want to be on the first page.');
  const ticket = (req.data as Params | undefined)?.ticket;
  const app = issuerOf(ticket);
  const partner = (await partnerRef(app).get()).data() as PartnerDoc | undefined;
  if (!partner?.active) throw new HttpsError('permission-denied', 'This app is not connected to eFundaHR.');
  const t = await readTicket(String(ticket), partner, projectId());
  const used = db.doc(`ssoUsed/${sha(`${app}|${t.jti}`)}`);
  await used.create({ until: t.exp * 1000 + 3_600_000 }).catch((e: { code?: unknown }) => {
    throw e.code === 6 ? new HttpsError('unauthenticated', 'This link was used already. Go back and open it again.', { why: 'jti' }) : e;
  });
  await hourly(`sso:${app}|${t.sub}`, PERSON_PER_HOUR);

  const employer = (await employerRef(app, t.employer).get()).data() as EmployerDoc | undefined;
  // One switch for the business: stopping the key also stops the sign-in.
  if (!employer || (await db.doc(`apiKeyHashes/${employer.keyId}`).get()).data()?.active !== true) {
    throw new HttpsError('failed-precondition', `This business is not connected to ${partner.name}.`, { why: 'employer' });
  }
  const { tenantId } = employer;
  const linked = ((await personRef(app, t.sub).get()).data()?.uid as string | undefined) ?? null;
  const uid = await placeIn(app, tenantId, t, linked);
  await notStaff(uid);
  const show = { partner: partner.name, back: t.back, theme: t.theme };
  if (!linked) {
    if (!(await neverUsed(uid))) {
      const code = randomBytes(32).toString('base64url');
      await db.doc(`ssoPending/${sha(code)}`).set({ app, sub: t.sub, uid, tenantId, until: Date.now() + LINK_MINUTES * 60_000 });
      return { ...show, signInOnce: true, email: t.email, code };
    }
    await personRef(app, t.sub).set({ uid, app, at: at() });
  }
  return { ...show, token: await session(uid, app, tenantId, t.back) };
});

async function session(uid: string, app: string, tenantId: string, back: string | null): Promise<string> {
  const batch = db.batch();
  auditIn(batch, tenantId, { action: 'partner.signin', actorUid: uid, targetId: uid, details: { app } });
  await batch.commit();
  try {
    // "only" and "until" are checked by guards.ts, firestore.rules and storage.rules.
    return await adminAuth.createCustomToken(uid, { partner: app, only: tenantId, until: Date.now() + SESSION_HOURS * 3_600_000, ...(back ? { back } : {}) });
  } catch (e) {
    logger.error('No session made. Does the service account have the role Service Account Token Creator?', { error: String(e) });
    throw new HttpsError('internal', 'The sign-in could not be finished.');
  }
}

/** After signing in to eFundaHR itself, once: from now on this person of the partner is this account. */
export const ssoLink = onCall(async (req) => {
  const uid = requireAuth(req);
  if (req.auth?.token.only) throw new HttpsError('permission-denied', 'Sign in to eFundaHR itself first.');
  await notStaff(uid);
  const code = String((req.data as Params | undefined)?.code ?? '');
  if (!/^[A-Za-z0-9_-]{43}$/.test(code)) throw new HttpsError('invalid-argument', 'Go back and open it again.');
  const ref = db.doc(`ssoPending/${sha(code)}`);
  const tenantId = await db.runTransaction(async (tx) => {
    const x = (await tx.get(ref)).data();
    if (!x || x.until < Date.now()) throw new HttpsError('not-found', 'This took too long. Go back and open it again.');
    if (x.uid !== uid) throw new HttpsError('permission-denied', 'Sign in with the same email address as in the other app.');
    tx.delete(ref);
    tx.set(personRef(x.app, x.sub), { uid, app: x.app, at: at() });
    auditIn(tx, x.tenantId, { action: 'partner.link', actorUid: uid, targetId: uid, details: { app: x.app } });
    return x.tenantId as string;
  });
  return { tenantId };
});

/** Every night: what is over. */
export async function tidyPartners(): Promise<void> {
  for (const c of ['ssoUsed', 'ssoPending']) {
    for (;;) {
      const old = await db.collection(c).where('until', '<=', Date.now()).limit(400).get();
      if (old.empty) break;
      const batch = db.batch();
      old.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }
}
