// Tenders and bids. Pure rules, no database.

export const TENDER_KINDS = { goods: 'Goods', services: 'Services', works: 'Building and repairs' } as const;
export const BID_PAPERS = {
  quote: 'Quotation with the price', forms: 'Filled-in tender forms', technical: 'Technical proposal', registration: 'Company registration (CIPC)', tax: 'Tax compliance status',
  bbbee: 'B-BBEE certificate or affidavit', coida: 'Letter of good standing (COIDA)', references: 'References', other: 'Another document',
} as const;
export type BidPaper = keyof typeof BID_PAPERS;

/** How long bids that did not win are kept after the answer, in days. A lawyer must confirm it. */
export const KEEP_BIDS_DAYS = 365;

export interface Point {
  name: string;
  weight: number;
}
/** One point on each line, like "Experience: 30". The price has what is left of 100. */
export function pointsFrom(v: unknown): { criteria: Point[]; priceWeight: number } | string {
  const lines = String(v ?? '').split('\n').map((x) => x.trim().replace(/^[-*•]\s*/, '')).filter(Boolean);
  if (lines.length < 1 || lines.length > 8) return 'Give 1 to 8 points, one on each line, like "Experience: 30".';
  const criteria: Point[] = [];
  for (const l of lines) {
    const m = /^(.{2,100}?)\s*[:=]\s*(\d{1,3})\s*%?$/.exec(l);
    if (!m || Number(m[2]) < 1) return `"${l.slice(0, 60)}" needs a number at the end, like "Experience: 30".`;
    criteria.push({ name: m[1].trim(), weight: Number(m[2]) });
  }
  if (new Set(criteria.map((c) => c.name.toLowerCase())).size !== criteria.length) return 'Two points are the same.';
  const sum = criteria.reduce((s, c) => s + c.weight, 0);
  return sum > 100 ? `The points add up to ${sum}. Together they are at most 100; the price has what is left.` : { criteria, priceWeight: 100 - sum };
}

export interface Total {
  quality: number;
  price: number;
  total: number;
}
const round = (n: number) => Math.round(n * 10) / 10;
/**
 * Out of 100. Quality: the average score of the panel (1 to 5) for each point, times its weight. Price: the lowest price has
 * all points for the price, twice as expensive has half. A bid that nobody scored yet has no total.
 */
export function totals(criteria: Point[], priceWeight: number, bids: { id: string; priceCents: number; scores: number[][] }[]): Map<string, Total> {
  const lowest = Math.min(...bids.map((b) => b.priceCents));
  const out = new Map<string, Total>();
  for (const b of bids) {
    if (!b.scores.length) continue;
    const quality = criteria.reduce((s, c, i) => s + (b.scores.reduce((a, r) => a + r[i], 0) / b.scores.length / 5) * c.weight, 0);
    const price = priceWeight * (lowest / b.priceCents);
    out.set(b.id, { quality: round(quality), price: round(price), total: round(quality + price) });
  }
  return out;
}

/** Bids that look like they come from the same hand. Something to look at, never a proof. */
export function lookAlikes(bids: { id: string; company: { regNo: string | null; phone: string | null; address: string | null } }[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [key, label] of [['regNo', 'registration number'], ['phone', 'phone number'], ['address', 'address']] as const) {
    for (const b of bids) {
      const v = b.company[key]?.toLowerCase().replace(/[\s,.]/g, '');
      if (v && bids.some((x) => x.id !== b.id && x.company[key]?.toLowerCase().replace(/[\s,.]/g, '') === v)) out.set(b.id, [...(out.get(b.id) ?? []), `Another bid has the same ${label}.`]);
    }
  }
  return out;
}

const file = (folder: string, name: string, path: string) => path.startsWith(folder) && new RegExp(`^${name}-\\d{10,16}\\.(pdf|jpg|png)$`).test(path.slice(folder.length));
export const validBidPath = (path: string, tenderId: string, uid: string, kind: string) => file(`bids/${tenderId}/${uid}/`, kind, path);
export const validTenderPath = (path: string, tenantId: string, tenderId: string) => file(`tenants/${tenantId}/tenders/${tenderId}/`, 'file', path);
