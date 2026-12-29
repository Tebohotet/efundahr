// The hand-over ticket of a partner app: a short JWT that says who a person is. Only checks it; who that person is here,
// and what they may do, is decided in partners.ts.
import { createHash, createPublicKey, verify, type JsonWebKey, type KeyObject } from 'node:crypto';
import { HttpsError } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v2';

export interface Ticket {
  /** The person in the partner app. The same id as externalRef in POST /v1/employees. */
  sub: string;
  /** The business in the partner app: externalRef in POST /v1/partner/employers. */
  employer: string;
  email: string;
  jti: string;
  exp: number;
  back: string | null;
  theme: 'light' | 'dark';
}

/** A ticket lives this long at most, and clocks may differ a little. */
export const TICKET_SECONDS = 120;
const CLOCK_SECONDS = 30;
export const sha = (s: string): string => createHash('sha256').update(s).digest('hex');
const bad = (why: string) => {
  // The reason is for the partner's developer. The person only has to try again.
  logger.warn('ticket refused', { why });
  return new HttpsError('unauthenticated', 'This link does not work any more. Go back and open it again.', { why });
};

type Jwk = JsonWebKey & { kid?: string };
const cache = new Map<string, { at: number; keys: Jwk[] }>();
export const forgetKeys = (): void => cache.clear();

/** The public keys at the partner's address. Read again after 10 minutes, or for a new key at most once a minute. */
async function keyOf(url: string, kid: string): Promise<KeyObject> {
  const find = () => cache.get(url)?.keys.find((k) => k.kid === kid);
  const age = Date.now() - (cache.get(url)?.at ?? 0);
  if (age > 600_000 || (!find() && age > 60_000)) {
    try {
      const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) });
      const body = (await res.json()) as { keys?: Jwk[] };
      if (!res.ok || !Array.isArray(body.keys)) throw new Error(`status ${res.status}`);
      cache.set(url, { at: Date.now(), keys: body.keys.slice(0, 10) });
    } catch (e) {
      logger.error('partner keys not reachable', { url, error: String(e) });
      throw new HttpsError('unavailable', 'The other app could not be reached to check who you are. Try again in a minute.');
    }
  }
  const jwk = find();
  if (!jwk || jwk.kty !== 'RSA') throw bad('unknown key (kid)');
  const key = createPublicKey({ key: jwk, format: 'jwk' });
  if ((key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) throw bad('key shorter than 2048 bits');
  return key;
}

const part = (s: string): Record<string, unknown> => {
  try {
    const v: unknown = JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));
    if (typeof v === 'object' && v !== null && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch { /* below */ }
  throw bad('not a JWT');
};

/** Who made it, before anything is checked: only to find the partner. */
export function issuerOf(ticket: unknown): string {
  const s = String(ticket ?? '');
  if (s.length > 4000 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(s)) throw bad('not a JWT');
  const iss = part(s.split('.')[1]).iss;
  if (typeof iss !== 'string' || !/^[a-z]{2,20}$/.test(iss)) throw bad('iss');
  return iss;
}

export async function readTicket(ticket: string, partner: { keysUrl: string; origins: string[] }, aud: string): Promise<Ticket> {
  const [h, p, s] = ticket.split('.');
  const head = part(h);
  // Fixed on purpose: a ticket never chooses how it is checked.
  if (head.alg !== 'RS256' || typeof head.kid !== 'string') throw bad('alg must be RS256, with a kid');
  if (!verify('RSA-SHA256', Buffer.from(`${h}.${p}`), await keyOf(partner.keysUrl, head.kid), Buffer.from(s, 'base64url'))) throw bad('signature');
  const c = part(p);
  const now = Date.now() / 1000;
  if (c.aud !== aud) throw bad(`aud must be ${aud}`);
  if (typeof c.iat !== 'number' || typeof c.exp !== 'number' || c.iat > now + CLOCK_SECONDS || c.exp - c.iat > TICKET_SECONDS || c.exp <= now) throw bad('too old, or valid for more than 2 minutes');
  const text = (k: string, max: number, min = 1): string => {
    const v = c[k];
    if (typeof v !== 'string' || v.length < min || v.length > max) throw bad(k);
    return v;
  };
  const mail = text('email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) throw bad('email');
  // Without this, somebody could sign up there with the address of somebody else and come in here as that person.
  if (c.email_verified !== true) throw new HttpsError('failed-precondition', 'First confirm your email address in the other app. Then open this again.', { why: 'email_verified' });
  let back: string | null = null;
  if (c.back !== undefined && c.back !== null) {
    back = text('back', 300);
    if (!URL.canParse(back) || !partner.origins.includes(new URL(back).origin)) throw bad('back is not an address of this partner');
  }
  return { sub: text('sub', 128), employer: text('employer', 128), email: mail, jti: text('jti', 128, 16), exp: c.exp, back, theme: c.theme === 'dark' ? 'dark' : 'light' };
}
