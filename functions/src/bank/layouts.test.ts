import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { SA_BANKS } from '../rules/bank';
import { bankFile, bankText, COLUMNS, fnbHash, LAYOUTS, ownLayoutFrom, type BankFile, type Layout, type LayoutId, type Payment } from './layouts';

const one: Payment = { name: 'Thándi Nkosi-Demo', bank: 'Absa', branchCode: '051001', account: '0012345678', type: 'savings', cents: 1_234_05, theirRef: 'PAY DEC 2026', ownRef: 'PR0001 E0004' };
const make = (id: LayoutId, layout: Layout, p = [one]) => bankFile(id, layout, '62000000000', '2026-12-24', p) as BankFile;
const rows = (id: LayoutId, layout: Layout) => make(id, layout).bytes.toString().split('\r\n').filter(Boolean).map((r) => r.split(layout.separator));

test('FNB: four header rows, 36 columns, and the total of the account numbers', () => {
  const r = rows('fnb', LAYOUTS.fnb);
  assert.ok(r.every((x) => x.length === 36));
  assert.deepEqual(r.slice(0, 3).map((x) => x.slice(0, 2)), [['BInSol - U ver 1.00', ''], ['24-12-2026', ''], ['62000000000', '062012345678']]);
  assert.deepEqual(r[3].slice(0, 5), ['RECIPIENT NAME', 'RECIPIENT ACCOUNT', 'RECIPIENT ACCOUNT TYPE', 'BRANCHCODE', 'AMOUNT']);
  assert.deepEqual(r[4].slice(0, 7), ['Thandi Nkosi-Demo', '0012345678', '2', '051001', '1234.05', 'PR0001 E0004', 'PAY DEC 2026']);
  // The worked example of a published FNB guide.
  assert.equal(fnbHash('62000000000', ['62000000011', '1000000000']), '125000000011');
  assert.equal(fnbHash('999999999999', ['1']), '000000000000');
});

test('Absa, Capitec and the general file', () => {
  assert.deepEqual(rows('absa', LAYOUTS.absa), [['0012345678', 'Thandi Nkosi-Demo', '051001', '1234.05', 'PAY DEC 2026']]);
  assert.deepEqual(rows('capitec', LAYOUTS.capitec), [['051001', '0012345678', '1234.05', 'PAY DEC 2026', 'PR0001 E0004', 'Thandi Nkosi-Dem']]);
  assert.equal(rows('general', LAYOUTS.general).length, 2);
  assert.match(String(bankFile('capitec', LAYOUTS.capitec, '1', '2026-12-24', [{ ...one, cents: 1_000_000_00 }])), /more than this bank file allows/);
});

test('Standard Bank: a spreadsheet, and an account number stays text', () => {
  const x = make('standardBank', LAYOUTS.standardBank);
  assert.equal(x.extension, 'xlsx');
  const text = x.bytes.toString('latin1');
  assert.ok(text.startsWith('PK') && text.includes('<t>0012345678</t>') && text.includes('<v>1234.05</v>') && text.includes('<t>20261224</t>'));
});

test('an own layout: the columns the bank shows, or a clear answer', () => {
  const own = ownLayoutFrom({ col1: 'account', col2: 'branch', col3: 'empty', col4: 'amount', col5: 'date', headings: 'yes', separator: 'semicolon', dateFormat: 'DD/MM/YYYY' }) as Layout;
  assert.deepEqual(rows('own', own), [[COLUMNS.account, COLUMNS.branch, COLUMNS.empty, COLUMNS.amount, COLUMNS.date], ['0012345678', '051001', '', '1234.05', '24/12/2026']]);
  assert.match(String(ownLayoutFrom({ col1: 'account', col3: 'amount' })), /without a gap/);
  assert.match(String(ownLayoutFrom({ col1: 'account', col2: 'amount' })), /Branch code/);
  assert.match(String(ownLayoutFrom({ col1: 'account', col2: 'amount', col3: 'branch', col4: 'amount' })), /twice/);
});

test('a name cannot become a formula or an extra column', () => {
  assert.equal(bankText('=HYPERLINK("x"),5;\n6', 30), 'HYPERLINK x 5 6');
  assert.equal(bankText('-1+1 Müller', 30), '1 1 Muller');
});

test('the app offers the same banks, columns and layouts', () => {
  const dart = readFileSync(join(__dirname, '../../../app/lib/models/banks.dart'), 'utf8');
  for (const b of SA_BANKS) assert.ok(dart.includes(`'${b}'`), b);
  for (const [k, v] of Object.entries(COLUMNS)) assert.ok(dart.includes(`'${k}': '${v}'`), k);
  for (const k of [...Object.keys(LAYOUTS), 'own']) assert.ok(dart.includes(`'${k}': `), k);
});
