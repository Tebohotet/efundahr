// The account a business pays from, and the file with the payments of an approved pay run. eFundaHR never sends money:
// somebody loads the file into the bank and releases it there.
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { auditIn } from '../lib/audit';
import { db } from '../lib/db';
import { isDemo } from '../lib/demoMode';
import { requireAuth, requireEditor } from '../lib/guards';
import { todaySA } from '../lib/time';
import { id, ok, oneOf } from '../lib/validate';
import { runs, type LineDoc, type RunDoc } from '../payroll/payRuns';
import { bankFrom, maskAccount, type BankDetails } from '../rules/bank';
import { bankFile, LAYOUTS, ownLayoutFrom, type Layout, type LayoutId, type Payment } from './layouts';

export type PayingAccount = BankDetails & { layoutId: LayoutId; layout: Layout };
export const payingAccountRef = (tenantId: string) => db.doc(`tenants/${tenantId}/system/payingAccount`);

export const savePayingAccount = onCall(async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const tenantId = id(p.tenantId, 'tenantId');
  await requireEditor(tenantId, by, ['admin']);
  const account = ok(bankFrom(p, isDemo()));
  const layoutId = oneOf(p.layout, 'Bank file', [...Object.keys(LAYOUTS), 'own'] as LayoutId[]);
  const layout: Layout = layoutId === 'own' ? ok(ownLayoutFrom(p)) : LAYOUTS[layoutId];
  const batch = db.batch();
  batch.set(payingAccountRef(tenantId), { ...account, layoutId, layout, savedBy: by, savedAt: FieldValue.serverTimestamp() });
  batch.update(db.doc(`tenants/${tenantId}`), { payingAccount: { bank: account.bank, last4: account.account.slice(-4), layout: layoutId }, updatedAt: FieldValue.serverTimestamp() });
  auditIn(batch, tenantId, { action: 'bank.paying', actorUid: by, targetId: tenantId, details: { account: `${account.bank} ${maskAccount(account.account)}`, layout: layoutId } });
  await batch.commit();
  return { ok: true };
});

/**
 * Without `fileId`: a new file with everybody who is not in an earlier file of this run, so that nobody is paid twice.
 * With `fileId`: the same people again, for when the download got lost.
 */
export const makeBankFile = onCall(async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const tenantId = id(p.tenantId, 'tenantId');
  await requireEditor(tenantId, by, ['admin', 'payroll']);
  const runId = id(p.runId, 'runId');
  const again = p.fileId ? id(p.fileId, 'fileId') : null;
  return db.runTransaction(async (tx) => {
    const ref = runs(tenantId).doc(runId);
    const run = (await tx.get(ref)).data() as RunDoc | undefined;
    const from = (await tx.get(payingAccountRef(tenantId))).data() as PayingAccount | undefined;
    const lines = (await tx.get(ref.collection('lines'))).docs.map((d) => ({ employeeId: d.id, line: d.data() as LineDoc }));
    const files = (await tx.get(ref.collection('bankFiles'))).docs.map((d) => ({ id: d.id, people: d.data().people as string[] }));
    const banks = new Map((await tx.get(db.collection(`tenants/${tenantId}/bankAccounts`))).docs.map((d) => [d.id, d.data() as BankDetails & { status: string }]));
    if (run?.status !== 'approved') throw new HttpsError('failed-precondition', 'Only an approved pay run can be paid.');
    if (!from) throw new HttpsError('failed-precondition', 'An administrator must first fill in the account you pay from, under Company.');

    const earlier = again ? files.find((f) => f.id === again) : undefined;
    if (again && !earlier) throw new HttpsError('not-found', 'This bank file does not exist.');
    const inFile = new Set(files.flatMap((f) => f.people));
    const wanted = lines.filter(({ employeeId, line }) => line.included && (line.result?.netCents ?? 0) > 0 && (earlier ? earlier.people.includes(employeeId) : !inFile.has(employeeId)));
    if (!wanted.length) throw new HttpsError('failed-precondition', 'Everybody in this run is already in a bank file. Download that one again.');
    const ready = wanted.filter((w) => banks.get(w.employeeId)?.status === 'verified');
    const waiting = wanted.filter((w) => !ready.includes(w)).map((w) => w.line.name);
    if (!ready.length || (earlier && waiting.length)) throw new HttpsError('failed-precondition', `The bank details of these people are not checked: ${waiting.join(', ')}.`);

    const month = new Date(`${run.periodEnd}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }).toUpperCase();
    const payments: Payment[] = ready.map(({ employeeId, line }) => {
      const b = banks.get(employeeId)!;
      return { name: b.holder, bank: b.bank, branchCode: b.branchCode, account: b.account, type: b.type, cents: line.result!.netCents, theirRef: `PAY ${month}`, ownRef: `${run.number} ${line.employeeNumber}` };
    });
    const today = todaySA();
    const date = run.payDate > today ? run.payDate : today;
    const file = ok(bankFile(from.layoutId, from.layout, from.account, date, payments));
    const totalCents = payments.reduce((n, x) => n + x.cents, 0);
    const fileId = again ?? String(files.length + 1);
    const count = payments.length;
    if (!again) tx.create(ref.collection('bankFiles').doc(fileId), { people: ready.map((w) => w.employeeId), count, totalCents, layout: from.layoutId, createdBy: by, createdAt: FieldValue.serverTimestamp() });
    auditIn(tx, tenantId, { action: 'payrun.bankfile', actorUid: by, targetId: runId, details: { number: run.number, file: fileId, people: count, totalCents, ...(again ? { again: true } : {}) } });

    // One account for two people is often a mistake, and sometimes fraud.
    const byAccount = new Map<string, string[]>();
    for (const w of ready) {
      const { account } = banks.get(w.employeeId)!;
      byAccount.set(account, [...(byAccount.get(account) ?? []), w.line.name]);
    }
    const sameAccount = [...byAccount.values()].filter((names) => names.length > 1).map((names) => names.join(' and '));
    return { name: `${isDemo() ? 'DEMO_' : ''}${run.number}_${fileId}_${date}.${file.extension}`, type: file.type, data: file.bytes.toString('base64'), count, totalCents, date, waiting, sameAccount };
  });
});
