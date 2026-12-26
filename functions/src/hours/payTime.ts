// The approved time of people who are paid per hour, for a pay run.
import type { Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import type { PayDetails } from '../payroll/payDetails';
import type { HourKind } from '../payroll/wages';
import type { TimeSettings } from '../rules/employee';
import { times, type TimeDoc } from './hours';
import { asHours, splitTime } from './time';

export interface ApprovedTime {
  hours: Partial<Record<HourKind, number>>;
  /** "id:minutes" of everything that is paid with it. */
  entries: string[];
  /** Times until the end of the period that nobody decided about yet. */
  open: number;
}

/**
 * Everything approved and not paid yet, up to the end of the period. So time that was approved too late for one run is
 * paid in the next, and nothing is forgotten. Reads only.
 */
export async function approvedTime(tx: Transaction, tenantId: string, periodEnd: string, people: Map<string, { time?: TimeSettings }>, pay: Map<string, unknown>): Promise<Map<string, ApprovedTime>> {
  const out = new Map<string, ApprovedTime>();
  const clocks = [...people].filter(([, e]) => e.time?.clock).map(([k]) => k);
  if (!clocks.length) return out;
  const unpaid = (await tx.get(times(tenantId).where('unpaid', '==', true))).docs.map((d) => ({ id: d.id, ...(d.data() as TimeDoc) })).filter((t) => t.date <= periodEnd && clocks.includes(t.employeeId));
  const weeks = [...new Set(unpaid.filter((t) => t.status === 'approved').map((t) => t.week))];
  // The rest of those weeks too: overtime depends on the whole week, also on what was paid before.
  const whole: (TimeDoc & { id: string })[] = [];
  for (const w of weeks) whole.push(...(await tx.get(times(tenantId).where('week', '==', w))).docs.map((d) => ({ id: d.id, ...(d.data() as TimeDoc) })).filter((t) => t.status === 'approved' && t.date <= periodEnd));
  for (const k of clocks) {
    const mine = unpaid.filter((t) => t.employeeId === k);
    const d = pay.get(k) as PayDetails | undefined;
    const minutes: Partial<Record<HourKind, number>> = {};
    const paid = d?.payType === 'hourly' ? mine.filter((t) => t.status === 'approved') : [];
    const split = splitTime(whole.filter((t) => t.employeeId === k), d?.hoursPerWeek ?? 45, people.get(k)!.time!.sundays);
    for (const t of paid) for (const [kind, m] of Object.entries(split.get(t.id) ?? {}) as [HourKind, number][]) minutes[kind] = (minutes[kind] ?? 0) + m;
    out.set(k, {
      hours: Object.fromEntries(Object.entries(minutes).map(([kind, m]) => [kind, asHours(m)])),
      entries: paid.map((t) => `${t.id}:${t.minutes}`).sort(), open: mine.filter((t) => t.status !== 'approved').length,
    });
  }
  return out;
}

/** Part of the approval of a pay run: checks that the time is still the same, and returns the writes that mark it as paid. */
export async function payTime(tx: Transaction, tenantId: string, runId: string, entries: string[]): Promise<() => void> {
  const refs: FirebaseFirestore.DocumentReference[] = [];
  for (const x of entries) {
    const [entryId, minutes] = x.split(':');
    const ref = times(tenantId).doc(entryId);
    const t = (await tx.get(ref)).data() as TimeDoc | undefined;
    if (!t || t.status !== 'approved' || t.runId || String(t.minutes) !== minutes) {
      throw new HttpsError('aborted', `The hours of ${t?.name ?? 'somebody'} changed. Send the run back, so that it can be refreshed.`);
    }
    refs.push(ref);
  }
  return () => refs.forEach((ref) => tx.update(ref, { runId, unpaid: false }));
}
