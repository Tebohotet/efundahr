// Work that people did in the helpdesk of eFundaHR. Every answer counts; what the message says is not used.
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { memberOf } from '../chat/chat';
import { db } from '../lib/db';
import { saveWork } from './hours';
import { saDate, saTime } from './time';

export async function countAnswer(conversationId: string, from: string, sentAt: number): Promise<void> {
  if (!from || from === 'system') return;
  const c = (await db.doc(`chats/${conversationId}`).get()).data();
  if (c?.kind !== 'support' || c.support?.requester === from) return;
  const tenantId = String(c.context?.id ?? '');
  const employeeId = (await memberOf(tenantId, from))?.employeeId;
  if (!employeeId) return; // eFundaHR staff, or an administrator without an employee record
  const time = saTime(sentAt);
  await saveWork(tenantId, employeeId, saDate(sentAt), 'efundahr', (old) => ({
    count: (old?.count ?? 0) + 1, what: 'answers in the helpdesk', first: !old?.first || time < old.first ? time : old.first, last: !old?.last || time > old.last ? time : old.last,
  }));
}

export const countHelpdeskWork = onDocumentCreated('chats/{conversationId}/messages/{messageId}', async (event) => {
  const m = event.data?.data();
  if (m) await countAnswer(event.params.conversationId, String(m.from ?? ''), m.sentAt?.toMillis?.() ?? Date.now());
});
