# Staff transport

The module `transport`. Code: `functions/src/transport` and `app/lib/features/transport`.

| Where | What | Who reads it in the app |
| --- | --- | --- |
| `tenants/{t}/drivers/{id}` | Name, phone, email, company, `papers` | Administrator, procurement, approver |
| `tenants/{t}/vehicles/{id}` | Registration, seats, company, `papers` | The same |
| `tenants/{t}/trips/{id}` | One trip with driver, vehicle and `riders` | Administrator, approver |
| `tenants/{t}/pickups/{employeeId}` | The last place of somebody | Nobody. Only functions |

`rules.ts` has the pure rules, `fleet.ts` drivers, vehicles and papers, `trips.ts` the roster.

## Papers

- `papers.{kind}` has the same statuses as papers of people: `document` in the [status list](/reference/statuses). Every accepted paper has a last day.
- `fleetProblems(area, doc, date)` says why something cannot be used on a day. The app has the same in `models/transport.dart`; a test compares the lists.
- `wakeOn` is the next day that `transportNightly` has to warn.

## A trip

```
planned → accepted → done
   ↑         ↓
   └──── declined        cancelled: from every open status
```

- `put` in `trips.ts` checks everything in one transaction: papers on the day the trip ends, seats, and nobody at two places. It reads the weeks around the trip, because of trips over midnight.
- Every change sets the trip back to `planned`.
- `stepTrip` is for the driver and for who plans. Accepting sends `from`, so that nobody accepts a trip that just changed.

## A driver has no role

The driver is found by the proven email address of the login, with `collectionGroup('drivers')`. `myTrips` then saves the `uid`, so that messages arrive. Taking the address away ends the access at once.

## Personal data

Where somebody lives is only in `trips` and `pickups`. `myTrips` gives it to the driver until a day after the trip. `transportNightly` erases `place` 90 days after the trip (`cleanOn`). It is never in the audit log or a chat message.

## Indexes

`firestore.indexes.json` has four for `trips`, and for the groups `drivers.email`, `drivers.wakeOn`, `vehicles.wakeOn` and `trips.cleanOn`.

Not built: routes, live location, driving hours, and drivers who add their own papers.
