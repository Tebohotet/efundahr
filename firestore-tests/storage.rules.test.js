// Cloud Storage rules tests (employee papers). Run with `npm test` (starts the emulators).
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { deleteObject, getBytes, ref, uploadBytes } from 'firebase/storage';

const PDF = new Uint8Array([37, 80, 68, 70, 45]); // "%PDF-"
const path = (e, file) => `tenants/sunrise/employees/${e}/documents/${file}`;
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
  await env.clearStorage();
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
  await assertSucceeds(up('hr', path('e2', 'contract-1765000000000.pdf')));
  await assertSucceeds(up('limpho', path('e1', 'id-1765000000000.pdf')));
  await assertFails(up('limpho', path('e2', 'id-1765000000000.pdf')));
  await assertFails(up('pay', path('e1', 'id-1765000000000.pdf')));
  await assertFails(up('gone', path('e1', 'id-1765000000000.pdf')));
  await assertFails(up('stranger', path('e1', 'id-1765000000000.pdf')));
});

test('only known papers, and only PDF or photos', async () => {
  await assertFails(up('hr', path('e1', 'virus-1765000000000.pdf')));
  await assertFails(up('hr', path('e1', 'id-1765000000000.exe')));
  await assertFails(up('hr', path('e1', 'id-1765000000001.pdf'), 'text/html'));
});

test('nobody reads, replaces or deletes a paper from the app', async () => {
  const p = path('e1', 'id-1765000000000.pdf');
  await assertSucceeds(up('hr', p));
  const r = ref(env.authenticatedContext('hr').storage(), p);
  await assertFails(getBytes(r));
  await assertFails(up('hr', p));
  await assertFails(deleteObject(r));
});
