# Run it locally

No Firebase project needed. Everything runs on your computer with made-up people.

You need Flutter, Java 21 and Node 22 or newer. Newer than 22 gives an `EBADENGINE` warning, because the functions run on 22 in the cloud. It is safe to ignore.

## Once

```bash
cd /c/eFundaSA/efundahr/app
cp pubspec_overrides.yaml.example pubspec_overrides.yaml   # use your local efunda_core and efunda_docs
flutter create . --project-name efundahr --org com.efundasa --platforms=web,windows,android
flutter pub get

cd ../functions && npm install
cd ../firestore-tests && npm install
```

`flutter create` adds the `web`, `windows` and `android` folders and leaves the existing files alone.

## Every time

```bash
# Window 1
cd /c/eFundaSA/efundahr/firestore-tests && npm run emulators

# Window 2, when window 1 says "All emulators ready"
cd /c/eFundaSA/efundahr/firestore-tests && npm run seed
cd ../app && flutter run -d chrome --dart-define=USE_EMULATORS=true
```

| Login | Is |
| --- | --- |
| `hr@demo.test` | Administrator |
| `boss@demo.test` | Second administrator, to approve bank details |
| `payroll@demo.test` | Payroll officer |
| `approver@demo.test` | Approver of pay runs |
| `accountant@demo.test` | Accountant (viewer) |
| `limpho@demo.test`, `thandi@demo.test` | Employees |
| `johan@demo.test` | Employee, paid per hour, clocks in and out |
| `buyer@demo.test` | Procurement officer |
| `zandi@demo.test` | No business. Applies for the demo job, and can bid |
| `ben@demo.test` | A supplier who already bid |
| `staff@demo.test` | eFundaHR staff |

`npm run seed -- close` ends the closing time of the demo tender, so that you can open the bids at once.

Sunrise Academy has an invoice of eFundaHR, and made-up prices let you try **Start with your business**.

The password for all of them is `Demo-Pass-2026`. They exist only in the emulator. Stopping it deletes everything.

Thandi (salary) and Johan (per hour) can be paid, so you can try a pay run at once.

The chat works too. The first `npm run emulators` makes a key for it in `functions/.secret.local`, which Git ignores.

The database is at `http://127.0.0.1:4000`. Emails are not sent; the link to set a password is printed in window 1.

## Tests

See [Tests](/contributing/tests).

## These sites

```bash
cd developer-site && npm install && npm run dev   # or docs-site
```
