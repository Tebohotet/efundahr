/** The built-in PDF fonts miss a few letters, such as those of Tshivenda. Those lose their mark, the rest stays. */
export const print = (s: string): string => [...s.normalize('NFC')].map((c) => (/[\x20-\x7e\xa0-\xffŒœŠšŽžŸ‘’“”–—]/.test(c) ? c : c.normalize('NFD').replace(/\p{M}/gu, ''))).map((c) => (/^[\x20-\xffŒœŠšŽžŸ‘’“”–—]*$/.test(c) ? c : '?')).join('');

export { rands } from './payslip';
