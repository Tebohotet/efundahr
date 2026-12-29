// Cloud Storage rules tests (employee papers). Run with `npm test` (starts the emulators).
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { deleteObject, getBytes, ref, updateMetadata, uploadBytes } from 'firebase/storage';

const PDF = new Uint8Array([37, 80, 68, 70, 45]); // "%PDF-"
const path = (e, file) => `tenants/sunrise/employees/${e}/documents/${file}`;
// A new file name each time. env.clearStorage() only clears the top folder, so papers from an earlier test are still
// there, and the rules refuse to replace them.
let stamp = 1765000000000;
const paper = (kind = 'id', ext = 'pdf') => `${kind}-${stamp++}.${ext}`;
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-efundahr',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
    storage: { rules: readFileSync(new URL('../storage.rules', import.meta.url), 'utf8') },
  });
});
after(async () => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const m = (uid, roles, extra = {}) => setDoc(doc(ctx.firestore(), `tenants/sunrise/members/${uid}`), { uid, roles, status: 'active', ...extra });
    await m('hr', ['admin']);
    await m('pay', ['payroll']);
    await m('limpho', ['employee'], { employeeId: 'e1' });
    await m('gone', ['admin'], { status: 'suspended' });
  });
});

const up = (uid, p, contentType = 'application/pdf') => uploadBytes(ref(env.authenticatedContext(uid).storage(), p), PDF, { contentType });

test('administrators add papers for anyone, an employee only for themselves', async () => {
  await assertSucceeds(up('hr', path('e2', paper('contract'))));
  await assertSucceeds(up('limpho', path('e1', paper())));
  await assertFails(up('limpho', path('e2', paper())));
  await assertFails(up('pay', path('e1', paper())));
  await assertFails(up('gone', path('e1', paper())));
  await assertFails(up('stranger', path('e1', paper())));
});

test('only known papers, and only PDF or photos', async () => {
  await assertFails(up('hr', path('e1', paper('virus'))));
  await assertFails(up('hr', path('e1', paper('id', 'exe'))));
  await assertFails(up('hr', path('e1', paper()), 'text/html'));
});

test('nobody reads, replaces or deletes a paper from the app', async () => {
  const p = path('e1', paper());
  await assertSucceeds(up('hr', p));
  const r = ref(env.authenticatedContext('hr').storage(), p);
  await assertFails(getBytes(r));
  await assertFails(up('hr', p)); // swapping a paper that was already added
  await assertFails(updateMetadata(r, { contentType: 'image/png' }));
  await assertFails(deleteObject(r));
});

test('chat files: only the people in the chat add one, and it is read after the server checked it', async () => {
  await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'chats/c1'), { members: ['limpho', 'hr'] }));
  const p = `chats/c1/m${stamp++}/file.pdf`;
  const add = (uid, uploader = uid, extra = {}) => uploadBytes(ref(env.authenticatedContext(uid).storage(), p), PDF, { contentType: 'application/pdf', customMetadata: { uploader, ...extra } });
  await assertFails(add('pay'));
  await assertFails(add('limpho', 'hr'));
  await assertFails(add('limpho', 'limpho', { scan: 'clean' }));
  await assertSucceeds(add('limpho'));
  await assertFails(add('hr')); // somebody else's file cannot be replaced
  await assertFails(getBytes(ref(env.authenticatedContext('hr').storage(), p)));
  await assertFails(getBytes(ref(env.authenticatedContext('pay').storage(), p)));
});

test('files of an application: only your own, only for an open job, and nobody reads them from the app', async () => {
  await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'publicJobs/j1'), { title: 'Teacher' }));
  const p = `applications/j1/stranger/${paper('cv')}`;
  await assertFails(up('hr', p));
  await assertSucceeds(up('stranger', p));
  await assertFails(up('stranger', p));
  await assertFails(up('stranger', `applications/closed/stranger/${paper('cv')}`));
  await assertFails(up('stranger', `applications/j1/stranger/${paper('id')}`));
  for (const u of ['stranger', 'hr']) await assertFails(getBytes(ref(env.authenticatedContext(u).storage(), p)));
});

test('tenders: only people who write them add a document, and a bid is added before the closing time', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'tenants/sunrise/members/buyer'), { uid: 'buyer', roles: ['buyer'], status: 'active' });
    await setDoc(doc(ctx.firestore(), 'publicTenders/t1'), { closesAt: Date.now() + 3600_000 });
    await setDoc(doc(ctx.firestore(), 'publicTenders/over'), { closesAt: Date.now() - 1000 });
  });
  const file = `tenants/sunrise/tenders/t1/${paper('file')}`;
  await assertFails(up('pay', file));
  await assertSucceeds(up('buyer', file));
  const p = `bids/t1/stranger/${paper('quote')}`;
  await assertFails(up('hr', p));
  await assertSucceeds(up('stranger', p));
  await assertFails(up('stranger', p));
  await assertFails(up('stranger', `bids/over/stranger/${paper('quote')}`));
  for (const u of ['stranger', 'hr', 'buyer']) await assertFails(getBytes(ref(env.authenticatedContext(u).storage(), p)));
});

test('bank letters and invoices: only people who prepare payments add one, and nobody reads it from the app', async () => {
  await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'tenants/sunrise/members/buyer'), { uid: 'buyer', roles: ['buyer'], status: 'active' }));
  for (const area of ['payees', 'payments', 'contracts', 'quotes', 'drivers', 'vehicles']) {
    const p = `tenants/sunrise/${area}/x1/${paper('file')}`;
    for (const u of ['pay', 'limpho', 'stranger']) await assertFails(up(u, p));
    await assertSucceeds(up('buyer', p));
    await assertFails(up('hr', p));
    await assertFails(getBytes(ref(env.authenticatedContext('hr').storage(), p)));
  }
  await assertFails(up('hr', `tenants/sunrise/secrets/x1/${paper('file')}`));
});

test('finished work: the supplier of that contract adds a file, others not; the proof of the bank comes from payroll', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'tenants/sunrise/members/buyer'), { uid: 'buyer', roles: ['buyer'], status: 'active' });
    for (const [c, u] of [['c1', 'ben'], ['c2', 'zandi']]) await setDoc(doc(ctx.firestore(), `tenants/sunrise/contracts/${c}`), { payeeId: `b_${u}` });
  });
  const p = `tenants/sunrise/contracts/c1/ben/${paper('file')}`;
  await assertSucceeds(up('ben', p));
  await assertFails(up('ben', p));
  await assertFails(up('ben', `tenants/sunrise/contracts/c2/ben/${paper('file')}`));
  await assertFails(up('ben', `tenants/sunrise/contracts/c1/zandi/${paper('file')}`));
  for (const u of ['zandi', 'pay', 'limpho', 'gone']) await assertFails(up(u, `tenants/sunrise/contracts/c1/${u}/${paper('file')}`));
  await assertSucceeds(up('buyer', `tenants/sunrise/contracts/c1/buyer/${paper('file')}`));
  for (const u of ['ben', 'hr']) await assertFails(getBytes(ref(env.authenticatedContext(u).storage(), p)));
  for (const u of ['buyer', 'limpho', 'ben']) await assertFails(up(u, `tenants/sunrise/payments/x1/${paper('proof')}`));
  await assertSucceeds(up('pay', `tenants/sunrise/payments/x1/${paper('proof')}`));
});

test('a session of a partner app adds papers only in its own business', async () => {
  const from = (only, until) => uploadBytes(ref(env.authenticatedContext('hr', { only, until }).storage(), path('e1', paper())), PDF, { contentType: 'application/pdf' });
  await assertSucceeds(from('sunrise', Date.now() + 3_600_000));
  await assertFails(from('other', Date.now() + 3_600_000));
  await assertFails(from('sunrise', Date.now() - 1000));
});
