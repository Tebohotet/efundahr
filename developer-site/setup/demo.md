# The demo

The public demo is the project `efundahr-demo`: **Try as...** without an account, on made-up data that is wiped and made again every night. The code is in `functions/src/demo` and `app/lib/features/demo`. Everything that is different there starts with `isDemo()` (`functions/src/lib/demoMode.ts`) or `Env.isDemo`.

## Make the project, once

In the Firebase console:

1. **Add project**, id `efundahr-demo`. Upgrade to Blaze and set a budget alert.
2. **Authentication** → Sign-in method: switch on **Anonymous**, and nothing else. With email switched off, Firebase cannot send an email either.
3. **Firestore** and **Storage**, both in `africa-south1`.

Then in Git Bash:

```bash
cd /c/eFundaSA/efundahr/app
dart pub global run flutterfire_cli:flutterfire configure --project=efundahr-demo --out=lib/firebase_options_demo.dart --platforms=web
cd ..
node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64'))" | firebase functions:secrets:set CHAT_LOCATION_KEY --data-file=- --project efundahr-demo
printf none | firebase functions:secrets:set PAYSTACK_SECRET_KEY --data-file=- --project efundahr-demo
```

`none` means that **Pay online** has no payment page.

## Deploy

```bash
(cd app && flutter build web --release --dart-define=APP_ENV=demo --output=build/web-demo)
firebase deploy --config firebase.demo.json --project efundahr-demo
```

Always with `--config firebase.demo.json`. It takes the app from `build/web-demo`, so a build for the demo never lands on dev, and it closes Storage for uploads.

## Fill it the first time

Google Cloud console → **Cloud Scheduler** → project `efundahr-demo` → `firebase-schedule-demoNightly-europe-west1` → **Force run**. It takes a minute or two. After that it runs every night at 03:15.

## The keys for iLapha

Firebase console → Firestore → `demoKeys`. Each business has a document with the field `key`. Only the owner of the project can read it, and it survives the nightly wipe. To replace a key, delete the document and run the job again.

Never put a key in a chat or in the code.

| Business | Id |
| --- | --- |
| eFundaSA (iLapha platform) | `demo-efundasa` |
| Demo Cabs (made up) | `demo-cabs` |
| Corner Spaza (made up) | `demo-spaza` |

The people of the starting data have an `externalRef` that is the same every day:

| Business | Paid every month | Being checked | Papers to do | Role ended |
| --- | --- | --- | --- | --- |
| `demo-efundasa` | `efundasa-1`, `efundasa-2` | `efundasa-3` | `efundasa-4` | `efundasa-5` |
| `demo-cabs` | `cabs-1`, `cabs-2`, `cabs-3` | `cabs-4` | `cabs-5` | `cabs-6` |
| `demo-spaza` | `spaza-1` | `spaza-2` | `spaza-3` | `spaza-4` |

## What is different in the API

- `link` of a person opens the demo as that person: `https://efundahr-demo.web.app/#/try/{business}/{id}`.
- At most 300 new people and 300 payments a day for each key. After that `429` with `resource-exhausted`. All visitors of the other app share the key, so that app needs its own limit for each visitor.
- An invited person gets no email.
- Everything that was sent is gone after 03:15, so a person or payment from yesterday gives `404`.

Everything else is the same code as on dev and live.

## Safety

- `wipeDemo` and `seedDemo` refuse to run when the project is not exactly `efundahr-demo`. There is a test for it.
- The past pay runs are made by the real functions. When the tax tables of a new year are missing, the demo starts without them and writes an error in the logs.
- One visitor may do 300 changes a day, with 20 people, 20 payments and 5 pay runs. One internet address may start 60 times a day.
