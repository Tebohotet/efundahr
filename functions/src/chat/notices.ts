// Messages that eFundaHR itself puts in the chat, so that nobody has to look whether something is waiting. Each has a card
// that opens the right page. The decision is always taken on that page, never in the chat: there you see what you approve,
// and the activity log is written.
//   record: one chat for every person, with the person and the administrators
//   application: one chat for every application, with the applicant and the administrators
//   payrun: one chat for every pay run, with the people who prepared it and the people who may approve it
import { chatAppApi } from 'efunda_chat_functions';
import { FieldValue } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { db } from '../lib/db';
import { adminsOf, chatOptions } from './chat';

export interface Notice {
  kind: 'record' | 'payrun' | 'application';
  tenantId: string;
  id: string;
  title: string;
  members: string[];
  /** Who did it. They get no unread message about their own work. */
  by: string;
  text: string;
  /** A short word on the card, like "Waiting". */
  status: string;
  /** Which page the card opens, when it is not the page of the record or the pay run. */
  page?: 'hours';
}

let api: ReturnType<typeof chatAppApi> | undefined;
/** An object, so that the tests can look at what would be sent. */
export const outbox = {
  async post(n: Notice): Promise<void> {
    api ??= chatAppApi(chatOptions);
    const chatId = await api.openAppChat({ context: { kind: n.kind, id: `${n.tenantId}/${n.id}`, title: n.title }, members: n.members });
    const ref = db.collection('chats').doc(chatId);
    // Somebody who is no administrator any more must not read on.
    const gone = (((await ref.get()).data()?.members ?? []) as string[]).filter((u) => !n.members.includes(u));
    if (gone.length) {
      const batch = db.batch();
      batch.update(ref, { members: FieldValue.arrayRemove(...gone) });
      gone.forEach((u) => batch.delete(ref.collection('members').doc(u)));
      await batch.commit();
    }
    const link = n.page === 'hours' ? `/open/hours/${n.tenantId}` : `/open/${n.kind}/${n.tenantId}/${n.id}`;
    await api.postAppMessage(chatId, { text: n.text, card: { title: n.title, status: n.status, link }, skip: [n.by] });
    if (n.members.includes(n.by)) await ref.collection('members').doc(n.by).update({ unread: FieldValue.increment(-1) });
  },
};

/** Never throws: the change itself is already saved, and a message that fails must not look like a failed change. */
async function send(n: Notice): Promise<void> {
  if (n.members.length === 0) return;
  await outbox.post({ ...n, members: [...new Set(n.members)].slice(0, 50) }).catch((e: unknown) => logger.error('notice not sent', { kind: n.kind, tenantId: n.tenantId, id: n.id, error: String(e) }));
}

/** In the chat about one person: the person (when they have a login) and the administrators. */
export async function tellRecord(tenantId: string, employeeId: string, by: string, text: string, status: string, page?: 'hours', others: string[] = []): Promise<void> {
  const e = (await db.doc(`tenants/${tenantId}/employees/${employeeId}`).get()).data();
  if (!e) return;
  await send({
    kind: 'record', tenantId, id: employeeId, title: `${e.firstName} ${e.lastName}`, by, text, status, ...(page ? { page } : {}),
    members: [...(e.loginUid ? [e.loginUid as string] : []), ...(await adminsOf(tenantId)), ...others],
  });
}

/** In the chat about one application: the applicant and the administrators. The panel does not see it. */
export async function tellApplication(tenantId: string, applicationId: string, by: string, text: string, status: string): Promise<void> {
  const a = (await db.doc(`applications/${applicationId}`).get()).data();
  if (!a) return;
  await send({ kind: 'application', tenantId, id: applicationId, title: `${a.firstName} ${a.lastName}: ${a.jobTitle}`.slice(0, 80), by, text, status, members: [a.uid as string, ...(await adminsOf(tenantId))] });
}

/** In the chat about one pay run. */
export async function tellPayRun(tenantId: string, runId: string, by: string, text: string, status: string): Promise<void> {
  const run = (await db.doc(`tenants/${tenantId}/payRuns/${runId}`).get()).data();
  if (!run) return;
  const active = await db.collection(`tenants/${tenantId}/members`).where('status', '==', 'active').get();
  const may = active.docs.filter((d) => (d.data().roles as string[]).some((r) => r === 'admin' || r === 'approver') || (run.preparedBy as string[]).includes(d.id));
  await send({ kind: 'payrun', tenantId, id: runId, title: `Pay run ${run.number}`, by, text, status, members: may.map((d) => d.id) });
}
