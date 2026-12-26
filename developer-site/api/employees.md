# API: employees

## Send a person

`POST /v1/employees`

```json
{
  "externalRef": "driver/77",
  "firstName": "Anna",
  "lastName": "Demo",
  "workerType": "commission_driver",
  "phone": "082 123 4567",
  "startDate": "2027-01-04"
}
```

| Field | Needed | Notes |
| --- | --- | --- |
| `externalRef` | Yes | Your own id for this person, up to 128 characters |
| `firstName`, `lastName` | Yes | Up to 60 characters |
| `workerType` | Yes | `employee`, `contractor`, `commission_driver` or `clergy_volunteer` |
| `email`, `phone` | No | `082 123 4567` becomes `+27821234567` |
| `occupation`, `department` | No | Up to 80 characters |
| `startDate` | No | `YYYY-MM-DD` |
| `invite` | No | `true` gives the person a login, so that they fill in the rest themselves. Needs `email` |

Any other field is refused, so a mistake never sends private data.

The answer is `201`:

```json
{
  "id": "k3J9...",
  "externalRef": "driver/77",
  "employeeNumber": "E0003",
  "status": "draft",
  "workerType": "commission_driver",
  "ready": false,
  "openItems": 6,
  "forPerson": 4,
  "forBusiness": 2,
  "invited": false,
  "link": "https://efundahr-dev.web.app"
}
```

| Field | Meaning |
| --- | --- |
| `openItems` | How many things are left before the person can be active and paid |
| `forPerson`, `forBusiness` | How many of them the person does, and how many the administrators of the business |
| `invited` | The person has a login in eFundaHR |
| `link` | Where the person goes. `null` on the emulators |

## Invite a person

With `"invite": true` and an `email`, the person gets a login that shows only their own record. They sign in with Google and the same email address, or choose **Set or forgot password?**. The API sends no email itself, so show the `link` in your app.

- **One person, one record.** If that email address already belongs to an employee of this business, your `externalRef` is connected to that record. Somebody with a role in two apps gets one salary, not two.
- If the person left, or an administrator suspended their access, nothing changes. The answer shows it: `status: "left"`, or `invited: false`. An administrator decides.
- Send only an address that the person has confirmed in your app. Whoever reads that mailbox can sign in.

### Sending twice is safe

The same `externalRef` from the same app returns the first record with `200`. Nothing is added or changed. So after a timeout, just send it again.

## Ask where a person stands

`GET /v1/employees/{id}` or `GET /v1/employees?externalRef=driver%2F77`

The answer has the same fields. `ready` is true when nothing stops the person from becoming active; `openItems` counts what is left. For the meaning of `status`, see [Statuses](/reference/statuses).

There are no callbacks yet. Ask again when you need to know.
