// Employee papers. The flow is the safe pattern from Ilapha (functions/src/papers.ts) and efunda_docs: the app may
// only add a file, the server checks it and records it, and every view goes through the server and is logged.
import { FieldValue } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { audit, auditIn } from '../lib/audit';
import { db } from '../lib/db';
import { requireAuth, requireMember, requireOpenTenant, type MemberDoc } from '../lib/guards';
import { tellRecord } from '../chat/notices';
import { assertSecondPerson } from '../lib/ownWork';
import { id, oneOf, optDate, optStr, str } from '../lib/validate';
import { EMPLOYEE_PAPERS, isPaperKind, PAPER_MAX_BYTES, paperLabel, sniffType, validPaperPath } from '../rules/papers';
import { changeProblem } from '../status/statuses';

interface PaperCall { by: string; member: MemberDoc; tenantId: string; employeeId: string; kind: string; p: Record<string, unknown> }

/** Reads the request. Administrators may handle anyone's papers, an employee only their own. */
async function paperCall(req: CallableRequest<unknown>): Promise<PaperCall> {
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const tenantId = id(p.tenantId, 'tenantId');
  const employeeId = id(p.employeeId, 'employeeId');
  if (!isPaperKind(p.kind)) throw new HttpsError('invalid-argument', 'Unknown kind of paper.');
  const member = await requireMember(tenantId, by, ['admin', 'employee']);
  if (!member.roles.includes('admin') && member.employeeId !== employeeId) throw new HttpsError('permission-denied', 'You can only open your own papers.');
  return { by, member, tenantId, employeeId, kind: p.kind, p };
}

/** The app uploaded a file: check it really is a PDF or photo, then mark the paper as waiting for a check. */
export const documentUploaded = onCall(async (req) => {
  const { by, tenantId, employeeId, kind, p } = await paperCall(req);
  await requireOpenTenant(tenantId);
  const path = str(p.path, 'path', 1, 500);
  if (!validPaperPath(path, tenantId, employeeId, kind)) throw new HttpsError('invalid-argument', 'The file is not in the right folder.');
  const file = getStorage().bucket().file(path);
  const [exists] = await file.exists();
  if (!exists) throw new HttpsError('not-found', 'The upload did not arrive. Try again.');
  const [[meta], [start]] = await Promise.all([file.getMetadata(), file.download({ start: 0, end: 15 })]);
  const type = sniffType(start);
  if (!type || Number(meta.size) > PAPER_MAX_BYTES) {
    await file.delete({ ignoreNotFound: true });
    throw new HttpsError('invalid-argument', 'Only a PDF, JPG or PNG up to 10 MB can be uploaded.');
  }
  const ref = db.doc(`tenants/${tenantId}/employees/${employeeId}`);
  await db.runTransaction(async (tx) => {
    const e = (await tx.get(ref)).data();
    if (!e) throw new HttpsError('not-found', 'Employee not found.');
    tx.update(ref, {
      [`docs.${kind}`]: { path, name: optStr(p.name, 'File name', 200) ?? paperLabel(kind), type, by, at: FieldValue.serverTimestamp() },
      [`checks.${kind}`]: 'pending',
      [`checkExpires.${kind}`]: FieldValue.delete(),
      [`checkNotes.${kind}`]: FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    auditIn(tx, tenantId, { action: 'document.upload', actorUid: by, targetId: employeeId, details: { kind } });
  });
  await tellRecord(tenantId, employeeId, by, `${paperLabel(kind)} was uploaded. An administrator must check it.`, 'Waiting');
  return { status: 'pending' };
});

/** The file itself, for the in-app viewer. The view is logged before the bytes leave the server. */
export const openDocument = onCall({ memory: '512MiB' }, async (req) => {
  const { by, tenantId, employeeId, kind } = await paperCall(req);
  const f = (await db.doc(`tenants/${tenantId}/employees/${employeeId}`).get()).data()?.docs?.[kind];
  if (!f?.path) throw new HttpsError('not-found', 'Nothing uploaded for this paper yet.');
  await audit(tenantId, { action: 'document.view', actorUid: by, targetId: employeeId, details: { kind } });
  const [bytes] = await getStorage().bucket().file(f.path).download();
  return { name: f.name, type: f.type, data: bytes.toString('base64') };
});

/** An administrator accepts a paper, turns it down with a reason, or marks it as not needed. */
export const decideDocument = onCall(async (req) => {
  const { by, member, tenantId, employeeId, kind, p } = await paperCall(req);
  if (!member.roles.includes('admin')) throw new HttpsError('permission-denied', 'Only an administrator checks papers.');
  await requireOpenTenant(tenantId);
  const to = oneOf(p.status, 'status', ['verified', 'rejected', 'not_needed']);
  const note = optStr(p.note, 'Reason', 500);
  const expires = optDate(p.expires, 'Expiry date');
  if (to === 'rejected' && !note) throw new HttpsError('invalid-argument', 'Say why it is not accepted, so it can be fixed.');
  if (to === 'verified' && EMPLOYEE_PAPERS.find((k) => k.id === kind)?.expires && !expires) throw new HttpsError('invalid-argument', 'Give the expiry date on the paper.');
  const { override } = await assertSecondPerson(tenantId, member.employeeId === employeeId, p.override);
  const ref = db.doc(`tenants/${tenantId}/employees/${employeeId}`);
  await db.runTransaction(async (tx) => {
    const e = (await tx.get(ref)).data();
    if (!e) throw new HttpsError('not-found', 'Employee not found.');
    // The file on screen must still be the current one: someone may have uploaded a new copy meanwhile.
    if (to !== 'not_needed' && e.docs?.[kind]?.path !== p.path) throw new HttpsError('aborted', 'A newer copy was uploaded. Open it and check again.');
    const problem = changeProblem('document', e.checks?.[kind] ?? 'missing', to);
    if (problem) throw new HttpsError('failed-precondition', problem);
    tx.update(ref, {
      [`checks.${kind}`]: to,
      [`checkExpires.${kind}`]: to === 'verified' && expires ? expires : FieldValue.delete(),
      [`checkNotes.${kind}`]: note ?? FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    auditIn(tx, tenantId, { action: 'document.decide', actorUid: by, targetId: employeeId, details: { kind, to, ...(override ? { soleAdminOverride: true } : {}) } });
  });
  if (to !== 'not_needed') await tellRecord(tenantId, employeeId, by, to === 'verified' ? `${paperLabel(kind)} was accepted.` : `${paperLabel(kind)} was not accepted: ${note}`, to === 'verified' ? 'Accepted' : 'Not accepted');
  return { ok: true };
});
