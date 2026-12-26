// Fills functions/.secret.local for the emulators, once. CHAT_LOCATION_KEY locks away the internet address and device of every
// chat message, and PAYSTACK_SECRET_KEY is for our own fees. These are only for made-up data: the real ones are in Secret
// Manager (FIREBASE_SETUP_CHECKLIST.md). To try the test mode of Paystack here, replace "none" by your sk_test_ key.
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

const file = new URL('../.secret.local', import.meta.url);
const now = existsSync(file) ? readFileSync(file, 'utf8') : '';
const wanted = { CHAT_LOCATION_KEY: () => randomBytes(32).toString('base64'), PAYSTACK_SECRET_KEY: () => 'none' };
for (const [name, make] of Object.entries(wanted)) {
  if (new RegExp(`^${name}=`, 'm').test(now)) continue;
  appendFileSync(file, `${now && !now.endsWith('\n') ? '\n' : ''}${name}=${make()}\n`);
  console.log(`Added ${name} to functions/.secret.local for the emulators.`);
}
