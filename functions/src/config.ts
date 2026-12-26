import { setGlobalOptions } from 'firebase-functions/v2';

/** All server code runs in Johannesburg, next to the database. Must match app/lib/config/env.dart. */
export const REGION = 'africa-south1';

/** Where people open eFundaHR. Null on the emulators, where the address changes with every start. */
export function appUrl(): string | null {
  const project = process.env.GCLOUD_PROJECT ?? '';
  return project.startsWith('demo-') || !project ? null : `https://${project}.web.app`;
}

setGlobalOptions({ region: REGION, maxInstances: 10 });
