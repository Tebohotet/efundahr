// Messages that eFundaHR itself puts in the chat, so that nobody has to look whether something is waiting. Each has a card
// that opens the right page. The decision is always taken on that page, never in the chat: there you see what you approve,
// and the activity log is written.
//   record: one chat for every person, with the person and the administrators
//   application: one chat for every application, with the applicant and the administrators
//   bid: one chat for every bid. Before the opening only the bidder is in it, because nobody may know who bids
//   tender: one chat for every tender, with the people of the business who work on it. Never a name of a bidder before the opening
//   payee: one chat for every supplier or person who gets money, about the bank details. The supplier is not in it
//   payment: one chat for every payment, with who prepared it and who may approve it
//   contract: one chat for every contract, with administrators and procurement officers. The supplier hears it in the bid chat
//   driver: one chat for every driver, with the driver (when they have a login) and who plans the transport
//   vehicle: one chat for every vehicle, about its papers
//   quote: one chat for every quick quote, with administrators and procurement officers. Never a price before the comparison
//   billing: one chat for the administrators about our own invoices
//   payrun: one chat for every pay run, with the people who prepared it and the people who may approve it
import { chatAppApi } from 'efunda_chat_functions';
import { FieldValue } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { db } from '../lib/db';
import { isDemo } from '../lib/demoMode';
import { adminsOf, chatOptions } from './chat';

export interface Notice {
  kind: 'record' | 'payrun' | 'application' | 'tender' | 'bid' | 'payee' | 'payment' | 'contract' | 'driver' | 'vehicle' | 'quote' | 'billing';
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
  if (n.members.length === 0 || isDemo()) return;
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

/** Administrators and procurement officers, without those who know a bidder or are one. */
async function tenderTeam(tenantId: string, tenderId: string, extra: string[]): Promise<string[]> {
  const buyers = (await db.collection(`tenants/${tenantId}/members`).where('roles', 'array-contains', 'buyer').where('status', '==', 'active').get()).docs.map((d) => d.id);
  const out: string[] = [];
  for (const u of new Set([...(await adminsOf(tenantId)), ...buyers, ...extra])) {
    const review = (await db.doc(`tenants/${tenantId}/tenders/${tenderId}/reviews/${u}`).get()).data();
    if (!review?.conflict && !(await db.doc(`bids/${tenderId}_${u}`).get()).exists) out.push(u);
  }
  return out;
}
/** In the chat about one tender, inside the business. */
export async function tellTender(tenantId: string, tenderId: string, by: string, text: string, status: string): Promise<void> {
  const t = (await db.doc(`tenants/${tenantId}/tenders/${tenderId}`).get()).data();
  if (!t) return;
  const panel: string[] = [];
  for (const u of t.panel as string[]) if ((await db.doc(`tenants/${tenantId}/members/${u}`).get()).data()?.status === 'active') panel.push(u);
  await send({ kind: 'tender', tenantId, id: tenderId, title: `Tender ${t.number}: ${t.title}`.slice(0, 80), by, text, status, members: await tenderTeam(tenantId, tenderId, panel) });
}
/** To one bidder. The business is in this chat only after the bids are opened. */
export async function tellBidder(tenantId: string, bidId: string, by: string, text: string, status: string): Promise<void> {
  const b = (await db.doc(`bids/${bidId}`).get()).data();
  if (!b) return;
  const opened = !!(await db.doc(`tenants/${tenantId}/tenders/${b.tenderId}`).get()).data()?.openedAt;
  await send({
    kind: 'bid', tenantId, id: bidId, title: `${b.number} ${opened ? b.company.name : b.tenderTitle}`.slice(0, 80), by, text, status,
    members: [b.uid as string, ...(opened && b.status !== 'intent' ? await tenderTeam(tenantId, b.tenderId, []) : [])],
  });
}

/** Active people with one of the roles. */
async function withRole(tenantId: string, roles: string[]): Promise<string[]> {
  const active = await db.collection(`tenants/${tenantId}/members`).where('status', '==', 'active').get();
  return active.docs.filter((d) => (d.data().roles as string[]).some((r) => roles.includes(r))).map((d) => d.id);
}
export async function tellPayee(tenantId: string, payeeId: string, by: string, text: string, status: string): Promise<void> {
  const s = (await db.doc(`tenants/${tenantId}/payees/${payeeId}`).get()).data();
  if (s) await send({ kind: 'payee', tenantId, id: payeeId, title: `${s.number} ${s.name}`.slice(0, 80), by, text, status, members: await withRole(tenantId, ['admin', 'buyer']) });
}
export async function tellPayment(tenantId: string, paymentId: string, by: string, text: string, status: string): Promise<void> {
  const x = (await db.doc(`tenants/${tenantId}/payments/${paymentId}`).get()).data();
  if (!x) return;
  const may = await withRole(tenantId, ['admin', 'approver']);
  const prepared = (await withRole(tenantId, ['admin', 'buyer'])).filter((u) => (x.preparedBy as string[]).includes(u));
  await send({ kind: 'payment', tenantId, id: paymentId, title: `Payment ${x.number}: ${x.payeeName}`.slice(0, 80), by, text, status, members: [...may, ...prepared] });
}

export async function tellContract(tenantId: string, contractId: string, by: string, text: string, status: string): Promise<void> {
  const c = (await db.doc(`tenants/${tenantId}/contracts/${contractId}`).get()).data();
  if (c) await send({ kind: 'contract', tenantId, id: contractId, title: `Contract ${c.number}: ${c.payeeName}`.slice(0, 80), by, text, status, members: await withRole(tenantId, ['admin', 'buyer']) });
}

/** About a driver, their papers and trips, or about a vehicle. */
export async function tellFleet(tenantId: string, area: 'drivers' | 'vehicles', docId: string, by: string, text: string, status: string): Promise<void> {
  const d = (await db.doc(`tenants/${tenantId}/${area}/${docId}`).get()).data();
  if (!d) return;
  const [kind, title] = area === 'drivers' ? (['driver', `Driver ${d.name}`] as const) : (['vehicle', `Vehicle ${d.registration}`] as const);
  await send({ kind, tenantId, id: docId, title: title.slice(0, 80), by, text, status, members: [...(d.uid && d.status === 'active' ? [d.uid as string] : []), ...(await withRole(tenantId, ['admin', 'approver', 'buyer']))] });
}

export async function tellQuote(tenantId: string, quoteId: string, by: string, text: string, status: string): Promise<void> {
  const q = (await db.doc(`tenants/${tenantId}/quotes/${quoteId}`).get()).data();
  if (q) await send({ kind: 'quote', tenantId, id: quoteId, title: `Quote ${q.number}: ${q.title}`.slice(0, 80), by, text, status, members: await withRole(tenantId, ['admin', 'buyer']) });
}

/** About our own invoices, for the administrators. */
export async function tellBilling(tenantId: string, text: string, status: string): Promise<void> {
  await send({ kind: 'billing', tenantId, id: 'plan', title: 'eFundaHR: plan and invoices', by: 'system', text, status, members: await adminsOf(tenantId) });
}

/** In the chat about one pay run. */
export async function tellPayRun(tenantId: string, runId: string, by: string, text: string, status: string): Promise<void> {
  const run = (await db.doc(`tenants/${tenantId}/payRuns/${runId}`).get()).data();
  if (!run) return;
  const active = await db.collection(`tenants/${tenantId}/members`).where('status', '==', 'active').get();
  const may = active.docs.filter((d) => (d.data().roles as string[]).some((r) => r === 'admin' || r === 'approver') || (run.preparedBy as string[]).includes(d.id));
  await send({ kind: 'payrun', tenantId, id: runId, title: `Pay run ${run.number}`, by, text, status, members: may.map((d) => d.id) });
}
