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
  "openItems": 6
}
```

### Sending twice is safe

The same `externalRef` from the same app returns the first record with `200`. Nothing is added or changed. So after a timeout, just send it again.

## Ask where a person stands

`GET /v1/employees/{id}` or `GET /v1/employees?externalRef=driver%2F77`

The answer has the same fields. `ready` is true when nothing stops the person from becoming active; `openItems` counts what is left. For the meaning of `status`, see [Statuses](/reference/statuses).

There are no callbacks yet. Ask again when you need to know.
