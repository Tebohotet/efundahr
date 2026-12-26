# Architecture

Flutter app, Firebase behind it, and one rule that shapes everything: **the app never writes to the database**.

```
Flutter app ──reads──▶ Firestore (security rules decide)
     │
     ├──changes──▶ Cloud Functions ──▶ Firestore + audit log
     └──add only──▶ Storage (papers)

Ilapha / eFundaSA / CatholicSA servers ──HTTPS + key──▶ api function
```

## Why every change is a function

Security rules can refuse a write, but they cannot write an audit log, compare two people or keep two records in step. Functions do all three in one transaction. The only thing the app writes itself is an error log entry.

## One system for many businesses

Everything of a business is under `tenants/{tenantId}`. A person can belong to several businesses, with different roles in each. Roles are in `tenants/{t}/members/{uid}`, not in custom claims, so a change works at once.

The single claim is `platformAdmin`, for eFundaHR staff. It opens the list of businesses and the error logs. It does **not** open any business's people.

HR and procurement are [modules](/overview/tenders#one-system-two-modules) of this one system.

## Folders

| Folder | What |
| --- | --- |
| `app/` | The Flutter app. One folder per feature under `lib/features` |
| `packages/efunda_style/` | The CatholicSA look as a package |
| `functions/src/rules/` | Pure rules, no Firebase: papers, bank, identity, readiness |
| `functions/src/payroll/` | [Payroll](/overview/payroll): the calculation (pure) and the pay runs |
| `functions/src/status/` | The one list of statuses |
| `functions/src/<feature>/` | The functions themselves |
| `training/` | Makes [courses](/plug-and-play/help-and-training) from the help of the app |
| `firestore-tests/` | Security rules tests, demo data, the staff-role script |
| `docs-site/`, `developer-site/`, `docs-shared/` | These two sites and their shared design |

## Region

Firestore, Storage and functions are in `africa-south1` (Johannesburg).

## What comes next

Connecting Ilapha, eFundaSA and CatholicSA, and leave. Something new becomes a new folder in `functions/src` and `app/lib/features`, with its statuses added to the list.
