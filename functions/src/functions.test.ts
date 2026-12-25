// Runs the real functions against the in-memory database in testing/fakeDb.ts.
process.env.GCLOUD_PROJECT ??= 'demo-efundahr';
process.env.FIREBASE_CONFIG ??= JSON.stringify({ projectId: 'demo-efundahr', storageBucket: 'demo-efundahr.appspot.com' });
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import * as f from './index';
import { route } from './api/api';
import { call, files, list, read, reset, seed, useFakes } from './testing/fakeDb';

const T = 't1';
const code = (c: string) => (e: { code?: string }) => e.code === c;
const member = (uid: string, roles: string[], extra = {}) => seed(`tenants/${T}/members/${uid}`, { uid, email: `${uid}@x.test`, displayName: uid, roles, status: 'active', ...extra });
const person = { firstName: 'Limpho', lastName: 'Mokoena', workerType: 'employee', occupation: 'Teacher', startDate: '2026-01-05' };
const bank = { holder: 'L Mokoena', bank: 'FNB', branchCode: '250655', account: '62123456789' };

useFakes();
beforeEach(() => {
  reset();
  seed(`tenants/${T}`, { name: 'Sunrise', status: 'active' });
  member('hr', ['admin']);
  member('boss', ['admin', 'approver']);
  member('pay', ['payroll']);
});

const add = async () => (await call(f.saveEmployee, 'hr', { tenantId: T, ...person })).employeeId as string;
async function upload(uid: string, employeeId: string, kind: string, content = '%PDF-1.7 test') {
  const path = `tenants/${T}/employees/${employeeId}/documents/${kind}-1765000000000.pdf`;
  files.set(path, Buffer.from(content));
  await call(f.documentUploaded, uid, { tenantId: T, employeeId, kind, path, name: 'scan.pdf' });
  return path;
}

test('only platform staff add a business; the first administrator can then work in it', async () => {
  const p = { name: 'New Shop', adminEmail: 'Owner@Shop.test', adminName: 'Owner One' };
  await assert.rejects(call(f.createTenant, 'hr', p), code('permission-denied'));
  const r = await call(f.createTenant, 'staff', p, { platformAdmin: true });
  assert.equal(r.needsPassword, true);
  assert.deepEqual(read(`tenants/${r.tenantId}/members/u_owner`)!.roles, ['admin']);
  assert.equal(list(`tenants/${r.tenantId}/auditLog`)[0].action, 'tenant.create');
  // Platform staff are not members: they cannot open the business's people.
  await assert.rejects(call(f.saveEmployee, 'staff', { tenantId: r.tenantId, ...person }, { platformAdmin: true }), code('permission-denied'));
});

test('a suspended business cannot be changed, but its keys can be stopped', async () => {
  const { keyId } = await call(f.createApiKey, 'hr', { tenantId: T, name: 'Ilapha live', app: 'ilapha' });
  await call(f.setTenantStatus, 'staff', { tenantId: T, status: 'suspended', reason: 'Not paid' }, { platformAdmin: true });
  await assert.rejects(add(), code('failed-precondition'));
  await call(f.revokeApiKey, 'hr', { tenantId: T, keyId });
  assert.equal(read(`apiKeyHashes/${keyId}`)!.active, false);
});

test('members: roles, linked employee, and nobody changes their own access', async () => {
  const employeeId = await add();
  await assert.rejects(call(f.addMember, 'pay', { tenantId: T, email: 'a@b.test', displayName: 'Ann', roles: ['viewer'] }), code('permission-denied'));
  await assert.rejects(call(f.addMember, 'hr', { tenantId: T, email: 'l@b.test', displayName: 'Limpho', roles: ['employee'] }), code('invalid-argument'));
  const { uid } = await call(f.addMember, 'hr', { tenantId: T, email: 'l@b.test', displayName: 'Limpho', roles: ['employee'], employeeId });
  assert.equal(read(`tenants/${T}/employees/${employeeId}`)!.loginUid, uid);
  await assert.rejects(call(f.updateMember, 'hr', { tenantId: T, uid: 'hr', roles: ['viewer'] }), code('permission-denied'));
  await call(f.updateMember, 'hr', { tenantId: T, uid: 'boss', status: 'suspended' });
  await assert.rejects(call(f.saveEmployee, 'boss', { tenantId: T, ...person }), code('permission-denied'));
});

test('employee numbers count up; payroll cannot add people', async () => {
  const [a, b] = [await add(), await add()];
  assert.equal(read(`tenants/${T}/employees/${a}`)!.employeeNumber, 'E0001');
  assert.equal(read(`tenants/${T}/employees/${b}`)!.employeeNumber, 'E0002');
  await assert.rejects(call(f.saveEmployee, 'pay', { tenantId: T, ...person }), code('permission-denied'));
  await assert.rejects(call(f.saveEmployee, null, { tenantId: T, ...person }), code('unauthenticated'));
});

test('the ID number stays in the private record, never in the employee record or the log', async () => {
  const [a, b] = [await add(), await add()];
  const id = { tenantId: T, idType: 'sa_id', idNumber: '8001015009087', taxNumber: '0123456789' };
  await call(f.saveEmployeePrivate, 'hr', { ...id, employeeId: a });
  await assert.rejects(call(f.saveEmployeePrivate, 'hr', { ...id, employeeId: b }), code('already-exists'));
  const open = JSON.stringify([read(`tenants/${T}/employees/${a}`), list(`tenants/${T}/auditLog`)]);
  assert.ok(!open.includes('8001015009087') && !open.includes('0123456789'));
  assert.equal((await call(f.openEmployeePrivate, 'hr', { tenantId: T, employeeId: a })).idNumber, '8001015009087');
  assert.ok(list(`tenants/${T}/auditLog`).some((l) => l.action === 'employee.private.view' && l.actorUid === 'hr'));
  await assert.rejects(call(f.openEmployeePrivate, 'pay', { tenantId: T, employeeId: a }), code('permission-denied'));
});

test('papers: a fake PDF is refused, an employee reaches only their own, a newer copy must be opened again', async () => {
  const [a, b] = [await add(), await add()];
  member('limpho', ['employee'], { employeeId: a });
  await assert.rejects(upload('hr', a, 'id', 'MZ not a pdf'), code('invalid-argument'));
  assert.equal(files.size, 0);
  const path = await upload('limpho', a, 'id');
  await assert.rejects(call(f.openDocument, 'limpho', { tenantId: T, employeeId: b, kind: 'id' }), code('permission-denied'));
  await assert.rejects(call(f.decideDocument, 'limpho', { tenantId: T, employeeId: a, kind: 'id', status: 'verified', path }), code('permission-denied'));
  await assert.rejects(call(f.decideDocument, 'hr', { tenantId: T, employeeId: a, kind: 'id', status: 'verified', path: 'older' }), code('aborted'));
  await call(f.decideDocument, 'hr', { tenantId: T, employeeId: a, kind: 'id', status: 'verified', path });
  assert.equal(read(`tenants/${T}/employees/${a}`)!.checks.id, 'verified');
  assert.equal(Buffer.from((await call(f.openDocument, 'limpho', { tenantId: T, employeeId: a, kind: 'id' })).data, 'base64').toString(), '%PDF-1.7 test');
});

test('bank details: a second person approves, and a change starts again', async () => {
  const employeeId = await add();
  await call(f.saveBank, 'hr', { tenantId: T, employeeId, ...bank });
  const seen = await call(f.openBank, 'boss', { tenantId: T, employeeId });
  const decide = { tenantId: T, employeeId, status: 'verified', version: seen.version };
  await assert.rejects(call(f.decideBank, 'hr', { ...decide, override: true }), code('permission-denied'));
  await call(f.decideBank, 'boss', decide);
  assert.equal(read(`tenants/${T}/employees/${employeeId}`)!.bank.status, 'verified');
  await call(f.saveBank, 'hr', { tenantId: T, employeeId, ...bank, account: '62999999999' });
  assert.equal(read(`tenants/${T}/employees/${employeeId}`)!.bank.status, 'pending');
  await assert.rejects(call(f.decideBank, 'boss', decide), code('aborted'));
  assert.ok(!JSON.stringify(list(`tenants/${T}/auditLog`)).includes('62999999999'));
});

test('a business with one administrator may check its own work, and the log says so', async () => {
  await call(f.updateMember, 'hr', { tenantId: T, uid: 'boss', roles: ['approver'] });
  const employeeId = await add();
  await call(f.saveBank, 'hr', { tenantId: T, employeeId, ...bank });
  const { version } = await call(f.openBank, 'hr', { tenantId: T, employeeId });
  const decide = { tenantId: T, employeeId, status: 'verified', version };
  await assert.rejects(call(f.decideBank, 'hr', decide), code('failed-precondition'));
  await call(f.decideBank, 'hr', { ...decide, override: true });
  assert.equal(list(`tenants/${T}/auditLog`).find((l) => l.action === 'bank.decide')!.details.soleAdminOverride, true);
});

test('from draft to active: everything required must be in order, a tax number is not', async () => {
  const employeeId = await add();
  const go = (status: string, extra = {}) => call(f.setEmployeeStatus, 'hr', { tenantId: T, employeeId, status, ...extra });
  await assert.rejects(go('active'), code('failed-precondition'));
  await go('onboarding');
  await assert.rejects(go('active'), /Bank details are not checked/);
  await call(f.saveEmployeePrivate, 'hr', { tenantId: T, employeeId, idType: 'sa_id', idNumber: '8001015009087' });
  for (const kind of ['id', 'contract', 'bankLetter']) {
    const path = await upload('hr', employeeId, kind);
    await call(f.decideDocument, 'hr', { tenantId: T, employeeId, kind, status: 'verified', path });
  }
  await call(f.saveBank, 'hr', { tenantId: T, employeeId, ...bank });
  const { version } = await call(f.openBank, 'boss', { tenantId: T, employeeId });
  await call(f.decideBank, 'boss', { tenantId: T, employeeId, status: 'verified', version });
  await go('active');
  await assert.rejects(go('left', { reason: 'Resigned', endDate: '2025-01-01' }), code('invalid-argument'));
  await go('left', { reason: 'Resigned', endDate: '2026-12-31' });
  assert.equal(read(`tenants/${T}/employees/${employeeId}`)!.status, 'left');
});

test('API: keys, retries, no ID numbers, and one app cannot see another app\'s people', async () => {
  const { key, keyId } = await call(f.createApiKey, 'hr', { tenantId: T, name: 'Ilapha', app: 'ilapha' });
  const other = await call(f.createApiKey, 'hr', { tenantId: T, name: 'LMS', app: 'efundasa' });
  assert.ok(!JSON.stringify([read(`tenants/${T}/apiKeys/${keyId}`), read(`apiKeyHashes/${keyId}`)]).includes(key.slice(26)));
  const post = (auth: string, body: unknown) => route('POST', '/v1/employees', {}, `Bearer ${auth}`, body);
  const body = { ...person, workerType: 'commission_driver', externalRef: 'driver/77' };
  const first = await post(key, body);
  const again = await post(key, body);
  assert.equal(first.status, 201);
  assert.equal(again.status, 200);
  assert.deepEqual(first.body, again.body);
  assert.equal(list(`tenants/${T}/employees`).length, 1);
  const id = (first.body as { id: string }).id;
  assert.equal((await route('GET', '/v1/employees', { externalRef: 'driver/77' }, `Bearer ${key}`, null)).status, 200);
  await assert.rejects(route('GET', `/v1/employees/${id}`, {}, `Bearer ${other.key}`, null), code('not-found'));
  await assert.rejects(post(key, { ...body, idNumber: '8001015009087' }), /Not accepted: idNumber/);
  await assert.rejects(post(`${key.slice(0, -1)}${key.endsWith('A') ? 'B' : 'A'}`, body), code('unauthenticated'));
  await call(f.revokeApiKey, 'hr', { tenantId: T, keyId });
  await assert.rejects(post(key, body), code('unauthenticated'));
  assert.equal((await route('GET', '/v1/health', {}, undefined, null)).status, 200);
});
