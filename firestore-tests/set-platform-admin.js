// Gives (or takes away) the platform-staff role: the Super Admin hub in the app (all
// businesses, error logs). Only for eFundaHR staff, never for a client. It gives no access to a business's people.
//
// Git Bash, from firestore-tests:
//   export GOOGLE_APPLICATION_CREDENTIALS=/c/eFundaSA/keys/efundahr-dev.json
//   npm run set-platform-admin -- --project efundahr-dev --email you@example.com
//   npm run set-platform-admin -- --project efundahr-dev --email you@example.com --remove yes
//
// The person must sign out and in again (or wait up to an hour) before the change shows.
import { readFileSync } from 'node:fs';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const a = process.argv.slice(2);
const o = {};
for (let i = 0; i < a.length; i += 2) o[a[i].replace(/^--/, '')] = a[i + 1];
if (!o.project || !o.email) {
  console.error('Usage: npm run set-platform-admin -- --project <id> --email <email> [--remove yes]');
  process.exit(1);
}
if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error('Emulator variables are set; the demo owner already has this role after npm run seed.');
}
const keyFile = process.env.GOOGLE_APPLICATION_CREDENTIALS;
if (!keyFile) throw new Error('Set GOOGLE_APPLICATION_CREDENTIALS to the service-account key file.');
const { project_id: keyProject, client_email: account } = JSON.parse(readFileSync(keyFile, 'utf8'));
if (keyProject !== o.project) throw new Error(`The key file is for "${keyProject}", not "${o.project}".`);

initializeApp({ credential: applicationDefault(), projectId: o.project });
const auth = getAuth();
const user = await auth.getUserByEmail(o.email.trim().toLowerCase()).catch((e) => {
  if (e.code === 'auth/user-not-found') {
    console.error(`${o.email} has no account in ${o.project}. Add it first: Firebase console, Authentication, Users, Add user.`);
  } else if (e.code === 'auth/insufficient-permission') {
    console.error(`The key belongs to ${account}. That account may not manage users in ${o.project}.
Open https://console.cloud.google.com/iam-admin/iam?project=${o.project}
Give ${account} the role "Firebase Authentication Admin", wait two minutes and run this again.`);
  } else {
    console.error(`${e.code ?? ''} ${e.message}`);
  }
  process.exit(1);
});
const claims = { ...(user.customClaims ?? {}) };
if (o.remove === 'yes') delete claims.platformAdmin;
else claims.platformAdmin = true;
await auth.setCustomUserClaims(user.uid, claims);
console.log(`${o.email} (${user.uid}) in ${o.project}: platform staff = ${o.remove === 'yes' ? 'no' : 'yes'}`);
