# Environments

| | Live | Dev |
| --- | --- | --- |
| Branch | `main` | `develop` |
| Firebase project | `efundahr-prod` | `efundahr-dev` |
| GitHub secret | `FIREBASE_SERVICE_ACCOUNT` | `FIREBASE_SERVICE_ACCOUNT_DEV` |
| Data | Real people | Made-up people only |

A push to either branch runs all tests and then deploys the app, functions, rules and both documentation sites (`.github/workflows/deploy.yml`).

The build is told which one it is with `--dart-define=APP_ENV=prod`. Without it the app uses dev, so a build cannot reach real people by accident. Everything except live shows a **TEST** label.

A third way needs no project at all: the [local emulators](/setup/run-locally).

## Addresses

| Site | Live | Dev |
| --- | --- | --- |
| App | `efundahr-prod.web.app` | `efundahr-dev.web.app` |
| User docs | `efundahr-docs.web.app` | `efundahr-dev-docs.web.app` |
| Developer docs | `efundahr-developer.web.app` | `efundahr-dev-developer.web.app` |

These are the planned names. Site names are unique across all of Firebase, so if one is taken, choose another and change it in `.firebaserc`, `app/lib/config/env.dart` and the two `config.mts` files. Custom domains are added in the Firebase console under Hosting.
