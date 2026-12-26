# Limits

Checked in the code of `efunda_chat` v1.3.0, `efunda_chat_functions` v1.0.0 and this app on 26 December 2026. Check them again after an update.

## Chat: what people notice

| What | Limit | Can an app change it? |
| --- | --- | --- |
| Text | 4 000 characters | No |
| Photo | JPG or PNG, 10 MB | No |
| Document | PDF, docx, xlsx, pptx, 20 MB. Macros and embedded objects are refused | No |
| Voice note | 5 minutes, 6 MB | Can be switched off (off here) |
| Video | 90 seconds, 50 MB | Can be switched off (off here) |
| Sending | 20 a minute, 500 a day, 60 photos and files a day | Yes, `limits` |
| Group | 400 people | Can be switched off (off here) |
| Kept for | 90 days here | Yes, `retentionDays` |
| Chat list, and one chat | The newest 100 | No |
| Open requests | 5 for each person | Yes, `maxOpenPerPerson` |
| Waiting request | Solved after 7 days | Yes, `autoSolveDays` |

There is no editing, taking back, forwarding, searching or calling.

## Chat: what a developer must know

- **More than one company in the app:** the package shows reported private messages to the staff of the whole app. See [Reports stay inside the business](/overview/chat#reports-stay-inside-the-business). The same is true for the legal roles: they are for the whole app, not for one company.
- **Notifications:** none on Windows and Linux. Android, iPhone and web need Firebase Messaging and `pushTokens`. eFundaHR has neither yet.
- **English only.** The texts are in the package. A few still sound like CatholicSA, for example "the parish office" in the chat settings, and "voice notes" where they are switched off.
- **The switches for notifications** in the settings are shown also in an app without notifications.
- **Somebody in two companies:** a request goes to the first one that is found.
- **After leaving a company** people can still read their old chats, until the messages are deleted. They cannot send.
- **The key** cannot be changed without a plan, and cannot be recovered.
- **It needs Firebase**: Authentication, Firestore, Storage and Functions, on the Blaze plan. Every message is a function call and a few writes, so it costs money when many people use it.
- **It is not encrypted from end to end.** Whoever manages the Firebase project can read messages in the console. Say so in the privacy notice.

## Side panels

- On a window between 1100 and about 1400 pixels, an open panel covers part of the page.
- What is typed in the chat panel is lost when you open another page.
- Whether a panel is open is remembered until the app is closed.
- `efunda_style` is a folder in this repo, not a package of its own. Another app copies it, and must copy changes too.
- It has the colors of CatholicSA. For another look, change `theme.dart`.
- Light mode only.

## Help and training

- English only. One text for all roles on a page.
- Plain text: no pictures, video or links inside a step.
- Changing a text needs a new version of the app.
- The LMS has no quizzes, so a course cannot test people.

## eFundaHR itself

The limits for users are in the user guide, under "What eFundaHR does not do". For developers also:

- all people of a business are loaded at once. Fine for hundreds, not for many thousands
- the API has no limit on the number of requests for each key, and sends no message when something changes
- rates are in the code. A new tax year needs a new version
- nothing was tested with a real bank, a real SARS submission or real people yet
