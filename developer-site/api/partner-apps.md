# Partner apps

For an app whose customers must not notice that eFundaHR is another system. People sign in there once, and open eFundaHR from it. iLapha is the first.

| | A normal connection | A partner |
| --- | --- | --- |
| Who makes the business here | The administrator, in eFundaHR | The server of the partner |
| Who copies the key | The administrator | Nobody: it comes with the answer |
| How people sign in | To eFundaHR | They do not. The partner hands them over |
| Who decides | The business | The business **and** an agreement with us |

## 1. Being added

eFundaHR staff add a partner under **Partner apps**. We need two things for each system:

- the https address of your public keys (a JWKS)
- the addresses of your app, where "Back" may go

You get one key, `efhp_ilapha_...`. Keep it as a server secret. A new key stops the one before it.

## 2. Make a business

`POST /v1/partner/employers` with `Authorization: Bearer efhp_...`

```json
{
  "externalRef": "your id of the business",
  "name": "Nomsa Cabs",
  "regNo": "2019/123456/07",
  "owner": { "externalRef": "uid of the owner", "email": "nomsa@example.com", "emailVerified": true, "name": "Nomsa Dlamini" },
  "agreed": true
}
```

| Field | Rule |
| --- | --- |
| `externalRef` | Required, at most 128 characters. The same one always gives the same business |
| `name` | Required, 2 to 100 characters |
| `regNo` | Optional. Like 2019/123456/07 |
| `owner` | All four fields are required. The owner becomes administrator |
| `owner.emailVerified` | Must be `true`: your app checked that the address belongs to this person |
| `agreed` | Must be `true`: the owner accepted terms that say you set up eFundaHR |

Answer: `201` for a new business, `200` for one that exists.

```json
{ "id": "...", "externalRef": "...", "name": "Nomsa Cabs", "status": "trial", "apiKey": "efhr_..." }
```

- `apiKey` is the ordinary key of this business, for [all other addresses](/api/overview). It is given **once**; with `200` it is `null`.
- **Lost it?** Send the same request with `"newKey": true`. The old key stops.
- **The business is in eFundaHR already?** Its administrator makes a key under **Connected apps**. Send only `{"externalRef": "...", "apiKey": "efhr_..."}`. From then on the hand-over works for it too.
- At most 60 requests an hour.

The partner key does nothing else. It cannot read a person, a pay run or a business.

## 3. Hand somebody over

Make a ticket on your server and open this in a **new tab**, not in a frame:

```
https://<project>.web.app/#/sso/<ticket>
```

The ticket comes after the `#`, so it never reaches a server log. Make it when the person taps, not before.

It is a JWT with header `{"alg": "RS256", "typ": "JWT", "kid": "<id of your key>"}`:

| Claim | Rule |
| --- | --- |
| `iss` | `ilapha` |
| `aud` | `efundahr-dev` or `efundahr-prod` |
| `sub` | Your id of the person. **The same as `externalRef` in `POST /v1/employees`**, and as `owner.externalRef` |
| `employer` | `externalRef` of the business |
| `email` | Their address |
| `email_verified` | Must be `true` |
| `iat`, `exp` | In seconds. At most 120 apart |
| `jti` | 16 to 128 characters, random. Works once |
| `back` | Optional. An https address of your app, at most 300 characters |
| `theme` | Optional: `light` or `dark`. Accepted, [not used yet](#_6-your-look) |
| `name`, `role` | Allowed, and ignored |

```ts
import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';

const ticket = jwt.sign(
  { employer: tenantId, email: user.email, email_verified: user.emailVerified, back, theme },
  PRIVATE_KEY.value(),
  { algorithm: 'RS256', keyid: 'ilapha-dev-1', issuer: 'ilapha', audience: 'efundahr-dev', subject: user.uid, expiresIn: 120, jwtid: randomUUID() },
);
```

Your keys: RSA, 2048 bits or more, each with a `kid`, as `{"keys": [...]}`. We keep them for 10 minutes, and look again at most once a minute when a `kid` is new. For a new key, publish it first and start using it 10 minutes later.

## 4. What the person sees

| Who | What happens |
| --- | --- |
| The owner of a business you made | It opens |
| Somebody you sent with `POST /v1/employees` | It opens on their own record. The email must be the one on the record |
| Somebody whom an administrator added under **Access** | It opens, with that role |
| Somebody who **used eFundaHR before** you connected | Signs in to eFundaHR **once**. After that it opens |
| Somebody without a place in this business | "This business has not given you access yet" |
| eFundaHR staff | Refused |

::: tip Why one sign-in for some people
Without it, whoever stole your signing key could open the account of everybody in eFundaHR, also in businesses that have nothing to do with you.
:::

## 5. What the session can do

- **What eFundaHR gave that person**, nothing more. A role in the ticket is ignored.
- **Only the business in the ticket.** The server, `firestore.rules` and `storage.rules` all check it.
- **8 hours**, in that one tab. Then the person opens it from your app again. Signing out of your app does not end it.
- Every sign-in is in the activity log of the business, as `partner.signin`.
- Chats belong to a person, not to a business. So a session also shows the chats this person has in another business.

People still type their own ID, tax and bank details here. You never get them.

## 6. Your look

Now: your name in every header, "Payroll by eFundaHR" under it, and **Back to iLapha** in the person menu. Your logo, your colours and a dark theme come later. They will use `theme`, and need no change on your side.

## 7. Stopping

| Who | How | What stops |
| --- | --- | --- |
| The owner | **Connected apps**, choose the key, **Stop the key** | Your key and your sign-in for this business. `newKey` is refused until an administrator gives you a new key |
| eFundaHR | **Partner apps**, Working: No | Everything, for all businesses |

A session that is open already ends after 8 hours at most.

## 8. Errors

As in [Errors](/api/errors). When the hand-over fails, the person reads a normal sentence. The exact reason is in the function log of eFundaHR, as `ticket refused`.

## 9. Demo and live

| System | |
| --- | --- |
| Dev, `efundahr-dev` | For test data |
| Demo, `efundahr-demo` | Not here, because it has no accounts at all. Use the demo keys, and the `link` of a person |
| Live, `efundahr-prod` | After the partner agreement is signed. A lawyer must say who is the operator for what, under POPIA |
