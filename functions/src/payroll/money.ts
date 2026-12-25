// Money is always whole cents, never rands with a decimal point: 0.1 + 0.2 is not 0.3 in a computer.
// BigInt inside, so that no step loses a cent, however large the amount.

/** a × b ÷ c, rounded once to the nearest whole number (a half goes up). Nothing may be negative. */
export function mulDiv(a: number | bigint, b: number | bigint, c: number | bigint): number {
  const d = BigInt(c);
  return Number((BigInt(a) * BigInt(b) * 2n + d) / (2n * d));
}

/** A percentage of an amount. Percentages are basis points: 1% = 100, 27.5% = 2750. */
export const percentOf = (cents: number, bps: number): number => mulDiv(cents, bps, 10_000);

export const sum = (amounts: number[]): number => amounts.reduce((a, b) => a + b, 0);

/** A usable amount: whole cents, not negative, at most R100 million. */
export const isMoney = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= 10_000_000_000;
