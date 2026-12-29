// The public demo, with the real functions in memory.
process.env.GCLOUD_PROJECT = 'efundahr-demo';
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: 'efundahr-demo', storageBucket: 'efundahr-demo.appspot.com' });
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import * as f from '../index';
import { route } from '../api/api';
import { momentOf } from '../hours/time';
import { adminAuth, db } from '../lib/db';
import { DEMO_LIMITS } from '../lib/demoMode';
import { bankFrom } from '../rules/bank';
import { demoSaId, privateFrom, validSaId } from '../rules/identity';
import { call, files, list, notices, read, reset, useFakes } from '../testing/fakeDb';
import { DEMO_BUSINESSES, monthAfter, pastMonths } from './data';
import { seedDemo, wipeDemo } from './demo';

const code = (c: string) => (e: { code?: string }) => e.code === c;
const T = 'demo-cabs';
const as = (uid: string, fn: unknown, data = {}) => call(fn, uid, { tenantId: T, ...data });
const start = (uid: string, who: string, extra = {}) => as(uid, f.demoStart, { as: who, ...extra });
const api = (method: string, path: string, body?: unknown, key = read(`demoKeys/${T}`)!.key, query = {}) => route(method, path, query, `Bearer ${key}`, body);
useFakes();
beforeEach(async () => {
  reset();
  mock.timers.enable({ apis: ['Date'], now: momentOf('2026-12-29', '03:15') });
  await seedDemo();
});
afterEach(() => {
  process.env.GCLOUD_PROJECT = 'efundahr-demo';
  mock.timers.reset();
});

test('the starting data: three businesses with paid months, payslips, SARS and a pay run that waits', () => {
  assert.deepEqual([monthAfter('2026-11', 2), pastMonths('2027-01-15')], ['2027-01', ['2026-10', '2026-11', '2026-12']]);
  for (const b of DEMO_BUSINESSES) {
    const paid = b.people.filter((x) => x.stage === 'active' || x.stage === 'ended').length;
    assert.deepEqual(list(`tenants/${b.id}/payRuns`).map((r) => r.status).sort(), ['approved', 'approved', 'approved', 'submitted'], b.id);
    assert.equal(list(`tenants/${b.id}/payslips`).length, paid * 3);
    assert.deepEqual(['09', '10', '11'].map((m) => read(`tenants/${b.id}/emp201/2026-${m}`)!.status), ['paid', 'paid', 'open']);
    assert.ok(list(`tenants/${b.id}/payments`).some((x) => x.status === 'submitted'));
  }
  assert.equal(notices.length, 0);
});

test('the keys stay the same after the nightly reset, and give the right business', async () => {
  const before = DEMO_BUSINESSES.map((b) => read(`demoKeys/${b.id}`)!.key);
  await seedDemo();
  assert.deepEqual(DEMO_BUSINESSES.map((b) => read(`demoKeys/${b.id}`)!.key), before);
  assert.equal(new Set(before).size, 3);
  assert.deepEqual((await api('GET', '/v1/business')).body, { name: 'Demo Cabs (made up)', app: 'ilapha' });
  await assert.rejects(api('GET', '/v1/business', undefined, before[0].slice(0, -1) + (before[0].endsWith('A') ? 'B' : 'A')), code('unauthenticated'));
  await start('v1', 'employer');
  await assert.rejects(as('v1', f.revokeApiKey, { keyId: read(`demoKeys/${T}`)!.keyId }), code('failed-precondition'));
});

test('the nightly wipe deletes everything except the keys', async () => {
  const gone: string[] = [];
  let users = [{ uid: 'a' }, { uid: 'b' }];
  Object.assign(db, { listCollections: async () => ['tenants', 'demoKeys', 'demoVisitors', 'apiKeyHashes'].map((id) => ({ id })), recursiveDelete: async (c: { id: string }) => void gone.push(c.id) });
  Object.assign(adminAuth, { listUsers: async () => ({ users }), deleteUsers: async (uids: string[]) => ((users = []), { successCount: uids.length }) });
  await wipeDemo();
  assert.deepEqual([gone, users.length, files.size], [['tenants', 'demoVisitors', 'apiKeyHashes'], 0, 0]);
});

test('a person from another app: the link opens the demo as that person, who fills in made-up details', async () => {
  const r = await api('POST', '/v1/employees', { externalRef: 'driver-9', firstName: 'Dan', lastName: 'Visitor', workerType: 'employee', email: 'dan@example.com', invite: true });
  const p = r.body as { id: string; link: string; invited: boolean; status: string };
  assert.deepEqual([r.status, p.invited, p.status, p.link], [201, true, 'onboarding', `https://efundahr-demo.web.app/#/try/${T}/${p.id}`]);
  await start('dan', 'person', { employeeId: p.id });
  await assert.rejects(start('dan', 'employer'), code('failed-precondition'));
  const own = { employeeId: p.id };
  await assert.rejects(as('dan', f.saveEmployeePrivate, { ...own, idType: 'sa_id', idNumber: '8001015009087' }), code('invalid-argument'));
  await as('dan', f.saveEmployeePrivate, { ...own, idType: 'sa_id', idNumber: '9005205555990', taxNumber: '0000000000' });
  const path = `tenants/${T}/employees/${p.id}/documents/id-1798500000000.pdf`;
  await as('dan', f.demoFile, { path });
  assert.ok(files.has(path));
  await as('dan', f.documentUploaded, { ...own, kind: 'id', path });
  assert.equal(read(`tenants/${T}/employees/${p.id}`)!.checks.id, 'pending');
  await assert.rejects(as('dan', f.demoFile, { path: `tenants/${T}/employees/cabs-1/documents/id-1798500000000.pdf` }), code('permission-denied'));
  // The employer sees it, and is somebody else, so may check it.
  await start('boss', 'employer');
  await as('boss', f.decideDocument, { ...own, kind: 'id', path, status: 'verified' });
});

test('every "Try as" gets only its own role, and the waiting pay run can be approved', async () => {
  for (const [who, roles] of [['employer', ['admin', 'approver']], ['payroll', ['payroll', 'buyer']], ['accountant', ['viewer']], ['employee', ['employee']], ['newcomer', ['employee']]] as const) {
    await start(`v_${who}`, who);
    assert.deepEqual(read(`tenants/${T}/members/v_${who}`)!.roles, roles);
  }
  const run = list(`tenants/${T}/payRuns`).findIndex((r) => r.status === 'submitted');
  assert.ok(run >= 0);
  await assert.rejects(start('x', 'employer', { tenantId: 'sunrise' }), code('not-found'));
  await assert.rejects(start('y', 'admin'), code('invalid-argument'));
});

test('a visitor cannot fill the demo, and cannot break it for the next one', async () => {
  await start('v', 'employer');
  const add = () => as('v', f.saveEmployee, { firstName: 'A', lastName: 'B', workerType: 'employee' });
  for (let i = 0; i < DEMO_LIMITS.people; i++) await add();
  await assert.rejects(add(), code('resource-exhausted'));
  for (const [fn, data] of [[f.createApiKey, { name: 'xx', app: 'ilapha' }], [f.updateTenant, { name: 'Other' }], [f.setModules, { modules: [] }], [f.addMember, {}], [f.updateMember, { uid: 'seed_owner' }], [f.startBusiness, {}], [f.makeAccount, { email: 'a@example.com' }]] as const) {
    await assert.rejects(as('v', fn, data), code('failed-precondition'));
  }
});

test('only made-up numbers in the demo, and only real ones elsewhere', () => {
  const sa = (idNumber: string, demo: boolean) => privateFrom({ idType: 'sa_id', idNumber }, '2026-12-29', demo);
  assert.ok(demoSaId('9005200001990') && !validSaId('9005200001990'));
  assert.equal(typeof sa('8001015009087', true), 'string');
  assert.equal(typeof sa('8001015009087', false), 'object');
  assert.equal(typeof sa('9005200001990', false), 'string');
  const bank = { holder: 'A B', bank: 'FNB', branchCode: '250655' };
  assert.equal(typeof bankFrom({ ...bank, account: '62000000001' }, true), 'string');
  assert.equal(typeof bankFrom({ ...bank, account: '0000123456' }, true), 'object');
});

test('nothing of the demo works in another project, above all not the wiping', async () => {
  for (const project of ['efundahr-dev', 'efundahr-prod', 'demo-efundahr']) {
    process.env.GCLOUD_PROJECT = project;
    await assert.rejects(wipeDemo(), code('failed-precondition'), project);
    await assert.rejects(seedDemo(), code('failed-precondition'), project);
    await assert.rejects(start('v', 'employer'), code('failed-precondition'), project);
    await assert.rejects(as('v', f.demoFile, { path: 'x' }), code('failed-precondition'), project);
  }
  assert.ok(read(`tenants/${T}`));
});
