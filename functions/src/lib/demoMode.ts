// The public demo (project efundahr-demo). Everything that is different there starts with isDemo(), so dev and live never change.
import { HttpsError } from 'firebase-functions/v2/https';
import { db } from './db';
import { todaySA } from './time';

export const DEMO_PROJECT = 'efundahr-demo';

export function projectId(): string {
  if (process.env.GCLOUD_PROJECT) return process.env.GCLOUD_PROJECT;
  try {
    return (JSON.parse(process.env.FIREBASE_CONFIG ?? '{}') as { projectId?: string }).projectId ?? '';
  } catch {
    return '';
  }
}
export const isDemo = (): boolean => projectId() === DEMO_PROJECT;

/** For what would break the demo for the next visitor. */
export function notInDemo(why = 'This is switched off in the demo.'): void {
  if (isDemo()) throw new HttpsError('failed-precondition', why);
}

/** A day, for one visitor. The API has its own, because all visitors of another app share its key. */
export const DEMO_LIMITS = { changes: 300, people: 20, payments: 20, payRuns: 5 } as const;
export const DEMO_API_LIMIT = 300;
/** Starts a day from one internet address. A mobile network puts many people behind one, so not too low. */
export const DEMO_STARTS = 60;

/** Counts, and stops at the limit. Does nothing outside the demo, and not for the people of the starting data. */
export async function demoCount(who: string, what: string, max: number): Promise<void> {
  if (!isDemo() || who.startsWith('seed_')) return;
  const ref = db.doc(`demoLimits/${todaySA()}_${what}_${who}`);
  await db.runTransaction(async (tx) => {
    const n = Number((await tx.get(ref)).data()?.count ?? 0);
    if (n >= max) throw new HttpsError('resource-exhausted', 'That is enough for one day in the demo. Everything starts again tomorrow at 03:15.');
    tx.set(ref, { count: n + 1 });
  });
}
export const demoLimit = (uid: string, what: keyof typeof DEMO_LIMITS) => demoCount(uid, what, DEMO_LIMITS[what]);
