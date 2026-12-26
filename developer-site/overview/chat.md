# Chat

The chat is two shared packages, and one file with eFundaHR's own rules.

| Part | Where |
| --- | --- |
| Pages, messages, photos, files | `efunda_chat` v1.3.0, in `app/pubspec.yaml` |
| Sending, checking files, reports, helpdesk, deleting | `efunda_chat_functions` v1.0.0, in `functions/package.json` |
| Who may write to whom, who answers, who sees reports | `functions/src/chat/chat.ts` |
| Look, notice, addresses | `app/lib/features/chat/chat_setup.dart` |
| The panel on the right, New message | `app/lib/features/chat/chat_panel.dart` |

The other apps use the same packages with their own rules. Nothing in the packages was changed for eFundaHR.

## The rules

| Rule | Where |
| --- | --- |
| Employees write with administrators and payroll. Everybody else may write to each other | `mayTalk` |
| Both must be active in the same business, and the business may not be suspended | `canTalk`, and again for every message in `canSend` |
| A request goes to the administrators. From the only administrator, or from somebody without a business, it goes to eFundaHR | `routeTicket` |
| Administrators moderate their own business. eFundaHR staff only the requests passed on to them | `isModerator` |

`region`, `location: off` and the version of the notice must be the same in the app and on the server.

## Reports stay inside the business

The package was made for apps with one team of moderators: it shows a reported private message to the staff of the **whole app**. In eFundaHR that would show one business to another. So `isModerator` says no when it is asked about all reports, and the trigger `chatReportToBusiness` writes the administrators of the right business into `moderatorUids`, without the person who was reported.

An app with more than one company in it must do the same.

## Messages from eFundaHR

`functions/src/chat/notices.ts` posts a card when somebody has to do something. There is one chat for each person (`record`), each application (`application`, with the applicant), each tender (`tender`), each bid (`bid`, where the business joins after the opening) each supplier (`payee`), each payment (`payment`), each driver (`driver`, with the driver) and vehicle (`vehicle`), each quick quote (`quote`), our own invoices (`billing`) and each pay run (`payrun`); their id is `{tenantId}/{id}`.

- The change is saved first. When the message fails, it is only written to the server log.
- Who is no administrator any more is taken out of the chat with the next message.
- The card has a link such as `/open/payrun/{tenantId}/{runId}`. `openChatCard` in the app opens the page, when the person may see it.
- **Never approve from the chat.** The page shows the figures and the activity log is written there.

To add one: call `tellRecord` or `tellPayRun` after the transaction.

## Two kinds of `members`

The chat keeps `chats/{id}/members/{uid}`, and a business has `tenants/{t}/members/{uid}`. A search through all `members` finds both. Always check that the path starts with `tenants/`, as `Repository.myMemberships` and `businessesOf` do. Without it, a chat would look like a business.

## What is stored

| Path | What | App |
| --- | --- | --- |
| `chats/{id}`, `chats/{id}/messages/{id}` | The chat and its messages, 90 days | People in it read, nobody writes |
| `chats/{id}/members/{uid}` | Unread number, muted | Own record |
| `chatPrefs/{uid}` | Accepted notice, settings, blocked people | Own record |
| `chatReports`, `chatEvidence`, `chatLimits` | Reports; sealed internet address and device; counters | Nobody |
| Storage `chats/{id}/{message}/{file}` | Photos and documents, after the check by the server | People in it read, the sender adds |

The Storage rule of the package allowed replacing a file, because Storage sees that as a new one. eFundaHR adds `resource == null`, the same as for papers.

## The key

`CHAT_LOCATION_KEY` seals the internet address and device of each message, also when location is off. The emulators get their own key by themselves (`functions/scripts/chat-key.mjs`). For a real project, see [New Firebase project](/setup/firebase-project-setup). If the key is lost, what it sealed can never be read again. The chat itself keeps working.
