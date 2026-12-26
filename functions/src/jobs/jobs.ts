// Adverts. The advert itself is in tenants/{t}/jobs; while it is open, publicJobs has the part that everybody may read.
import { FieldValue, type Transaction } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { auditIn } from '../lib/audit';
import { db } from '../lib/db';
import { requireAuth, requireEditor, requireMember, type MemberDoc } from '../lib/guards';
import { requireModule } from '../lib/modules';
import { todaySA } from '../lib/time';
import { id, ok, oneOf, optDate, optStr, str } from '../lib/validate';
import { WORKER_TYPES, type WorkerType } from '../rules/employee';
import { changeProblem, type StatusOf } from '../status/statuses';
import { CONTRACTS, criteriaFrom, JOB_PAPERS, type JobPaper } from './rules';

type Params = Record<string, unknown>;
export interface JobDoc {
  number: string;
  title: string;
  department: string | null;
  location: string;
  contract: keyof typeof CONTRACTS;
  workerType: WorkerType;
  description: string;
  requirements: string;
  pay: string | null;
  closes: string;
  positions: number;
  hired: number;
  papers: JobPaper[];
  criteria: string[];
  /** uids of the people who score. */
  panel: string[];
  status: StatusOf<'job'>;
}
export const jobRef = (tenantId: string, jobId: string) => db.doc(`tenants/${tenantId}/jobs/${jobId}`);
export const publicRef = (jobId: string) => db.doc(`publicJobs/${jobId}`);

/** Long text with its line breaks. */
function text(v: unknown, field: string, max: number): string {
  const s = String(v ?? '').replace(/\r/g, '').trim();
  if (s.length < 10 || s.length > max) throw new HttpsError('invalid-argument', `${field} must be 10-${max} characters.`);
  return s;
}

const publicPart = (tenantId: string, business: string, j: JobDoc) => ({
  tenantId, business, title: j.title, department: j.department, location: j.location, contract: j.contract, description: j.description, requirements: j.requirements,
  pay: j.pay, closes: j.closes, positions: j.positions, papers: j.papers, number: j.number,
});

export const saveJob = onCall(async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const tenantId = id(p.tenantId, 'tenantId');
  await requireEditor(tenantId, by, ['admin']);
  if (!p.jobId) await requireModule(tenantId, 'hr');
  const list = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map(String))] : []);
  const closes = optDate(p.closes, 'The closing date');
  if (!closes || closes < todaySA()) throw new HttpsError('invalid-argument', 'Give a closing date, today or later.');
  const positions = Number(p.positions ?? 1);
  if (!Number.isInteger(positions) || positions < 1 || positions > 100) throw new HttpsError('invalid-argument', 'Give the number of people you need, like 1.');
  const papers = list(p.papers);
  if (papers.some((k) => !(k in JOB_PAPERS))) throw new HttpsError('invalid-argument', 'Unknown kind of paper.');
  const panel = list(p.panel).map((u) => id(u, 'panel'));
  if (panel.length < 1 || panel.length > 10) throw new HttpsError('invalid-argument', 'Choose 1 to 10 people for the panel. Two or more is better.');
  const fields = {
    title: str(p.title, 'The title', 3, 100), department: optStr(p.department, 'Department', 80), location: str(p.location, 'The place', 2, 100),
    contract: oneOf(p.contract, 'The contract', Object.keys(CONTRACTS) as (keyof typeof CONTRACTS)[]), workerType: oneOf(p.workerType, 'Worker type', WORKER_TYPES),
    description: text(p.description, 'The description', 5000), requirements: text(p.requirements, 'The requirements', 5000), pay: optStr(p.pay, 'Pay', 100),
    closes, positions, papers: papers as JobPaper[], criteria: ok(criteriaFrom(p.criteria)), panel,
  };
  for (const u of panel) {
    const m = (await db.doc(`tenants/${tenantId}/members/${u}`).get()).data() as MemberDoc | undefined;
    if (m?.status !== 'active') throw new HttpsError('invalid-argument', 'Somebody on the panel has no access to this business.');
  }
  const ref = p.jobId ? jobRef(tenantId, id(p.jobId, 'jobId')) : db.collection(`tenants/${tenantId}/jobs`).doc();
  const counters = db.doc(`tenants/${tenantId}/system/counters`);
  await db.runTransaction(async (tx) => {
    const old = (await tx.get(ref)).data() as JobDoc | undefined;
    const tenant = (await tx.get(db.doc(`tenants/${tenantId}`))).data()!;
    if (p.jobId && !old) throw new HttpsError('not-found', 'This job does not exist.');
    if (old && old.status !== 'draft') {
      if (old.status !== 'open' && old.status !== 'closed') throw new HttpsError('failed-precondition', 'This job is finished.');
      // Everybody is judged by the same points, and knew what to send.
      if (JSON.stringify([old.criteria, old.papers]) !== JSON.stringify([fields.criteria, fields.papers])) {
        throw new HttpsError('failed-precondition', 'The points and the papers cannot change after the job was published. Cancel it and make a new one.');
      }
    }
    if (old) {
      tx.update(ref, { ...fields, updatedBy: by, updatedAt: FieldValue.serverTimestamp() });
      if (old.status === 'open') tx.set(publicRef(ref.id), publicPart(tenantId, tenant.name, { ...old, ...fields }));
    } else {
      const next = Number((await tx.get(counters)).data()?.jobs ?? 0) + 1;
      tx.set(counters, { jobs: next }, { merge: true });
      tx.create(ref, { ...fields, number: `J${String(next).padStart(4, '0')}`, status: 'draft', hired: 0, createdBy: by, createdAt: FieldValue.serverTimestamp() });
    }
    auditIn(tx, tenantId, { action: 'job.save', actorUid: by, targetId: ref.id, details: { title: fields.title, new: !old } });
  });
  return { jobId: ref.id };
});

export const setJobStatus = onCall(async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const tenantId = id(p.tenantId, 'tenantId');
  await requireEditor(tenantId, by, ['admin']);
  const to = oneOf(p.status, 'status', ['open', 'closed', 'filled', 'cancelled']);
  const ref = jobRef(tenantId, id(p.jobId, 'jobId'));
  await db.runTransaction(async (tx) => {
    const j = (await tx.get(ref)).data() as JobDoc | undefined;
    const tenant = (await tx.get(db.doc(`tenants/${tenantId}`))).data()!;
    if (!j) throw new HttpsError('not-found', 'This job does not exist.');
    const problem = changeProblem('job', j.status, to);
    if (problem) throw new HttpsError('failed-precondition', problem);
    if (to === 'open' && j.closes < todaySA()) throw new HttpsError('failed-precondition', 'The closing date is over. Change it first.');
    tx.update(ref, { status: to, updatedBy: by, updatedAt: FieldValue.serverTimestamp() });
    if (to === 'open') tx.set(publicRef(ref.id), publicPart(tenantId, tenant.name, j));
    else tx.delete(publicRef(ref.id));
    auditIn(tx, tenantId, { action: 'job.status', actorUid: by, targetId: ref.id, details: { from: j.status, to } });
  });
  return { ok: true };
});

/** The job, for somebody who may see the applications: an administrator or a member of the panel. */
export async function jobForPanel(tenantId: string, jobId: string, uid: string): Promise<{ job: JobDoc; member: MemberDoc }> {
  const member = await requireMember(tenantId, uid, ['admin', 'payroll', 'approver', 'employee', 'viewer']);
  const job = (await jobRef(tenantId, jobId).get()).data() as JobDoc | undefined;
  if (!job) throw new HttpsError('not-found', 'This job does not exist.');
  if (!member.roles.includes('admin') && !job.panel.includes(uid)) throw new HttpsError('permission-denied', 'You are not on the panel of this job.');
  return { job, member };
}

/** Counts somebody who accepted. The last one closes the job. */
export function countHired(tx: Transaction, tenantId: string, jobId: string, job: JobDoc): void {
  const hired = job.hired + 1;
  const full = hired >= job.positions;
  tx.update(jobRef(tenantId, jobId), { hired, ...(full ? { status: 'filled' } : {}) });
  if (full) tx.delete(publicRef(jobId));
}
