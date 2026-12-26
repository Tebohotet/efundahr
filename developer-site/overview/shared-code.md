# Shared code

Look here before writing something new.

## Used as packages

| Package | What eFundaHR uses |
| --- | --- |
| `efunda_core` | `AppLog`, `LogsView`, `ShellDestination`, `ProfileMenuItem` |
| `efunda_docs` | `pickDocument`, `openSecureDoc`, `DocChecklist`, `DocRecord` |
| `efunda_chat`, `efunda_chat_functions` | The whole [chat](/overview/chat), with rules of our own |
| `efunda_style` (in this repo) | `SidePanels`, `HelpView`, `AppFrame`, `AppPageHeader`, `AppLogo`, `efundaTheme`, `SectionLabel`, `Pill`, `AdminMenuCard`, `AdminSectionHost` |

`efunda_style` keeps CatholicSA's own names, so CatholicSA can switch to it by changing imports. `EfundaShell` from `efunda_core` is not used: it has a side menu on wide screens, and CatholicSA has a bar at the bottom.

## Taken over from another app

Server code cannot be shared as a package yet, so these were copied. The file headers say where they came from. When you fix a bug in one, fix the other.

| Here | From |
| --- | --- |
| `functions/src/lib/audit.ts`, `guards.ts`, `validate.ts` | eFundaSA LMS |
| `functions/src/rules/identity.ts` (ID check digit) | Ilapha `rules/identity.ts` |
| `functions/src/rules/bank.ts` (`bankFrom`, `maskAccount`) | Ilapha `rules/payouts.ts` |
| `functions/src/rules/papers.ts`, `documents/documents.ts` | Ilapha `rules/papers.ts`, `papers.ts` |
| `app/lib/services/firebase_bootstrap.dart`, `app_log_sink.dart` | eFundaSA LMS |

## Reusable inside this app

| Piece | Use it for |
| --- | --- |
| `Loaded<T>` | Any page that shows a stream: spinner, error text and error log included |
| `HelpBook` + `help.json` | [Help](/plug-and-play/help-and-training) of a page, and the lesson about it |
| `FormDialog` + `FieldSpec` | Any form that ends in a Cloud Function. It stays open when the server refuses |
| `runChange` | A button that calls a function and shows the result |
| `openItems` + `NextSteps` | What is left before somebody can be paid. The server has the same list in `readiness`; `test-vectors/open-items.json` tests both |
| `StatusPill(group, status)` | Any status |
| `assertSecondPerson` (server) | Any step where nobody may check their own work |
| `auditIn` (server) | Every change |
