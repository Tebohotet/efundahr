// eFundaHR's rules for the chat. The package has its own tests for sending, files and deleting.
process.env.GCLOUD_PROJECT ??= 'demo-efundahr';
process.env.FIREBASE_CONFIG ??= JSON.stringify({ projectId: 'demo-efundahr', storageBucket: 'demo-efundahr.appspot.com' });
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import * as f from '../index';
import type { Role } from '../lib/roles';
import { call, reset, seed, useFakes } from '../testing/fakeDb';
import { chatOptions as o, reportReaders } from './chat';

const db = undefined as never; // our rules use the server's own database object
const member = (t: string, uid: string, roles: Role[], extra = {}) => seed(`tenants/${t}/members/${uid}`, { uid, displayName: `${uid} Demo`, roles, status: 'active', ...extra });
const talk = async (from: string, to: string, id = 't1', kind = 'business') => (await o.canTalk({ db, from, to, context: { kind, id } })).ok;
const chat = (...members: string[]) => ({ context: { kind: 'business', id: 't1' }, members });
const send = async (from: string, conversation: object) => (await o.canSend!({ db, from, conversation })).ok;

useFakes();
beforeEach(() => {
  reset();
  for (const t of ['t1', 't2']) seed(`tenants/${t}`, { name: `Business ${t}`, status: 'active' });
  member('t1', 'hr', ['admin']);
  member('t1', 'boss', ['admin', 'employee']);
  member('t1', 'pay', ['payroll']);
  member('t1', 'approver', ['approver']);
  member('t1', 'ann', ['employee']);
  member('t1', 'ben', ['employee']);
  member('t1', 'gone', ['admin'], { status: 'suspended' });
  member('t2', 'other', ['admin']);
  // A record of the chat package with the same collection name. It must never count as access to a business.
  seed('chats/c1/members/ann', { uid: 'ann', chat: true, status: 'active', roles: ['admin'] });
});

test('who may write to whom, and never outside the business', async () => {
  assert.ok(await talk('ann', 'hr') && await talk('pay', 'ann') && await talk('ann', 'boss') && await talk('approver', 'pay'));
  assert.ok(!(await talk('ann', 'ben')), 'employee to employee');
  assert.ok(!(await talk('ann', 'approver')) && !(await talk('approver', 'ann')));
  assert.ok(!(await talk('hr', 'other')) && !(await talk('other', 'hr')) && !(await talk('other', 'hr', 't2')), 'another business');
  assert.ok(!(await talk('hr', 'gone')), 'no access any more');
  assert.ok(!(await talk('ann', 'hr', 't1', 'order')) && !(await talk('ann', 'hr', '../t1')));
  assert.equal((await o.canTalk({ db, from: 'ann', to: 'hr', context: null })).ok, false);
});

test('a chat stops when somebody loses access or the business is suspended; a request does not', async () => {
  assert.ok(await send('ann', chat('ann', 'hr')));
  member('t1', 'ann', ['employee'], { status: 'suspended' });
  assert.ok(!(await send('ann', chat('ann', 'hr'))) && !(await send('hr', chat('ann', 'hr'))));
  seed('tenants/t1', { name: 'x', status: 'suspended' });
  assert.ok(!(await send('pay', chat('pay', 'hr'))));
  assert.ok(await send('hr', { context: { kind: 'support', id: 't1' }, members: ['hr'] }));
});

test('a request goes to the administrators of the business, and from the only one to eFundaHR', async () => {
  assert.deepEqual(await o.support!.routeTicket({ db, uid: 'ann' }), { team: 't1', teamName: 'Business t1' });
  assert.equal((await o.support!.routeTicket({ db, uid: 'hr' })).team, 't1');
  assert.equal((await o.support!.routeTicket({ db, uid: 'other' })).team, 'app');
  assert.deepEqual(await o.support!.agentTeams({ db, uid: 'ann' }), { app: false, teams: [] });
  assert.deepEqual(await o.support!.agentTeams({ db, uid: 'hr' }), { app: false, teams: ['t1'] });
  assert.deepEqual(await o.support!.agentTeams({ db, uid: 'staff1' }), { app: true, teams: [] });
});

test('reports: only the administrators of that business, never the reported person or eFundaHR staff', async () => {
  assert.deepEqual((await reportReaders({ ...chat('ann', 'hr'), reportedUser: 'ann' })).sort(), ['boss', 'hr']);
  assert.deepEqual(await reportReaders({ ...chat('ann', 'hr'), reportedUser: 'hr' }), ['boss']);
  assert.deepEqual(await reportReaders({ context: null }), []);
  const moderates = (uid: string, conversation: object | null) => o.isModerator!({ db, uid, conversation });
  assert.ok(await moderates('hr', chat('ann', 'pay')));
  for (const uid of ['ann', 'pay', 'other', 'gone', 'staff1']) assert.ok(!(await moderates(uid, chat('ann', 'pay'))), uid);
  for (const uid of ['hr', 'staff1']) assert.ok(!(await moderates(uid, null)), `${uid} may not see all reports`);
  assert.ok(await moderates('staff1', { context: { kind: 'support', id: 'app' } }));
});

test('the list of people is only who you may write to, without email addresses', async () => {
  const people = async (uid: string) => (await call(f.chatPeople, uid, { tenantId: 't1' })).people;
  assert.deepEqual((await people('ann')).map((p: { uid: string }) => p.uid), ['boss', 'hr', 'pay']);
  assert.deepEqual(Object.keys((await people('ann'))[0]), ['uid', 'name', 'roles']);
  assert.equal((await people('hr')).length, 5);
  await assert.rejects(people('other'), (e: { code?: string }) => e.code === 'permission-denied');
});

test('no location, no voice notes or videos, and names come from the business', async () => {
  assert.equal(o.location, 'off');
  assert.deepEqual(o.kinds, ['text', 'image', 'file']);
  assert.equal(await o.displayName!(db, 'ann'), 'ann Demo');
  assert.equal(await o.displayName!(db, 'nobody'), 'Someone');
});

test('chats about a record or a pay run: only people of that business write, and its administrators moderate', async () => {
  const about = (kind: string, id: string) => ({ context: { kind, id }, members: ['ann', 'hr'] });
  assert.ok(await send('ann', about('record', 't1/ann')) && await send('hr', about('payrun', 't1/r1')));
  assert.ok(!(await send('other', about('record', 't1/ann'))) && !(await send('gone', about('payrun', 't1/r1'))));
  assert.equal(await o.isModerator!({ db, uid: 'hr', conversation: about('record', 't1/ann') }), true);
  assert.equal(await o.isModerator!({ db, uid: 'other', conversation: about('record', 't1/ann') }), false);
  assert.deepEqual((await reportReaders({ context: { kind: 'record', id: 't1/ann' }, reportedUser: 'boss' })), ['hr']);
});
