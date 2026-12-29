// The side of the applicant. Anybody may apply. One account, which belongs to the person and not to a business.
import { createHash } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { tellApplication } from '../chat/notices';
import { addDays } from '../hours/time';
import { accountFor } from '../lib/accounts';
import { audit, auditIn } from '../lib/audit';
import { tidyPartners } from '../partners/partners';
import { notInDemo } from '../lib/demoMode';
import { db } from '../lib/db';
import { checkUpload, deleteFile, readFile } from '../lib/files';
import { requireAuth, requireOpenTenant, type MemberDoc } from '../lib/guards';
import { ROLES } from '../lib/roles';
import { todaySA } from '../lib/time';
import { email, id, oneOf, optPhone, optStr, str } from '../lib/validate';
import { createEmployeeIn } from '../people/createEmployee';
import { changeProblem, type StatusOf } from '../status/statuses';
import { countHired, jobForPanel, jobRef, publicRef, type JobDoc } from './jobs';
import { JOB_PAPERS, KEEP_DAYS, validApplicationPath, type JobPaper } from './rules';

type Params = Record<string, unknown>;
/** Read by the applicant. So never a score or a reason in here: those are in the reviews and decisions of the job. */
export interface ApplicationDoc {
  uid: string;
  tenantId: string;
  business: string;
  jobId: string;
  jobTitle: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  city: string | null;
  why: string;
  mayWork: boolean;
  papers: Partial<Record<JobPaper, { path: string; name: string; type: string }>>;
  status: StatusOf<'application'>;
  interview: { at: number; minutes: number; how: string; where: string; answer: 'asked' | 'accepted' | 'other'; note: string | null } | null;
  offer: { startDate: string; pay: string; contract: string; answerBy: string; note: string | null } | null;
  message: string | null;
  /** The day everything is deleted. Set with the last answer. */
  forgetOn: string | null;
}
export const appRef = (applicationId: string) => db.doc(`applications/${applicationId}`);
const PER_DAY = 20;

/** An account for somebody who wants to apply. The answer is always the same, so nobody can find out who has an account. */
export const makeAccount = onCall(async (req) => {
  notInDemo();
  const mail = email((req.data as Params | undefined)?.email);
  const from = createHash('sha256').update(`${req.rawRequest?.ip ?? ''}|${todaySA()}`).digest('hex');
  const limit = db.doc(`limits/${from}`);
  const ok = await db.runTransaction(async (tx) => {
    const n = Number((await tx.get(limit)).data()?.count ?? 0);
    if (n < PER_DAY) tx.set(limit, { count: n + 1, day: todaySA() });
    return n < PER_DAY;
  });
  if (!ok) throw new HttpsError('resource-exhausted', 'Too many new accounts from this place today. Try again tomorrow, or use another network.');
  await accountFor(mail, mail.split('@')[0]);
  return { ok: true };
});

/** Saves an application. With submit it goes to the business, and then it cannot change any more. */
export const saveApplication = onCall(async (req) => {
  const uid = requireAuth(req);
  const mail = req.auth?.token.email;
  const p = (req.data ?? {}) as Params;
  const jobId = id(p.jobId, 'jobId');
  const pub = (await publicRef(jobId).get()).data();
  if (!pub || pub.closes < todaySA()) throw new HttpsError('failed-precondition', 'This job is closed.');
  if (!mail) throw new HttpsError('failed-precondition', 'Your account has no email address.');
  const submit = p.submit === true;
  const fields = {
    firstName: str(p.firstName, 'First name', 1, 60), lastName: str(p.lastName, 'Surname', 1, 60), phone: optPhone(p.phone), city: optStr(p.city, 'Town', 80),
    why: String(p.why ?? '').trim().slice(0, 3000), mayWork: p.mayWork === true || p.mayWork === 'yes',
  };
  if (submit && fields.why.length < 20) throw new HttpsError('invalid-argument', 'Write in a few sentences why you fit this job.');
  if (submit && p.consent !== true) throw new HttpsError('invalid-argument', 'Agree that the business may use your details for this application.');
  const fresh: ApplicationDoc['papers'] = {};
  for (const [kind, f] of Object.entries((p.newPapers ?? {}) as Record<string, Params>)) {
    if (!(kind in JOB_PAPERS)) throw new HttpsError('invalid-argument', 'Unknown kind of paper.');
    const path = str(f.path, 'path', 1, 500);
    if (!validApplicationPath(path, jobId, uid, kind)) throw new HttpsError('invalid-argument', 'The file is not in the right folder.');
    fresh[kind as JobPaper] = { path, name: optStr(f.name, 'File name', 200) ?? JOB_PAPERS[kind as JobPaper], type: await checkUpload(path) };
  }
  const applicationId = `${jobId}_${uid}`;
  const ref = appRef(applicationId);
  const old = await db.runTransaction(async (tx) => {
    const a = (await tx.get(ref)).data() as ApplicationDoc | undefined;
    const still = (await tx.get(publicRef(jobId))).data();
    if (!still) throw new HttpsError('failed-precondition', 'This job is closed.');
    if (a && a.status !== 'draft') throw new HttpsError('failed-precondition', a.status === 'withdrawn' ? 'You stopped this application. You cannot apply for the same job again.' : 'You already applied. Use the chat to tell the business what changed.');
    const papers = { ...(a?.papers ?? {}), ...fresh };
    const missing = (still.papers as JobPaper[]).filter((k) => !papers[k]);
    if (submit && missing.length) throw new HttpsError('failed-precondition', `Add first: ${missing.map((k) => JOB_PAPERS[k]).join(', ')}.`);
    const doc: ApplicationDoc = {
      uid, tenantId: still.tenantId, business: still.business, jobId, jobTitle: still.title, email: mail, ...fields, papers,
      status: submit ? 'submitted' : 'draft', interview: null, offer: null, message: null,
      // A draft that is never sent is not kept either.
      forgetOn: submit ? null : addDays(still.closes, 30),
    };
    tx.set(ref, { ...doc, updatedAt: FieldValue.serverTimestamp(), ...(submit ? { submittedAt: FieldValue.serverTimestamp() } : {}) });
    tx.set(db.doc(`people/${uid}`), { firstName: fields.firstName, lastName: fields.lastName, phone: fields.phone, city: fields.city }, { merge: true });
    return a;
  });
  for (const kind of Object.keys(fresh) as JobPaper[]) if (old?.papers[kind]) await deleteFile(old.papers[kind]!.path);
  if (submit) await tellApplication(pub.tenantId, applicationId, uid, `${fields.firstName} ${fields.lastName} applied for ${pub.title}.`, 'New');
  return { applicationId };
});

async function mine(req: Parameters<Parameters<typeof onCall>[0]>[0]): Promise<{ uid: string; p: Params; applicationId: string; a: ApplicationDoc }> {
  const uid = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const applicationId = id(p.applicationId, 'applicationId');
  const a = (await appRef(applicationId).get()).data() as ApplicationDoc | undefined;
  if (!a || a.uid !== uid) throw new HttpsError('not-found', 'This application does not exist.');
  return { uid, p, applicationId, a };
}
const change = (a: ApplicationDoc | undefined, to: StatusOf<'application'>) => {
  const problem = changeProblem('application', a?.status ?? '', to);
  if (problem) throw new HttpsError('failed-precondition', problem);
};

/** The applicant stops. Files and answers are deleted at once; only that there was an application stays. */
export const withdrawApplication = onCall(async (req) => {
  const { uid, applicationId } = await mine(req);
  const old = await db.runTransaction(async (tx) => {
    const a = (await tx.get(appRef(applicationId))).data() as ApplicationDoc;
    change(a, 'withdrawn');
    tx.update(appRef(applicationId), { status: 'withdrawn', why: '', phone: null, city: null, papers: {}, interview: null, offer: null, message: null, forgetOn: addDays(todaySA(), 30) });
    return a;
  });
  for (const f of Object.values(old.papers)) await deleteFile(f!.path);
  if (old.status !== 'draft') await tellApplication(old.tenantId, applicationId, uid, `${old.firstName} ${old.lastName} stopped the application.`, 'Withdrawn');
  return { ok: true };
});

/** A file of an application: for the applicant, and for the panel, where it is logged. */
export const openApplicationPaper = onCall({ memory: '512MiB' }, async (req) => {
  const uid = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const applicationId = id(p.applicationId, 'applicationId');
  const a = (await appRef(applicationId).get()).data() as ApplicationDoc | undefined;
  if (!a) throw new HttpsError('not-found', 'This application does not exist.');
  if (a.uid !== uid) {
    await jobForPanel(a.tenantId, a.jobId, uid);
    if (a.status === 'draft') throw new HttpsError('not-found', 'This application does not exist.');
    const review = (await jobRef(a.tenantId, a.jobId).collection('reviews').doc(`${a.uid}_${uid}`).get()).data();
    if (review?.conflict) throw new HttpsError('permission-denied', 'You know this applicant, so you do not see the application.');
    await audit(a.tenantId, { action: 'application.view', actorUid: uid, targetId: applicationId, details: { kind: String(p.kind) } });
  }
  const f = a.papers[String(p.kind) as JobPaper];
  if (!f) throw new HttpsError('not-found', 'Nothing was uploaded.');
  return { name: f.name, type: f.type, data: await readFile(f.path) };
});

export const answerInterview = onCall(async (req) => {
  const { uid, p, applicationId } = await mine(req);
  const answer = oneOf(p.answer, 'answer', ['accepted', 'other']);
  const note = optStr(p.note, 'Note', 300);
  if (answer === 'other' && !note) throw new HttpsError('invalid-argument', 'Say when you can.');
  const a = await db.runTransaction(async (tx) => {
    const now = (await tx.get(appRef(applicationId))).data() as ApplicationDoc;
    if (now.status !== 'interview' || !now.interview) throw new HttpsError('failed-precondition', 'There is no interview to answer.');
    tx.update(appRef(applicationId), { 'interview.answer': answer, 'interview.note': note });
    return now;
  });
  await tellApplication(a.tenantId, applicationId, uid, answer === 'accepted' ? `${a.firstName} comes to the interview.` : `${a.firstName} asks for another time: ${note}`, answer === 'accepted' ? 'Confirmed' : 'Another time');
  return { ok: true };
});

/**
 * Yes or no to the offer. A yes makes the employee record, connected to the account of the person, who then fills in the
 * ID number, papers and bank details. So nobody types anything twice on the way from the advert to the pay run.
 */
export const answerOffer = onCall(async (req) => {
  const { uid, p, applicationId, a: seen } = await mine(req);
  const accept = oneOf(p.answer, 'answer', ['accepted', 'refused']) === 'accepted';
  const { tenantId, jobId } = seen;
  await requireOpenTenant(tenantId);
  await db.runTransaction(async (tx) => {
    const a = (await tx.get(appRef(applicationId))).data() as ApplicationDoc;
    const job = (await tx.get(jobRef(tenantId, jobId))).data() as JobDoc;
    const memberRef = db.doc(`tenants/${tenantId}/members/${uid}`);
    const m = (await tx.get(memberRef)).data() as MemberDoc | undefined;
    change(a, accept ? 'hired' : 'withdrawn');
    if (!a.offer || a.offer.answerBy < todaySA()) throw new HttpsError('failed-precondition', 'The time to answer this offer is over. Ask the business in the chat.');
    if (!accept) {
      tx.update(appRef(applicationId), { status: 'withdrawn', forgetOn: addDays(todaySA(), KEEP_DAYS) });
      auditIn(tx, tenantId, { action: 'application.offer.answer', actorUid: uid, targetId: applicationId, details: { accepted: false } });
      return;
    }
    if (job.status !== 'open' && job.status !== 'closed') throw new HttpsError('failed-precondition', 'This job is not available any more. Ask the business in the chat.');
    // Somebody who already works here only changes jobs: an administrator updates the record.
    if (!m?.employeeId) {
      const fields = {
        firstName: a.firstName, lastName: a.lastName, workerType: job.workerType, email: a.email, phone: a.phone, occupation: job.title, department: job.department, startDate: a.offer.startDate,
      };
      const { ref } = await createEmployeeIn(tx, tenantId, fields, { app: 'manual', externalRef: null }, uid);
      const name = `${a.firstName} ${a.lastName}`;
      // Access that an administrator took away does not come back by itself.
      if (!m || m.status === 'active') {
        tx.update(ref, { loginUid: uid, status: 'onboarding', statusAt: FieldValue.serverTimestamp(), statusBy: uid, jobId });
        if (m) tx.update(memberRef, { employeeId: ref.id, roles: ROLES.filter((r) => r === 'employee' || m.roles.includes(r)) });
        else tx.create(memberRef, { uid, email: a.email, displayName: name, roles: ['employee'], status: 'active', employeeId: ref.id, addedBy: uid, addedAt: FieldValue.serverTimestamp() });
      }
    }
    countHired(tx, tenantId, jobId, job);
    tx.update(appRef(applicationId), { status: 'hired', forgetOn: addDays(todaySA(), KEEP_DAYS) });
    auditIn(tx, tenantId, { action: 'application.offer.answer', actorUid: uid, targetId: applicationId, details: { accepted: true } });
  });
  await tellApplication(tenantId, applicationId, uid, accept ? `${seen.firstName} accepted the offer. The employee record is ready: give the contract, and add the pay.` : `${seen.firstName} does not take the offer.`, accept ? 'Accepted' : 'Refused');
  return { ok: true };
});

/** Deletes applications whose time is over, with files, scores and reasons, and closes adverts after their last day. */
export async function tidyJobs(today: string): Promise<{ forgotten: number; closed: number }> {
  const old = (await db.collection('applications').where('forgetOn', '<=', today).limit(200).get()).docs;
  for (const d of old) {
    const a = d.data() as ApplicationDoc;
    for (const f of Object.values(a.papers)) await deleteFile(f!.path);
    const batch = db.batch();
    const job = jobRef(a.tenantId, a.jobId);
    (await job.collection('reviews').where('applicant', '==', a.uid).get()).docs.forEach((r) => batch.delete(r.ref));
    batch.delete(job.collection('decisions').doc(a.uid));
    batch.delete(d.ref);
    await batch.commit();
  }
  const over = (await db.collection('publicJobs').where('closes', '<=', addDays(today, -1)).limit(200).get()).docs;
  for (const d of over) {
    const batch = db.batch();
    batch.update(jobRef(d.data().tenantId, d.id), { status: 'closed' });
    batch.delete(d.ref);
    await batch.commit();
  }
  return { forgotten: old.length, closed: over.length };
}
/** Schedules do not exist in Johannesburg. Only the start comes from Belgium; the data stays where it is. */
export const tidyJobsNightly = onSchedule({ schedule: 'every day 01:30', timeZone: 'Africa/Johannesburg', region: 'europe-west1', timeoutSeconds: 540 }, async () => {
  await tidyJobs(todaySA());
  await tidyPartners();
});
