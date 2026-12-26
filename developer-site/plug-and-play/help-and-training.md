# Help texts and training

All help is in one file: `app/assets/help.json`. The app, the check of these sites and the training courses read it. Change a text there, and nowhere else.

## One page

```json
"payslip": {
  "title": "Payslip",
  "summary": "What was earned, what was taken off and what was paid.",
  "steps": ["Choose Download PDF to save, print or send it."],
  "tips": ["A question about the amount? Ask payroll in the chat."],
  "limits": ["A payslip never changes."],
  "link": "/payroll/payslips",
  "go": ["myRecord", "myHours", "payRuns"]
}
```

`steps`, `tips` and `limits` may be left out. `link` is a page of the user guide, or `null`.

`go` lists the other pages that belong to this one. They are places in `app/lib/features/home/places.dart`, and the panel shows only the ones this person may open. The person icon uses the same list. **Ask for help** is always added.

How to write it:

- use the exact words of the buttons
- one step is one action
- write under `limits` what people will look for and not find
- plain text only, without Markdown

`npm run build` in `docs-site` stops when a page of the app has no help, when a text is not used, or when a link or a place does not exist.

## Courses

At the end of the file, `courses` says which topics are the lessons of which course.

```bash
cd /c/eFundaSA/efundahr/training
npm install
npm run build      # writes training/out
```

`training/out` then has a folder of Markdown files for each course, to paste into any LMS, and `courses.json` with everything.

## Into the eFundaSA LMS

```bash
export GOOGLE_APPLICATION_CREDENTIALS=/c/eFundaSA/keys/<key of the LMS project>.json
npm run import -- --project <LMS project> --org <organisation id> --teacher <uid of the teacher> --dry-run
```

Read what it says, then run it again without `--dry-run`. Try it on the dev project of the LMS first.

- The courses are drafts. A teacher publishes the lessons and the course.
- Running it again updates the text and keeps the status. A text that somebody changed in the LMS is lost, so change `help.json` instead.
- A lesson that you remove from `help.json` stays in the LMS. Delete it there.

It writes to the database directly, with a service account key. The LMS has no import screen and no quizzes yet.

## Another app or company

Use the same shape for your own app, and copy the `training` folder. Change `DOCS_URL` and the sentence under "Try it" in `courses.mjs`, and the names of the courses in `help.json`.
