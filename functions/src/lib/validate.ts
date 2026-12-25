// Input checks, reused from the eFundaSA LMS (lib/guards.ts and lib/validate.ts).
import { HttpsError } from 'firebase-functions/v2/https';

const bad = (message: string) => new HttpsError('invalid-argument', message);

export function str(v: unknown, field: string, min: number, max: number): string {
  if (typeof v !== 'string') throw bad(`${field} is required.`);
  const s = v.trim().replace(/\s+/g, ' ');
  if (s.length < min || s.length > max) throw bad(`${field} must be ${min}-${max} characters.`);
  return s;
}

/** Trimmed text, or null when empty (null clears the stored field). */
export function optStr(v: unknown, field: string, max: number): string | null {
  if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) return null;
  return str(v, field, 1, max);
}

/** Firestore document ids we accept from clients: letters, digits, - and _. */
export function id(v: unknown, field: string): string {
  const s = str(v, field, 1, 128);
  if (!/^[A-Za-z0-9_-]+$/.test(s)) throw bad(`${field} is not a valid id.`);
  return s;
}

export function oneOf<T extends string>(v: unknown, field: string, allowed: readonly T[]): T {
  if (typeof v !== 'string' || !(allowed as readonly string[]).includes(v)) throw bad(`${field} must be one of: ${allowed.join(', ')}.`);
  return v as T;
}

export function email(v: unknown, field = 'Email'): string {
  const e = str(v, field, 3, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw bad('That email address does not look right.');
  return e;
}

export const optEmail = (v: unknown): string | null => (optStr(v, 'Email', 254) === null ? null : email(v));

/** Phone in E.164 form. South African local numbers (0821234567) become +27... */
export function optPhone(v: unknown): string | null {
  const raw = optStr(v, 'Phone', 30);
  if (raw === null) return null;
  let p = raw.replace(/[\s()-]/g, '');
  if (/^0\d{9}$/.test(p)) p = `+27${p.slice(1)}`;
  if (!/^\+[1-9]\d{7,14}$/.test(p)) throw bad('That phone number does not look right. Use 082 123 4567 or +27 82 123 4567.');
  return p;
}

/** A real calendar date as YYYY-MM-DD, or null when empty. */
export function optDate(v: unknown, field: string): string | null {
  const s = optStr(v, field, 10);
  if (s === null) return null;
  const d = new Date(`${s}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) {
    throw bad(`${field} looks like 2026-12-31.`);
  }
  return s;
}

/** Turns a "string means problem" result from the pure rules into an error for the app. */
export function ok<T>(result: T | string): T {
  if (typeof result === 'string') throw bad(result);
  return result as T;
}
