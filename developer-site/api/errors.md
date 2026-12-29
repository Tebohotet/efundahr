# API: errors

```json
{ "error": { "code": "invalid-argument", "message": "Start date looks like 2026-12-31." } }
```

| HTTP | `code` | What to do |
| --- | --- | --- |
| 400 | `invalid-argument` | Fix the request. The message says what is wrong |
| 400 | `failed-precondition` | The business is suspended. Nothing can be added now |
| 401 | `unauthenticated` | The key is missing, wrong or stopped |
| 404 | `not-found` | Unknown address, or a person this app did not send |
| 409 | `already-exists` | The same refund was sent before with another amount. The same person or refund again is no error: `200` |
| 429 | `resource-exhausted` | Only in [the demo](/setup/demo): enough for one day |
| 500 | `internal` | Our problem. Wait a little and send it again |

Do not repeat a 4xx request without changing it. Repeating after a 500 or a timeout is safe.
