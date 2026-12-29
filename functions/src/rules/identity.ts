// ID, passport and tax numbers. validSaId and validPassport come from Ilapha (functions/src/rules/identity.ts).
// Difference: Ilapha keeps only a hash. eFundaHR must keep the number itself, because SARS certificates need it,
// so it lives in employeePrivate, which no app can read directly.

/** A valid South African ID number: 13 digits, a real birth date, and the Luhn check digit. */
export function validSaId(id: string): boolean {
  if (!/^\d{13}$/.test(id)) return false;
  const mm = Number(id.slice(2, 4));
  const dd = Number(id.slice(4, 6));
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return false;
  if (!['0', '1'].includes(id[10])) return false; // citizen or permanent resident
  let sum = 0;
  for (let i = 0; i < 13; i++) {
    let d = Number(id[12 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

/**
 * Date of birth from an SA ID number. It has a year of 2 digits, so the century is a guess: 20xx when that makes the
 * person at least 15 (the lowest legal working age), otherwise 19xx.
 */
export function birthDateFromSaId(id: string, today: string): string {
  const date = (century: string) => `${century}${id.slice(0, 2)}-${id.slice(2, 4)}-${id.slice(4, 6)}`;
  const turns15 = `${2015 + Number(id.slice(0, 2))}${date('20').slice(4)}`;
  return date(turns15 <= today ? '20' : '19');
}

/**
 * The only ID numbers that the demo takes: a birth date, and a 9 as the 11th digit. Real ones have 0, 1 or 2 there, so
 * nobody can leave a real ID number in the demo.
 */
export const demoSaId = (id: string): boolean => /^\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\d{4}9\d{2}$/.test(id);

export const validPassport = (number: string, country: string): boolean => /^[A-Z0-9]{6,12}$/.test(number) && /^[A-Z]{2}$/.test(country);

/** Income tax reference: 10 digits starting with 0, 1, 2, 3 or 9. This checks the shape only, not with SARS. */
export const validTaxNumber = (n: string): boolean => /^[01239]\d{9}$/.test(n);

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);

export interface PrivateDetails {
  idType: 'sa_id' | 'passport';
  idNumber: string;
  /** Country of the passport, 2 letters. Null for a South African ID. */
  idCountry: string | null;
  taxNumber: string | null;
  /** From the ID number, or typed for a passport (may be missing). The tax rebate depends on it. */
  birthDate: string | null;
}

/** Cleans what was typed, or says what is wrong. */
export function privateFrom(p: Record<string, unknown>, today: string, demo = false): PrivateDetails | string {
  const clean = (v: unknown) => String(v ?? '').toUpperCase().replace(/[\s-]/g, '');
  const idNumber = clean(p.idNumber);
  const taxNumber = clean(p.taxNumber);
  if (taxNumber && !validTaxNumber(taxNumber)) return 'A tax number has 10 digits and starts with 0, 1, 2, 3 or 9.';
  if (demo && taxNumber && taxNumber !== '0000000000') return 'This is the demo: never type a real tax number. Use 0000000000.';
  if (demo && p.idType === 'passport' && !idNumber.startsWith('DEMO')) return 'This is the demo: never type a real passport number. Use DEMO1234.';
  if (demo && p.idType === 'sa_id') {
    if (!demoSaId(idNumber)) return 'This is the demo: never type a real ID number. Use 9005200001990: a birth date, and a 9 as the 11th digit.';
    return { idType: 'sa_id', idNumber, idCountry: null, taxNumber: taxNumber || null, birthDate: birthDateFromSaId(idNumber, today) };
  }
  if (p.idType === 'sa_id') {
    if (!validSaId(idNumber)) return 'That is not a valid South African ID number. Check all 13 digits.';
    return { idType: 'sa_id', idNumber, idCountry: null, taxNumber: taxNumber || null, birthDate: birthDateFromSaId(idNumber, today) };
  }
  if (p.idType === 'passport') {
    const idCountry = String(p.idCountry ?? '').trim().toUpperCase();
    if (!validPassport(idNumber, idCountry)) return 'Give the passport number as printed and the country (2 letters, e.g. ZW).';
    const birthDate = String(p.birthDate ?? '').trim() || null;
    if (birthDate && !(isDate(birthDate) && birthDate > '1900' && birthDate < today)) return 'The date of birth looks like 1990-12-31.';
    return { idType: 'passport', idNumber, idCountry, taxNumber: taxNumber || null, birthDate };
  }
  return 'Choose South African ID or passport.';
}
