# Run it locally

No Firebase project needed. Everything runs on your computer with made-up people.

You need Flutter, Node 22 and Java 21.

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
| `limpho@demo.test` | Employee |
| `staff@demo.test` | eFundaHR staff |

The password for all of them is `Demo-Pass-2026`. They exist only in the emulator. Stopping it deletes everything.

The database is at `http://127.0.0.1:4000`. Emails are not sent; the link to set a password is printed in window 1.

## Tests

```bash
cd functions && npm test          # rules and functions, no emulator
cd ../firestore-tests && npm test # security rules, starts the emulator
cd ../app && flutter analyze && flutter test
```

## These sites

```bash
cd developer-site && npm install && npm run dev   # or docs-site
```
