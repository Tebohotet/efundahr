// Every status in eFundaHR, in one place: its name on screen, its colour, what it means and what may come next.
// The server checks changes against this list. The app and the developer site read a generated copy:
//   npm run statuses   (writes app/assets/statuses.json and developer-site/reference/statuses.md)
// A test fails when the copies are out of date.

export type Tone = 'brass' | 'sage' | 'outline' | 'red';

export interface StatusDef {
  label: string;
  /** Colour of the Pill in the app: brass = needs attention, sage = good, outline = neutral, red = stopped. */
  tone: Tone;
  help: string;
  next: readonly string[];
}

export const STATUSES = {
  tenant: {
    trial: { label: 'Trial', tone: 'brass', help: 'Trying eFundaHR. Everything works.', next: ['active', 'suspended'] },
    active: { label: 'Active', tone: 'sage', help: 'A paying business.', next: ['suspended'] },
    suspended: { label: 'Suspended', tone: 'red', help: 'People can still read their data, but nothing can be changed. Because an invoice was not paid, the business stopped, or eFundaHR staff did it.', next: ['active'] },
  },
  member: {
    active: { label: 'Active', tone: 'sage', help: 'Can sign in to this business.', next: ['suspended'] },
    suspended: { label: 'Suspended', tone: 'red', help: 'Has no access to this business. The record stays for the audit log.', next: ['active'] },
  },
  employee: {
    draft: { label: 'Draft', tone: 'outline', help: 'Captured, or sent by another app. Nobody has checked it yet.', next: ['onboarding', 'archived'] },
    onboarding: { label: 'Onboarding', tone: 'brass', help: 'Papers and details are being collected and checked.', next: ['active', 'archived'] },
    active: { label: 'Active', tone: 'sage', help: 'Works here. Everything required was checked.', next: ['suspended', 'left'] },
    suspended: { label: 'Suspended', tone: 'red', help: 'Still employed but not at work for now.', next: ['active', 'left'] },
    left: { label: 'Left', tone: 'outline', help: 'No longer works here. Records are kept for the period the law requires.', next: ['onboarding', 'archived'] },
    archived: { label: 'Archived', tone: 'outline', help: 'Hidden from the normal lists.', next: [] },
  },
  document: {
    missing: { label: 'Missing', tone: 'brass', help: 'Nothing uploaded yet.', next: ['pending', 'not_needed'] },
    pending: { label: 'Waiting for a check', tone: 'brass', help: 'Uploaded. Someone must check it.', next: ['pending', 'verified', 'rejected', 'not_needed'] },
    verified: { label: 'Verified', tone: 'sage', help: 'Checked and accepted.', next: ['pending', 'rejected'] },
    rejected: { label: 'Not accepted', tone: 'red', help: 'Checked and turned down, with a reason.', next: ['pending', 'not_needed'] },
    not_needed: { label: 'Not needed', tone: 'outline', help: 'This person does not need this paper.', next: ['pending'] },
  },
  bank: {
    missing: { label: 'Missing', tone: 'brass', help: 'No bank details saved.', next: ['pending'] },
    pending: { label: 'Waiting for a check', tone: 'brass', help: 'Saved or changed. A second person must check it before any payment.', next: ['pending', 'verified', 'rejected'] },
    verified: { label: 'Verified', tone: 'sage', help: 'A second person compared it with the bank letter.', next: ['pending'] },
    rejected: { label: 'Not accepted', tone: 'red', help: 'Does not match the bank letter.', next: ['pending'] },
  },
  payRun: {
    draft: { label: 'Draft', tone: 'outline', help: 'Being prepared. The figures can still change.', next: ['submitted', 'cancelled'] },
    submitted: { label: 'Waiting for approval', tone: 'brass', help: 'Someone who did not prepare it must approve it or send it back.', next: ['approved', 'draft'] },
    approved: { label: 'Approved', tone: 'sage', help: 'Final. Nothing in it can change. Correct a mistake in the next pay run.', next: [] },
    cancelled: { label: 'Cancelled', tone: 'red', help: 'Stopped before approval. Nobody is paid from it.', next: [] },
  },
  time: {
    running: { label: 'At work', tone: 'sage', help: 'Clocked in, not out yet.', next: ['waiting'] },
    waiting: { label: 'Waiting for approval', tone: 'brass', help: 'A supervisor must look at it.', next: ['waiting', 'approved', 'rejected'] },
    approved: { label: 'Approved', tone: 'sage', help: 'Counts for the next pay run.', next: ['disputed'] },
    rejected: { label: 'Not accepted', tone: 'red', help: 'Does not count, with a reason. The employee can object.', next: ['waiting', 'disputed'] },
    disputed: { label: 'Objection', tone: 'red', help: 'The employee does not agree. A supervisor must look again.', next: ['approved', 'rejected'] },
  },
  job: {
    draft: { label: 'Draft', tone: 'outline', help: 'Only you see it.', next: ['open', 'cancelled'] },
    open: { label: 'Open', tone: 'sage', help: 'Everybody can see it and apply until the closing date.', next: ['closed', 'filled', 'cancelled'] },
    closed: { label: 'Closed', tone: 'brass', help: 'Nobody can apply any more. The panel looks at the applications.', next: ['open', 'filled', 'cancelled'] },
    filled: { label: 'Filled', tone: 'outline', help: 'Somebody accepted the offer.', next: [] },
    cancelled: { label: 'Cancelled', tone: 'red', help: 'Nobody will be appointed.', next: [] },
  },
  application: {
    draft: { label: 'Not sent yet', tone: 'outline', help: 'The applicant is still busy. The business cannot see it.', next: ['submitted', 'withdrawn'] },
    submitted: { label: 'Sent', tone: 'brass', help: 'The panel must look at it.', next: ['shortlisted', 'interview', 'unsuccessful', 'withdrawn'] },
    shortlisted: { label: 'On the shortlist', tone: 'sage', help: 'One of the best applications.', next: ['interview', 'offered', 'unsuccessful', 'withdrawn'] },
    interview: { label: 'Interview', tone: 'brass', help: 'Invited for an interview.', next: ['interview', 'offered', 'unsuccessful', 'withdrawn'] },
    offered: { label: 'Offer', tone: 'brass', help: 'The applicant must answer the offer.', next: ['hired', 'unsuccessful', 'withdrawn'] },
    hired: { label: 'Accepted', tone: 'sage', help: 'Accepted the offer. The record of the employee is made.', next: [] },
    unsuccessful: { label: 'Not successful', tone: 'outline', help: 'Somebody else was chosen, or the application did not fit.', next: [] },
    withdrawn: { label: 'Withdrawn', tone: 'outline', help: 'The applicant stopped. The files are deleted.', next: [] },
  },
  tender: {
    draft: { label: 'Draft', tone: 'outline', help: 'Only your business sees it.', next: ['open', 'cancelled'] },
    open: { label: 'Open', tone: 'sage', help: 'Suppliers can bid until the closing time. Nobody sees the bids.', next: ['closed', 'evaluation', 'cancelled'] },
    closed: { label: 'Closed', tone: 'brass', help: 'The closing time is over. Two people must open the bids.', next: ['evaluation', 'cancelled'] },
    evaluation: { label: 'Comparing bids', tone: 'brass', help: 'The panel scores the bids. Then somebody proposes the winner.', next: ['proposed', 'cancelled'] },
    proposed: { label: 'Waiting for approval', tone: 'brass', help: 'An administrator who did not propose the winner must approve it.', next: ['awarded', 'evaluation'] },
    awarded: { label: 'Awarded', tone: 'sage', help: 'A supplier was chosen, and all bidders know it.', next: [] },
    cancelled: { label: 'Cancelled', tone: 'red', help: 'Nobody will be chosen.', next: [] },
  },
  quote: {
    open: { label: 'Asking', tone: 'brass', help: 'Suppliers can answer until the last day. Nobody sees a price yet.', next: ['comparing', 'cancelled'] },
    comparing: { label: 'Compare', tone: 'brass', help: 'The prices are open. Nobody can answer any more. Choose one.', next: ['chosen', 'cancelled'] },
    chosen: { label: 'Chosen', tone: 'sage', help: 'A supplier was chosen. Now make the contract, or the payment when there is an invoice.', next: [] },
    cancelled: { label: 'Cancelled', tone: 'red', help: 'Nobody was chosen.', next: [] },
  },
  bid: {
    intent: { label: 'Planning to bid', tone: 'outline', help: 'You get messages about changes and answers. Nothing was sent yet.', next: ['submitted', 'withdrawn', 'stopped'] },
    submitted: { label: 'Sent', tone: 'brass', help: 'Your bid takes part. The business sees it after the closing time.', next: ['submitted', 'withdrawn', 'awarded', 'unsuccessful', 'stopped'] },
    withdrawn: { label: 'Taken back', tone: 'outline', help: 'The files are deleted. You can bid again until the closing time.', next: ['intent', 'submitted'] },
    awarded: { label: 'Chosen', tone: 'sage', help: 'The business chose this bid. Wait for the contract or the order.', next: [] },
    unsuccessful: { label: 'Not successful', tone: 'outline', help: 'Another bid was chosen, or this one did not meet the requirements.', next: [] },
    stopped: { label: 'Tender cancelled', tone: 'red', help: 'The business stopped this tender.', next: [] },
  },
  contract: {
    draft: { label: 'Draft', tone: 'outline', help: 'Being prepared. The supplier does not see it.', next: ['submitted', 'stopped'] },
    submitted: { label: 'Waiting for approval', tone: 'brass', help: 'An administrator who did not prepare it must approve it or send it back.', next: ['active', 'draft', 'stopped'] },
    active: { label: 'Running', tone: 'sage', help: 'Work can be sent, confirmed and paid.', next: ['ended', 'stopped'] },
    ended: { label: 'Ended', tone: 'outline', help: 'The last day is over. Work from before the end can still be sent for 60 days.', next: [] },
    stopped: { label: 'Stopped', tone: 'red', help: 'Stopped before the end. Work from before that day can still be sent for 60 days.', next: [] },
  },
  work: {
    waiting: { label: 'Waiting for a check', tone: 'brass', help: 'The supplier says that it is done. Somebody of the business must confirm it.', next: ['confirmed', 'rejected'] },
    confirmed: { label: 'Confirmed', tone: 'sage', help: 'It was done. There is a payment for it.', next: ['waiting'] },
    rejected: { label: 'Not confirmed', tone: 'red', help: 'Not done, or not as agreed, with a reason. It can be sent again.', next: [] },
  },
  fleet: {
    active: { label: 'In use', tone: 'sage', help: 'Can be put on a trip when all papers are in order.', next: ['blocked'] },
    blocked: { label: 'Blocked', tone: 'red', help: 'This driver or vehicle cannot be put on a trip.', next: ['active'] },
  },
  trip: {
    planned: { label: 'Waiting for the driver', tone: 'brass', help: 'The driver must accept it.', next: ['accepted', 'declined', 'cancelled'] },
    accepted: { label: 'Accepted', tone: 'sage', help: 'The driver comes. A change needs a new answer of the driver.', next: ['planned', 'declined', 'done', 'cancelled'] },
    declined: { label: 'Driver cannot', tone: 'red', help: 'Choose another driver.', next: ['planned', 'cancelled'] },
    done: { label: 'Done', tone: 'outline', help: 'The driver said who rode.', next: [] },
    cancelled: { label: 'Cancelled', tone: 'red', help: 'Nobody is picked up.', next: [] },
  },
  payee: {
    active: { label: 'Active', tone: 'sage', help: 'Can be paid when the bank details are checked.', next: ['blocked'] },
    blocked: { label: 'Blocked', tone: 'red', help: 'Nothing is paid to this supplier or person.', next: ['active'] },
  },
  payment: {
    draft: { label: 'Draft', tone: 'outline', help: 'Being prepared. Send it for approval when it is complete.', next: ['submitted', 'cancelled'] },
    submitted: { label: 'Waiting for approval', tone: 'brass', help: 'Somebody who did not prepare it must approve it or send it back.', next: ['approved', 'draft', 'cancelled'] },
    approved: { label: 'Approved, to pay', tone: 'brass', help: 'Goes into the next bank file, when the bank details are checked.', next: ['paid', 'cancelled'] },
    paid: { label: 'Paid', tone: 'sage', help: 'Somebody confirmed that the bank paid it.', next: ['approved'] },
    cancelled: { label: 'Cancelled', tone: 'red', help: 'Will not be paid.', next: [] },
  },
  invoice: {
    open: { label: 'To pay', tone: 'brass', help: 'Pay it before the last day, online or by EFT.', next: ['paid', 'void'] },
    paid: { label: 'Paid', tone: 'sage', help: 'Thank you.', next: [] },
    void: { label: 'Cancelled', tone: 'outline', help: 'You do not have to pay it.', next: [] },
  },
  emp201: {
    open: { label: 'To send', tone: 'brass', help: 'Not declared to SARS yet. More pay runs can still be added to this month.', next: ['declared', 'paid'] },
    declared: { label: 'Sent, to pay', tone: 'brass', help: 'Sent on eFiling. SARS must still be paid.', next: ['paid', 'changed', 'declared'] },
    paid: { label: 'Paid', tone: 'sage', help: 'Sent and paid, or there was nothing to pay.', next: ['changed', 'declared'] },
    changed: { label: 'Send again', tone: 'red', help: 'The figures changed after the declaration was sent. SARS needs a corrected one.', next: ['declared', 'paid'] },
  },
} as const satisfies Record<string, Record<string, StatusDef>>;

export type StatusGroup = keyof typeof STATUSES;
export type StatusOf<G extends StatusGroup> = keyof (typeof STATUSES)[G] & string;

const group = (g: StatusGroup) => STATUSES[g] as Record<string, StatusDef>;

export const isStatus = <G extends StatusGroup>(g: G, v: unknown): v is StatusOf<G> => typeof v === 'string' && Object.hasOwn(STATUSES[g], v);

/** Why this change is not allowed, or null when it is fine. */
export function changeProblem(g: StatusGroup, from: string, to: string): string | null {
  const a = group(g)[from];
  const b = group(g)[to];
  if (!a || !b) return `Unknown ${g} status.`;
  if (a.next.includes(to)) return null;
  return from === to ? `It is already ${b.label}.` : `${a.label} cannot change to ${b.label}.`;
}
