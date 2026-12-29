# Environments

| | Live | Dev |
| --- | --- | --- |
| Branch | `main` | `develop` |
| Firebase project | `efundahr-prod` | `efundahr-dev` |
| GitHub secret | `FIREBASE_SERVICE_ACCOUNT` | `FIREBASE_SERVICE_ACCOUNT_DEV` |
| Data | Real people | Made-up people only |

A push to either branch runs all tests and then deploys the app, functions, rules and both documentation sites (`.github/workflows/deploy.yml`).

The build is told which one it is with `--dart-define=APP_ENV=prod`. Without it the app uses dev, so a build cannot reach real people by accident. Everything except live shows a **TEST** label.

A public [demo](/setup/demo) has a project of its own, `efundahr-demo`. You deploy it by hand, with its own config file.

Another way needs no project at all: the [local emulators](/setup/run-locally).

## Addresses

| Site | Live | Dev |
| --- | --- | --- |
| App | `efundahr-prod.web.app` | `efundahr-dev.web.app` |
| User docs | `efundahr-docs.web.app` | `efundahr-dev-docs.web.app` |
| Developer docs | `efundahr-developer.web.app` | `efundahr-dev-developer.web.app` |

The links between the app and the two sites follow the same choice: only a build for live (`APP_ENV=prod`, or `main` on GitHub) links to the live sites.

The live names are planned and do not exist yet. Site names are unique across all of Firebase, so if one is taken, choose another and change it in `.firebaserc`, `app/lib/config/env.dart` and the two `config.mts` files. Custom domains are added in the Firebase console under Hosting.
