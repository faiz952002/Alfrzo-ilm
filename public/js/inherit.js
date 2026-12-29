// Shares of an inheritance (Quran 4:11, 4:12, 4:176) as the Hanafi school divides them, for the relatives asked for on
// /inheritance. Exact fractions, no rounding. NOT YET CHECKED BY A SCHOLAR - the page says so, and so must every use of it.
// Order: fixed shares; if they are more than the whole, all get less in proportion (awl); what is left goes to the nearest
// male line (asaba); without one it goes back to the blood relatives with fixed shares (radd), not to the husband or wife.
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
export const fr = (n, d = 1) => { const g = gcd(Math.abs(n), d) || 1; return { n: n / g, d: d / g }; };
const add = (a, b) => fr(a.n * b.d + b.n * a.d, a.d * b.d), sub = (a, b) => fr(a.n * b.d - b.n * a.d, a.d * b.d), mul = (a, b) => fr(a.n * b.n, a.d * b.d), div = (a, b) => fr(a.n * b.d, a.d * b.n);
const ZERO = fr(0), ONE = fr(1), more = (a, b) => a.n * b.d > b.n * a.d;
export const HEIRS = ['husband', 'wife', 'father', 'mother', 'grandfather', 'gmFather', 'gmMother', 'son', 'daughter', 'sonSon', 'sonDaughter', 'brother', 'sister', 'pBrother', 'pSister', 'mSibling'];
export const MAX = { husband: 1, wife: 4, father: 1, mother: 1, grandfather: 1, gmFather: 1, gmMother: 1 };

// h: { heir: how many }. Returns { shares: { heir: { each, all, why } }, left, awl, radd, blocked: { heir: by } }
export function shares(input) {
  const h = {}; for (const k of HEIRS) h[k] = Math.max(0, Math.min(MAX[k] || 30, Math.floor(Number(input[k])) || 0));
  if (h.husband) h.wife = 0;
  const blocked = {}, block = (k, by) => { if (h[k]) { blocked[k] = by; h[k] = 0; } }, all0 = { ...h };
  // who is kept out by somebody nearer
  if (h.son) { block('sonSon', 'son'); block('sonDaughter', 'son'); }
  if (h.father) { block('grandfather', 'father'); block('gmFather', 'father'); }
  if (h.mother) { block('gmFather', 'mother'); block('gmMother', 'mother'); }
  const male = h.son || h.sonSon, female = h.daughter || h.sonDaughter, desc = male || female, elder = h.father ? 'father' : h.grandfather ? 'grandfather' : '';
  if (h.daughter >= 2 && h.sonDaughter && !h.sonSon) block('sonDaughter', 'daughter');
  for (const k of ['brother', 'sister', 'pBrother', 'pSister']) if (male || elder) block(k, h.son ? 'son' : h.sonSon ? 'sonSon' : elder);
  if (desc || elder) block('mSibling', h.son ? 'son' : h.sonSon ? 'sonSon' : h.daughter ? 'daughter' : h.sonDaughter ? 'sonDaughter' : elder);
  if (h.brother) { block('pBrother', 'brother'); block('pSister', 'brother'); }
  if (h.sister && female && !h.brother) { block('pBrother', 'sister'); block('pSister', 'sister'); }   // with daughters the sister takes what is left
  if (h.sister >= 2 && h.pSister && !h.pBrother) block('pSister', 'sister');

  const fix = {}, why = {}, set = (k, s, w) => { fix[k] = fix[k] ? add(fix[k], s) : s; why[k] = w; }; let rest = null;   // rest: [heirs with weights] who take what is left
  if (h.husband) set('husband', desc ? fr(1, 4) : fr(1, 2), desc ? 'd4' : 'nod2');
  if (h.wife) set('wife', desc ? fr(1, 8) : fr(1, 4), desc ? 'd8' : 'nod4');
  const spouse = add(fix.husband || ZERO, fix.wife || ZERO), sib = all0.brother + all0.sister + all0.pBrother + all0.pSister + all0.mSibling;
  if (h.mother) set('mother', desc || sib >= 2 ? fr(1, 6) : h.father && spouse.n ? mul(fr(1, 3), sub(ONE, spouse)) : fr(1, 3), desc ? 'd6' : sib >= 2 ? 'sib6' : h.father && spouse.n ? 'rest3' : 'nod3');
  const gms = h.gmFather + h.gmMother; for (const k of ['gmFather', 'gmMother']) if (h[k]) set(k, fr(1, 6 * gms), 'gm6');
  if (elder && desc) set(elder, fr(1, 6), male ? 'd6' : 'd6rest');
  if (!h.son && h.daughter) set('daughter', h.daughter === 1 ? fr(1, 2) : fr(2, 3), h.daughter === 1 ? 'one2' : 'two3');
  if (h.sonDaughter && !h.sonSon) set('sonDaughter', h.daughter === 1 ? fr(1, 6) : h.sonDaughter === 1 ? fr(1, 2) : fr(2, 3), h.daughter ? 'to23' : h.sonDaughter === 1 ? 'one2' : 'two3');
  if (h.mSibling) set('mSibling', h.mSibling === 1 ? fr(1, 6) : fr(1, 3), h.mSibling === 1 ? 'm6' : 'm3');
  if (h.sister && !h.brother && !female) set('sister', h.sister === 1 ? fr(1, 2) : fr(2, 3), h.sister === 1 ? 'one2' : 'two3');
  if (h.pSister && !h.pBrother && !female) set('pSister', h.sister === 1 ? fr(1, 6) : h.pSister === 1 ? fr(1, 2) : fr(2, 3), h.sister ? 'to23' : h.pSister === 1 ? 'one2' : 'two3');
  if (h.son) rest = [['son', 2], ['daughter', 1]];
  else if (h.sonSon) rest = [['sonSon', 2], ['sonDaughter', 1]];
  else if (elder) rest = [[elder, 1]];
  else if (h.brother) rest = [['brother', 2], ['sister', 1]];
  else if (h.sister && female) rest = [['sister', 1]];
  else if (h.pBrother) rest = [['pBrother', 2], ['pSister', 1]];
  else if (h.pSister && female) rest = [['pSister', 1]];

  let sum = Object.values(fix).reduce(add, ZERO), awl = false, radd = false, left = ZERO;
  if (more(sum, ONE)) { awl = true; for (const k in fix) fix[k] = div(fix[k], sum); sum = ONE; }
  const over = sub(ONE, sum);
  if (rest) {
    const w = rest.reduce((n, [k, x]) => n + h[k] * x, 0);
    for (const [k, x] of rest) if (h[k]) { const s = mul(over, fr(h[k] * x, w)); const had = fix[k]; fix[k] = had ? add(had, s) : s; why[k] = had && over.n ? 'd6rest' : had ? why[k] : rest.length > 1 && h[rest[0][0]] && h[rest[1][0]] ? 'rest21' : 'rest'; }
  } else if (over.n) {
    const kin = Object.keys(fix).filter(k => k !== 'husband' && k !== 'wife'), base = kin.map(k => fix[k]).reduce(add, ZERO);
    if (kin.length) { radd = true; for (const k of kin) fix[k] = add(fix[k], mul(over, div(fix[k], base))); } else left = over;
  }
  const out = {}; for (const k of HEIRS) if (h[k]) out[k] = { n: h[k], all: fix[k] || ZERO, each: div(fix[k] || ZERO, fr(h[k])), why: why[k] || 'rest' };
  return { shares: out, left, awl, radd, blocked };
}
// what is divided: funeral and debts first, then a will of at most one third of what remains
export function toDivide({ total, funeral, debts, will }) {
  const v = x => Math.max(0, Number(x) || 0), a = Math.max(0, v(total) - v(funeral) - v(debts)), w = Math.min(v(will), a / 3);
  return { net: a - w, will: w, cut: v(will) > w + 1e-9 };
}
