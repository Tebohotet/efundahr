# Branch & PR workflow

1. Branch from `develop`, make the change, open a pull request.
2. All [tests](/contributing/tests) run by themselves: functions, security rules, app, and both sites.
3. Merge to `develop`: it is deployed to dev. Try it there.
4. Merge `develop` to `main`: it goes live.

## Always

- A changed rule in `firestore.rules` or `storage.rules` comes with a test in `firestore-tests/`.
- A changed status: edit `functions/src/status/statuses.ts`, then `npm run statuses`. A test fails if you forget.
- A changed list of papers: `functions/src/rules/papers.ts`, `app/lib/models/paper_kinds.dart` and `storage.rules`.
- User documentation changes in the same pull request as the screen.
- No real names, ID numbers or bank details in code, tests, screenshots or issues.
