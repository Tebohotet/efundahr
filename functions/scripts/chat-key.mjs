// Makes functions/.secret.local for the emulators, once. The chat locks away the internet address and device of every
// message with this key. It is only for made-up data: the real one is in Secret Manager (FIREBASE_SETUP_CHECKLIST.md).
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';

const file = new URL('../.secret.local', import.meta.url);
if (!existsSync(file)) {
  writeFileSync(file, `CHAT_LOCATION_KEY=${randomBytes(32).toString('base64')}\n`);
  console.log('Made functions/.secret.local for the emulators.');
}
