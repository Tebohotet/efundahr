# API: work done

`PUT /v1/work`

Tells eFundaHR what somebody really did on a day in your app, next to the time that they clocked. Send it once a day for people whose work can be counted, such as answered questions or lessons.

```json
{
  "externalRef": "user-77",
  "date": "2027-01-04",
  "count": 23,
  "what": "requests answered",
  "first": "08:05",
  "last": "16:40"
}
```

| Field | Needed | Notes |
| --- | --- | --- |
| `externalRef` | Yes | Your own id of a person that you [sent before](/api/employees) |
| `date` | Yes | The day in South Africa, today or earlier |
| `count` | Yes | A whole number. 0 is fine |
| `what` | Yes | 2 to 60 characters. The supervisor reads it, so no names of customers |
| `first`, `last` | No | Like `08:05`, in South African time |

The answer is `200` with `{"ok": true}`. Sending the same day again **replaces** what your app sent before, so always send the total of the day.

This does not pay anybody. A supervisor sees "Worked, but not clocked" and approves time. The commission of Ilapha drivers stays in Ilapha: never send trips as hours.
