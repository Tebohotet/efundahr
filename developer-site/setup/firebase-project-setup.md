<!-- Copy of FIREBASE_SETUP_CHECKLIST.md in the repo root. Change that one, then copy it here. -->
# New Firebase project

Do this once for `efundahr-dev`, and again for `efundahr-prod` when you go live. Based on what the CatholicSA dev
project needed. The commands show dev.

Project ids and site names are unique across all of Firebase. If one is taken, choose another and change it in
`.firebaserc`, `.github/workflows/deploy.yml` and `app/lib/config/env.dart`.

## 1. Create the project

- Firebase console: **Add project**, id `efundahr-dev`. Upgrade to the Blaze plan and set a budget alert.
- **Firestore Database**: create, Native mode, location **africa-south1**. The location can never be changed.
- **Storage**: get started, location **africa-south1**.
- **Authentication**: switch on Email/Password and Google.
- **Authentication → Settings → User actions**: switch off "Enable create (sign-up)", so that only administrators add
  people. If the option is not there, it needs the Identity Platform upgrade; a person who signs up alone still sees
  nothing without access.

## 2. Connect the app

```bash
dart pub global activate flutterfire_cli
cd app
dart pub global run flutterfire_cli:flutterfire configure --project=efundahr-dev --out=lib/firebase_options_dev.dart --platforms=android,web,windows
cd ..
git restore app/android firebase.json
rm -f app/android/app/google-services.json app/firebase.json
git status
```

Only `app/lib/firebase_options_dev.dart` may be left as changed. The other files that the tool makes must go: with
`google-services.json` Android starts the dev project before the app chooses between dev, live and the emulators, and then
stops with "duplicate-app".

## 3. Create the hosting sites

```bash
firebase hosting:sites:create efundahr-dev-docs --project efundahr-dev
firebase hosting:sites:create efundahr-dev-developer --project efundahr-dev
```

For live the names are `efundahr-docs` and `efundahr-developer`.

## 4. The keys of the chat and of Paystack

Once for each project, before the first deploy. It goes straight from a random generator into Secret Manager, so nobody
sees it. Never do it again for the same project: what was sealed with the old key can then not be read any more.

```bash
node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64'))" | firebase functions:secrets:set CHAT_LOCATION_KEY --data-file=- --project efundahr-dev
```

The key of Paystack, for our own fees. Without an account yet, use the word `none`: then businesses pay by EFT.

```bash
printf none | firebase functions:secrets:set PAYSTACK_SECRET_KEY --data-file=- --project efundahr-dev
```

With an account: run `firebase functions:secrets:set PAYSTACK_SECRET_KEY --project efundahr-dev` and paste the key when it
asks. Use `sk_test_...` for dev and `sk_live_...` only for live. Never put it in a file, a chat or Git. After the deploy, set the webhook in Paystack to
`https://africa-south1-efundahr-dev.cloudfunctions.net/paystackHook`.

## 5. First deploy, from your own computer

```bash
(cd functions && npm ci)
(cd docs-site && npm install && npm run build)
(cd developer-site && npm install && npm run build)
(cd app && flutter build web --release)
firebase deploy --project efundahr-dev
```

Say **yes** when it asks to let Storage rules read Firestore. Without that every upload is refused.

If it says a function's service agent is still being created, wait a few minutes and run the last line again.

## 6. Make yourself eFundaHR staff

1. Sign in once in the app, so that your account exists (add yourself first under Authentication → Users).
2. Console → Project settings → Service accounts → **Generate new private key**. Save it outside the repo, for example
   `C:\eFundaSA\keys\efundahr-dev.json`. Never commit it or paste it in a chat.
3. Git Bash:

```bash
cd firestore-tests && npm install
export GOOGLE_APPLICATION_CREDENTIALS=/c/eFundaSA/keys/efundahr-dev.json
npm run set-platform-admin -- --project efundahr-dev --email you@example.com
```

If it says that the account may not manage users, open IAM in the Google Cloud console and give the account it names the
role **Firebase Authentication Admin**. Wait two minutes and run it again.

Sign out and in again. **eFundaHR staff** appears, where you add the first business.

## 7. Signing people in from a partner app (iLapha)

Only when you connect a [partner app](/api/partner-apps). Our server signs the session, and needs one permission for that:

1. Open the [IAM Service Account Credentials API](https://console.cloud.google.com/apis/library/iamcredentials.googleapis.com), choose this project at the top, and choose **Enable**.
2. Open [IAM](https://console.cloud.google.com/iam-admin/iam) and find the account that ends in `-compute@developer.gserviceaccount.com`.
3. Choose the pencil, **Add another role**, **Service Account Token Creator**, and **Save**. Wait two minutes.

Without it, opening eFundaHR from the partner fails, and the log of `ssoStart` says "No session made".

## 8. Automatic deploys (when you want them)

1. Make a service account for GitHub with the roles **Editor**, **Cloud Functions Admin**, **Cloud Run Admin**,
   **Service Account User**, **Secret Manager Admin** and **Firebase Rules Admin**.
2. `gh secret set FIREBASE_SERVICE_ACCOUNT_DEV < key.json`, then delete the key file.
3. While `efunda_core` is a private repo: `gh secret set PACKAGES_TOKEN`, with a token that can only read that repo.
4. Push to `develop`. The first runs often fail on one missing permission; the error names it. Add it and run again.

## Before real people are added

- App Check on, for Firestore, Storage and Functions
- Daily Firestore backups on
- Terms for businesses, with a link, before sign-up is opened under **Prices**
- Operator agreement, privacy notice and the notice of the chat checked by a lawyer
- At least two administrators in every business
