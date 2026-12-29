# API: overview and keys

For servers of other apps. Do not call it from a phone or browser: the key would be visible to everyone.

## Address

```
https://africa-south1-<project>.cloudfunctions.net/api/v1
```

`<project>` is `efundahr-dev`, `efundahr-prod`, or `efundahr-demo` for [the demo](/setup/demo). On the emulators: `http://127.0.0.1:5001/demo-efundahr/africa-south1/api/v1`.

The full description is in [openapi.yaml](/openapi.yaml){target="_self"}, which Postman and code generators can read.

## Keys

An administrator creates a key in the app under **Connected apps**. A key belongs to one business and one app.

```
Authorization: Bearer efhr_<key id>_<secret>
```

- The key is shown once. eFundaHR stores only a hash.
- Keep it in Secret Manager: `firebase functions:secrets:set EFUNDAHR_KEY`.
- Use a different key for dev and live.
- A stopped key gets `401` at once.

## Addresses

| Method and address | Key | What it does |
| --- | --- | --- |
| `GET /v1/health` | No | `{"ok": true}` when the service runs |
| `GET /v1/statuses` | No | Every status with its label, meaning and next steps |
| `GET /v1/business` | Yes | The name of the business of the key. Use it to test a key |
| `POST /v1/employees` | Yes | Send a person. They arrive as a draft |
| `GET /v1/employees/{id}` | Yes | Where a person stands |
| `GET /v1/employees?externalRef=` | Yes | The same, by your own id |
| `PUT /v1/ended` | Yes | [A role ended](/api/connecting-an-app#_4-when-the-role-ends) in your app |
| `POST /v1/partner/employers` | Partner key | [Make or connect a business](/api/partner-apps) |
| `PUT /v1/work` | Yes | [What somebody did](/api/work) on a day |

## What the API will never do

It does not accept or return ID numbers, tax numbers, bank details or papers. Those are captured inside eFundaHR, where every view is logged. A key also sees only the people its own app sent.
