# Connecting an app

When somebody gets a role in your app, ask **"Is this person paid?"** If yes, your server sends the person to eFundaHR, and they fill in the rest there. Many roles are volunteers, so never send everybody.

## 1. Store the key

```bash
firebase functions:secrets:set EFUNDAHR_KEY --project elapha-dev
```

## 2. Send the person

```ts
import { defineSecret, defineString } from 'firebase-functions/params';

export const EFUNDAHR_KEY = defineSecret('EFUNDAHR_KEY');
const EFUNDAHR_URL = defineString('EFUNDAHR_URL'); // .../api/v1

/** Invites somebody to eFundaHR. Safe to call again: externalRef stops doubles. */
export async function inviteToHr(person: { uid: string; firstName: string; lastName: string; email: string; role: string }) {
  const res = await fetch(`${EFUNDAHR_URL.value()}/employees`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${EFUNDAHR_KEY.value()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      externalRef: person.uid,
      firstName: person.firstName,
      lastName: person.lastName,
      email: person.email, // confirmed in your app
      occupation: person.role,
      workerType: 'employee', // or contractor, commission_driver, clergy_volunteer
      invite: true,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`eFundaHR ${res.status}: ${body.error?.message}`);
  return body as { id: string; status: string; ready: boolean; forPerson: number; forBusiness: number; link: string | null };
}
```

Add `EFUNDAHR_KEY` to the `secrets` of the function that calls it.

::: warning One key, one business
A key belongs to one eFundaHR business. While each business in iLapha needs its own key, keep the keys in a server-only place per business, not in one shared secret.
:::

## 3. Show the person what is left

Ask `GET /v1/employees?externalRef=<uid>` when the person opens your app, and not more than once an hour.

| Answer | Show |
| --- | --- |
| `forPerson` above 0 | "3 things before you can be paid", with a button that opens `link` |
| `forPerson` 0, `forBusiness` above 0 | "Your details are being checked" |
| `status` is `active` | "Ready to be paid" |
| `status` is `left` or `invited` is false | Nothing for the person. Tell the administrator to look in eFundaHR |

The administrator of your app may see the same words, but never what is on the papers.

## 4. When the role ends

Send `PUT /v1/ended` with `{"externalRef": "<uid>", "role": "Secretary"}` when somebody has **no paid role left** in your app.

The administrators of the business get a message and a red line on the record. They decide: change the status to **Left**, or keep the person. Until then the person stays in the pay run, so say so in your app too. Sending it twice gives one message. Sending the person again with `POST` takes the line away.

## 5. Tell people

Your app's privacy notice must say that the details go to eFundaHR and why. ID papers do not move across: iLapha keeps only a hash of the ID number, so the person gives it again in eFundaHR.

## Without a second sign-in

With an agreement, your server can make the business here itself, and hand people over. See [Partner apps](/api/partner-apps).

## An example that works

CatholicSA does all of this in `functions/hr.js`. Each parish can have its own key, so the keys are in a collection that only its server can read. The app checks a new key with `GET /v1/business` and shows the name of the business before anybody is sent.
