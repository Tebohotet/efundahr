// From tender to award. Runs the real functions in memory.
process.env.GCLOUD_PROJECT ??= 'demo-efundahr';
process.env.FIREBASE_CONFIG ??= JSON.stringify({ projectId: 'demo-efundahr', storageBucket: 'demo-efundahr.appspot.com' });
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import * as f from '../index';
import { chatOptions } from '../chat/chat';
import { momentOf } from '../hours/time';
import { call, files, list, notices, read, reset, seed, useFakes } from '../testing/fakeDb';
import { tidyTenders } from './bids';
import { lookAlikes, pointsFrom, totals } from './rules';

const T = 't1';
const code = (c: string) => (e: { code?: string }) => e.code === c;
const as = (uid: string | null, fn: unknown, data = {}, verified = true) => call(fn, uid, { tenantId: T, ...data }, uid ? { email: `${uid}@x.test`, email_verified: verified } : {});
const member = (uid: string, roles: string[], extra = {}) => seed(`tenants/${T}/members/${uid}`, { uid, displayName: `${uid} Demo`, roles, status: 'active', ...extra });
const wanted = {
  title: 'Paint the school', kind: 'works', location: 'Vredenburg', description: 'Paint 12 classrooms inside.', requirements: 'Own tools and insurance.', closesDate: '2026-12-10', closesTime: '11:00',
  access: 'open', papers: ['quote'], criteria: 'Experience: 30\nPlan: 10', panel: ['boss', 'pay'],
};
useFakes();
beforeEach(() => {
  reset();
  mock.timers.enable({ apis: ['Date'], now: momentOf('2026-12-01', '09:00') });
  seed(`tenants/${T}`, { name: 'Sunrise', status: 'active', modules: ['hr', 'procurement'] });
  member('hr', ['admin']);
  member('boss', ['admin']);
  member('buyer', ['buyer']);
  member('pay', ['payroll']);
});
afterEach(() => mock.timers.reset());
const after = () => mock.timers.setTime(momentOf('2026-12-10', '11:01'));

async function publish(over = {}): Promise<string> {
  const { tenderId } = await as('buyer', f.saveTender, { ...wanted, ...over });
  await as('buyer', f.setTenderStatus, { tenderId, status: 'open' });
  return tenderId;
}
async function bid(uid: string, tenderId: string, price = '100 000', over = {}, n = 0): Promise<string> {
  const path = `bids/${tenderId}/${uid}/quote-176500000000${n}.pdf`;
  files.set(path, Buffer.from('%PDF-1.7 quote'));
  return (await as(uid, f.saveBid, { tenderId, name: `${uid} Painters`, contact: uid, price, declare: true, submit: true, newPapers: { quote: { path, name: 'quote.pdf' } }, ...over })).bidId;
}
const review = (uid: string, tenderId: string) => as(uid, f.tenderReview, { tenderId });
async function opened(): Promise<{ tenderId: string; a: string; b: string }> {
  const tenderId = await publish();
  const a = await bid('anna', tenderId, '100 000');
  const b = await bid('ben', tenderId, '200000.00');
  after();
  await as('buyer', f.openBids, { tenderId });
  await as('boss', f.openBids, { tenderId });
  return { tenderId, a, b };
}
async function scoreAll(x: { tenderId: string; a: string; b: string }) {
  for (const uid of ['boss', 'pay']) {
    await as(uid, f.scoreBid, { tenderId: x.tenderId, bidId: x.a, scores: [3, 3] });
    await as(uid, f.scoreBid, { tenderId: x.tenderId, bidId: x.b, scores: [5, 5] });
  }
}

test('points: together 100, the price has what is left, and the lowest price wins that part', () => {
  assert.deepEqual(pointsFrom('- Experience: 30%\nPlan = 10'), { criteria: [{ name: 'Experience', weight: 30 }, { name: 'Plan', weight: 10 }], priceWeight: 60 });
  for (const bad of ['Experience', 'A: 60\nB: 50', 'Plan: 5\nplan: 5', '', 'Plan: 0']) assert.equal(typeof pointsFrom(bad), 'string', bad);
  const t = totals([{ name: 'Q', weight: 40 }], 60, [{ id: 'a', priceCents: 100, scores: [[3], [5]] }, { id: 'b', priceCents: 200, scores: [[5]] }, { id: 'c', priceCents: 300, scores: [] }]);
  assert.deepEqual([...t], [['a', { quality: 32, price: 60, total: 92 }], ['b', { quality: 40, price: 30, total: 70 }]]);
  const co = (regNo: string, phone: string | null) => ({ company: { regNo, phone, address: null } });
  assert.deepEqual([...lookAlikes([{ id: 'a', ...co('1', '+27') }, { id: 'b', ...co('2', '+27') }, { id: 'c', ...co('3', null) }]).keys()], ['a', 'b']);
});

test('modules: off means nothing new, and what exists stays', async () => {
  await assert.rejects(as('buyer', f.setModules, { modules: ['hr'] }), code('permission-denied'));
  await assert.rejects(as('hr', f.setModules, { modules: [] }), /at least one/);
  const { tenderId } = await as('buyer', f.saveTender, wanted);
  await as('hr', f.setModules, { modules: ['hr'] });
  await assert.rejects(as('buyer', f.saveTender, wanted), /switched off/);
  await as('buyer', f.saveTender, { ...wanted, tenderId, title: 'Paint the hall' });
  await as('hr', f.setModules, { modules: ['procurement'] });
  await assert.rejects(as('hr', f.saveEmployee, { firstName: 'A', lastName: 'B', workerType: 'employee' }), /switched off/);
  await assert.rejects(as('hr', f.createPayRun, {}), /switched off/);
  seed(`tenants/${T}`, { name: 'Old', status: 'active' });
  await as('hr', f.saveEmployee, { firstName: 'A', lastName: 'B', workerType: 'employee' });
  await assert.rejects(as('buyer', f.saveTender, wanted), /switched off/);
});

test('a tender: who may write one, time to bid, and what stays the same after publishing', async () => {
  await assert.rejects(as('pay', f.saveTender, wanted), code('permission-denied'));
  const { tenderId } = await as('buyer', f.saveTender, { ...wanted, closesDate: '2026-12-01', closesTime: '12:00' });
  await assert.rejects(as('buyer', f.setTenderStatus, { tenderId, status: 'open' }), /at least a day/);
  await as('buyer', f.saveTender, { ...wanted, tenderId });
  await as('buyer', f.setTenderStatus, { tenderId, status: 'open' });
  const pub = read(`publicTenders/${tenderId}`)!;
  assert.deepEqual([pub.number, pub.priceWeight, 'panel' in pub, 'invited' in pub], ['T0001', 60, false, false]);
  await bid('anna', tenderId);
  await assert.rejects(as('buyer', f.saveTender, { ...wanted, tenderId, criteria: 'Cousin: 100' }), /cannot change/);
  await assert.rejects(as('buyer', f.saveTender, { ...wanted, tenderId, closesDate: '2026-12-09' }), /only move to later/);
  await as('buyer', f.saveTender, { ...wanted, tenderId, closesDate: '2026-12-11' });
  assert.equal(read(`bids/${tenderId}_anna`)!.closesAt, momentOf('2026-12-11', '11:00'));
  const path = `tenants/${T}/tenders/${tenderId}/file-1765000000000.pdf`;
  files.set(path, Buffer.from('%PDF-1.7 plan'));
  await as('buyer', f.addTenderFile, { tenderId, path, name: 'plan.pdf' });
  assert.equal((await as(null, f.openTenderFile, { tenderId, index: 0 })).name, 'plan.pdf');
  await assert.rejects(as('buyer', f.removeTenderFile, { tenderId, index: 0 }), /already have/);
});

test('invited suppliers only: nobody else finds it, and an address must be proven', async () => {
  const tenderId = await publish({ access: 'invited', invited: 'anna@x.test, ben@x.test' });
  assert.ok(read(`tenderInvites/${tenderId}_anna@x.test`));
  await assert.rejects(bid('carl', tenderId), code('not-found'));
  await assert.rejects(as('anna', f.saveBid, { tenderId, name: 'Anna', contact: 'Anna' }, false), code('not-found'));
  await bid('anna', tenderId);
  await assert.rejects(as('carl', f.openTenderFile, { tenderId, index: 0, tenantId: undefined }), code('not-found'));
  await assert.rejects(as('buyer', f.saveTender, { ...wanted, tenderId, access: 'invited', invited: 'ben@x.test' }), /not take an invitation back/);
});

test('a bid: complete, honest, on time by the clock of the server, and it can change until then', async () => {
  const tenderId = await publish();
  await assert.rejects(bid('anna', tenderId, '100000', { declare: false }), /honest/);
  await assert.rejects(bid('anna', tenderId, ''), /total price/);
  await assert.rejects(as('anna', f.saveBid, { tenderId, name: 'Anna', contact: 'Anna', price: '5', declare: true, submit: true }), /Add first/);
  await assert.rejects(bid('boss', tenderId), code('permission-denied'));
  await bid('anna', tenderId, '100000');
  await assert.rejects(as('anna', f.saveBid, { tenderId, name: 'Anna', contact: 'Anna' }), /was sent/);
  await bid('anna', tenderId, '90000', {}, 1);
  assert.deepEqual([read(`bids/${tenderId}_anna`)!.priceCents, [...files.keys()].filter((k) => k.includes('/anna/')).length], [90_000_00, 1]);
  await as('anna', f.withdrawBid, { tenderId });
  assert.deepEqual([read(`bids/${tenderId}_anna`)!.priceCents, [...files.keys()].filter((k) => k.includes('/anna/')).length], [null, 0]);
  await bid('anna', tenderId, '95000');
  after();
  await assert.rejects(bid('ben', tenderId), /closing time is over/);
  await assert.rejects(as('anna', f.withdrawBid, { tenderId }), /closing time is over/);
});

test('sealed: before the opening nobody in the business finds out who bids, anywhere', async () => {
  const tenderId = await publish();
  await bid('anna', tenderId);
  await as('anna', f.askQuestion, { tenderId, question: 'Do you give the paint?' });
  const seen = await review('boss', tenderId);
  assert.deepEqual([seen.bids, seen.interested, seen.questions[0].question], [[], 1, 'Do you give the paint?']);
  assert.ok(!JSON.stringify([seen, list(`tenants/${T}/auditLog`), list(`tenants/${T}/tenders/${tenderId}/questions`), await as('boss', f.listTenders)]).includes('anna'));
  for (const n of notices) assert.ok(n.kind === 'bid' ? n.members.join() === 'anna' : !JSON.stringify(n).includes('anna'), n.text);
  await assert.rejects(as('boss', f.openBidPaper, { bidId: `${tenderId}_anna`, kind: 'quote' }), code('not-found'));
  await assert.rejects(as('boss', f.openBids, { tenderId }), /stay closed until 2026-12-10 at 11:00/);
  const chat = { conversation: { context: { kind: 'bid', id: `${T}/${tenderId}_anna` } } };
  assert.equal((await chatOptions.canSend!({ from: 'anna', ...chat } as never)).ok, false);
});

test('an answer goes to everybody, without a name', async () => {
  const tenderId = await publish();
  await assert.rejects(as('anna', f.askQuestion, { tenderId, question: 'Do you give the paint?' }), /plan to bid/);
  await as('anna', f.saveBid, { tenderId, name: 'Anna Painters', contact: 'Anna' });
  await as('ben', f.saveBid, { tenderId, name: 'Ben Painters', contact: 'Ben' });
  await as('anna', f.askQuestion, { tenderId, question: 'Do you give the paint?' });
  const [q] = (await review('buyer', tenderId)).questions;
  notices.length = 0;
  await as('buyer', f.answerQuestion, { tenderId, questionId: q.id, answer: 'No, bring your own paint.' });
  assert.deepEqual(notices.map((n) => n.members.join()).sort(), ['anna', 'ben']);
  assert.deepEqual(Object.keys(list(`publicTenders/${tenderId}/questions`)[0]).sort(), ['answer', 'at', 'id', 'question']);
});

test('opening: after the closing time, by two people, or by one who confirms that nobody else can', async () => {
  const tenderId = await publish();
  await bid('anna', tenderId);
  after();
  assert.equal((await as('buyer', f.openBids, { tenderId })).opened, false);
  await assert.rejects(as('buyer', f.openBids, { tenderId }), /second person/);
  assert.deepEqual((await review('buyer', tenderId)).bids, []);
  assert.equal((await as('pay', f.openBids, { tenderId })).opened, true);
  assert.equal(read(`publicTenders/${tenderId}`), undefined);
  assert.equal((await review('buyer', tenderId)).bids[0].company.name, 'anna Painters');

  mock.timers.setTime(momentOf('2026-12-01', '09:00'));
  const second = await publish({ panel: ['hr'] });
  for (const u of ['boss', 'buyer', 'pay']) member(u, ['employee']);
  after();
  await assert.rejects(as('hr', f.openBids, { tenderId: second }), /Nobody else/);
  assert.equal((await as('hr', f.openBids, { tenderId: second, override: true })).opened, true);
});

test('the panel: quality first, without prices or the scores of others', async () => {
  const x = await opened();
  let seen = await review('pay', x.tenderId);
  assert.deepEqual([seen.hidden, seen.bids[0].priceCents, seen.bids[0].papers.length], [true, null, 0]);
  await assert.rejects(as('pay', f.openBidPaper, { bidId: x.a, kind: 'quote' }), /Score all bids first/);
  await as('boss', f.scoreBid, { tenderId: x.tenderId, bidId: x.a, scores: [4, 4] });
  await as('pay', f.scoreBid, { tenderId: x.tenderId, bidId: x.a, scores: [3, 3] });
  seen = await review('pay', x.tenderId);
  assert.deepEqual([seen.hidden, seen.bids.every((b: { reviews: unknown[] }) => b.reviews.length === 0)], [true, true]);
  await as('pay', f.scoreBid, { tenderId: x.tenderId, bidId: x.b, scores: [3, 3] });
  seen = await review('pay', x.tenderId);
  assert.deepEqual([seen.hidden, seen.bids[0].priceCents, seen.waitingFor], [false, 100_000_00, ['boss Demo']]);
  await as('pay', f.openBidPaper, { bidId: x.a, kind: 'quote' });
  assert.ok(list(`tenants/${T}/auditLog`).some((l) => l.action === 'tender.view' && l.actorUid === 'pay'));
  await assert.rejects(as('buyer', f.scoreBid, { tenderId: x.tenderId, bidId: x.a, scores: [5, 5] }), /Only the panel/);
  member('nosy', ['approver']);
  await assert.rejects(review('nosy', x.tenderId), code('permission-denied'));
});

test('who knows a bidder is out for the whole tender', async () => {
  const x = await opened();
  await as('boss', f.scoreBid, { tenderId: x.tenderId, conflict: true });
  assert.deepEqual([(await review('boss', x.tenderId)).conflict, (await review('boss', x.tenderId)).bids], [true, []]);
  await assert.rejects(as('boss', f.scoreBid, { tenderId: x.tenderId, bidId: x.a, scores: [5, 5] }), /know a bidder/);
  await assert.rejects(as('boss', f.openBidPaper, { bidId: x.a, kind: 'quote' }), /know a bidder/);
  await assert.rejects(as('boss', f.proposeAward, { tenderId: x.tenderId, bidId: x.a, reason: 'My cousin is good' }), /know a bidder/);
  notices.length = 0;
  for (const b of [x.a, x.b]) await as('pay', f.scoreBid, { tenderId: x.tenderId, bidId: b, scores: [4, 4] });
  await as('buyer', f.proposeAward, { tenderId: x.tenderId, bidId: x.a, reason: 'Best price and good work.' });
  assert.ok(!notices.at(-1)!.members.includes('boss'));
  await assert.rejects(as('boss', f.decideAward, { tenderId: x.tenderId, bidId: x.a, approve: true }), /know a bidder/);
  await as('hr', f.decideAward, { tenderId: x.tenderId, bidId: x.a, approve: true });
});

test('the award: everybody scored, a reason, a second person, and an answer for every bidder', async () => {
  const x = await opened();
  const propose = (uid: string, bidId: string) => as(uid, f.proposeAward, { tenderId: x.tenderId, bidId, reason: 'The best plan for us.' });
  await assert.rejects(propose('hr', x.a), /Still to score: boss Demo, pay Demo/);
  await scoreAll(x);
  await propose('hr', x.b);
  assert.deepEqual([read(`tenants/${T}/tenders/${x.tenderId}`)!.award.highest, read(`tenants/${T}/tenders/${x.tenderId}`)!.award.points.total], [false, 70]);
  await assert.rejects(as('hr', f.decideAward, { tenderId: x.tenderId, bidId: x.b, approve: true }), /Another administrator/);
  await assert.rejects(as('buyer', f.decideAward, { tenderId: x.tenderId, bidId: x.b, approve: true }), code('permission-denied'));
  await as('boss', f.decideAward, { tenderId: x.tenderId, bidId: x.b, approve: false, note: 'Anna is much cheaper' });
  await propose('hr', x.a);
  await assert.rejects(as('boss', f.decideAward, { tenderId: x.tenderId, bidId: x.b, approve: true }), /proposal changed/);
  await as('boss', f.decideAward, { tenderId: x.tenderId, bidId: x.a, approve: true });
  assert.deepEqual([read(`bids/${x.a}`)!.status, read(`bids/${x.b}`)!.status, read(`bids/${x.a}`)!.forgetOn, read(`bids/${x.b}`)!.forgetOn], ['awarded', 'unsuccessful', null, '2027-12-10']);
  const told = notices.filter((n) => n.kind === 'bid').slice(-2);
  assert.ok(told.every((n) => n.members.includes('buyer')) && told.length === 2);
  assert.equal((await chatOptions.canSend!({ from: 'ben', conversation: { context: { kind: 'bid', id: `${T}/${x.b}` } } } as never)).ok, true);
});

test('a bid that does not meet the requirements: a reason, and the points are worked out again', async () => {
  const x = await opened();
  await scoreAll(x);
  await assert.rejects(as('pay', f.setBidAside, { tenderId: x.tenderId, bidId: x.a, reason: 'No valid tax status' }), code('permission-denied'));
  await as('buyer', f.setBidAside, { tenderId: x.tenderId, bidId: x.a, reason: 'No valid tax status' });
  const ben = (await review('hr', x.tenderId)).bids.find((b: { bidId: string }) => b.bidId === x.b);
  assert.equal(ben.points.total, 100);
  assert.equal(read(`bids/${x.a}`)!.status, 'submitted', 'the bidder hears it with the award');
  await assert.rejects(as('hr', f.proposeAward, { tenderId: x.tenderId, bidId: x.a, reason: 'Still the cheapest' }), code('not-found'));
  await as('hr', f.proposeAward, { tenderId: x.tenderId, bidId: x.b, reason: 'The only good one.' });
  await as('boss', f.decideAward, { tenderId: x.tenderId, bidId: x.b, approve: true });
  assert.match(read(`bids/${x.a}`)!.message, /No valid tax status/);
});

test('cancelled or over: suppliers hear it, and everything is deleted in time', async () => {
  const tenderId = await publish();
  await bid('anna', tenderId);
  await assert.rejects(as('buyer', f.setTenderStatus, { tenderId, status: 'cancelled' }), /reason/);
  await as('buyer', f.setTenderStatus, { tenderId, status: 'cancelled', reason: 'No money this year' });
  assert.deepEqual([read(`bids/${tenderId}_anna`)!.status, read(`publicTenders/${tenderId}`), notices.at(-1)!.members.join()], ['stopped', undefined, 'anna']);
  const second = await publish();
  after();
  assert.equal((await as('boss', f.listTenders)).tenders[0].status, 'closed');
  assert.deepEqual(await tidyTenders(Date.now()), { closed: 1, forgotten: 0 });
  assert.equal(read(`tenants/${T}/tenders/${second}`)!.status, 'closed');
  mock.timers.setTime(momentOf('2027-01-15', '09:00'));
  assert.equal((await tidyTenders(Date.now())).forgotten, 1);
  assert.equal([...files.keys()].filter((k) => k.startsWith('bids/')).length, 0);
});
