import { setGlobalOptions } from 'firebase-functions/v2';

/** All server code runs in Johannesburg, next to the database. Must match app/lib/config/env.dart. */
export const REGION = 'africa-south1';

setGlobalOptions({ region: REGION, maxInstances: 10 });
