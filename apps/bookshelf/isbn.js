// ISBN checking. A book's barcode is its ISBN-13 written as an EAN-13.

const sum13 = (d) => [...d.slice(0, 12)].reduce((t, c, i) => t + Number(c) * (i % 2 ? 3 : 1), 0);
const check13 = (d) => (10 - (sum13(d) % 10)) % 10;

export const isIsbn13 = (code) => /^97[89]\d{10}$/.test(code) && check13(code) === Number(code[12]);

/** ISBN-10 or ISBN-13, with or without dashes, as a 13-digit string; otherwise null. */
export function toIsbn13(input) {
  const raw = String(input).replace(/[\s-]/g, '').toUpperCase();
  if (isIsbn13(raw)) return raw;
  if (!/^\d{9}[\dX]$/.test(raw)) return null;
  const total = [...raw].reduce((t, c, i) => t + (c === 'X' ? 10 : Number(c)) * (10 - i), 0);
  if (total % 11 !== 0) return null;
  const body = `978${raw.slice(0, 9)}`;
  return body + check13(body);
}

/**
 * What a scanner sent. Many read the small price barcode beside the ISBN too and
 * append its 5 digits (or 2), so those are dropped.
 */
export function fromScanner(input) {
  const raw = String(input).replace(/[\s-]/g, '');
  if ((raw.length === 18 || raw.length === 15) && isIsbn13(raw.slice(0, 13))) return raw.slice(0, 13);
  return toIsbn13(raw);
}
