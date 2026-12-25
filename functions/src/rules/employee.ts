import { paperGaps, paperLabel, requiredPapers, type PaperMaps } from './papers';

/** What someone is to the business. It decides later whether they are on the payroll. */
export const WORKER_TYPES = ['employee', 'contractor', 'commission_driver', 'clergy_volunteer'] as const;
export type WorkerType = (typeof WORKER_TYPES)[number];

/** The apps a person can come from. 'manual' = captured in eFundaHR. */
export const SOURCES = ['manual', 'efundasa', 'catholicsa', 'ilapha', 'other'] as const;

export interface EmployeeFacts extends PaperMaps {
  occupation?: string | null;
  startDate?: string | null;
  idType?: string;
  hasTaxNumber?: boolean;
  bank?: { status?: string };
}

export interface Readiness {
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
 */
export function readiness(e: EmployeeFacts, today: string): Readiness {
  const blockers: string[] = [];
  const warnings: string[] = [];
  if (!e.occupation) blockers.push('Occupation is missing.');
  if (!e.startDate) blockers.push('Start date is missing.');
  if (!e.idType) blockers.push('ID or passport number is missing.');
  for (const g of paperGaps(requiredPapers(e.idType), e, today)) blockers.push(`${paperLabel(g.kind)} ${STATE_WORDS[g.state]}.`);
  if (e.bank?.status !== 'verified') blockers.push('Bank details are not checked yet.');
  if (!e.hasTaxNumber) warnings.push('No tax number yet. Register the person with SARS before the next EMP501.');
  return { blockers, warnings };
}
