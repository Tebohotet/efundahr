// eFundaHR's own rules for the shared chat (efunda_chat_functions): who may write to whom, who answers requests, and
// who sees a reported message. Sending, storing, file checks and deleting old messages are in the package.
//
// The most important rule: a business never sees anything of another business, and eFundaHR staff never see a chat of a
// business, except a request that the business passed on to them.
import type { CanTalkInput, CanTalkResult, ChatServerOptions } from 'efunda_chat_functions';
import type { DocumentData } from 'firebase-admin/firestore';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { onCall } from 'firebase-functions/v2/https';
import { REGION } from '../config';
import { adminAuth, db } from '../lib/db';
import { isDemo, notInDemo } from '../lib/demoMode';
import { requireAuth, requireMember, type MemberDoc } from '../lib/guards';
import { ROLES, type Role } from '../lib/roles';
import { id } from '../lib/validate';

/** The team of eFundaHR itself. The package calls it 'app'. */
const APP_TEAM = 'app';
const APP_TEAM_NAME = 'eFundaHR support';
const ID = /^[A-Za-z0-9_-]{1,128}$/;
const no = (reason: string): CanTalkResult => ({ ok: false, reason });

export async function memberOf(tenantId: string, uid: string): Promise<MemberDoc | null> {
  if (!ID.test(tenantId) || !ID.test(uid)) return null;
  const m = (await db.doc(`tenants/${tenantId}/members/${uid}`).get()).data() as MemberDoc | undefined;
  return m?.status === 'active' ? m : null;
}
const isOpen = async (tenantId: string): Promise<boolean> => {
  const t = (await db.doc(`tenants/${tenantId}`).get()).data();
  return !!t && t.status !== 'suspended';
};
/** Chats that eFundaHR opens itself (notices.ts). */
const TOPICS = ['record', 'payrun', 'application', 'tender', 'bid', 'payee', 'payment', 'contract', 'driver', 'vehicle', 'quote', 'billing'];
/** The business a chat belongs to. Chats about a record or a pay run (notices.ts) have "tenant/id" as their id. */
function tenantOf(context: { kind?: unknown; id?: unknown } | null | undefined): string {
  const cid = String(context?.id ?? '');
  return TOPICS.includes(String(context?.kind)) ? cid.split('/')[0] : cid;
}
const answers = (roles: Role[]) => roles.includes('admin') || roles.includes('payroll');
const onlyEmployee = (roles: Role[]) => roles.every((r) => r === 'employee');

/** Employees write with administrators and payroll. Everybody else in the business may write to each other. */
export const mayTalk = (a: Role[], b: Role[]): boolean => (onlyEmployee(a) ? answers(b) : onlyEmployee(b) ? answers(a) : true);

async function canTalk({ from, to, context }: CanTalkInput): Promise<CanTalkResult> {
  if (context?.kind !== 'business') return no('Choose someone in your business.');
  const [a, b] = await Promise.all([memberOf(context.id, from), memberOf(context.id, to)]);
  if (!a || !b) return no('This person has no access to your business.');
  if (!(await isOpen(context.id))) return no('This business is suspended. Use Get help.');
  return mayTalk(a.roles, b.roles) ? { ok: true } : no('Employees can write to administrators and payroll.');
}

/** Checked with every message: a chat stops when one of the two lost access, or the business is suspended. */
async function canSend({ from, conversation }: { from: string; conversation: DocumentData }) {
  const refuse = (reason: string) => ({ ok: false as const, reason });
  // Requests stay possible, also for a suspended business.
  const kind = conversation.context?.kind;
  if (kind !== 'business' && !TOPICS.includes(kind)) return { ok: true as const };
  const tenantId = tenantOf(conversation.context);
  // An applicant is not a member of the business, and writes only about their own application.
  if (kind === 'application' && (await db.doc(`applications/${String(conversation.context.id).split('/')[1]}`).get()).data()?.uid === from) return { ok: true as const };
  if (kind === 'bid') {
    const b = (await db.doc(`bids/${String(conversation.context.id).split('/')[1]}`).get()).data();
    const opened = b && (await db.doc(`tenants/${tenantId}/tenders/${b.tenderId}`).get()).data()?.openedAt;
    if (!opened) return refuse('The bids are closed, so the business is not in this chat yet. Ask a question on the page of the tender: everybody gets the answer.');
    if (b.uid === from) return { ok: true as const };
  }
  // A driver of a transport company is no member either.
  if (kind === 'driver') {
    const d = (await db.doc(`tenants/${tenantId}/drivers/${String(conversation.context.id).split('/')[1]}`).get()).data();
    if (d?.uid === from && d.status === 'active') return (await isOpen(tenantId)) ? { ok: true as const } : refuse('This business is suspended.');
  }
  if (!(await memberOf(tenantId, from))) return refuse('You have no access to this business any more.');
  if (!(await isOpen(tenantId))) return refuse('This business is suspended. Use Get help.');
  if (kind !== 'business') return { ok: true as const };
  for (const uid of (conversation.members ?? []) as string[]) {
    if (uid !== from && !(await memberOf(tenantId, uid))) return refuse('This person has no access to the business any more.');
  }
  return { ok: true as const };
}

/** The businesses somebody belongs to. The chat package also has "members" records, which are skipped. */
async function businessesOf(uid: string): Promise<{ tenantId: string; m: MemberDoc }[]> {
  const found = await db.collectionGroup('members').where('uid', '==', uid).get();
  return found.docs
    .filter((d) => d.ref.path.startsWith('tenants/') && d.data().status === 'active')
    .map((d) => ({ tenantId: d.ref.path.split('/')[1], m: d.data() as MemberDoc }));
}
export async function adminsOf(tenantId: string): Promise<string[]> {
  if (!ID.test(tenantId)) return [];
  const found = await db.collection(`tenants/${tenantId}/members`).where('roles', 'array-contains', 'admin').where('status', '==', 'active').get();
  return found.docs.map((d) => d.id);
}
async function isStaff(uid: string): Promise<boolean> {
  try {
    return (await adminAuth.getUser(uid)).customClaims?.platformAdmin === true;
  } catch {
    return false;
  }
}
const nameOf = async (tenantId: string): Promise<string> => ((await db.doc(`tenants/${tenantId}`).get()).data()?.name as string | undefined) ?? 'Your business';

/** A request goes to the administrators of the business. One from the only administrator goes to eFundaHR. */
async function routeTicket({ uid }: { uid: string }) {
  notInDemo('There is no chat in the demo.');
  for (const { tenantId } of await businessesOf(uid)) {
    if ((await adminsOf(tenantId)).some((a) => a !== uid)) return { team: tenantId, teamName: await nameOf(tenantId) };
  }
  return { team: APP_TEAM, teamName: APP_TEAM_NAME };
}

/**
 * Administrators moderate the chats of their own business. Without a conversation the package asks "may this person see
 * the reports of everybody?". Nobody may, not even eFundaHR staff: see chatReportToBusiness.
 */
async function isModerator({ uid, conversation }: { uid: string; conversation: DocumentData | null }): Promise<boolean> {
  const c = conversation?.context as { kind?: string; id?: string } | null | undefined;
  if (!c?.id) return false;
  if (c.id === APP_TEAM) return c.kind === 'support' && isStaff(uid);
  return (await memberOf(tenantOf(c), uid))?.roles.includes('admin') === true;
}

/** Somebody without a business, such as an applicant. */
async function personName(uid: string): Promise<string> {
  const p = (await db.doc(`people/${uid}`).get()).data();
  return p?.firstName ? `${p.firstName} ${p.lastName}` : ((p?.company?.name as string | undefined) ?? (p?.driverName as string | undefined) ?? 'Someone');
}

const NO_CHAT = { ok: false as const, reason: 'There is no chat in the demo.' };
export const chatOptions: ChatServerOptions = {
  app: 'efundahr',
  region: REGION,
  location: 'off',
  // Papers, voice notes and videos do not belong in a work chat. Papers go through the record of the person.
  kinds: ['text', 'image', 'file'],
  retentionDays: 90,
  // Strangers must not be able to write to each other in the demo.
  canTalk: async (...a) => (isDemo() ? NO_CHAT : canTalk(...a)),
  canSend: async (...a) => (isDemo() ? NO_CHAT : canSend(...a)),
  isModerator,
  displayName: async (_db, uid) => (await businessesOf(uid))[0]?.m.displayName || ((await isStaff(uid)) ? APP_TEAM_NAME : await personName(uid)),
  // No push notifications yet: nothing is saved about devices.
  pushTokens: async () => [],
  removePushTokens: async () => {},
  support: {
    routeTicket,
    agentTeams: async ({ uid }) => ({ app: await isStaff(uid), teams: (await businessesOf(uid)).filter((b) => b.m.roles.includes('admin')).map((b) => b.tenantId) }),
    teamAgents: async ({ team }) => (team === APP_TEAM ? [] : adminsOf(team)),
    teamName: async ({ team }) => (team === APP_TEAM ? APP_TEAM_NAME : nameOf(team)),
    appTeamName: APP_TEAM_NAME,
    categories: { pay: 'My pay or payslip', record: 'My details or papers', leave: 'Leave', app: 'Something in the app does not work', other: 'Something else' },
  },
};

/**
 * The package shows a reported message to the staff of the whole app. Here it goes to the administrators of the business
 * it belongs to, and to nobody else. The person who was reported never sees it.
 */
export async function reportReaders(report: DocumentData): Promise<string[]> {
  const team = tenantOf(report.context);
  return team === APP_TEAM ? [] : (await adminsOf(team)).filter((uid) => uid !== report.reportedUser);
}
export const chatReportToBusiness = onDocumentCreated('chatReports/{reportId}', async (event) => {
  const report = event.data?.data();
  if (report?.app === chatOptions.app) await event.data!.ref.update({ moderatorUids: await reportReaders(report) });
});

/** The people this person may start a chat with. Employees cannot read the list of members, so the server makes it. */
export const chatPeople = onCall(async (req) => {
  const uid = requireAuth(req);
  const tenantId = id((req.data as Record<string, unknown> | undefined)?.tenantId, 'tenantId');
  const me = await requireMember(tenantId, uid, [...ROLES]);
  const all = await db.collection(`tenants/${tenantId}/members`).where('status', '==', 'active').get();
  return {
    people: all.docs.map((d) => d.data() as MemberDoc).filter((m) => m.uid !== uid && mayTalk(me.roles, m.roles))
      .map((m) => ({ uid: m.uid, name: m.displayName, roles: m.roles })).sort((x, y) => x.name.localeCompare(y.name)),
  };
});
