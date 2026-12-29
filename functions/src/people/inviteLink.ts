// An invitation as a link, for WhatsApp or any other app. The person who opens it says which email address they use, and
// gets the same login as with an email invitation. The link works once, for 7 days, and only while the record is still
// empty: whoever has the link can use it, so it must never open something that is already there.
import { createHash, randomBytes } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { notInDemo } from '../lib/demoMode';
import { tellRecord } from '../chat/notices';
import { appUrl } from '../config';
import { accountFor } from '../lib/accounts';
import { auditIn } from '../lib/audit';
import { adminAuth, db } from '../lib/db';
import { requireAuth, requireEditor, requireOpenTenant, type MemberDoc } from '../lib/guards';
import { email, id } from '../lib/validate';
import { mayInvite } from './invite';

const DAYS = 7;
interface LinkDoc { tenantId: string; employeeId: string; by: string; expiresAt: number }
const refOf = (token: string) => db.doc(`inviteLinks/${createHash('sha256').update(token).digest('hex')}`);
const gone = () => new HttpsError('not-found', 'This link does not work any more. Ask for a new one.');

const isEmpty = (e: FirebaseFirestore.DocumentData) => !e.idType && Object.keys(e.docs ?? {}).length === 0 && (e.bank?.status ?? 'missing') === 'missing';

export const createInviteLink = onCall(async (req) => {
  notInDemo('There are no invitations in the demo. On the first page, choose Try as a new colleague.');
  const by = requireAuth(req);
  const p = (req.data ?? {}) as Record<string, unknown>;
  const tenantId = id(p.tenantId, 'tenantId');
  const employeeId = id(p.employeeId, 'employeeId');
  await requireEditor(tenantId, by, ['admin']);
  const ref = db.doc(`tenants/${tenantId}/employees/${employeeId}`);
  const seen = (await ref.get()).data();
  // A link that was used with a wrong email address can be replaced, as long as nobody signed in.
  const unused = seen?.loginUid ? !(await adminAuth.getUser(seen.loginUid)).metadata?.lastSignInTime : false;
  const token = randomBytes(32).toString('base64url');
  await db.runTransaction(async (tx) => {
    const e = (await tx.get(ref)).data();
    if (!e) throw new HttpsError('not-found', 'Employee not found.');
    if (!mayInvite(e.status)) throw new HttpsError('failed-precondition', 'This person has left. Change the status first.');
    if (!isEmpty(e)) throw new HttpsError('failed-precondition', 'This record already has papers or numbers. Whoever has a link could see them, so invite this person by email.');
    const memberRef = e.loginUid ? db.doc(`tenants/${tenantId}/members/${e.loginUid}`) : null;
    const m = memberRef ? ((await tx.get(memberRef)).data() as MemberDoc | undefined) : undefined;
    const older = await tx.get(db.collection('inviteLinks').where('employeeId', '==', employeeId));
    if (e.loginUid && (!unused || e.loginUid !== seen?.loginUid || (m && m.roles.some((r) => r !== 'employee')))) {
      throw new HttpsError('failed-precondition', 'This person already has a login. They only have to sign in.');
    }
    if (memberRef && m) tx.delete(memberRef);
    if (e.loginUid) tx.update(ref, { loginUid: FieldValue.delete() });
    older.docs.filter((d) => d.data().tenantId === tenantId).forEach((d) => tx.delete(d.ref));
    tx.create(refOf(token), { tenantId, employeeId, by, expiresAt: Date.now() + DAYS * 86_400_000 } satisfies LinkDoc);
    auditIn(tx, tenantId, { action: 'employee.link.make', actorUid: by, targetId: employeeId });
  });
  return { token, base: appUrl(), days: DAYS };
});

async function linkOf(v: unknown): Promise<{ ref: FirebaseFirestore.DocumentReference; link: LinkDoc; employee: FirebaseFirestore.DocumentData; business: string }> {
  const token = String(v ?? '');
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw gone();
  const ref = refOf(token);
  const link = (await ref.get()).data() as LinkDoc | undefined;
  if (!link || link.expiresAt < Date.now()) throw gone();
  const tenant = await requireOpenTenant(link.tenantId);
  const employee = (await db.doc(`tenants/${link.tenantId}/employees/${link.employeeId}`).get()).data();
  if (!employee || employee.loginUid || !mayInvite(employee.status) || !isEmpty(employee)) throw gone();
  return { ref, link, employee, business: tenant.name as string };
}

/** What the page of the link shows, before anybody signs in: only the business and the first name. */
export const openInviteLink = onCall(async (req) => {
  const { employee, business } = await linkOf((req.data as Record<string, unknown> | undefined)?.token);
  return { business, firstName: employee.firstName };
});

/** The person chose their email address. After this they sign in with Google, or set a password through that mailbox. */
export const acceptInviteLink = onCall(async (req) => {
  const p = (req.data ?? {}) as Record<string, unknown>;
  const mail = email(p.email);
  const { ref, link, employee } = await linkOf(p.token);
  const { tenantId, employeeId } = link;
  const name = `${employee.firstName} ${employee.lastName}`;
  const { uid } = await accountFor(mail, name);
  const [eRef, mRef] = [db.doc(`tenants/${tenantId}/employees/${employeeId}`), db.doc(`tenants/${tenantId}/members/${uid}`)];
  await db.runTransaction(async (tx) => {
    const [l, e, m] = [await tx.get(ref), (await tx.get(eRef)).data(), await tx.get(mRef)];
    if (!l.exists || !e || e.loginUid || !isEmpty(e)) throw gone();
    if (m.exists) throw new HttpsError('already-exists', 'This email address already has access to this business. Sign in, and ask your administrator to connect it.');
    tx.create(mRef, { uid, email: mail, displayName: name, roles: ['employee'], status: 'active', employeeId, addedBy: link.by, addedAt: FieldValue.serverTimestamp() });
    tx.update(eRef, {
      loginUid: uid, email: mail, invitedAt: FieldValue.serverTimestamp(),
      ...(e.status === 'draft' ? { status: 'onboarding', statusAt: FieldValue.serverTimestamp(), statusBy: link.by } : {}),
    });
    tx.delete(ref);
    auditIn(tx, tenantId, { action: 'employee.link.use', actorUid: uid, targetId: employeeId });
  });
  await tellRecord(tenantId, employeeId, uid, `${name} opened the invitation and uses ${mail}. Check that this is the right person.`, 'Invited');
  return { email: mail };
});
