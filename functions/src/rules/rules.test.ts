import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { cleanRoles } from '../lib/roles';
import { optDate, optPhone } from '../lib/validate';
import { statusesJson, statusesMarkdown } from '../status/generate';
import { changeProblem, STATUSES } from '../status/statuses';
import { bankFrom, maskAccount } from './bank';
import { readiness } from './employee';
import { privateFrom, validSaId, validTaxNumber } from './identity';
import { EMPLOYEE_PAPERS, paperState, sniffType, validPaperPath } from './papers';

const root = join(__dirname, '..', '..', '..');
const lf = (file: string) => readFileSync(join(root, file), 'utf8').replace(/\r\n/g, '\n');

test('SA ID numbers: length, date and check digit', () => {
  assert.equal(validSaId('8001015009087'), true);
  assert.equal(validSaId('8001015009088'), false);
  assert.equal(validSaId('8013015009087'), false);
  assert.equal(validSaId('800101500908'), false);
});

test('private details: spaces are fine, passports need a country, tax number is optional', () => {
  assert.deepEqual(privateFrom({ idType: 'sa_id', idNumber: '800101 5009 087', taxNumber: '' }, '2026-12-25'), { idType: 'sa_id', idNumber: '8001015009087', idCountry: null, taxNumber: null, birthDate: '1980-01-01' });
  assert.equal(typeof privateFrom({ idType: 'passport', idNumber: 'AB123456' }, '2026-12-25'), 'string');
  assert.equal(typeof privateFrom({ idType: 'passport', idNumber: 'AB123456', idCountry: 'zw' }, '2026-12-25'), 'object');
  assert.equal(typeof privateFrom({ idType: 'passport', idNumber: 'AB123456', idCountry: 'zw', birthDate: '1990-02-30' }, '2026-12-25'), 'string');
  assert.equal(validTaxNumber('0123456789'), true);
  assert.equal(validTaxNumber('5123456789'), false);
});

test('bank details keep leading zeros', () => {
  const b = bankFrom({ holder: 'T Test', bank: 'FNB', branchCode: '250655', account: '0062 123 4567' });
  assert.equal(typeof b === 'object' && b.account, '00621234567');
  assert.equal(maskAccount('00621234567'), '****4567');
  assert.equal(typeof bankFrom({ holder: 'T Test', bank: 'My Bank', branchCode: '250655', account: '1234567' }), 'string');
});

test('dates and phones', () => {
  assert.equal(optDate('2026-02-28', 'd'), '2026-02-28');
  assert.throws(() => optDate('2026-02-30', 'd'));
  assert.equal(optPhone('082 123 4567'), '+27821234567');
  assert.throws(() => optPhone('123'));
});

test('papers: expiry, folders and real file type', () => {
  assert.equal(paperState('verified', '2026-12-31', '2026-12-31'), 'verified');
  assert.equal(paperState('verified', '2026-12-30', '2026-12-31'), 'expired');
  assert.equal(paperState(undefined, undefined, '2026-12-31'), 'missing');
  assert.equal(validPaperPath('tenants/t1/employees/e1/documents/id-1765000000000.pdf', 't1', 'e1', 'id'), true);
  assert.equal(validPaperPath('tenants/t1/employees/e2/documents/id-1765000000000.pdf', 't1', 'e1', 'id'), false);
  assert.equal(validPaperPath('tenants/t1/employees/e1/documents/x/id-1765000000000.pdf', 't1', 'e1', 'id'), false);
  assert.equal(sniffType(Buffer.from('%PDF-1.7')), 'application/pdf');
  assert.equal(sniffType(Buffer.from('MZ program')), null);
});

test('readiness: a missing tax number warns but does not block', () => {
  const e = { occupation: 'Teacher', startDate: '2026-01-05', idType: 'sa_id', hasTaxNumber: false, bank: { status: 'verified' }, checks: { id: 'verified', contract: 'verified', bankLetter: 'verified' } };
  assert.deepEqual(readiness(e, '2026-12-25').blockers, []);
  assert.equal(readiness(e, '2026-12-25').warnings.length, 1);
  // A passport holder also needs a work permit that has not expired.
  const p = { ...e, idType: 'passport', checks: { ...e.checks, workPermit: 'verified' }, checkExpires: { workPermit: '2026-12-01' } };
  assert.deepEqual(readiness(p, '2026-12-25').blockers, ['Work permit or visa has expired.']);
});

test('roles are cleaned and put in a fixed order', () => {
  assert.deepEqual(cleanRoles(['approver', 'admin', 'admin']), ['admin', 'approver']);
  assert.equal(typeof cleanRoles([]), 'string');
  assert.equal(typeof cleanRoles(['super_admin']), 'string');
});

test('statuses: every "next" exists, and changes are checked', () => {
  for (const defs of Object.values(STATUSES) as Record<string, { next: readonly string[] }>[]) {
    for (const d of Object.values(defs)) for (const n of d.next) assert.ok(n in defs, n);
  }
  assert.equal(changeProblem('employee', 'draft', 'onboarding'), null);
  assert.equal(changeProblem('employee', 'draft', 'active'), 'Draft cannot change to Active.');
  assert.equal(changeProblem('employee', 'active', 'nonsense'), 'Unknown employee status.');
});

test('the copies of the status list are up to date (run: npm run statuses)', () => {
  assert.equal(lf('app/assets/statuses.json'), statusesJson());
  assert.equal(lf('developer-site/reference/statuses.md'), statusesMarkdown());
});

test('the app has the same list of papers', () => {
  const dart = [...lf('app/lib/models/paper_kinds.dart').matchAll(/DocKind\('(\w+)', '([^']+)'(, expires: true)?/g)].map((m) => ({ id: m[1], label: m[2], expires: !!m[3] }));
  assert.deepEqual(dart, EMPLOYEE_PAPERS);
});

test('what is still open and for whom: the same cases as the app (test-vectors/open-items.json)', () => {
  for (const v of JSON.parse(lf('test-vectors/open-items.json'))) assert.deepEqual(readiness(v.employee, v.today).open.map((o) => [o.who, o.text]), v.open, v.name);
});
