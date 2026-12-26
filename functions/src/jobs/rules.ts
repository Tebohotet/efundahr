// Jobs and applications. Pure rules, no database.

export const JOB_PAPERS = { cv: 'CV', qualification: 'Qualifications', licence: 'Driving licence', other: 'Another document' } as const;
export type JobPaper = keyof typeof JOB_PAPERS;
export const CONTRACTS = { permanent: 'Permanent', fixed: 'Fixed term', parttime: 'Part time', casual: 'Casual' } as const;

/** How long an application is kept after the answer, in days. For a complaint about unfair treatment. A lawyer must confirm it. */
export const KEEP_DAYS = 365;

/** One line for each point. Used for what the panel scores. */
export function criteriaFrom(v: unknown): string[] | string {
  const lines = String(v ?? '').split('\n').map((x) => x.trim().replace(/^[-*•]\s*/, '')).filter(Boolean);
  if (lines.length < 1 || lines.length > 8) return 'Give 1 to 8 points that the panel scores, one on each line.';
  if (lines.some((l) => l.length > 100)) return 'A point has at most 100 characters.';
  return new Set(lines.map((l) => l.toLowerCase())).size === lines.length ? lines : 'Two points are the same.';
}

/** Scores 1 to 5, one for each point. */
export function scoresFrom(v: unknown, count: number): number[] | string {
  const s = Array.isArray(v) ? v.map(Number) : [];
  return s.length === count && s.every((n) => Number.isInteger(n) && n >= 1 && n <= 5) ? s : 'Give every point a score from 1 to 5.';
}

export interface Review {
  uid: string;
  name: string;
  /** Knows the applicant, so does not score and does not decide. */
  conflict: boolean;
  scores: number[];
  note: string | null;
}
/** The average of all scores with 1 decimal, or null without scores. */
export function average(reviews: Pick<Review, 'conflict' | 'scores'>[]): number | null {
  const all = reviews.filter((r) => !r.conflict).flatMap((r) => r.scores);
  return all.length ? Math.round((all.reduce((a, b) => a + b, 0) / all.length) * 10) / 10 : null;
}

export const applicationFolder = (jobId: string, uid: string): string => `applications/${jobId}/${uid}/`;
export function validApplicationPath(path: string, jobId: string, uid: string, kind: string): boolean {
  const folder = applicationFolder(jobId, uid);
  return path.startsWith(folder) && new RegExp(`^${kind}-\\d{10,16}\\.(pdf|jpg|png)$`).test(path.slice(folder.length));
}
