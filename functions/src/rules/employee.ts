import { paperGaps, paperLabel, requiredPapers, type PaperMaps } from './papers';

/** What someone is to the business. It decides later whether they are on the payroll. */
export const WORKER_TYPES = ['employee', 'contractor', 'commission_driver', 'clergy_volunteer'] as const;
export type WorkerType = (typeof WORKER_TYPES)[number];

/** The apps a person can come from. 'manual' = captured in eFundaHR. */
export const SOURCES = ['manual', 'efundasa', 'catholicsa', 'ilapha', 'other'] as const;

/** How the hours of somebody are kept. Set by an administrator. */
export interface TimeSettings {
  /** Clocks in and out. With pay per hour these hours are paid; with a salary they are only a check. */
  clock: boolean;
  /** The work can be counted, for example answered questions. */
  proof: boolean;
  /** Normally works on Sundays: then a Sunday hour is 1.5 times instead of double. */
  sundays: boolean;
}

export interface EmployeeFacts extends PaperMaps {
  occupation?: string | null;
  startDate?: string | null;
  idType?: string;
  hasTaxNumber?: boolean;
  bank?: { status?: string };
}

/** One thing that is still open, and who has to do it: the person, or the business. */
export interface OpenItem {
  text: string;
  who: 'person' | 'business';
}

export interface Readiness {
  open: OpenItem[];
  /** Must be fixed before the person can become active. */
  blockers: string[];
  /** Should be fixed, but does not stop anything. */
  warnings: string[];
}

const STATE_WORDS: Record<string, string> = {
  missing: 'is missing', waiting: 'is waiting for a check', expired: 'has expired', rejected: 'was not accepted',
};

/**
 * What is still open before someone can become active. A missing tax number is only a warning: SARS lets people
 * start work without one, and holding back wages for it would break the BCEA pay date.
 * The app shows the same list: openItems in app/lib/models/open_items.dart. Both are tested with test-vectors/open-items.json.
 */
export function readiness(e: EmployeeFacts, today: string): Readiness {
  const open: OpenItem[] = [];
  const add = (who: OpenItem['who'], text: string) => open.push({ who, text });
  const warnings: string[] = [];
  if (!e.occupation) add('business', 'Occupation is missing.');
  if (!e.startDate) add('business', 'Start date is missing.');
  if (!e.idType) add('person', 'ID or passport number is missing.');
  for (const g of paperGaps(requiredPapers(e.idType), e, today)) {
    // The business gives the contract; the other papers come from the person.
    add(g.state === 'waiting' || g.kind === 'contract' ? 'business' : 'person', `${paperLabel(g.kind)} ${STATE_WORDS[g.state]}.`);
  }
  const bank = e.bank?.status ?? 'missing';
  if (bank !== 'verified') {
    add(bank === 'pending' ? 'business' : 'person', bank === 'pending' ? 'Bank details are waiting for a check.' : bank === 'rejected' ? 'Bank details were not accepted.' : 'Bank details are missing.');
  }
  if (!e.hasTaxNumber) warnings.push('No tax number yet. Register the person with SARS before the next EMP501.');
  return { open, blockers: open.map((o) => o.text), warnings };
}
