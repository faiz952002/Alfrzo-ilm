// Deterministic fuzz strings for the contact-info rule (same seed -> same strings, on every machine).
// Mixes ASCII digits, the 120 digits of the 12 scripts, the separators the rule knows (space - .), '+', other
// punctuation, latin / fullwidth / Devanagari / Arabic letters, '@', 'www.' and domain endings.
const ZEROS = [0x0966, 0x0660, 0x06F0, 0xFF10, 0x09E6, 0x0A66, 0x0AE6, 0x0B66, 0x0BE6, 0x0C66, 0x0CE6, 0x0D66];

// mulberry32: small, well-known, deterministic PRNG
function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function fuzzStrings(n, seed, { withScriptDigits = true } = {}) {
  const r = rng(seed), pick = a => a[Math.floor(r() * a.length)];
  const scriptDigit = () => String.fromCodePoint(pick(ZEROS) + Math.floor(r() * 10));
  const asciiDigit = () => String(Math.floor(r() * 10));
  const pieces = [
    () => (withScriptDigits && r() < 0.6 ? scriptDigit() : asciiDigit()),
    () => (withScriptDigits && r() < 0.6 ? scriptDigit() : asciiDigit()),
    () => (withScriptDigits && r() < 0.6 ? scriptDigit() : asciiDigit()),
    () => pick([' ', ' ', '-', '.', '+', ',', '/', ':', '  ']),
    () => pick(['a', 'b', 'x', 'z', 'Q', 'ali', 'mail', 'user']),
    () => pick(['ａ', 'ｂ', 'ｌ', 'Ａ']),
    () => pick(['म', 'ेरा', 'नंबर', 'ر', 'ق', 'م', 'ي']),
    () => pick(['@', '@', '.com', '.in', '.org', 'www.', 'http://', 't.me/', 'wa.me/']),
  ];
  const out = [];
  for (let i = 0; i < n; i++) {
    const len = 3 + Math.floor(r() * 25);
    let s = ''; for (let j = 0; j < len; j++) s += pick(pieces)();
    out.push(s);
  }
  return out;
}
