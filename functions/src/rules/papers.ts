// The papers an employee needs and where each stands. paperState, paperGaps and validPaperPath follow Ilapha
// (functions/src/rules/papers.ts) and mean the same as DocRecord.statusOn in efunda_docs, which the app shows.

export interface PaperKind {
  id: string;
  label: string;
  expires: boolean;
}

/** Keep in step with app/lib/models/paper_kinds.dart (a test compares them). */
export const EMPLOYEE_PAPERS: readonly PaperKind[] = [
  { id: 'id', label: 'ID or passport', expires: false },
  { id: 'workPermit', label: 'Work permit or visa', expires: true },
  { id: 'contract', label: 'Signed contract', expires: false },
  { id: 'bankLetter', label: 'Bank confirmation letter', expires: false },
  { id: 'taxLetter', label: 'SARS tax number letter', expires: false },
  { id: 'address', label: 'Proof of address', expires: false },
  { id: 'qualification', label: 'Qualification', expires: false },
];

export const isPaperKind = (k: unknown): k is string => EMPLOYEE_PAPERS.some((p) => p.id === k);
export const paperLabel = (k: string): string => EMPLOYEE_PAPERS.find((p) => p.id === k)?.label ?? k;

/** Papers that must be in order before someone becomes active. A passport holder also needs a work permit. */
export const requiredPapers = (idType: string | undefined): string[] =>
  idType === 'passport' ? ['id', 'workPermit', 'contract', 'bankLetter'] : ['id', 'contract', 'bankLetter'];

export type PaperState = 'missing' | 'waiting' | 'verified' | 'expired' | 'rejected' | 'not_needed';

export function paperState(stored: string | undefined, expires: string | undefined, today: string): PaperState {
  if (stored === 'verified') return expires && expires < today ? 'expired' : 'verified';
  if (stored === 'pending') return 'waiting';
  return stored === 'rejected' || stored === 'not_needed' ? stored : 'missing';
}

export interface PaperMaps {
  checks?: Record<string, string>;
  checkExpires?: Record<string, string>;
}

export function paperGaps(required: string[], d: PaperMaps, today: string): { kind: string; state: PaperState }[] {
  return required
    .map((kind) => ({ kind, state: paperState(d.checks?.[kind], d.checkExpires?.[kind], today) }))
    .filter((g) => g.state !== 'verified' && g.state !== 'not_needed');
}

export const paperFolder = (tenantId: string, employeeId: string): string => `tenants/${tenantId}/employees/${employeeId}/documents/`;

/** True when the path is this paper's own place, e.g. .../documents/contract-1765000000000.pdf */
export function validPaperPath(path: string, tenantId: string, employeeId: string, kind: string): boolean {
  const folder = paperFolder(tenantId, employeeId);
  return path.startsWith(folder) && new RegExp(`^${kind}-\\d{10,16}\\.(pdf|jpg|png)$`).test(path.slice(folder.length));
}

export const PAPER_MAX_BYTES = 10 * 1024 * 1024;

/** What a file really is, from its first bytes, so a renamed file is refused. */
export function sniffType(b: Uint8Array): string | null {
  const starts = (...x: number[]) => x.every((v, i) => b[i] === v);
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) return 'application/pdf';
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  return null;
}
