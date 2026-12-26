// Payslips as a PDF, and pay from before eFundaHR.
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { audit, auditIn } from '../lib/audit';
import { db } from '../lib/db';
import { requireAuth, requireEditor, requireMember } from '../lib/guards';
import { todaySA } from '../lib/time';
import { id, ok } from '../lib/validate';
import type { Payslip } from './payslip';
import { payslipPdf } from './payslipPdf';
import { openingFrom } from './payDetails';
import { taxTableFor } from './taxTables';
import { NOTHING, withTotal, yearId, type YearDoc } from './year';

/** The PDF. An employee opens only their own; when somebody else does, it is in the log. */
export const openPayslip = onCall({ memory: '512MiB' }, async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const tenantId = id(p.tenantId, 'tenantId');
  const member = await requireMember(tenantId, by, ['admin', 'payroll', 'employee']);
  const slip = (await db.doc(`tenants/${tenantId}/payslips/${id(p.payslipId, 'payslipId')}`).get()).data() as Payslip | undefined;
  const own = !!slip && slip.employeeId === member.employeeId;
  if (!own && !member.roles.includes('admin') && !member.roles.includes('payroll')) throw new HttpsError('permission-denied', 'You can only open your own payslips.');
  if (!slip) throw new HttpsError('not-found', 'Payslip not found.');
  if (!own) await audit(tenantId, { action: 'payslip.view', actorUid: by, targetId: slip.employeeId, details: { number: slip.runNumber } });
  return { name: `Payslip_${slip.periodEnd}_${slip.employeeNumber}.pdf`, type: 'application/pdf', data: (await payslipPdf(slip)).toString('base64') };
});

/**
 * Pay of this tax year from before the business used eFundaHR. It changes the tax of the last pay, so only an
 * administrator sets it, like a salary.
 */
export const saveEarlierPay = onCall(async (req) => {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const tenantId = id(p.tenantId, 'tenantId');
  const employeeId = id(p.employeeId, 'employeeId');
  await requireEditor(tenantId, by, ['admin']);
  const taxYear = taxTableFor(todaySA())?.version;
  if (!taxYear) throw new HttpsError('failed-precondition', 'There are no tax rates for this year in the system yet.');
  const opening = ok(openingFrom(p));
  const ref = db.doc(`tenants/${tenantId}/yearTotals/${yearId(taxYear, employeeId)}`);
  await db.runTransaction(async (tx) => {
    const e = (await tx.get(db.doc(`tenants/${tenantId}/employees/${employeeId}`))).data();
    const y = (await tx.get(ref)).data() as YearDoc | undefined;
    if (!e) throw new HttpsError('not-found', 'Employee not found.');
    if (y?.settledIn) throw new HttpsError('failed-precondition', `The tax of this year was already settled in ${y.settledIn}. This cannot change any more.`);
    tx.set(ref, {
      ...withTotal({
        taxYear, employeeId, name: `${e.firstName} ${e.lastName}`, employeeNumber: e.employeeNumber,
        runs: y?.runs ?? NOTHING, opening, otherTax: y?.otherTax ?? false, settledIn: null,
      }),
      updatedAt: FieldValue.serverTimestamp(), updatedBy: by,
    });
    // Without the amounts, like pay details.
    auditIn(tx, tenantId, { action: 'pay.earlier', actorUid: by, targetId: employeeId, details: { taxYear, change: opening ? (y?.opening ? 'changed' : 'added') : 'removed' } });
  });
  return { ok: true };
});
