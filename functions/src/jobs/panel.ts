// The side of the business. Everybody on the panel scores alone first, and only then sees what the others think. Somebody who
// knows the applicant says so and does not take part. An administrator decides, with a reason that stays inside the business.
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { tellApplication } from '../chat/notices';
import { addDays, momentOf } from '../hours/time';
import { auditIn } from '../lib/audit';
import { db } from '../lib/db';
import { requireAuth, requireEditor, requireOpenTenant } from '../lib/guards';
import { todaySA } from '../lib/time';
import { id, ok, oneOf, optDate, optStr, str } from '../lib/validate';
import { changeProblem } from '../status/statuses';
import { appRef, type ApplicationDoc } from './apply';
import { jobForPanel, jobRef, type JobDoc } from './jobs';
import { average, CONTRACTS, KEEP_DAYS, scoresFrom, type Review } from './rules';

type Params = Record<string, unknown>;
type ReviewDoc = Review & { applicant: string };
const reviewsOf = (tenantId: string, jobId: string) => jobRef(tenantId, jobId).collection('reviews');

/** The applications of one job, as far as this person may see them. */
export const jobReview = onCall(async (req) => {
  const uid = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const tenantId = id(p.tenantId, 'tenantId');
  const jobId = id(p.jobId, 'jobId');
  const { job } = await jobForPanel(tenantId, jobId, uid);
  const all = (await db.collection('applications').where('jobId', '==', jobId).get()).docs.map((d) => ({ applicationId: d.id, ...(d.data() as ApplicationDoc) })).filter((a) => a.tenantId === tenantId && a.status !== 'draft');
  const reviews = (await reviewsOf(tenantId, jobId).get()).docs.map((d) => d.data() as ReviewDoc);
  const decisions = new Map((await jobRef(tenantId, jobId).collection('decisions').get()).docs.map((d) => [d.id, d.data()]));
  const names = new Map((await db.collection(`tenants/${tenantId}/members`).get()).docs.map((d) => [d.id, d.data().displayName as string]));
  const onPanel = job.panel.includes(uid);
  const applications = all.map((a) => {
    const about = reviews.filter((r) => r.applicant === a.uid);
    const own = about.find((r) => r.uid === uid);
    const base = { applicationId: a.applicationId, name: `${a.firstName} ${a.lastName}`, status: a.status };
    if (own?.conflict || a.uid === uid) return { ...base, conflict: true };
    // Who still has to score does not see the scores of the others, so that nobody follows the first one.
    const open = !onPanel || !!own;
    return {
      ...base, conflict: false, email: a.email, phone: a.phone, city: a.city, why: a.why, mayWork: a.mayWork, interview: a.interview, offer: a.offer,
      papers: Object.entries(a.papers).map(([kind, f]) => ({ kind, name: f!.name })), scored: about.filter((r) => !r.conflict).length,
      own: own ? { scores: own.scores, note: own.note } : null, average: open ? average(about) : null,
      reviews: open ? about.map(({ name, conflict, scores, note }) => ({ name, conflict, scores, note })) : [], reason: open ? decisions.get(a.uid)?.reason ?? null : null,
    };
  });
  return {
    job: { ...job, panelNames: job.panel.map((u) => names.get(u) ?? 'Somebody without access') }, onPanel,
    applications: applications.sort((x, y) => (('average' in y && y.average) || 0) - (('average' in x && x.average) || 0) || x.name.localeCompare(y.name)),
  };
});

async function application(tenantId: string, v: unknown): Promise<{ applicationId: string; a: ApplicationDoc }> {
  const applicationId = id(v, 'applicationId');
  const a = (await appRef(applicationId).get()).data() as ApplicationDoc | undefined;
  if (!a || a.tenantId !== tenantId || a.status === 'draft') throw new HttpsError('not-found', 'This application does not exist.');
  return { applicationId, a };
}

export const saveReview = onCall(async (req) => {
  const uid = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const tenantId = id(p.tenantId, 'tenantId');
  const { applicationId, a } = await application(tenantId, p.applicationId);
  const { job, member } = await jobForPanel(tenantId, a.jobId, uid);
  await requireOpenTenant(tenantId);
  if (!job.panel.includes(uid)) throw new HttpsError('permission-denied', 'Only the panel scores. Add yourself to the panel first.');
  if (a.uid === uid) throw new HttpsError('permission-denied', 'This is your own application.');
  if (['hired', 'unsuccessful', 'withdrawn'].includes(a.status)) throw new HttpsError('failed-precondition', 'This application is finished.');
  const conflict = p.conflict === true || p.conflict === 'yes';
  const note = optStr(p.note, 'Note', 1000);
  const doc: ReviewDoc = { uid, name: member.displayName, applicant: a.uid, conflict, scores: conflict ? [] : ok(scoresFrom(p.scores, job.criteria.length)), note: conflict ? null : note };
  const ref = reviewsOf(tenantId, a.jobId).doc(`${a.uid}_${uid}`);
  await db.runTransaction(async (tx) => {
    const old = (await tx.get(ref)).data() as ReviewDoc | undefined;
    if (old?.conflict) throw new HttpsError('failed-precondition', 'You said that you know this applicant.');
    tx.set(ref, { ...doc, at: FieldValue.serverTimestamp() });
    auditIn(tx, tenantId, { action: 'application.score', actorUid: uid, targetId: applicationId, details: { conflict, again: !!old } });
  });
  return { ok: true };
});

/** The start of every decision: an administrator who does not know the applicant. */
async function decider(uid: string, p: Params): Promise<string> {
  const tenantId = id(p.tenantId, 'tenantId');
  await requireEditor(tenantId, uid, ['admin']);
  return tenantId;
}
async function assertNoConflict(tenantId: string, a: ApplicationDoc, uid: string): Promise<void> {
  if (a.uid === uid) throw new HttpsError('permission-denied', 'This is your own application.');
  const r = (await reviewsOf(tenantId, a.jobId).doc(`${a.uid}_${uid}`).get()).data() as ReviewDoc | undefined;
  if (r?.conflict) throw new HttpsError('permission-denied', 'You know this applicant. Another administrator must decide.');
}

/** On the shortlist, or not successful. Several at once is fine. */
export const decideApplications = onCall(async (req) => {
  const uid = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const tenantId = await decider(uid, p);
  const to = oneOf(p.status, 'status', ['shortlisted', 'unsuccessful']);
  const ids = [...new Set(Array.isArray(p.applicationIds) ? p.applicationIds : [])];
  if (!ids.length || ids.length > 50) throw new HttpsError('invalid-argument', 'Choose 1 to 50 applications.');
  // Kept inside the business. The applicant can ask why, so there must be an answer.
  const reason = to === 'unsuccessful' ? str(p.reason, 'The reason', 5, 500) : optStr(p.reason, 'The reason', 500);
  const message = optStr(p.message, 'The message', 1000);
  const apps: { applicationId: string; a: ApplicationDoc }[] = [];
  for (const x of ids) {
    const found = await application(tenantId, x);
    await assertNoConflict(tenantId, found.a, uid);
    apps.push(found);
  }
  await db.runTransaction(async (tx) => {
    const now: ApplicationDoc[] = [];
    for (const { applicationId } of apps) now.push((await tx.get(appRef(applicationId))).data() as ApplicationDoc);
    now.forEach((a, i) => {
      const problem = changeProblem('application', a.status, to);
      if (problem) throw new HttpsError('failed-precondition', `${a.firstName} ${a.lastName}: ${problem}`);
      tx.update(appRef(apps[i].applicationId), { status: to, message, ...(to === 'unsuccessful' ? { offer: null, forgetOn: addDays(todaySA(), KEEP_DAYS) } : {}) });
      tx.set(jobRef(tenantId, a.jobId).collection('decisions').doc(a.uid), { to, reason, by: uid, at: FieldValue.serverTimestamp() });
      auditIn(tx, tenantId, { action: 'application.decide', actorUid: uid, targetId: apps[i].applicationId, details: { to } });
    });
  });
  for (const { applicationId, a } of apps) {
    await tellApplication(tenantId, applicationId, uid, `${to === 'shortlisted' ? `You are on the shortlist for ${a.jobTitle}.` : `Thank you for applying for ${a.jobTitle}. This time you were not successful.`}${message ? ` ${message}` : ''}`, to === 'shortlisted' ? 'Shortlist' : 'Not successful');
  }
  return { ok: true };
});

export const planInterview = onCall(async (req) => {
  const uid = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const tenantId = await decider(uid, p);
  const { applicationId, a } = await application(tenantId, p.applicationId);
  await assertNoConflict(tenantId, a, uid);
  const date = optDate(p.date, 'The day');
  const time = String(p.time ?? '').trim().padStart(5, '0');
  if (!date || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new HttpsError('invalid-argument', 'Give the day, and the time like 10:30.');
  const at = momentOf(date, time);
  if (at < Date.now()) throw new HttpsError('invalid-argument', 'That time is over.');
  const minutes = Number(p.minutes ?? 45);
  if (!Number.isInteger(minutes) || minutes < 10 || minutes > 480) throw new HttpsError('invalid-argument', 'Give the length in minutes, like 45.');
  const how = oneOf(p.how, 'How', ['online', 'inPerson', 'phone']);
  const where = how === 'phone' ? optStr(p.where, 'Where', 500) ?? a.phone ?? '' : str(p.where, how === 'online' ? 'The link' : 'The address', 5, 500);
  if (how === 'online' && !/^https:\/\/[^\s]+$/.test(where)) throw new HttpsError('invalid-argument', 'The link of the video meeting starts with https://');
  await db.runTransaction(async (tx) => {
    const now = (await tx.get(appRef(applicationId))).data() as ApplicationDoc;
    const problem = changeProblem('application', now.status, 'interview');
    if (problem) throw new HttpsError('failed-precondition', problem);
    tx.update(appRef(applicationId), { status: 'interview', interview: { at, minutes, how, where, answer: 'asked', note: optStr(p.note, 'Note', 500) } });
    auditIn(tx, tenantId, { action: 'application.interview', actorUid: uid, targetId: applicationId, details: { date, time, how } });
  });
  await tellApplication(tenantId, applicationId, uid, `You are invited for an interview for ${a.jobTitle} on ${date} at ${time}. Open the card to see where, and to answer.`, 'Interview');
  return { ok: true };
});

export const makeOffer = onCall(async (req) => {
  const uid = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const tenantId = await decider(uid, p);
  const { applicationId, a } = await application(tenantId, p.applicationId);
  await assertNoConflict(tenantId, a, uid);
  const [startDate, answerBy] = [optDate(p.startDate, 'The first day of work'), optDate(p.answerBy, 'The last day to answer')];
  if (!startDate || !answerBy || answerBy < todaySA()) throw new HttpsError('invalid-argument', 'Give the first day of work, and until when the person can answer.');
  const offer = { startDate, answerBy, pay: str(p.pay, 'The pay', 3, 200), contract: oneOf(p.contract, 'The contract', Object.keys(CONTRACTS)), note: optStr(p.note, 'Note', 1000) };
  // Nobody appoints somebody alone, for example a cousin.
  const scored = (await reviewsOf(tenantId, a.jobId).where('applicant', '==', a.uid).get()).docs.map((d) => d.data() as ReviewDoc).filter((r) => !r.conflict && r.uid !== uid);
  let alone = false;
  if (!scored.length) {
    const others = (await db.collection(`tenants/${tenantId}/members`).where('status', '==', 'active').get()).docs.filter((d) => d.id !== uid && (d.data().roles as string[]).some((r) => r !== 'employee' && r !== 'viewer'));
    if (others.length) throw new HttpsError('failed-precondition', 'Somebody else on the panel must score this applicant first.');
    if (p.override !== true && p.override !== 'yes') throw new HttpsError('failed-precondition', 'Nobody else can check this. Confirm that you checked it yourself.', { needsOverride: true });
    alone = true;
  }
  await db.runTransaction(async (tx) => {
    const now = (await tx.get(appRef(applicationId))).data() as ApplicationDoc;
    const job = (await tx.get(jobRef(tenantId, a.jobId))).data() as JobDoc;
    const problem = changeProblem('application', now.status, 'offered');
    if (problem) throw new HttpsError('failed-precondition', problem);
    if (job.status !== 'open' && job.status !== 'closed') throw new HttpsError('failed-precondition', 'This job is finished.');
    tx.update(appRef(applicationId), { status: 'offered', offer });
    auditIn(tx, tenantId, { action: 'application.offer', actorUid: uid, targetId: applicationId, details: { startDate, ...(alone ? { soleAdminOverride: true } : {}) } });
  });
  await tellApplication(tenantId, applicationId, uid, `Good news: you have an offer for ${a.jobTitle}. Open the card to read it, and answer until ${answerBy}.`, 'Offer');
  return { ok: true };
});
