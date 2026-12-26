// The side of the supplier. The same account as for a job. A bid can change until the closing time; the clock of the server decides.
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { tellBidder, tellTender } from '../chat/notices';
import { addDays, saDate } from '../hours/time';
import { audit } from '../lib/audit';
import { db } from '../lib/db';
import { checkUpload, deleteFile, readFile } from '../lib/files';
import { requireAuth, type MemberDoc } from '../lib/guards';
import { todaySA } from '../lib/time';
import { id, optPhone, optStr, str } from '../lib/validate';
import { moneyFrom } from '../payroll/money';
import type { StatusOf } from '../status/statuses';
import { mayOpenPaper } from './evaluate';
import { BID_PAPERS, validBidPath, type BidPaper } from './rules';
import { tidyQuotes } from './quotes';
import { publicTender, tenderRef, unpublish, type TenderDoc } from './tenders';

type Params = Record<string, unknown>;
export interface Company {
  name: string;
  regNo: string | null;
  vatNo: string | null;
  contact: string;
  phone: string | null;
  address: string | null;
}
/** Read by the bidder, and by nobody else. After the opening the business gets it through tenderReview. */
export interface BidDoc {
  uid: string;
  email: string;
  tenantId: string;
  business: string;
  tenderId: string;
  tenderTitle: string;
  number: string;
  closesAt: number;
  company: Company;
  priceCents: number | null;
  note: string | null;
  /** The bidder has a login at the business. The panel must know. */
  worksHere: boolean;
  papers: Partial<Record<BidPaper, { path: string; name: string; type: string }>>;
  status: StatusOf<'bid'>;
  message: string | null;
  asked: number;
  forgetOn: string | null;
}
const bidRef = (bidId: string) => db.doc(`bids/${bidId}`);
const MAX_QUESTIONS = 20;

/** The tender, when this person may take part and it is still open. */
async function openTender(tenderId: string, auth: { uid: string; mail: string; verified: boolean }): Promise<{ pub: FirebaseFirestore.DocumentData; worksHere: boolean }> {
  const pub = (await publicTender(tenderId).get()).data();
  const invited = pub?.access !== 'invited' || (auth.verified && (await db.doc(`tenderInvites/${tenderId}_${auth.mail}`).get()).exists);
  if (!pub || !invited) throw new HttpsError('not-found', 'This tender is closed, or it is only for suppliers who were invited.');
  if (pub.closesAt <= Date.now()) throw new HttpsError('failed-precondition', 'The closing time is over.');
  const m = (await db.doc(`tenants/${pub.tenantId}/members/${auth.uid}`).get()).data() as MemberDoc | undefined;
  const worksHere = m?.status === 'active';
  const t = (await tenderRef(pub.tenantId, tenderId).get()).data() as TenderDoc;
  if (worksHere && (m!.roles.some((r) => r !== 'employee') || t.panel.includes(auth.uid))) throw new HttpsError('permission-denied', 'You work on tenders or money for this business, so you cannot bid.');
  return { pub, worksHere };
}

/**
 * Saves a bid. Without submit it is only the plan to bid, which brings messages about changes and answers. With submit it takes
 * part. The business does not hear who it is.
 */
export const saveBid = onCall(async (req) => {
  const uid = requireAuth(req);
  const mail = String(req.auth?.token.email ?? '').toLowerCase();
  if (!mail) throw new HttpsError('failed-precondition', 'Your account has no email address.');
  const p = (req.data ?? {}) as Params;
  const tenderId = id(p.tenderId, 'tenderId');
  const { pub, worksHere } = await openTender(tenderId, { uid, mail, verified: req.auth?.token.email_verified === true });
  const submit = p.submit === true;
  const company: Company = {
    name: str(p.name, 'The name of the business', 2, 150), regNo: optStr(p.regNo, 'Registration number', 20), vatNo: optStr(p.vatNo, 'VAT number', 20), contact: str(p.contact, 'Contact person', 2, 80),
    phone: optPhone(p.phone), address: optStr(p.address, 'Address', 300),
  };
  if (company.regNo && !/^\d{4}\/\d{6}\/\d{2}$/.test(company.regNo)) throw new HttpsError('invalid-argument', 'A registration number looks like 2019/123456/07.');
  if (company.vatNo && !/^4\d{9}$/.test(company.vatNo)) throw new HttpsError('invalid-argument', 'A VAT number is 4 followed by 9 digits.');
  const typed = String(p.price ?? '').trim();
  const priceCents = typed ? moneyFrom(typed) : null;
  if (typed && !priceCents) throw new HttpsError('invalid-argument', 'The price looks like 12500 or 12500.50, and is at most R100 million.');
  if (submit && !priceCents) throw new HttpsError('invalid-argument', 'Give the total price in rand, with VAT.');
  if (submit && p.declare !== true) throw new HttpsError('invalid-argument', 'Confirm that the bid is honest and made without other bidders.');
  const fresh: BidDoc['papers'] = {};
  for (const [kind, f] of Object.entries((p.newPapers ?? {}) as Record<string, Params>)) {
    if (!(kind in BID_PAPERS)) throw new HttpsError('invalid-argument', 'Unknown kind of paper.');
    const path = str(f.path, 'path', 1, 500);
    if (!validBidPath(path, tenderId, uid, kind)) throw new HttpsError('invalid-argument', 'The file is not in the right folder.');
    fresh[kind as BidPaper] = { path, name: optStr(f.name, 'File name', 200) ?? BID_PAPERS[kind as BidPaper], type: await checkUpload(path) };
  }
  const bidId = `${tenderId}_${uid}`;
  const old = await db.runTransaction(async (tx) => {
    const b = (await tx.get(bidRef(bidId))).data() as BidDoc | undefined;
    const now = (await tx.get(publicTender(tenderId))).data();
    if (!now || now.closesAt <= Date.now()) throw new HttpsError('failed-precondition', 'The closing time is over.');
    if (b?.status === 'submitted' && !submit) throw new HttpsError('failed-precondition', 'Your bid was sent. Send it again to change it, or take it back.');
    const papers = { ...(b?.papers ?? {}), ...fresh };
    const missing = (now.papers as BidPaper[]).filter((k) => !papers[k]);
    if (submit && missing.length) throw new HttpsError('failed-precondition', `Add first: ${missing.map((k) => BID_PAPERS[k]).join(', ')}.`);
    const doc: BidDoc = {
      uid, email: mail, tenantId: now.tenantId, business: now.business, tenderId, tenderTitle: now.title, number: now.number, closesAt: now.closesAt, company, priceCents, note: optStr(p.note, 'Note', 2000),
      worksHere, papers, status: submit ? 'submitted' : 'intent', message: null, asked: b?.asked ?? 0, forgetOn: submit ? null : addDays(saDate(now.closesAt), 30),
    };
    tx.set(bidRef(bidId), { ...doc, updatedAt: FieldValue.serverTimestamp(), ...(submit ? { submittedAt: FieldValue.serverTimestamp() } : {}) });
    tx.set(db.doc(`people/${uid}`), { company }, { merge: true });
    return b;
  });
  for (const kind of Object.keys(fresh) as BidPaper[]) if (old?.papers[kind]) await deleteFile(old.papers[kind]!.path);
  if (submit) await tellBidder(pub.tenantId, bidId, uid, old?.status === 'submitted' ? 'Your changed bid was received.' : 'Your bid was received. It stays closed until the closing time. You can still change it until then.', 'Received');
  return { bidId };
});

/** Takes a bid back before the closing time. The files are deleted at once. */
export const withdrawBid = onCall(async (req) => {
  const uid = requireAuth(req);
  const bidId = `${id((req.data as Params | undefined)?.tenderId, 'tenderId')}_${uid}`;
  const old = await db.runTransaction(async (tx) => {
    const b = (await tx.get(bidRef(bidId))).data() as BidDoc | undefined;
    if (!b || (b.status !== 'intent' && b.status !== 'submitted')) throw new HttpsError('not-found', 'There is no bid to take back.');
    const now = (await tx.get(publicTender(b.tenderId))).data();
    if (!now || now.closesAt <= Date.now()) throw new HttpsError('failed-precondition', 'The closing time is over. Ask the business in the chat, after the bids are opened.');
    tx.update(bidRef(bidId), { status: 'withdrawn', priceCents: null, note: null, papers: {}, forgetOn: addDays(todaySA(), 30) });
    return b;
  });
  for (const f of Object.values(old.papers)) await deleteFile(f!.path);
  return { ok: true };
});

/** A question before the closing time. The business does not see who asks. */
export const askQuestion = onCall(async (req) => {
  const uid = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const tenderId = id(p.tenderId, 'tenderId');
  const question = str(p.question, 'The question', 10, 1000);
  const tenantId = await db.runTransaction(async (tx) => {
    const b = (await tx.get(bidRef(`${tenderId}_${uid}`))).data() as BidDoc | undefined;
    const now = (await tx.get(publicTender(tenderId))).data();
    if (!b || (b.status !== 'intent' && b.status !== 'submitted')) throw new HttpsError('failed-precondition', 'Choose first "I plan to bid". Then you also get the answers.');
    if (!now || now.closesAt <= Date.now()) throw new HttpsError('failed-precondition', 'The closing time is over.');
    if (b.asked >= MAX_QUESTIONS) throw new HttpsError('resource-exhausted', `You can ask ${MAX_QUESTIONS} questions for each tender.`);
    tx.update(bidRef(`${tenderId}_${uid}`), { asked: b.asked + 1 });
    tx.create(tenderRef(b.tenantId, tenderId).collection('questions').doc(), { question, answer: null, at: Date.now() });
    return b.tenantId;
  });
  await tellTender(tenantId, tenderId, 'system', 'A supplier asked a question. The answer goes to everybody.', 'Question');
  return { ok: true };
});

/** A file of a bid: for the bidder, and after the opening for the people who compare the bids. Then it is logged. */
export const openBidPaper = onCall({ memory: '512MiB' }, async (req) => {
  const uid = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const bidId = id(p.bidId, 'bidId');
  const b = (await bidRef(bidId).get()).data() as BidDoc | undefined;
  if (!b) throw new HttpsError('not-found', 'This bid does not exist.');
  const kind = String(p.kind) as BidPaper;
  if (b.uid !== uid) {
    await mayOpenPaper(b, kind, uid);
    await audit(b.tenantId, { action: 'tender.view', actorUid: uid, targetId: bidId, details: { kind } });
  }
  const f = b.papers[kind];
  if (!f) throw new HttpsError('not-found', 'Nothing was uploaded.');
  return { name: f.name, type: f.type, data: await readFile(f.path) };
});

/** Closes tenders after their time, and deletes bids whose time is over. */
export async function tidyTenders(now: number): Promise<{ closed: number; forgotten: number }> {
  const over = (await db.collection('publicTenders').where('closesAt', '<=', now).limit(200).get()).docs;
  for (const d of over) {
    const { tenantId } = d.data() as { tenantId: string };
    await db.runTransaction(async (tx) => {
      const t = (await tx.get(tenderRef(tenantId, d.id))).data() as TenderDoc | undefined;
      if (t?.status === 'open') tx.update(tenderRef(tenantId, d.id), { status: 'closed' });
    });
    await unpublish(d.id);
    await tellTender(tenantId, d.id, 'system', 'The closing time is over. Two people can open the bids.', 'Closed');
  }
  const old = (await db.collection('bids').where('forgetOn', '<=', saDate(now)).limit(200).get()).docs;
  for (const d of old) {
    for (const f of Object.values((d.data() as BidDoc).papers)) await deleteFile(f!.path);
    await db.batch().delete(d.ref).commit();
  }
  return { closed: over.length, forgotten: old.length };
}
/** Every 15 minutes, so that a closed tender leaves the list soon. A late bid is refused at once, by saveBid. */
export const tidyTendersOften = onSchedule({ schedule: 'every 15 minutes', timeZone: 'Africa/Johannesburg', region: 'europe-west1', timeoutSeconds: 540 }, async () => {
  await tidyTenders(Date.now());
  await tidyQuotes(saDate(Date.now()));
});
