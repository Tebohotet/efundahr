// Quick quotes. Runs the real functions in memory.
process.env.GCLOUD_PROJECT ??= 'demo-efundahr';
process.env.FIREBASE_CONFIG ??= JSON.stringify({ projectId: 'demo-efundahr', storageBucket: 'demo-efundahr.appspot.com' });
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import * as f from '../index';
import { momentOf } from '../hours/time';
import { newPayee } from '../payments/payees';
import { call, list, notices, read, reset, seed, useFakes } from '../testing/fakeDb';
import { linesToSuppliers, whyNeeded } from './quoteRules';
import { tidyQuotes, type Asked } from './quotes';

const T = 't1';
const code = (c: string) => (e: { code?: string }) => e.code === c;
const as = (uid: string | null, fn: unknown, data = {}) => call(fn, uid, { tenantId: T, ...data });
const member = (uid: string, roles: string[]) => seed(`tenants/${T}/members/${uid}`, { uid, displayName: uid, roles, status: 'active' });
const quote = (q: string) => read(`tenants/${T}/quotes/${q}`)!;
const keyOf = (q: string, name: string) => (quote(q).suppliers as Asked[]).find((s) => s.name === name)!.key;
const link = async (q: string, name: string) => (await as('buyer', f.createQuoteLink, { quoteId: q, key: keyOf(q, name) })).token as string;
const NEED = { title: 'Fix the gate', what: 'The motor of the front gate does not work', location: 'Vredenburg', answerBy: '2027-01-08', known: ['s1'], others: 'Bay Gates, 082 123 4567\nWest Motors' };
useFakes();
beforeEach(() => {
  reset();
  mock.timers.enable({ apis: ['Date'], now: momentOf('2027-01-04', '09:00') });
  seed(`tenants/${T}`, { name: 'St Peter', status: 'active', modules: ['procurement', 'payments'] });
  seed(`tenants/${T}/payees/s1`, newPayee('S0001', { type: 'supplier', name: 'Coast Repairs', phone: '+27820000001' }));
  seed(`tenants/${T}/system/counters`, { payees: 1 });
  member('hr', ['admin']);
  member('buyer', ['buyer']);
  member('app', ['approver']);
});
afterEach(() => mock.timers.reset());
const ask = async (over = {}) => (await as('buyer', f.saveQuote, { ...NEED, ...over })).quoteId as string;
const answer = async (q: string, name: string, price: string) => call(f.answerQuote, null, { token: await link(q, name), price, ready: 'Next week' });

test('the rules: names with a number, and when a reason is needed', () => {
  assert.deepEqual(linesToSuppliers('Coast Plumbers, 082 123 4567\n\n 4 U Gates - +27 82 123 4568\nWest'), [{ name: 'Coast Plumbers', phone: '+27821234567' }, { name: '4 U Gates', phone: '+27821234568' }, { name: 'West', phone: null }]);
  assert.equal(typeof linesToSuppliers('082 123 4567'), 'string');
  const three = [100, 200, 300].map((priceCents) => ({ priceCents }));
  assert.deepEqual(whyNeeded(100, three, 100, 1000, false), []);
  assert.equal(whyNeeded(200, [...three.slice(0, 2), { priceCents: null }], 2000, 1000, true).length, 4);
});

test('a supplier answers with a link, and nobody of the business sees a price before the comparison', async () => {
  await assert.rejects(as('app', f.saveQuote, NEED), code('permission-denied'));
  await assert.rejects(ask({ known: [], others: '' }), /at least one/);
  await assert.rejects(ask({ others: 'Coast Repairs' }), /twice/);
  await assert.rejects(ask({ answerBy: '2027-01-03' }), /last day/);
  const q = await ask();
  assert.deepEqual([quote(q).number, quote(q).suppliers.length, quote(q).suppliers[1].phone], ['Q0001', 3, '+27821234567']);
  const old = await link(q, 'Bay Gates');
  const token = await link(q, 'Bay Gates');
  await assert.rejects(call(f.openQuoteLink, null, { token: old }), /does not work/);
  const seen = await call(f.openQuoteLink, null, { token });
  assert.deepEqual([seen.business, seen.name, seen.open, seen.mine], ['St Peter', 'Bay Gates', true, null]);
  assert.ok(!/Coast|West/.test(JSON.stringify(seen)), 'not who else was asked');
  await assert.rejects(call(f.answerQuote, null, { token, price: 'cheap', ready: 'Now' }), /looks like/);
  await call(f.answerQuote, null, { token, price: '4 321.98', ready: 'Friday' });
  await call(f.answerQuote, null, { token, price: '4 321.99', ready: 'Friday' });
  assert.equal((await call(f.openQuoteLink, null, { token })).mine.priceCents, 4_321_99);
  assert.ok(!/4.?321/.test(JSON.stringify([quote(q), notices, list(`tenants/${T}/auditLog`)])), 'the price is nowhere yet');
  assert.ok(!JSON.stringify(list('quoteLinks')).includes(token));
  assert.equal(notices.filter((n) => n.kind === 'quote').length, 1);
  await assert.rejects(as('buyer', f.typeQuote, { quoteId: q, key: keyOf(q, 'Bay Gates'), price: '1', ready: 'Now' }), /answered already/);
  await as('buyer', f.typeQuote, { quoteId: q, key: keyOf(q, 'West Motors'), decline: true });
  await as('buyer', f.compareQuote, { quoteId: q });
  assert.deepEqual([quote(q).status, quote(q).answers.map((a: { priceCents: number }) => a.priceCents)], ['comparing', [4_321_99, null]]);
  await assert.rejects(call(f.answerQuote, null, { token, price: '1', ready: 'Now' }), /time to answer is over/);
});

test('choosing: a reason when it is not the lowest or there are few prices, a limit, and a new supplier', async () => {
  const q = await ask();
  await assert.rejects(as('buyer', f.compareQuote, { quoteId: q }), /no price yet/);
  await answer(q, 'Coast Repairs', '3000');
  await answer(q, 'Bay Gates', '2500');
  await answer(q, 'West Motors', '45000');
  await assert.rejects(as('buyer', f.chooseQuote, { quoteId: q, key: keyOf(q, 'Bay Gates') }), /cannot change/);
  await as('buyer', f.compareQuote, { quoteId: q });
  await assert.rejects(as('buyer', f.chooseQuote, { quoteId: q, key: keyOf(q, 'West Motors'), reason: 'We like them' }), /limit for a quick quote/);
  await assert.rejects(as('buyer', f.chooseQuote, { quoteId: q, key: keyOf(q, 'Coast Repairs') }), /not the lowest/);
  const { payeeId } = await as('buyer', f.chooseQuote, { quoteId: q, key: keyOf(q, 'Bay Gates') });
  const s = read(`tenants/${T}/payees/${payeeId}`)!;
  assert.deepEqual([s.number, s.name, s.phone, s.chosenBy, s.awards[0].cents], ['S0002', 'Bay Gates', '+27821234567', ['buyer'], 2_500_00]);
  await assert.rejects(as('hr', f.chooseQuote, { quoteId: q, key: keyOf(q, 'Coast Repairs'), reason: 'Changed our mind' }), /already Chosen/);
  // The same supplier again and again, to stay under the limit.
  await assert.rejects(as('buyer', f.saveQuoteLimit, { limit: '4000' }), code('permission-denied'));
  await as('hr', f.saveQuoteLimit, { limit: '4000' });
  const again = await ask({ known: ['s1', payeeId], others: 'West Motors' });
  for (const [n, price] of [['Coast Repairs', '3900'], ['Bay Gates', '2400'], ['West Motors', '3950']]) await answer(again, n, price);
  await as('buyer', f.compareQuote, { quoteId: again });
  await assert.rejects(as('buyer', f.chooseQuote, { quoteId: again, key: keyOf(again, 'Bay Gates') }), /in 30 days/);
  await as('buyer', f.chooseQuote, { quoteId: again, key: keyOf(again, 'Bay Gates'), reason: 'Another gate' });
  assert.deepEqual([read(`tenants/${T}/payees/${payeeId}`)!.awards.length, read(`tenants/${T}/system/counters`)!.payees], [2, 2]);
});

test('time: compares by itself after the last day, more time when nobody answered, and cancel', async () => {
  const [a, b] = [await ask(), await ask()];
  await answer(a, 'Bay Gates', '2500');
  assert.deepEqual(await tidyQuotes('2027-01-08'), { ready: 0, empty: 0 });
  mock.timers.setTime(momentOf('2027-01-09', '00:10'));
  assert.deepEqual(await tidyQuotes('2027-01-09'), { ready: 1, empty: 1 });
  assert.deepEqual(await tidyQuotes('2027-01-09'), { ready: 0, empty: 0 });
  assert.deepEqual([quote(a).status, quote(b).status], ['comparing', 'open']);
  await assert.rejects(link(b, 'Bay Gates'), /more time/);
  await assert.rejects(as('buyer', f.extendQuote, { quoteId: a, answerBy: '2027-01-15' }), /compared already/);
  await as('buyer', f.extendQuote, { quoteId: b, answerBy: '2027-01-15', others: 'North Gates' });
  assert.deepEqual([quote(b).suppliers.length, quote(b).wakeOn], [4, '2027-01-16']);
  await answer(b, 'North Gates', '100');
  await as('buyer', f.cancelQuote, { quoteId: b, reason: 'The gate works again' });
  await assert.rejects(answer(b, 'Bay Gates', '100'), /more time|over/);
  seed(`tenants/${T}`, { ...read(`tenants/${T}`), modules: ['payments'] });
  await assert.rejects(ask(), /switched off/);
});
