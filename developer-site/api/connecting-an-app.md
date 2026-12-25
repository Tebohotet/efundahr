# Connecting an app

An example for Ilapha: when compliance approves a driver, send them to eFundaHR. Call it only for businesses that use eFundaHR, and only for drivers that business wants on its books.

## 1. Store the key

```bash
firebase functions:secrets:set EFUNDAHR_KEY --project elapha-dev
```

## 2. Send the person

```ts
import { defineSecret, defineString } from 'firebase-functions/params';

export const EFUNDAHR_KEY = defineSecret('EFUNDAHR_KEY');
const EFUNDAHR_URL = defineString('EFUNDAHR_URL'); // .../api/v1

/** Adds the driver to eFundaHR as a draft. Safe to call again: externalRef stops doubles. */
export async function sendToHr(driver: { uid: string; firstName: string; lastName: string; phone?: string }) {
  const res = await fetch(`${EFUNDAHR_URL.value()}/employees`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${EFUNDAHR_KEY.value()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      externalRef: driver.uid,
      firstName: driver.firstName,
      lastName: driver.lastName,
      phone: driver.phone,
      workerType: 'commission_driver',
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`eFundaHR ${res.status}: ${body.error?.message}`);
  return body as { id: string; status: string; ready: boolean };
}
```

Add `EFUNDAHR_KEY` to the `secrets` of the function that calls it.

::: warning One key, one business
A key belongs to one eFundaHR business. While each business in Ilapha needs its own key, keep the keys in a server-only place per business, not in one shared secret.
:::

## 3. Tell people

Your app's privacy notice must say that the details go to eFundaHR and why. ID papers do not move across: Ilapha keeps only a hash of the ID number, so the person gives it again in eFundaHR.
