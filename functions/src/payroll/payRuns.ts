// Pay details and pay runs. Payroll prepares, someone else approves, and after approval nothing changes any more.
// No money moves here: an approved run is the list of what must be paid.
import { FieldValue, type Transaction } from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { tellPayRun } from '../chat/notices';
import { approvedTime, payTime, type ApprovedTime } from '../hours/payTime';
import { auditIn } from '../lib/audit';
import { db } from '../lib/db';
import { demoLimit } from '../lib/demoMode';
import { requireAuth, requireEditor, type MemberDoc } from '../lib/guards';
import { requireModule } from '../lib/modules';
import { assertSecondPerson } from '../lib/ownWork';
import type { Role } from '../lib/roles';
import { id, ok, oneOf, optDate, optStr } from '../lib/validate';
import { changeProblem, type StatusOf } from '../status/statuses';
import { PERIODS_PER_YEAR, type PayFrequency } from './calculate';
import { addToMonth } from './declarations';
import { belongs, lineFigures, overlaps, periodProblem, totalsOf, type LineFigures, type Period, type Person, type Totals } from './line';
import { NO_INPUT, payDetailsFrom, periodInputFrom, type PayDetails, type PeriodInput } from './payDetails';
import { payslipFrom, payslipId, type Employer } from './payslip';
import { taxTableFor } from './taxTables';
import { addSums, NOTHING, sumsOf, taxDateOf, withTotal, yearId, type YearDoc } from './year';

type Params = Record<string, unknown>;

/** The start of every function here: who, which business, and whether the role is allowed. */
async function start(req: CallableRequest<unknown>, roles: Role[]): Promise<{ by: string; p: Params; tenantId: string; member: MemberDoc }> {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Params;
  const tenantId = id(p.tenantId, 'tenantId');
  return { by, p, tenantId, member: await requireEditor(tenantId, by, roles) };
}

/** Salary or hourly rate, tax method and fixed deductions. Administrators only: payroll uses them, but cannot set them. */
export const savePayDetails = onCall(async (req) => {
  const { by, p, tenantId } = await start(req, ['admin']);
  const employeeId = id(p.employeeId, 'employeeId');
  const details = ok(payDetailsFrom(p));
  const ref = db.doc(`tenants/${tenantId}/payDetails/${employeeId}`);
  await db.runTransaction(async (tx) => {
    const e = await tx.get(db.doc(`tenants/${tenantId}/employees/${employeeId}`));
    const before = (await tx.get(ref)).data();
    if (!e.exists) throw new HttpsError('not-found', 'Employee not found.');
    const changed = Object.entries(details).filter(([k, v]) => (before?.[k] ?? null) !== v).map(([k]) => k);
    if (changed.length === 0) return;
    tx.set(ref, { ...details, updatedAt: FieldValue.serverTimestamp(), updatedBy: by });
    // Names of the fields only: administrators see the log, and it can never be cleared.
    auditIn(tx, tenantId, { action: 'pay.details', actorUid: by, targetId: employeeId, details: { changed: before ? changed : ['new'] } });
  });
  return { ok: true };
});

export interface RunDoc extends Period {
  number: string;
  status: StatusOf<'payRun'>;
  /** Everybody who worked on the figures. None of them may approve. */
  preparedBy: string[];
  /** Goes up with every change, so that an approval belongs to what was looked at. */
  version: number;
  sdlLiable: boolean;
  totals: Totals;
}
export interface LineDoc extends LineFigures {
  name: string;
  employeeNumber: string;
  occupation: string | null;
  included: boolean;
  input: PeriodInput;
  payType: PayDetails['payType'];
  /** Approved time that is paid with this line. Empty when hours were typed instead of clocked. */
  timeEntries: string[];
  /** The tax that was deducted before, as it was when the figures were made. Approval checks that it is still so. */
  yearBefore: { units: number; payeCents: number };
}

export const runs = (tenantId: string) => db.collection(`tenants/${tenantId}/payRuns`);

const before = (y: YearDoc | undefined) => ({ units: y?.total.units ?? 0, payeCents: y?.total.payeCents ?? 0 });
/** periodProblem checked that there is a table for this date. */
const taxYearOf = (run: Period): string => taxTableFor(taxDateOf(run))!.version;

function lineDoc(e: Person, pay: PayDetails, priv: FirebaseFirestore.DocumentData | undefined, old: Pick<LineDoc, 'input' | 'included'> | undefined, run: Period, sdlLiable: boolean, year: YearDoc | undefined, time: ApprovedTime | undefined): LineDoc {
  const input = old?.input ?? NO_INPUT;
  // Clocked and approved hours, unless somebody typed hours for this person. Never both.
  const typed = Object.keys(input.hours).length > 0;
  const f = lineFigures(e, pay, priv, time && !typed ? { ...input, hours: time.hours } : input, run, sdlLiable, year);
  if (time?.open) f.warnings.unshift(`${time.open === 1 ? '1 clocked time is' : `${time.open} clocked times are`} not approved yet${pay.payType === 'hourly' ? ', and not in this run' : ''}.`);
  if (time?.entries.length && typed) f.warnings.unshift('The hours were typed. The approved clocked time stays open, so check that it is not paid twice.');
  return {
    name: `${e.firstName} ${e.lastName}`, employeeNumber: e.employeeNumber, occupation: e.occupation ?? null,
    included: old?.included ?? true, input, payType: pay.payType,
    yearBefore: before(year),
    timeEntries: typed ? [] : time?.entries ?? [],
    ...f,
  };
}

/** Works out everybody again from the current records, and keeps what was filled in for this period. Reads only. */
async function buildLines(tx: Transaction, tenantId: string, run: Period, runId: string | null) {
  const all = async (path: string) => new Map((await tx.get(db.collection(`tenants/${tenantId}/${path}`))).docs.map((d) => [d.id, d.data()]));
  const tenant = (await tx.get(db.doc(`tenants/${tenantId}`))).data();
  if (typeof tenant?.sdlLiable !== 'boolean') throw new HttpsError('failed-precondition', 'First say under Company whether this business pays the skills levy (SDL).');
  const people = await all('employees');
  const pay = await all('payDetails');
  const priv = await all('employeePrivate');
  const years = new Map((await tx.get(db.collection(`tenants/${tenantId}/yearTotals`).where('taxYear', '==', taxYearOf(run)))).docs.map((d) => [d.data().employeeId as string, d.data() as YearDoc]));
  const old = runId ? await all(`payRuns/${runId}/lines`) : new Map<string, FirebaseFirestore.DocumentData>();
  const time = await approvedTime(tx, tenantId, run.periodEnd, people, pay);
  const lines = new Map<string, LineDoc>();
  const missing: { employeeId: string; name: string; reason: string }[] = [];
  for (const [employeeId, data] of people) {
    const e = data as Person;
    const details = pay.get(employeeId) as PayDetails | undefined;
    const answer = belongs(e, details, run);
    if (answer === 'yes') lines.set(employeeId, lineDoc(e, details!, priv.get(employeeId), old.get(employeeId) as LineDoc | undefined, run, tenant.sdlLiable, years.get(employeeId), time.get(employeeId)));
    else if (answer !== 'no') missing.push({ employeeId, name: `${e.firstName} ${e.lastName}`, reason: answer.missing });
  }
  return { lines, missing, old, sdlLiable: tenant.sdlLiable as boolean };
}
type Built = Awaited<ReturnType<typeof buildLines>>;

const figures = (b: Built) => ({ missing: b.missing, sdlLiable: b.sdlLiable, totals: totalsOf([...b.lines.values()]) });

function writeLines(tx: Transaction, tenantId: string, runId: string, b: Built): void {
  const lines = runs(tenantId).doc(runId).collection('lines');
  for (const [employeeId, line] of b.lines) tx.set(lines.doc(employeeId), line);
  for (const employeeId of b.old.keys()) if (!b.lines.has(employeeId)) tx.delete(lines.doc(employeeId));
}

/** A new draft for one pay period, with everybody who is paid this often. */
export const createPayRun = onCall(async (req) => {
  const { by, p, tenantId } = await start(req, ['admin', 'payroll']);
  await requireModule(tenantId, 'hr');
  await demoLimit(by, 'payRuns');
  const day = (k: string, label: string) => optDate(p[k], label) ?? (() => { throw new HttpsError('invalid-argument', `${label} is required.`); })();
  const period: Period = {
    frequency: oneOf(p.frequency, 'How often', Object.keys(PERIODS_PER_YEAR) as PayFrequency[]),
    periodStart: day('periodStart', 'First day'), periodEnd: day('periodEnd', 'Last day'), payDate: day('payDate', 'Pay date'),
  };
  const problem = periodProblem(period);
  if (problem) throw new HttpsError('invalid-argument', problem);
  const ref = runs(tenantId).doc();
  const counters = db.doc(`tenants/${tenantId}/system/counters`);
  return db.runTransaction(async (tx) => {
    const same = await tx.get(runs(tenantId).where('frequency', '==', period.frequency));
    const other = same.docs.map((d) => d.data() as RunDoc).find((r) => r.status !== 'cancelled' && overlaps(r, period));
    if (other) throw new HttpsError('already-exists', `${other.number} already covers ${other.periodStart} to ${other.periodEnd}.`);
    const next = Number((await tx.get(counters)).data()?.payRuns ?? 0) + 1;
    const built = await buildLines(tx, tenantId, period, null);
    if (built.lines.size === 0) throw new HttpsError('failed-precondition', 'Nobody can be paid in this period. Active employees need pay details with the same pay frequency.');
    const number = `PR${String(next).padStart(4, '0')}`;
    tx.set(counters, { payRuns: next }, { merge: true });
    tx.create(ref, {
      ...period, number, status: 'draft', preparedBy: [by], version: 1, ...figures(built),
      createdBy: by, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    });
    writeLines(tx, tenantId, ref.id, built);
    auditIn(tx, tenantId, { action: 'payrun.create', actorUid: by, targetId: ref.id, details: { number, people: built.lines.size } });
    return { runId: ref.id, number };
  });
});

/** Reads a run inside a transaction. With `draft`, it must still be open for changes. */
async function runIn(tx: Transaction, tenantId: string, runId: string, draft = true) {
  const ref = runs(tenantId).doc(runId);
  const run = (await tx.get(ref)).data() as RunDoc | undefined;
  if (!run) throw new HttpsError('not-found', 'Pay run not found.');
  if (draft && run.status !== 'draft') throw new HttpsError('failed-precondition', 'Only a draft can be changed.');
  return { ref, run };
}
const touched = (run: RunDoc, by: string) => ({
  preparedBy: [...new Set([...run.preparedBy, by])], version: run.version + 1, updatedAt: FieldValue.serverTimestamp(),
});

/** Hours, extra pay and deductions of one person in this period, or leave the person out. */
export const savePayRunLine = onCall(async (req) => {
  const { by, p, tenantId } = await start(req, ['admin', 'payroll']);
  const runId = id(p.runId, 'runId');
  const employeeId = id(p.employeeId, 'employeeId');
  const included = p.included !== false;
  // Leaving someone out keeps what was filled in.
  const input = p.included === undefined ? ok(periodInputFrom(p)) : null;
  await db.runTransaction(async (tx) => {
    const { ref, run } = await runIn(tx, tenantId, runId);
    const lines = (await tx.get(ref.collection('lines'))).docs;
    const old = lines.find((d) => d.id === employeeId)?.data() as LineDoc | undefined;
    const doc = async (path: string) => (await tx.get(db.doc(`tenants/${tenantId}/${path}/${employeeId}`))).data();
    const [e, pay, priv] = [await doc('employees'), await doc('payDetails'), await doc('employeePrivate')];
    const year = (await tx.get(db.doc(`tenants/${tenantId}/yearTotals/${yearId(taxYearOf(run), employeeId)}`))).data() as YearDoc | undefined;
    if (!old || !e || !pay) throw new HttpsError('not-found', 'This person is not in the pay run.');
    if (belongs(e as Person, pay as PayDetails, run) !== 'yes') throw new HttpsError('failed-precondition', 'The record of this person changed. Choose Refresh first.');
    const time = (await approvedTime(tx, tenantId, run.periodEnd, new Map([[employeeId, e]]), new Map([[employeeId, pay]]))).get(employeeId);
    const line = lineDoc(e as Person, pay as PayDetails, priv, { input: input ?? old.input, included: input ? old.included : included }, run, run.sdlLiable, year, time);
    tx.set(ref.collection('lines').doc(employeeId), line);
    tx.update(ref, { ...touched(run, by), totals: totalsOf(lines.map((d) => (d.id === employeeId ? line : (d.data() as LineDoc)))) });
    auditIn(tx, tenantId, { action: 'payrun.line', actorUid: by, targetId: employeeId, details: { number: run.number, included: line.included } });
  });
  return { ok: true };
});

/** Reads the people and their pay details again, for example after a new employee or a raise. */
export const refreshPayRun = onCall(async (req) => {
  const { by, p, tenantId } = await start(req, ['admin', 'payroll']);
  const runId = id(p.runId, 'runId');
  await db.runTransaction(async (tx) => {
    const { ref, run } = await runIn(tx, tenantId, runId);
    const built = await buildLines(tx, tenantId, run, runId);
    writeLines(tx, tenantId, runId, built);
    tx.update(ref, { ...touched(run, by), ...figures(built) });
  });
  return { ok: true };
});

/**
 * Sends a draft to the approver. Everything is worked out once more: when a salary or a tax number changed meanwhile,
 * the draft gets the new figures and stays a draft, so that somebody looks at them first.
 */
export const submitPayRun = onCall(async (req) => {
  const { by, p, tenantId } = await start(req, ['admin', 'payroll']);
  const runId = id(p.runId, 'runId');
  const r = await db.runTransaction(async (tx) => {
    const { ref, run } = await runIn(tx, tenantId, runId);
    const built = await buildLines(tx, tenantId, run, runId);
    const f = figures(built);
    const text = (l: LineFigures | undefined) => JSON.stringify(l && [l.result?.netCents, l.result?.payeCents, l.result?.costToCompanyCents, l.problem]);
    const same = built.old.size === built.lines.size && [...built.lines].every(([k, l]) => text(l) === text(built.old.get(k) as LineDoc | undefined));
    if (same && f.totals.problems > 0) throw new HttpsError('failed-precondition', 'Solve the problems first, or leave those people out of this run.');
    if (same && f.totals.people === 0) throw new HttpsError('failed-precondition', 'Nobody is included in this run.');
    writeLines(tx, tenantId, runId, built);
    tx.update(ref, { ...touched(run, by), ...f, ...(same ? { status: 'submitted', submittedBy: by, submittedAt: FieldValue.serverTimestamp(), note: null } : {}) });
    if (same) auditIn(tx, tenantId, { action: 'payrun.submit', actorUid: by, targetId: runId, details: { number: run.number, people: f.totals.people, netCents: f.totals.netCents } });
    return { status: same ? 'submitted' : 'draft', changed: !same };
  });
  if (!r.changed) await tellPayRun(tenantId, runId, by, 'This pay run is ready. Somebody who did not work on it must look at it, and approve it or send it back.', 'Waiting');
  return r;
});

/** Part of the approval: adds the run to everybody's totals of the tax year and makes the payslips. */
async function writePayslips(tx: Transaction, tenantId: string, runId: string, run: RunDoc, employer: Employer): Promise<void> {
  if (!employer.address) throw new HttpsError('failed-precondition', 'First fill in the address under Company. A payslip must show it.');
  const taxYear = taxYearOf(run);
  const lines = (await tx.get(runs(tenantId).doc(runId).collection('lines'))).docs.map((d) => ({ employeeId: d.id, line: d.data() as LineDoc }));
  const years = new Map((await tx.get(db.collection(`tenants/${tenantId}/yearTotals`).where('taxYear', '==', taxYear))).docs.map((d) => [d.data().employeeId as string, d.data() as YearDoc]));
  for (const { employeeId, line } of lines) {
    const r = line.result;
    if (!line.included || !r) continue;
    const y = years.get(employeeId);
    const now = before(y);
    if (r.settlement && (now.units !== line.yearBefore.units || now.payeCents !== line.yearBefore.payeCents)) {
      throw new HttpsError('aborted', `The totals of the year changed for ${line.name}. Send the run back, so that it can be refreshed.`);
    }
    const year = withTotal({
      taxYear, employeeId, name: line.name, employeeNumber: line.employeeNumber,
      runs: addSums(y?.runs ?? NOTHING, sumsOf(r)), opening: y?.opening ?? null,
      otherTax: (y?.otherTax ?? false) || r.taxMethod !== 'tables', settledIn: r.settlement ? run.number : y?.settledIn ?? null,
    });
    tx.set(db.doc(`tenants/${tenantId}/yearTotals/${yearId(taxYear, employeeId)}`), { ...year, updatedAt: FieldValue.serverTimestamp() });
    tx.create(db.doc(`tenants/${tenantId}/payslips/${payslipId(runId, employeeId)}`), { ...payslipFrom(employeeId, runId, run, line, employer, year), createdAt: FieldValue.serverTimestamp() });
  }
}

/** Approves, or sends back with a reason. Never by someone who worked on the figures. */
export const decidePayRun = onCall(async (req) => {
  const { by, p, tenantId, member } = await start(req, ['admin', 'approver']);
  const runId = id(p.runId, 'runId');
  const to = oneOf(p.status, 'status', ['approved', 'draft']);
  const note = optStr(p.note, 'Reason', 300);
  if (to === 'draft' && !note) throw new HttpsError('invalid-argument', 'Say what must be changed.');
  const seen = (await runs(tenantId).doc(runId).get()).data() as RunDoc | undefined;
  // Sending back is always fine: it only makes the run a draft again.
  const { override } = await assertSecondPerson(tenantId, to === 'approved' && seen?.preparedBy.includes(by) === true, p.override, ['admin', 'approver']);
  await db.runTransaction(async (tx) => {
    const { ref, run } = await runIn(tx, tenantId, runId, false);
    const problem = changeProblem('payRun', run.status, to);
    if (problem) throw new HttpsError('failed-precondition', problem);
    if (run.version !== p.version || run.version !== seen?.version) throw new HttpsError('aborted', 'The pay run changed meanwhile. Look at it again.');
    const t = (await tx.get(db.doc(`tenants/${tenantId}`))).data()!;
    const own = member.employeeId ? (await tx.get(ref.collection('lines').doc(member.employeeId))).data() : undefined;
    // As it is today: a payslip must not change when the business moves.
    const employer: Employer = { name: t.legalName ?? t.name, address: t.address ?? null, payeRef: t.payeRef ?? null, uifRef: t.uifRef ?? null, sdlRef: t.sdlRef ?? null };
    if (to === 'approved') {
      const { payeCents, sdlCents, uifCents } = run.totals;
      const lines = (await tx.get(ref.collection('lines'))).docs.map((d) => d.data() as LineDoc).filter((l) => l.included);
      const markPaid = await payTime(tx, tenantId, runId, lines.flatMap((l) => l.timeEntries ?? []));
      const writeMonth = await addToMonth(tx, tenantId, run, { runId, number: run.number, payeCents, sdlCents, uifCents });
      await writePayslips(tx, tenantId, runId, run, employer);
      writeMonth();
      markPaid();
    }
    tx.update(ref, {
      status: to, note, version: run.version + 1, updatedAt: FieldValue.serverTimestamp(),
      ...(to === 'approved' ? { approvedBy: by, approvedAt: FieldValue.serverTimestamp(), employer } : {}),
    });
    auditIn(tx, tenantId, {
      action: 'payrun.decide', actorUid: by, targetId: runId,
      details: { number: run.number, to, ...(note ? { note } : {}), ...(own?.included ? { ownPayIncluded: true } : {}), ...(override ? { soleAdminOverride: true } : {}) },
    });
  });
  await tellPayRun(tenantId, runId, by, to === 'approved' ? 'The pay run is approved. The payslips are made, and the bank file can be downloaded.' : `The pay run was sent back: ${note}`, to === 'approved' ? 'Approved' : 'Sent back');
  return { ok: true };
});

/** Stops a draft. It stays in the list, and the period is free again. */
export const cancelPayRun = onCall(async (req) => {
  const { by, p, tenantId } = await start(req, ['admin', 'payroll']);
  const runId = id(p.runId, 'runId');
  await db.runTransaction(async (tx) => {
    const { ref, run } = await runIn(tx, tenantId, runId);
    tx.update(ref, { ...touched(run, by), status: 'cancelled' });
    auditIn(tx, tenantId, { action: 'payrun.cancel', actorUid: by, targetId: runId, details: { number: run.number } });
  });
  return { ok: true };
});
