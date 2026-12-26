// The monthly declarations to SARS: what must be declared, that it was sent, and that it was paid.
import { FieldValue, type Transaction } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { auditIn } from '../lib/audit';
import { db } from '../lib/db';
import { requireAuth, requireEditor } from '../lib/guards';
import { todaySA } from '../lib/time';
import { id, ok, optDate, optStr } from '../lib/validate';
import { changeProblem, type StatusOf } from '../status/statuses';
import { dueDate, etiFrom, etiStartsAgain, figuresOf, isMonth, monthPlus, type Emp201Figures, type Emp201Run } from './emp201';
import type { Period } from './line';
import { moneyFrom } from './money';
import { taxDateOf } from './year';

export interface Emp201Doc extends Emp201Figures {
  month: string;
  dueDate: string;
  status: StatusOf<'emp201'>;
  runs: Emp201Run[];
  /** Goes up with every change, so that what is marked as sent is what was looked at. */
  version: number;
  /** Paid to SARS so far. */
  paidCents: number;
  /** The payment reference number (PRN) on the EMP201. */
  reference: string | null;
  paidOn: string | null;
}
const refOf = (tenantId: string, month: string) => db.doc(`tenants/${tenantId}/emp201/${month}`);
const empty = (month: string): Emp201Doc => ({ month, dueDate: dueDate(month), status: 'open', runs: [], version: 0, paidCents: 0, reference: null, paidOn: null, ...figuresOf([]) });

/** The month in which the pay counts, the same as for the tax year: so twelve declarations add up to the year. */
export const monthOf = (run: Period): string => taxDateOf(run).slice(0, 7);

/** For the approval of a pay run. Reads now; the answer writes, after all other reads of the transaction. */
export async function addToMonth(tx: Transaction, tenantId: string, run: Period, add: Emp201Run): Promise<() => void> {
  const month = monthOf(run);
  const ref = refOf(tenantId, month);
  const old = ((await tx.get(ref)).data() as Emp201Doc | undefined) ?? empty(month);
  const runs = [...old.runs, add];
  // Already sent: the declaration is no longer complete.
  const status = old.status === 'declared' || old.status === 'paid' ? 'changed' : old.status;
  return () => void tx.set(ref, { ...old, runs, ...figuresOf(runs, old.eti), status, version: old.version + 1, updatedAt: FieldValue.serverTimestamp() });
}

async function start(req: Parameters<Parameters<typeof onCall>[0]>[0]) {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const tenantId = id(p.tenantId, 'tenantId');
  await requireEditor(tenantId, by, ['admin', 'payroll']);
  const month = String(p.month ?? '');
  if (!isMonth(month)) throw new HttpsError('invalid-argument', 'The month looks like 2026-12.');
  return { by, p, tenantId, month };
}
const money = (v: unknown, label: string): number | null => {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const cents = moneyFrom(v);
  if (cents === null) throw new HttpsError('invalid-argument', `${label}: type an amount like 1500 or 1500.50.`);
  return cents;
};

/** "I sent this EMP201 on eFiling." Also for a month without pay: SARS wants a declaration of zero. */
export const declareEmp201 = onCall(async (req) => {
  const { by, p, tenantId, month } = await start(req);
  const calculated = money(p.etiCalculated, 'Incentive of this month') ?? 0;
  const used = money(p.etiUsed, 'Incentive used');
  const typedBefore = money(p.etiBroughtForward, 'Incentive brought forward');
  const reference = optStr(p.reference, 'Payment reference', 40);
  const thisMonth = todaySA().slice(0, 7);
  if (month > thisMonth) throw new HttpsError('failed-precondition', 'This month has not started yet.');
  return db.runTransaction(async (tx) => {
    const ref = refOf(tenantId, month);
    const stored = (await tx.get(ref)).data() as Emp201Doc | undefined;
    const before = (await tx.get(refOf(tenantId, monthPlus(month, -1)))).data() as Emp201Doc | undefined;
    const next = (await tx.get(refOf(tenantId, monthPlus(month, 1)))).data() as Emp201Doc | undefined;
    const waiting: string[] = [];
    for (const s of ['draft', 'submitted']) {
      const found = await tx.get(db.collection(`tenants/${tenantId}/payRuns`).where('status', '==', s));
      waiting.push(...found.docs.map((d) => d.data() as Period & { number: string }).filter((r) => monthOf(r) === month).map((r) => r.number));
    }
    if (!stored && month === thisMonth) throw new HttpsError('failed-precondition', 'This month is not over and has no approved pay run yet.');
    if (waiting.length) throw new HttpsError('failed-precondition', `First approve or cancel the pay runs of this month: ${waiting.sort().join(', ')}.`);
    const d = stored ?? empty(month);
    if ((p.version ?? 0) !== d.version) throw new HttpsError('aborted', 'The figures changed meanwhile. Look at them again.');

    const again = etiStartsAgain(month);
    if (!again && before && (before.status === 'open' || before.status === 'changed')) {
      throw new HttpsError('failed-precondition', `First finish the declaration of ${before.month}. The incentive that was not used there counts here.`);
    }
    // Typed only when eFundaHR does not know the month before.
    const broughtForward = again ? 0 : before ? before.eti.carryForwardCents : typedBefore ?? d.eti.broughtForwardCents;
    const f = figuresOf(d.runs, ok(etiFrom(d.payeCents, broughtForward, calculated, used)));
    const status = f.payableCents <= d.paidCents ? 'paid' : 'declared';
    const problem = d.status === status ? null : changeProblem('emp201', d.status, status);
    if (problem) throw new HttpsError('failed-precondition', problem);
    tx.set(ref, { ...d, ...f, status, reference, version: d.version + 1, declaredBy: by, declaredAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    // A correction can change what the next month started with.
    if (next && (next.status === 'declared' || next.status === 'paid') && !etiStartsAgain(next.month) && next.eti.broughtForwardCents !== f.eti.carryForwardCents) {
      tx.update(refOf(tenantId, next.month), { status: 'changed', version: next.version + 1 });
    }
    auditIn(tx, tenantId, { action: 'emp201.declare', actorUid: by, targetId: month, details: { month, payableCents: f.payableCents, ...(d.status === 'open' ? {} : { again: true }) } });
    return { status, payableCents: f.payableCents };
  });
});

/** "SARS was paid." No money moves here. */
export const payEmp201 = onCall(async (req) => {
  const { by, p, tenantId, month } = await start(req);
  const paidOn = optDate(p.paidOn, 'Paid on');
  if (!paidOn) throw new HttpsError('invalid-argument', 'Say on which day it was paid.');
  if (paidOn > todaySA()) throw new HttpsError('invalid-argument', 'This day is in the future. Fill it in after paying.');
  await db.runTransaction(async (tx) => {
    const ref = refOf(tenantId, month);
    const d = (await tx.get(ref)).data() as Emp201Doc | undefined;
    if (!d) throw new HttpsError('not-found', 'There is no declaration for this month.');
    const problem = changeProblem('emp201', d.status, 'paid');
    if (problem || d.status !== 'declared') throw new HttpsError('failed-precondition', problem ?? 'First send the declaration.');
    if (p.version !== d.version) throw new HttpsError('aborted', 'The figures changed meanwhile. Look at them again.');
    tx.update(ref, { status: 'paid', paidOn, paidCents: d.payableCents, version: d.version + 1, updatedAt: FieldValue.serverTimestamp() });
    auditIn(tx, tenantId, { action: 'emp201.pay', actorUid: by, targetId: month, details: { month, paidOn, amountCents: d.payableCents - d.paidCents } });
  });
  return { ok: true };
});
