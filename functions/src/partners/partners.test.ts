// Partner apps, with the real functions in memory and real signatures.
process.env.GCLOUD_PROJECT ??= 'demo-efundahr';
process.env.FIREBASE_CONFIG ??= JSON.stringify({ projectId: 'demo-efundahr', storageBucket: 'demo-efundahr.appspot.com' });
import assert from 'node:assert/strict';
import { createHmac, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { afterEach, beforeEach, mock, test } from 'node:test';
import * as f from '../index';
import { route } from '../api/api';
import { adminAuth } from '../lib/db';
import { call, list, read, reset, seed, useFakes } from '../testing/fakeDb';
import { tidyPartners } from './partners';
import { forgetKeys } from './tickets';

const AUD = process.env.GCLOUD_PROJECT!;
const code = (c: string, why?: string) => (e: { code?: string; details?: { why?: string } }) => {
  assert.equal(e.code, c);
  if (why) assert.match(String(e.details?.why), new RegExp(why));
  return true;
};
const [good, evil, small] = [2048, 2048, 1024].map((modulusLength) => generateKeyPairSync('rsa', { modulusLength }));
const jwk = (k: KeyObject, kid: string) => ({ ...k.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' });
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
const STAFF = { platformAdmin: true };
let usedBefore: Set<string>;
let tokens: { uid: string; claims: Record<string, unknown> }[];
let fetches: number;
let key: string;
let n = 0;

function ticket(claims: Record<string, unknown> = {}, o: { key?: KeyObject; kid?: string; alg?: string } = {}): string {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: o.alg ?? 'RS256', typ: 'JWT', kid: o.kid ?? 'k1' });
  const body = b64({ iss: 'ilapha', aud: AUD, sub: 'il-nomsa', employer: 'cab-1', email: 'nomsa@cabs.test', email_verified: true, name: 'Nomsa', back: 'https://elapha-dev.web.app/#/pay', theme: 'dark', iat: now, exp: now + 120, jti: `jti-0000000000-${++n}`, ...claims });
  return `${head}.${body}.${sign('RSA-SHA256', Buffer.from(`${head}.${body}`), o.key ?? good.privateKey).toString('base64url')}`;
}
const sso = (claims = {}, o = {}) => call(f.ssoStart, null, { ticket: ticket(claims, o) });
const employer = { externalRef: 'cab-1', name: 'Nomsa Cabs', regNo: '2019/123456/07', owner: { externalRef: 'il-nomsa', email: 'Nomsa@Cabs.test', emailVerified: true, name: 'Nomsa Dlamini' }, agreed: true };
const post = (body: object, k = key) => route('POST', '/v1/partner/employers', {}, `Bearer ${k}`, body) as Promise<{ status: number; body: any }>;
const api = (k: string, method: string, path: string, body?: unknown) => route(method, path, {}, `Bearer ${k}`, body) as Promise<{ status: number; body: any }>;
const as = (t: { uid: string; claims: Record<string, unknown> }, fn: unknown, data: object) => call(fn, t.uid, data, t.claims);

useFakes();
beforeEach(async () => {
  reset();
  forgetKeys();
  [usedBefore, tokens, fetches] = [new Set(), [], 0];
  Object.assign(adminAuth, {
    getUser: async (uid: string) => ({ uid, customClaims: { platformAdmin: uid === 'u_staff' }, metadata: { lastSignInTime: usedBefore.has(uid) ? 'yes' : null } }),
    createCustomToken: async (uid: string, claims: Record<string, unknown>) => (tokens.push({ uid, claims }), `token-${uid}`),
  });
  mock.method(globalThis, 'fetch', async () => (fetches++, { ok: true, status: 200, json: async () => ({ keys: [jwk(good.publicKey, 'k1'), jwk(small.publicKey, 'small')] }) }));
  await call(f.savePartner, 'staff', { app: 'ilapha', active: 'yes', keysUrl: 'https://elapha-dev.web.app/keys.json', origins: 'https://elapha-dev.web.app/, https://test.ilapha.co.za' }, STAFF);
  key = (await call(f.makePartnerKey, 'staff', { app: 'ilapha' }, STAFF)).key;
});
afterEach(() => mock.restoreAll());

test('only eFundaHR staff manage partners; a new key stops the old one; switching off stops everything', async () => {
  for (const fn of [f.savePartner, f.makePartnerKey, f.listPartners]) await assert.rejects(call(fn, 'boss', { app: 'ilapha' }), code('permission-denied'));
  const l = await call(f.listPartners, 'staff', {}, STAFF);
  assert.deepEqual([l.partners[0].origins, l.partners[0].last4, l.aud], [['https://elapha-dev.web.app', 'https://test.ilapha.co.za'], key.slice(-4), AUD]);
  assert.ok(!JSON.stringify([l, read('partners/ilapha'), list('platformLog')]).includes(key.slice(12)));
  await assert.rejects(call(f.savePartner, 'staff', { app: 'ilapha', active: 'yes', keysUrl: 'http://x.test/keys', origins: 'https://x.test' }, STAFF), code('invalid-argument'));
  const next = (await call(f.makePartnerKey, 'staff', { app: 'ilapha' }, STAFF)).key;
  await assert.rejects(post(employer), code('unauthenticated'));
  assert.equal((await post(employer, next)).status, 201);
  await call(f.savePartner, 'staff', { app: 'ilapha', active: 'no', keysUrl: 'https://elapha-dev.web.app/keys.json', origins: 'https://elapha-dev.web.app' }, STAFF);
  await assert.rejects(post(employer, next), code('unauthenticated'));
  await assert.rejects(sso(), code('permission-denied'));
});

test('a partner makes a business once, gets its key once, and can do nothing else with its own key', async () => {
  const r = await post(employer);
  assert.equal(r.status, 201);
  assert.deepEqual(read(`tenants/${r.body.id}/members/u_nomsa`)!.roles, ['admin']);
  assert.deepEqual([read(`tenants/${r.body.id}`)!.modules, read(`tenants/${r.body.id}`)!.billing], [['hr', 'payments'], undefined]);
  assert.deepEqual((await api(r.body.apiKey, 'GET', '/v1/business')).body, { name: 'Nomsa Cabs', app: 'ilapha' });
  const again = await post({ ...employer, name: 'Other name' });
  assert.deepEqual([again.status, again.body.id, again.body.name, again.body.apiKey], [200, r.body.id, 'Nomsa Cabs', null]);
  const fresh = await post({ ...employer, newKey: true });
  await assert.rejects(api(r.body.apiKey, 'GET', '/v1/business'), code('unauthenticated'));
  assert.equal((await api(fresh.body.apiKey, 'GET', '/v1/business')).status, 200);
  assert.equal(list('tenants').length, 1);
  // The partner key opens no other address, and the key of a business does not open this one.
  for (const [m, path] of [['GET', '/v1/business'], ['GET', '/v1/employees'], ['POST', '/v1/employees'], ['POST', '/v1/payments']]) await assert.rejects(api(key, m, path, {}), code('unauthenticated'));
  await assert.rejects(post(employer, fresh.body.apiKey), code('unauthenticated'));
  await assert.rejects(post({ ...employer, externalRef: 'c2', bank: '1' }), code('invalid-argument'));
  await assert.rejects(post({ ...employer, externalRef: 'c2', agreed: false }), code('failed-precondition'));
  await assert.rejects(post({ ...employer, externalRef: 'c2', owner: { ...employer.owner, emailVerified: false } }), code('failed-precondition'));
});

test('the owner opens eFundaHR without signing in, and only that business', async () => {
  const { body } = await post(employer);
  const r = await sso();
  assert.deepEqual(r, { partner: 'iLapha', back: 'https://elapha-dev.web.app/#/pay', theme: 'dark', token: 'token-u_nomsa' });
  const s = tokens[0];
  assert.equal(s.claims.only, body.id);
  await as(s, f.saveEmployee, { tenantId: body.id, firstName: 'Limpho', lastName: 'Mokoena', workerType: 'employee', occupation: 'Driver', startDate: '2026-01-05' });
  // The same person is administrator somewhere else. Not through iLapha.
  seed('tenants/other', { name: 'Other', status: 'active' });
  seed('tenants/other/members/u_nomsa', { uid: 'u_nomsa', email: 'nomsa@cabs.test', displayName: 'Nomsa', roles: ['admin'], status: 'active' });
  await assert.rejects(as(s, f.createApiKey, { tenantId: 'other', name: 'Key', app: 'ilapha' }), code('permission-denied'));
  await call(f.createApiKey, 'u_nomsa', { tenantId: 'other', name: 'Key', app: 'ilapha' });
  // After a working day it is over.
  await assert.rejects(as({ ...s, claims: { ...s.claims, until: Date.now() - 1 } }, f.createApiKey, { tenantId: body.id, name: 'Key', app: 'ilapha' }), code('unauthenticated'));
  assert.ok(list(`tenants/${body.id}/auditLog`).some((l) => l.action === 'partner.signin' && l.actorUid === 'u_nomsa'));
});

test('a ticket that is not right is refused', async () => {
  await post(employer);
  const now = Math.floor(Date.now() / 1000);
  const once = ticket();
  await call(f.ssoStart, null, { ticket: once });
  await assert.rejects(call(f.ssoStart, null, { ticket: once }), code('unauthenticated', 'jti'));
  await assert.rejects(sso({}, { key: evil.privateKey }), code('unauthenticated', 'signature'));
  await assert.rejects(sso({}, { key: evil.privateKey, kid: 'k9' }), code('unauthenticated', 'kid'));
  await assert.rejects(sso({}, { key: small.privateKey, kid: 'small' }), code('unauthenticated', '2048'));
  await assert.rejects(sso({}, { alg: 'none' }), code('unauthenticated', 'alg'));
  await assert.rejects(sso({ aud: 'efundahr-prod' }), code('unauthenticated', 'aud'));
  await assert.rejects(sso({ iat: now - 200, exp: now - 80 }), code('unauthenticated', 'too old'));
  await assert.rejects(sso({ exp: now + 3600 }), code('unauthenticated', '2 minutes'));
  await assert.rejects(sso({ iat: now + 600, exp: now + 700 }), code('unauthenticated', 'too old'));
  await assert.rejects(sso({ jti: 'short' }), code('unauthenticated', 'jti'));
  await assert.rejects(sso({ email_verified: false }), code('failed-precondition', 'email_verified'));
  for (const back of ['https://evil.test/', 'javascript:alert(1)', 'https://elapha-dev.web.app.evil.test/']) await assert.rejects(sso({ back }), code('unauthenticated', 'back'));
  await assert.rejects(sso({ iss: 'catholicsa' }), code('permission-denied'));
  await assert.rejects(sso({ employer: 'cab-2' }), code('failed-precondition', 'employer'));
  // The public key used as a password: the classic trick.
  const [h, p] = [b64({ alg: 'HS256', kid: 'k1' }), ticket().split('.')[1]];
  const pem = good.publicKey.export({ type: 'spki', format: 'pem' });
  await assert.rejects(call(f.ssoStart, null, { ticket: `${h}.${p}.${createHmac('sha256', pem).update(`${h}.${p}`).digest('base64url')}` }), code('unauthenticated', 'alg'));
  for (const x of ['', 'a.b', 'a.b.c', null, `${'a'.repeat(5000)}.b.c`]) await assert.rejects(call(f.ssoStart, null, { ticket: x }), code('unauthenticated'));
  assert.equal(tokens.length, 1);
  assert.equal(fetches, 1);
});

test('an employee whom iLapha sent gets in at the first tap; somebody else does not', async () => {
  const { body } = await post(employer);
  const person = { externalRef: 'il-sipho', firstName: 'Sipho', lastName: 'Nkosi', email: 'sipho@x.test', workerType: 'employee' };
  const e = (await api(body.apiKey, 'POST', '/v1/employees', person)).body;
  await assert.rejects(sso({ sub: 'il-other', email: 'sipho@x.test' }), code('permission-denied', 'no access'));
  await assert.rejects(sso({ sub: 'il-sipho', email: 'thief@x.test' }), code('permission-denied', 'no access'));
  // The role in the ticket gives nothing.
  assert.equal((await sso({ sub: 'il-sipho', email: 'sipho@x.test', role: 'employer' })).token, 'token-u_sipho');
  assert.deepEqual(read(`tenants/${body.id}/members/u_sipho`)!.roles, ['employee']);
  assert.equal(read(`tenants/${body.id}/employees/${e.id}`)!.loginUid, 'u_sipho');
  await assert.rejects(as(tokens[0], f.createPayRun, { tenantId: body.id }), code('permission-denied'));
  // Another email address in iLapha later: still the same person.
  assert.equal((await sso({ sub: 'il-sipho', email: 'new@x.test' })).token, 'token-u_sipho');
  await call(f.updateMember, 'u_nomsa', { tenantId: body.id, uid: 'u_sipho', status: 'suspended' });
  await assert.rejects(sso({ sub: 'il-sipho', email: 'sipho@x.test' }), code('permission-denied', 'no access'));
});

test('somebody who used eFundaHR before signs in there once; eFundaHR staff never come in this way', async () => {
  usedBefore.add('u_nomsa');
  const { body } = await post(employer);
  const r = await sso();
  assert.deepEqual([r.signInOnce, r.token, r.email], [true, undefined, 'nomsa@cabs.test']);
  assert.equal(tokens.length, 0);
  await assert.rejects(call(f.ssoLink, 'thief', { code: r.code }), code('permission-denied'));
  await assert.rejects(call(f.ssoLink, 'u_nomsa', { code: r.code }, { only: body.id, until: Date.now() + 1000 }), code('permission-denied'));
  assert.deepEqual(await call(f.ssoLink, 'u_nomsa', { code: r.code }), { tenantId: body.id });
  await assert.rejects(call(f.ssoLink, 'u_nomsa', { code: r.code }), code('not-found'));
  assert.equal((await sso()).token, 'token-u_nomsa');
  await call(f.addMember, 'u_nomsa', { tenantId: body.id, email: 'staff@x.test', displayName: 'Staff', roles: ['viewer'] });
  await assert.rejects(sso({ sub: 'il-staff', email: 'staff@x.test' }), code('permission-denied'));
});

test('stopping the key in Connected apps stops the API and the sign-in, until the business makes a new key', async () => {
  const { body } = await post(employer);
  await sso();
  await as(tokens[0], f.revokeApiKey, { tenantId: body.id, keyId: read(`apiKeyHashes/${body.apiKey.split('_')[1]}`) ? body.apiKey.split('_')[1] : '' });
  await assert.rejects(sso(), code('failed-precondition', 'employer'));
  for (const extra of [{}, { newKey: true }]) await assert.rejects(post({ ...employer, ...extra }), code('failed-precondition', 'stopped'));
  const mine = (await call(f.createApiKey, 'u_nomsa', { tenantId: body.id, name: 'iLapha again', app: 'ilapha' })).key;
  assert.deepEqual([(await post({ externalRef: 'cab-1', apiKey: mine })).status, (await sso()).token], [200, 'token-u_nomsa']);
});

test('a business that exists is connected with a key of its administrator, once', async () => {
  seed('tenants/t1', { name: 'Sunrise', status: 'active' });
  seed('tenants/t1/members/hr', { uid: 'hr', email: 'hr@x.test', displayName: 'Hr', roles: ['admin'], status: 'active' });
  const make = async (app: string) => (await call(f.createApiKey, 'hr', { tenantId: 't1', name: 'Key', app })).key as string;
  const [mine, wrong] = [await make('ilapha'), await make('catholicsa')];
  await assert.rejects(post({ externalRef: 'platform', apiKey: wrong }), code('permission-denied'));
  await assert.rejects(post({ externalRef: 'platform', apiKey: `${mine.slice(0, -3)}aaa` }), code('permission-denied'));
  const r = await post({ externalRef: 'platform', apiKey: mine });
  assert.deepEqual([r.status, r.body.id, r.body.apiKey], [201, 't1', null]);
  await assert.rejects(post({ externalRef: 'second', apiKey: mine }), code('already-exists'));
});

test('there is a limit an hour, and what is over is deleted at night', async () => {
  const { body } = await post(employer);
  await sso();
  assert.equal(list('ssoUsed').length, 1);
  await tidyPartners();
  assert.equal(list('ssoUsed').length, 1);
  mock.timers.enable({ apis: ['Date'], now: Date.now() + 2 * 3_600_000 });
  await tidyPartners();
  assert.equal(list('ssoUsed').length, 0);
  for (let i = 0; i < 60; i++) await post(employer);
  await assert.rejects(post(employer), code('resource-exhausted'));
  assert.ok(body.id);
  mock.timers.reset();
});
