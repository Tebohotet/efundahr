// Our fees by card or instant EFT through Paystack. Behind an interface, so that PayGate or another one can take its place.
// Only for what businesses owe eFundaHR. Never for salaries, suppliers or refunds: those go through the bank of the business.
import { defineSecret } from 'firebase-functions/params';
import { logger } from 'firebase-functions/v2';
import { HttpsError } from 'firebase-functions/v2/https';

/** sk_test_... or sk_live_..., or "none" while there is no account yet. Then businesses pay by EFT. */
export const PAYSTACK_SECRET_KEY = defineSecret('PAYSTACK_SECRET_KEY');

export interface Checkout {
  email: string;
  amountCents: number;
  reference: string;
  returnUrl: string;
}
export interface PaymentProvider {
  /** The page where somebody pays. */
  start(c: Checkout): Promise<string>;
  /** What the provider itself says about a payment. */
  look(reference: string): Promise<{ paid: boolean; amountCents: number; currency: string }>;
}

const API = 'https://api.paystack.co';
async function ask<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${PAYSTACK_SECRET_KEY.value()}`, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20_000),
  });
  const answer = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: T } | null;
  if (!res.ok || !answer?.status || !answer.data) {
    logger.error('paystack', { path: path.split('/').slice(0, 3).join('/'), http: res.status, message: answer?.message });
    throw new HttpsError('unavailable', 'The payment page does not answer now. Try again in a few minutes, or pay by EFT.');
  }
  return answer.data;
}

/** An object, so that the tests can put another one in its place. */
export const provider: PaymentProvider & { ready(): boolean } = {
  ready: () => /^sk_(test|live)_/.test(PAYSTACK_SECRET_KEY.value()),
  start: async (c) => (await ask<{ authorization_url: string }>('/transaction/initialize', { email: c.email, amount: c.amountCents, currency: 'ZAR', reference: c.reference, callback_url: c.returnUrl })).authorization_url,
  look: async (reference) => {
    const d = await ask<{ status: string; amount: number; currency: string }>(`/transaction/verify/${encodeURIComponent(reference)}`);
    return { paid: d.status === 'success', amountCents: d.amount, currency: d.currency };
  },
};
