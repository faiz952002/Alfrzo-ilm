// Shared input rules of the browser. They mirror the database exactly (the database still decides):
//   * contact info: migration 001's three expressions, applied after the digits of 12 scripts are read as 0-9
//     (migration 010: public.normalize_digits + public.contains_contact_info)
// The 12 scripts and their order are defined once in tests/fixtures/digit_scripts.json; tests check that this file
// and the database use exactly the same 120 digits. Letters are never normalised.

// first code point ("zero") of each script; every script has ten consecutive digits
const ZEROS = [
  0x0966, // Devanagari
  0x0660, // Arabic-Indic
  0x06F0, // Extended Arabic-Indic
  0xFF10, // Fullwidth
  0x09E6, // Bengali
  0x0A66, // Gurmukhi
  0x0AE6, // Gujarati
  0x0B66, // Oriya
  0x0BE6, // Tamil
  0x0C66, // Telugu
  0x0CE6, // Kannada
  0x0D66, // Malayalam
];

// character -> ASCII digit, 120 entries
export const DIGIT_MAP = new Map(ZEROS.flatMap(z => Array.from({ length: 10 }, (_, i) => [String.fromCodePoint(z + i), String(i)])));

export const normalizeDigits = text => {
  let out = '';
  for (const ch of String(text ?? '')) out += DIGIT_MAP.get(ch) ?? ch;
  return out;
};

// the three expressions of migration 001 (phone numbers, emails, links) - unchanged
export const CONTACT_RE = /((\+?\d[\s\-.]?){10,})|([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})|(https?:\/\/|www\.|wa\.me|t\.me)/i;

export const containsContactInfo = text => CONTACT_RE.test(normalizeDigits(text));
