// After the opening. The panel scores the quality first, without prices and without the scores of the others. Then the price is
// added. One person proposes the winner and another one approves. Somebody who knows a bidder is out for the whole tender.
import { FieldValue, type Transaction } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { tellBidder, tellTender } from '../chat/notices';
import { addDays } from '../hours/time';
import { auditIn } from '../lib/audit';
import { db } from '../lib/db';
import { requireAuth, requireEditor, requireOpenTenant, type MemberDoc } from '../lib/guards';
import { todaySA } from '../lib/time';
import { id, ok, optStr, str } from '../lib/validate';
import { scoresFrom } from '../jobs/rules';
import { newPayee, nextNumber, payeeRef, type PayeeDoc } from '../payments/payees';
import { changeProblem } from '../status/statuses';
import type { BidDoc } from './bids';
import { KEEP_BIDS_DAYS, lookAlikes, totals, type BidPaper } from './rules';
import { assertNoConflict, bidsOf, hasConflict, isOpened, tenderFor, tenderRef, type TenderDoc } from './tenders';

type Params = Record<string, unknown>;
interface ReviewDoc {
  uid: string;
  name: string;
  conflict: boolean;
  /** uid of the bidder to the scores and a note. */
  bids: Record<string, { scores: number[]; note: string | null }>;
}
const reviewsOf = (tenantId: string, tenderId: string) => tenderRef(tenantId, tenderId).collection('reviews');
type Bid = BidDoc & { bidId: string };
const running = (t: TenderDoc, bids: Bid[]) => bids.filter((b) => ['submitted', 'awarded', 'unsuccessful'].includes(b.status) && !(b.uid in t.setAside));
const scoredAll = (r: ReviewDoc | undefined, bids: Bid[]) => bids.every((b) => r?.bids[b.uid]);

async function load(tenantId: string, tenderId: string, t: TenderDoc) {
  // Everything that was sent. A bid that was stopped after the opening stays in the picture.
  const bids = isOpened(t) ? (await bidsOf(tenderId)).filter((b) => b.status !== 'intent' && b.status !== 'withdrawn') : [];
  const reviews = (await reviewsOf(tenantId, tenderId).get()).docs.map((d) => d.data() as ReviewDoc);
  const good = reviews.filter((r) => !r.conflict);
  const live = running(t, bids);
  const points = totals(t.criteria, t.priceWeight, live.map((b) => ({ id: b.bidId, priceCents: b.priceCents ?? 1, scores: good.flatMap((r) => (r.bids[b.uid] ? [r.bids[b.uid].scores] : [])) })));
  return { bids, reviews, good, live, points };
}

/** Panel members see prices only after they scored everything. */
const mustScore = (t: TenderDoc, uid: string, r: ReviewDoc | undefined, live: Bid[]) => t.panel.includes(uid) && !['awarded', 'cancelled'].includes(t.status) && !scoredAll(r, live);

export async function mayOpenPaper(b: BidDoc, kind: BidPaper, uid: string): Promise<void> {
  const { t } = await tenderFor(b.tenantId, b.tenderId, uid);
  if (!isOpened(t) || b.status === 'intent' || b.status === 'withdrawn') throw new HttpsError('not-found', 'This bid does not exist.');
  await assertNoConflict(b.tenantId, b.tenderId, uid);
  const { reviews, live } = await load(b.tenantId, b.tenderId, t);
  if (kind === 'quote' && mustScore(t, uid, reviews.find((r) => r.uid === uid), live)) throw new HttpsError('failed-precondition', 'Score all bids first. After that you see the prices.');
}

export const tenderReview = onCall(async (req) => {
  const uid = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const [tenantId, tenderId] = [id(p.tenantId, 'tenantId'), id(p.tenderId, 'tenderId')];
  const { t } = await tenderFor(tenantId, tenderId, uid);
  const conflict = await hasConflict(tenantId, tenderId, uid);
  const names = new Map((await db.collection(`tenants/${tenantId}/members`).get()).docs.map((d) => [d.id, d.data().displayName as string]));
  const questions = (await tenderRef(tenantId, tenderId).collection('questions').get()).docs.map((d) => ({ id: d.id, question: d.data().question, answer: d.data().answer, at: d.data().at as number })).sort((a, b) => b.at - a.at);
  const { setAside, award, ...rest } = t;
  const base = {
    tender: { ...rest, status: t.status === 'open' && Date.now() >= t.closesAt ? 'closed' : t.status, files: t.files.map((f) => f.name), panelNames: t.panel.map((u) => names.get(u) ?? 'Somebody without access'), openedNames: t.openedBy.map((u) => names.get(u) ?? 'Somebody') },
    conflict, questions, onPanel: t.panel.includes(uid), over: Date.now() >= t.closesAt, iOpened: t.openedBy.includes(uid),
  };
  if (!isOpened(t) || conflict) {
    // How many suppliers are interested, not how many sent a bid: that could help somebody before the closing time.
    const interested = conflict || isOpened(t) ? null : (await bidsOf(tenderId)).filter((b) => b.status === 'intent' || b.status === 'submitted').length;
    return { ...base, interested, hidden: false, bids: [], award: null, waitingFor: [] };
  }
  const { bids, reviews, good, live, points } = await load(tenantId, tenderId, t);
  const own = reviews.find((r) => r.uid === uid);
  const hidden = mustScore(t, uid, own, live);
  const alike = lookAlikes(bids.map((b) => ({ id: b.bidId, company: b.company })));
  return {
    ...base, interested: null, hidden, award: award && !hidden ? { ...award, byName: names.get(award.by) ?? 'Somebody', mine: award.by === uid } : null,
    waitingFor: missingScores(t, reviews, live, names).map((m) => m.name),
    bids: bids.map((b) => ({
      bidId: b.bidId, company: b.company, email: b.email, note: b.note, status: b.status, setAside: setAside[b.uid] ?? null,
      warnings: [...(b.worksHere ? ['This bidder has a login at your business.'] : []), ...(alike.get(b.bidId) ?? [])],
      papers: Object.entries(b.papers).filter(([k]) => !hidden || k !== 'quote').map(([kind, f]) => ({ kind, name: f!.name })),
      own: own?.bids[b.uid] ?? null, scored: good.filter((r) => r.bids[b.uid]).length,
      priceCents: hidden ? null : b.priceCents, points: hidden ? null : points.get(b.bidId) ?? null,
      reviews: hidden ? [] : good.filter((r) => r.bids[b.uid]).map((r) => ({ name: r.name, ...r.bids[b.uid] })),
    })).sort((x, y) => (y.points?.total ?? -1) - (x.points?.total ?? -1) || x.company.name.localeCompare(y.company.name)),
  };
});

function missingScores(t: TenderDoc, reviews: ReviewDoc[], live: Bid[], names: Map<string, string>, active?: Set<string>): { uid: string; name: string }[] {
  return t.panel.filter((u) => {
    const r = reviews.find((x) => x.uid === u);
    return !r?.conflict && !live.some((b) => b.uid === u) && !scoredAll(r, live) && (!active || active.has(u));
  }).map((u) => ({ uid: u, name: names.get(u) ?? 'Somebody without access' }));
}

async function evaluation(tenantId: string, tenderId: string, uid: string) {
  await requireOpenTenant(tenantId);
  const found = await tenderFor(tenantId, tenderId, uid);
  if (found.t.status !== 'evaluation') throw new HttpsError('failed-precondition', 'The bids are not being compared now.');
  return found;
}

/** Scores for one bid, or "I know a bidder", which is final and for the whole tender. */
export const scoreBid = onCall(async (req) => {
  const uid = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const [tenantId, tenderId] = [id(p.tenantId, 'tenantId'), id(p.tenderId, 'tenderId')];
  const { t, member } = await evaluation(tenantId, tenderId, uid);
  const conflict = p.conflict === true;
  if (!conflict && !t.panel.includes(uid)) throw new HttpsError('permission-denied', 'Only the panel scores.');
  if (!conflict) await assertNoConflict(tenantId, tenderId, uid);
  const b = conflict ? null : (await bidsOf(tenderId)).find((x) => x.bidId === p.bidId);
  if (!conflict && (!b || b.status !== 'submitted' || b.uid in t.setAside)) throw new HttpsError('not-found', 'This bid does not take part.');
  const entry = conflict ? null : { scores: ok(scoresFrom(p.scores, t.criteria.length)), note: optStr(p.note, 'Note', 1000) };
  const ref = reviewsOf(tenantId, tenderId).doc(uid);
  await db.runTransaction(async (tx) => {
    const old = (await tx.get(ref)).data() as ReviewDoc | undefined;
    if (old?.conflict) throw new HttpsError('failed-precondition', 'You said that you know a bidder.');
    if ((await tx.get(tenderRef(tenantId, tenderId))).data()?.status !== 'evaluation') throw new HttpsError('failed-precondition', 'The bids are not being compared now.');
    tx.set(ref, { uid, name: member.displayName, conflict, bids: conflict ? {} : { ...(old?.bids ?? {}), [b!.uid]: entry! }, at: FieldValue.serverTimestamp() });
    auditIn(tx, tenantId, { action: 'tender.score', actorUid: uid, targetId: conflict ? tenderId : b!.bidId, details: { conflict, again: !!b && !!old?.bids[b.uid] } });
  });
  return { ok: true };
});

async function worker(uid: string, p: Params) {
  const [tenantId, tenderId] = [id(p.tenantId, 'tenantId'), id(p.tenderId, 'tenderId')];
  await requireEditor(tenantId, uid, ['admin', 'buyer']);
  const { t } = await evaluation(tenantId, tenderId, uid);
  await assertNoConflict(tenantId, tenderId, uid);
  return { tenantId, tenderId, t };
}

/** A bid that does not meet the requirements, for example without a valid tax status. Without a reason it takes part again. */
export const setBidAside = onCall(async (req) => {
  const uid = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const { tenantId, tenderId } = await worker(uid, p);
  const back = p.back === true;
  const reason = back ? null : str(p.reason, 'The reason', 10, 500);
  const b = (await bidsOf(tenderId)).find((x) => x.bidId === p.bidId && x.status === 'submitted');
  if (!b) throw new HttpsError('not-found', 'This bid does not exist.');
  await db.runTransaction(async (tx) => {
    const now = (await tx.get(tenderRef(tenantId, tenderId))).data() as TenderDoc;
    if (now.status !== 'evaluation') throw new HttpsError('failed-precondition', 'The bids are not being compared now.');
    const setAside = Object.fromEntries(Object.entries(now.setAside).filter(([u]) => u !== b.uid));
    tx.update(tenderRef(tenantId, tenderId), { setAside: reason ? { ...setAside, [b.uid]: reason } : setAside });
    auditIn(tx, tenantId, { action: 'tender.setaside', actorUid: uid, targetId: b.bidId, details: { company: b.company.name, ...(reason ? { reason } : { back: true }) } });
  });
  return { ok: true };
});

export const proposeAward = onCall(async (req) => {
  const uid = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const { tenantId, tenderId, t } = await worker(uid, p);
  const reason = str(p.reason, 'The reason', 10, 1000);
  const { reviews, live, points } = await load(tenantId, tenderId, t);
  const b = live.find((x) => x.bidId === p.bidId);
  if (!b) throw new HttpsError('not-found', 'This bid does not take part.');
  const members = (await db.collection(`tenants/${tenantId}/members`).where('status', '==', 'active').get()).docs.map((d) => d.data() as MemberDoc);
  const missing = missingScores(t, reviews, live, new Map(members.map((m) => [m.uid, m.displayName])), new Set(members.map((m) => m.uid)));
  if (missing.length) throw new HttpsError('failed-precondition', `Still to score: ${missing.map((m) => m.name).join(', ')}.`);
  const own = points.get(b.bidId);
  if (!own) throw new HttpsError('failed-precondition', 'Nobody on the panel can score. Cancel this tender, and choose another panel for a new one.');
  const highest = own.total >= Math.max(...[...points.values()].map((x) => x.total));
  const award = { bidId: b.bidId, company: b.company.name, reason, by: uid, priceCents: b.priceCents!, points: own, highest };
  await db.runTransaction(async (tx) => {
    const now = (await tx.get(tenderRef(tenantId, tenderId))).data() as TenderDoc;
    const problem = changeProblem('tender', now.status, 'proposed');
    if (problem) throw new HttpsError('failed-precondition', problem);
    tx.update(tenderRef(tenantId, tenderId), { status: 'proposed', award });
    auditIn(tx, tenantId, { action: 'tender.propose', actorUid: uid, targetId: tenderId, details: { company: b.company.name, highest, reason } });
  });
  await tellTender(tenantId, tenderId, uid, 'A winner was proposed. Another administrator must approve it.', 'Approve');
  return { ok: true };
});

/** The winner becomes a supplier, once. Who chose them approves no bank details and no payment later. */
async function supplierFrom(tx: Transaction, tenantId: string, t: TenderDoc, approvedBy: string): Promise<void> {
  const b = (await tx.get(db.doc(`bids/${t.award!.bidId}`))).data() as BidDoc;
  const ref = payeeRef(tenantId, `b_${b.uid}`);
  const old = (await tx.get(ref)).data() as PayeeDoc | undefined;
  const award = { number: t.number, title: t.title, cents: t.award!.priceCents };
  const chosenBy = [...new Set([...(old?.chosenBy ?? []), t.award!.by, approvedBy])];
  if (old) {
    tx.update(ref, { chosenBy, awards: [...old.awards, award], bidId: t.award!.bidId });
    return;
  }
  const n = await nextNumber(tx, tenantId, 'payees', 'S');
  n.save();
  tx.create(ref, { ...newPayee(n.number, { type: 'supplier', ...b.company, email: b.email, chosenBy, awards: [award], bidId: t.award!.bidId }), createdBy: approvedBy, createdAt: FieldValue.serverTimestamp() });
}

/** Yes or back, by an administrator who did not propose it. */
export const decideAward = onCall(async (req) => {
  const uid = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const [tenantId, tenderId] = [id(p.tenantId, 'tenantId'), id(p.tenderId, 'tenderId')];
  await requireEditor(tenantId, uid, ['admin']);
  const { t: seen } = await tenderFor(tenantId, tenderId, uid);
  await assertNoConflict(tenantId, tenderId, uid);
  const approve = p.approve === true;
  const note = approve ? null : str(p.note, 'What must change', 5, 500);
  let alone = false;
  if (approve && seen.award?.by === uid) {
    const admins = (await db.collection(`tenants/${tenantId}/members`).where('status', '==', 'active').where('roles', 'array-contains', 'admin').get()).docs.map((d) => d.id).filter((u) => u !== uid);
    for (const u of admins) if (!(await hasConflict(tenantId, tenderId, u))) throw new HttpsError('permission-denied', 'Another administrator must approve this: you proposed it.');
    if (p.override !== true) throw new HttpsError('failed-precondition', 'Nobody else can check this. Confirm that you checked it yourself.', { needsOverride: true });
    alone = true;
  }
  const t = await db.runTransaction(async (tx) => {
    const now = (await tx.get(tenderRef(tenantId, tenderId))).data() as TenderDoc;
    const problem = changeProblem('tender', now.status, approve ? 'awarded' : 'evaluation');
    if (problem) throw new HttpsError('failed-precondition', problem);
    // What was on the screen is what is approved.
    if (now.award!.bidId !== p.bidId) throw new HttpsError('aborted', 'The proposal changed. Look at it again.');
    if (approve) await supplierFrom(tx, tenantId, now, uid);
    tx.update(tenderRef(tenantId, tenderId), approve ? { status: 'awarded', 'award.approvedBy': uid } : { status: 'evaluation', award: null });
    auditIn(tx, tenantId, { action: 'tender.award', actorUid: uid, targetId: tenderId, details: { approved: approve, company: now.award!.company, ...(note ? { note } : {}), ...(alone ? { soleAdminOverride: true } : {}) } });
    return now;
  });
  if (!approve) {
    await tellTender(tenantId, tenderId, uid, `The proposal came back: ${note}`, 'Again');
    return { ok: true };
  }
  await tellTender(tenantId, tenderId, uid, `The tender was awarded to ${t.award!.company}.`, 'Awarded');
  for (const b of await bidsOf(tenderId)) {
    if (b.status !== 'submitted') continue;
    const won = b.bidId === t.award!.bidId;
    const why = t.setAside[b.uid];
    const message = won ? null : why ? `Your bid did not meet the requirements: ${why}` : null;
    await db.doc(`bids/${b.bidId}`).update({ status: won ? 'awarded' : 'unsuccessful', message, ...(won ? {} : { forgetOn: addDays(todaySA(), KEEP_BIDS_DAYS) }) });
    await tellBidder(tenantId, b.bidId, uid, won ? `Good news: ${b.business} chose your bid. Wait for the contract or the order before you start. Add your bank details under My bids, so that you can be paid.` : `Thank you for your bid. It was not chosen this time.${message ? ` ${message}` : ''}`, won ? 'Awarded' : 'Not successful');
  }
  return { ok: true };
});
