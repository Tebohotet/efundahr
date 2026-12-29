// The side of the business before the bids are opened. The tender is in tenants/{t}/tenders; while it is open, publicTenders has
// the part that suppliers may read. Until the opening nobody in the business can find out who sent a bid, or for which price:
// not in a page, not in the chat and not in the activity log.
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { tellBidder, tellTender } from '../chat/notices';
import { addDays, momentOf, saDate, saTime } from '../hours/time';
import { auditIn } from '../lib/audit';
import { db } from '../lib/db';
import { checkUpload, deleteFile, readFile } from '../lib/files';
import { requireAuth, requireEditor, requireMember, type MemberDoc } from '../lib/guards';
import { requireModule } from '../lib/modules';
import { ROLES } from '../lib/roles';
import { todaySA } from '../lib/time';
import { email, id, ok, oneOf, optDate, optStr, str } from '../lib/validate';
import { changeProblem, type StatusOf } from '../status/statuses';
import type { BidDoc } from './bids';
import { BID_PAPERS, KEEP_BIDS_DAYS, pointsFrom, TENDER_KINDS, validTenderPath, type BidPaper, type Point, type Total } from './rules';

type Params = Record<string, unknown>;
export interface TenderDoc {
  number: string;
  title: string;
  kind: keyof typeof TENDER_KINDS;
  location: string;
  description: string;
  requirements: string;
  briefing: string | null;
  closesAt: number;
  access: 'open' | 'invited';
  invited: string[];
  papers: BidPaper[];
  criteria: Point[];
  priceWeight: number;
  panel: string[];
  files: { path: string; name: string; type: string }[];
  status: StatusOf<'tender'>;
  /** Who pressed "Open the bids". Two different people. */
  openedBy: string[];
  /** Set when both did. */
  openedAt?: unknown;
  /** Bids that do not meet the requirements: uid of the bidder to the reason. Only after the opening. */
  setAside: Record<string, string>;
  award: { bidId: string; company: string; reason: string; by: string; priceCents: number; points: Total | null; highest: boolean; approvedBy?: string } | null;
}
export const tenderRef = (tenantId: string, tenderId: string) => db.doc(`tenants/${tenantId}/tenders/${tenderId}`);
export const publicTender = (tenderId: string) => db.doc(`publicTenders/${tenderId}`);
export const bidsOf = async (tenderId: string) => (await db.collection('bids').where('tenderId', '==', tenderId).get()).docs.map((d) => ({ bidId: d.id, ...(d.data() as BidDoc) }));
const WORKERS = ['admin', 'buyer'] as const;
export const isOpened = (t: Pick<TenderDoc, 'openedAt'>) => !!t.openedAt;

function text(v: unknown, field: string, max: number): string {
  const s = String(v ?? '').replace(/\r/g, '').trim();
  if (s.length < 10 || s.length > max) throw new HttpsError('invalid-argument', `${field} must be 10-${max} characters.`);
  return s;
}
const publicPart = (tenantId: string, business: string, t: TenderDoc) => ({
  tenantId, business, number: t.number, title: t.title, kind: t.kind, location: t.location, description: t.description, requirements: t.requirements, briefing: t.briefing, closesAt: t.closesAt,
  access: t.access, papers: t.papers, criteria: t.criteria, priceWeight: t.priceWeight, files: t.files.map((f) => f.name),
});
/** Id of an invitation. The security rules look it up with the email address of the person. */
const inviteId = (tenderId: string, mail: string) => `${tenderId}_${mail}`;

/** What suppliers see. */
function publish(tx: FirebaseFirestore.Transaction, tenantId: string, tenderId: string, business: string, t: TenderDoc): void {
  tx.set(publicTender(tenderId), publicPart(tenantId, business, t));
  for (const mail of t.invited) tx.set(db.doc(`tenderInvites/${inviteId(tenderId, mail)}`), { email: mail, tenderId, title: t.title, business, closesAt: t.closesAt });
}

/** Takes a tender away from the public pages. */
export async function unpublish(tenderId: string): Promise<void> {
  const batch = db.batch();
  for (const d of (await publicTender(tenderId).collection('questions').get()).docs) batch.delete(d.ref);
  for (const d of (await db.collection('tenderInvites').where('tenderId', '==', tenderId).get()).docs) batch.delete(d.ref);
  batch.delete(publicTender(tenderId));
  await batch.commit();
}

async function start(req: Parameters<Parameters<typeof onCall>[0]>[0]): Promise<{ by: string; p: Params; tenantId: string }> {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const tenantId = id(p.tenantId, 'tenantId');
  await requireEditor(tenantId, by, [...WORKERS]);
  return { by, p, tenantId };
}

export const saveTender = onCall(async (req) => {
  const { by, p, tenantId } = await start(req);
  if (!p.tenderId) await requireModule(tenantId, 'procurement');
  const list = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map(String))] : []);
  const [date, time] = [optDate(p.closesDate, 'The closing day'), String(p.closesTime ?? '').trim().padStart(5, '0')];
  if (!date || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new HttpsError('invalid-argument', 'Give the closing day, and the time like 11:00.');
  const closesAt = momentOf(date, time);
  if (closesAt < Date.now()) throw new HttpsError('invalid-argument', 'The closing time is over.');
  const papers = list(p.papers);
  if (papers.some((k) => !(k in BID_PAPERS))) throw new HttpsError('invalid-argument', 'Unknown kind of paper.');
  const panel = list(p.panel).map((u) => id(u, 'panel'));
  if (panel.length < 1 || panel.length > 10) throw new HttpsError('invalid-argument', 'Choose 1 to 10 people for the panel. Three is good.');
  const access = oneOf(p.access, 'Who can bid', ['open', 'invited']);
  const invited = access === 'open' ? [] : [...new Set(String(p.invited ?? '').split(/[\s,;]+/).filter(Boolean).map((e) => email(e)))];
  if (invited.some((e) => e.includes('/'))) throw new HttpsError('invalid-argument', 'That email address does not look right.');
  if (access === 'invited' && (invited.length < 1 || invited.length > 50)) throw new HttpsError('invalid-argument', 'Give the email addresses of 1 to 50 suppliers.');
  const fields = {
    title: str(p.title, 'The title', 3, 100), kind: oneOf(p.kind, 'What you need', Object.keys(TENDER_KINDS) as (keyof typeof TENDER_KINDS)[]), location: str(p.location, 'The place', 2, 100),
    description: text(p.description, 'The description', 8000), requirements: text(p.requirements, 'The requirements', 8000), briefing: optStr(p.briefing, 'The briefing', 500),
    closesAt, access, invited, papers: papers as BidPaper[], ...ok(pointsFrom(p.criteria)), panel,
  };
  for (const u of panel) {
    const m = (await db.doc(`tenants/${tenantId}/members/${u}`).get()).data() as MemberDoc | undefined;
    if (m?.status !== 'active') throw new HttpsError('invalid-argument', 'Somebody on the panel has no access to this business.');
  }
  const ref = p.tenderId ? tenderRef(tenantId, id(p.tenderId, 'tenderId')) : db.collection(`tenants/${tenantId}/tenders`).doc();
  const counters = db.doc(`tenants/${tenantId}/system/counters`);
  const old = await db.runTransaction(async (tx) => {
    const t = (await tx.get(ref)).data() as TenderDoc | undefined;
    const business = (await tx.get(db.doc(`tenants/${tenantId}`))).data()!.name as string;
    if (p.tenderId && !t) throw new HttpsError('not-found', 'This tender does not exist.');
    if (t && t.status !== 'draft') {
      if (t.status !== 'open' || t.closesAt <= Date.now()) throw new HttpsError('failed-precondition', 'The tender is closed, so it cannot change any more.');
      const same = (x: Pick<TenderDoc, 'criteria' | 'priceWeight' | 'papers' | 'access'>) => JSON.stringify([x.criteria, x.priceWeight, x.papers, x.access]);
      if (same(t) !== same(fields)) throw new HttpsError('failed-precondition', 'The points, the papers and who can bid cannot change after publishing. Cancel it and make a new one.');
      if (closesAt < t.closesAt) throw new HttpsError('failed-precondition', 'The closing time can only move to later, so that nobody is too late.');
      if (t.invited.some((e) => !invited.includes(e))) throw new HttpsError('failed-precondition', 'You can invite more suppliers, but not take an invitation back.');
    }
    if (t) {
      tx.update(ref, { ...fields, updatedBy: by, updatedAt: FieldValue.serverTimestamp() });
      if (t.status === 'open') publish(tx, tenantId, ref.id, business, { ...t, ...fields });
    } else {
      const next = Number((await tx.get(counters)).data()?.tenders ?? 0) + 1;
      tx.set(counters, { tenders: next }, { merge: true });
      tx.create(ref, { ...fields, number: `T${String(next).padStart(4, '0')}`, status: 'draft', files: [], openedBy: [], setAside: {}, award: null, createdBy: by, createdAt: FieldValue.serverTimestamp() });
    }
    auditIn(tx, tenantId, { action: 'tender.save', actorUid: by, targetId: ref.id, details: { title: fields.title, new: !t, ...(t && t.closesAt !== closesAt ? { closes: `${date} ${time}` } : {}) } });
    return t;
  });
  if (old?.status === 'open') {
    await tellBidders(tenantId, ref.id, closesAt !== old.closesAt ? `The closing time of this tender moved to ${date} at ${time}.` : 'The text of this tender changed. Read it again, and change your bid when needed.', 'Changed', closesAt);
  }
  return { tenderId: ref.id };
});

/** Everybody who still takes part. */
async function tellBidders(tenantId: string, tenderId: string, message: string, status: string, closesAt?: number): Promise<void> {
  for (const b of await bidsOf(tenderId)) {
    if (b.status !== 'intent' && b.status !== 'submitted') continue;
    if (closesAt && closesAt !== b.closesAt) await db.doc(`bids/${b.bidId}`).update({ closesAt, ...(b.status === 'intent' ? { forgetOn: addDays(saDate(closesAt), 30) } : {}) });
    await tellBidder(tenantId, b.bidId, 'system', message, status);
  }
}

/** Documents of the tender, such as drawings or forms. After publishing a file can be added, but not taken away. */
export const addTenderFile = onCall(async (req) => {
  const { by, p, tenantId } = await start(req);
  const tenderId = id(p.tenderId, 'tenderId');
  const path = str(p.path, 'path', 1, 500);
  if (!validTenderPath(path, tenantId, tenderId)) throw new HttpsError('invalid-argument', 'The file is not in the right folder.');
  const file = { path, name: str(p.name, 'File name', 1, 200), type: await checkUpload(path) };
  const ref = tenderRef(tenantId, tenderId);
  const open = await db.runTransaction(async (tx) => {
    const t = (await tx.get(ref)).data() as TenderDoc | undefined;
    const business = (await tx.get(db.doc(`tenants/${tenantId}`))).data()!.name as string;
    if (!t) throw new HttpsError('not-found', 'This tender does not exist.');
    if (t.status !== 'draft' && (t.status !== 'open' || t.closesAt <= Date.now())) throw new HttpsError('failed-precondition', 'The tender is closed, so it cannot change any more.');
    if (t.files.length >= 20) throw new HttpsError('failed-precondition', 'A tender has at most 20 files.');
    if (t.files.some((f) => f.path === path)) return false;
    const files = [...t.files, file];
    tx.update(ref, { files });
    if (t.status === 'open') publish(tx, tenantId, tenderId, business, { ...t, files });
    auditIn(tx, tenantId, { action: 'tender.file', actorUid: by, targetId: tenderId, details: { name: file.name } });
    return t.status === 'open';
  });
  if (open) await tellBidders(tenantId, tenderId, `A new document was added: ${file.name}.`, 'New document');
  return { ok: true };
});
export const removeTenderFile = onCall(async (req) => {
  const { by, p, tenantId } = await start(req);
  const ref = tenderRef(tenantId, id(p.tenderId, 'tenderId'));
  const path = await db.runTransaction(async (tx) => {
    const t = (await tx.get(ref)).data() as TenderDoc | undefined;
    const f = t?.files[Number(p.index)];
    if (!t || !f) throw new HttpsError('not-found', 'This file does not exist.');
    if (t.status !== 'draft') throw new HttpsError('failed-precondition', 'Suppliers may already have this file. Add a corrected one instead.');
    tx.update(ref, { files: t.files.filter((x) => x !== f) });
    auditIn(tx, tenantId, { action: 'tender.file', actorUid: by, targetId: ref.id, details: { name: f.name, removed: true } });
    return f.path;
  });
  await deleteFile(path);
  return { ok: true };
});

/** Publish, or stop. Closing happens by itself, and the rest has functions of its own. */
export const setTenderStatus = onCall(async (req) => {
  const { by, p, tenantId } = await start(req);
  const to = oneOf(p.status, 'status', ['open', 'cancelled']);
  const reason = to === 'cancelled' ? str(p.reason, 'The reason', 5, 500) : null;
  const tenderId = id(p.tenderId, 'tenderId');
  const ref = tenderRef(tenantId, tenderId);
  if (to === 'open') await requireModule(tenantId, 'procurement');
  if (to === 'cancelled') await assertNoConflict(tenantId, tenderId, by);
  const old = await db.runTransaction(async (tx) => {
    const t = (await tx.get(ref)).data() as TenderDoc | undefined;
    const business = (await tx.get(db.doc(`tenants/${tenantId}`))).data()!.name as string;
    if (!t) throw new HttpsError('not-found', 'This tender does not exist.');
    const problem = changeProblem('tender', t.status, to);
    if (problem) throw new HttpsError('failed-precondition', problem);
    if (to === 'open' && t.closesAt < Date.now() + 24 * 3600_000) throw new HttpsError('failed-precondition', 'Suppliers need time. Choose a closing time that is at least a day away.');
    tx.update(ref, { status: to, ...(reason ? { cancelReason: reason } : {}), updatedBy: by, updatedAt: FieldValue.serverTimestamp() });
    if (to === 'open') publish(tx, tenantId, tenderId, business, t);
    auditIn(tx, tenantId, { action: 'tender.status', actorUid: by, targetId: tenderId, details: { from: t.status, to, ...(reason ? { reason } : {}) } });
    return t;
  });
  if (to === 'cancelled') {
    await unpublish(tenderId);
    const forgetOn = addDays(todaySA(), isOpened(old) ? KEEP_BIDS_DAYS : 30);
    for (const b of await bidsOf(tenderId)) {
      if (b.status !== 'intent' && b.status !== 'submitted') continue;
      await db.doc(`bids/${b.bidId}`).update({ status: 'stopped', message: reason, forgetOn });
      await tellBidder(tenantId, b.bidId, by, `This tender was cancelled: ${reason}`, 'Cancelled');
    }
  }
  return { ok: true };
});

/** An answer goes to everybody at the same time, with the question and without a name. */
export const answerQuestion = onCall(async (req) => {
  const { by, p, tenantId } = await start(req);
  const tenderId = id(p.tenderId, 'tenderId');
  const ref = tenderRef(tenantId, tenderId).collection('questions').doc(id(p.questionId, 'questionId'));
  const answer = text(p.answer, 'The answer', 3000);
  await db.runTransaction(async (tx) => {
    const t = (await tx.get(tenderRef(tenantId, tenderId))).data() as TenderDoc | undefined;
    const q = (await tx.get(ref)).data();
    if (!t || !q) throw new HttpsError('not-found', 'This question does not exist.');
    if (t.status !== 'open' || t.closesAt <= Date.now()) throw new HttpsError('failed-precondition', 'The tender is closed. An answer now would not be fair.');
    tx.update(ref, { answer });
    tx.set(publicTender(tenderId).collection('questions').doc(ref.id), { question: q.question, answer, at: Date.now() });
    auditIn(tx, tenantId, { action: 'tender.answer', actorUid: by, targetId: tenderId });
  });
  await tellBidders(tenantId, tenderId, 'A question about this tender was answered. Everybody sees the same answer.', 'Answer');
  return { ok: true };
});

/** The people who may see a tender: administrators, procurement officers and its panel. */
export async function tenderFor(tenantId: string, tenderId: string, uid: string): Promise<{ t: TenderDoc; member: MemberDoc }> {
  const member = await requireMember(tenantId, uid, [...ROLES]);
  const t = (await tenderRef(tenantId, tenderId).get()).data() as TenderDoc | undefined;
  if (!t) throw new HttpsError('not-found', 'This tender does not exist.');
  if (!member.roles.some((r) => (WORKERS as readonly string[]).includes(r)) && !t.panel.includes(uid)) throw new HttpsError('permission-denied', 'You are not on the panel of this tender.');
  return { t, member };
}
/** Knows a bidder, or is one. Then somebody is out for the whole tender: the bids are compared with each other. */
export async function hasConflict(tenantId: string, tenderId: string, uid: string): Promise<boolean> {
  if ((await tenderRef(tenantId, tenderId).collection('reviews').doc(uid).get()).data()?.conflict) return true;
  const own = (await db.doc(`bids/${tenderId}_${uid}`).get()).data() as BidDoc | undefined;
  return !!own && own.status !== 'withdrawn';
}
export async function assertNoConflict(tenantId: string, tenderId: string, uid: string): Promise<void> {
  if (await hasConflict(tenantId, tenderId, uid)) throw new HttpsError('permission-denied', 'You know a bidder, or you are one. Somebody else must do this.');
}

/** The tenders of a business, as far as this person works on them. No names or prices of bidders. */
export const listTenders = onCall(async (req) => {
  const uid = requireAuth(req);
  const tenantId = id((req.data as Params | undefined)?.tenantId, 'tenantId');
  const member = await requireMember(tenantId, uid, [...ROLES]);
  const all = member.roles.some((r) => (WORKERS as readonly string[]).includes(r));
  const found = (await db.collection(`tenants/${tenantId}/tenders`).get()).docs.map((d) => ({ id: d.id, ...(d.data() as TenderDoc) })).filter((t) => all || t.panel.includes(uid));
  return {
    tenders: found.map(({ id: tenderId, number, title, kind, location, closesAt, access, status }) => ({ id: tenderId, number, title, kind, location, closesAt, access, status: status === 'open' && closesAt <= Date.now() ? 'closed' : status }))
      .sort((a, b) => b.number.localeCompare(a.number)),
  };
});

/** Two different people open the bids, after the closing time. Until then not even an administrator sees who sent one. */
export const openBids = onCall(async (req) => {
  const uid = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const [tenantId, tenderId] = [id(p.tenantId, 'tenantId'), id(p.tenderId, 'tenderId')];
  const { t: seen } = await tenderFor(tenantId, tenderId, uid);
  await requireEditor(tenantId, uid, [...ROLES]);
  await assertNoConflict(tenantId, tenderId, uid);
  const active = (await db.collection(`tenants/${tenantId}/members`).where('status', '==', 'active').get()).docs.map((d) => d.data() as MemberDoc);
  const others = active.filter((m) => m.uid !== uid && (seen.panel.includes(m.uid) || m.roles.some((r) => (WORKERS as readonly string[]).includes(r))));
  const done = await db.runTransaction(async (tx) => {
    const t = (await tx.get(tenderRef(tenantId, tenderId))).data() as TenderDoc;
    const problem = changeProblem('tender', t.status, 'evaluation');
    if (problem) throw new HttpsError('failed-precondition', problem);
    if (Date.now() < t.closesAt) throw new HttpsError('failed-precondition', `The bids stay closed until ${saDate(t.closesAt)} at ${saTime(t.closesAt)}.`);
    const alone = others.length === 0;
    if (alone && p.override !== true) throw new HttpsError('failed-precondition', 'Nobody else can open the bids with you. Confirm that you open them alone.', { needsOverride: true });
    if (!alone && t.openedBy.length === 0) {
      tx.update(tenderRef(tenantId, tenderId), { openedBy: [uid] });
      return false;
    }
    if (!alone && t.openedBy.includes(uid)) throw new HttpsError('failed-precondition', 'You opened your half. A second person must open the bids too.');
    const openedBy = [...t.openedBy, uid];
    tx.update(tenderRef(tenantId, tenderId), { openedBy, status: 'evaluation', openedAt: FieldValue.serverTimestamp() });
    auditIn(tx, tenantId, { action: 'tender.open', actorUid: uid, targetId: tenderId, details: { openedBy, ...(alone ? { soleAdminOverride: true } : {}) } });
    return true;
  });
  if (!done) {
    await tellTender(tenantId, tenderId, uid, 'The first person opened the bids. A second person must do it too.', 'Open');
    return { opened: false };
  }
  await unpublish(tenderId);
  const bids = (await bidsOf(tenderId)).filter((b) => b.status === 'submitted');
  await tellTender(tenantId, tenderId, uid, `The bids are open: ${bids.length}. The panel can score them.`, 'Score');
  for (const b of bids) await tellBidder(tenantId, b.bidId, uid, 'The bids were opened, and yours is one of them. You get a message when there is an answer.', 'Opened');
  return { opened: true };
});

/** A document of the tender: for everybody while it is open to all, else for who was invited, takes part or works on it. */
export const openTenderFile = onCall({ memory: '512MiB' }, async (req) => {
  const p = (req.data ?? {}) as Params;
  const tenderId = id(p.tenderId, 'tenderId');
  const uid = req.auth ? requireAuth(req) : undefined;
  const pub = (await publicTender(tenderId).get()).data();
  let tenantId = pub?.tenantId as string | undefined;
  const mail = req.auth?.token.email_verified === true ? String(req.auth.token.email ?? '').toLowerCase() : '';
  let may = pub?.access === 'open' || (!!pub && !!mail && (await db.doc(`tenderInvites/${inviteId(tenderId, mail)}`).get()).exists);
  if (!may && uid) {
    const own = (await db.doc(`bids/${tenderId}_${uid}`).get()).data();
    if (own) [may, tenantId] = [true, own.tenantId as string];
    else if (p.tenantId) {
      tenantId = id(p.tenantId, 'tenantId');
      await tenderFor(tenantId, tenderId, uid);
      may = true;
    }
  }
  const f = may ? ((await tenderRef(tenantId!, tenderId).get()).data() as TenderDoc | undefined)?.files[Number(p.index)] : undefined;
  if (!f) throw new HttpsError('not-found', 'This document does not exist, or you may not see it.');
  return { name: f.name, type: f.type, data: await readFile(f.path) };
});
