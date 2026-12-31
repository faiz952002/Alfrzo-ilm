// Zakat: the arithmetic only. Rates and nisab weights are the commonly used ones (2.5%; nisab = 87.48 g of gold
// or 612.36 g of silver). Prices are typed in by the person (we do not fetch or guess market prices).
// Rulings beyond this (which jewellery counts, debts, a full lunar year) differ by school: the page says to ask a scholar.
export const RATE = 0.025;
export const NISAB_G = { gold: 87.48, silver: 612.36 };

// v: { cash, metal (gold and silver as one value, instead of weight and price), other, goldG, goldPrice, silverG, silverPrice, business, owed, debts, basis: 'silver'|'gold' } (rupees, grams)
// result.missing: metals with a weight but no price (then due is false and the page asks for the price)
export function zakat(v) {
  const n = k => { const x = Number(v[k]); return Number.isFinite(x) && x > 0 ? x : 0; };
  const gold = n('goldG') * n('goldPrice'), silver = n('silverG') * n('silverPrice');
  const assets = n('cash') + n('metal') + gold + silver + n('business') + n('other') + n('owed');
  const net = Math.max(0, assets - n('debts'));
  const basis = v.basis === 'gold' ? 'gold' : 'silver';
  const price = basis === 'gold' ? n('goldPrice') : n('silverPrice');
  const nisab = price ? NISAB_G[basis] * price : null; // unknown until the price is entered
  // a weight typed without its price cannot be counted: no answer until the price is there (not a wrong "not due")
  const missing = ['gold', 'silver'].filter(m => n(m + 'G') > 0 && !n(m + 'Price'));
  const due = !missing.length && nisab != null && net >= nisab;
  return { gold, silver, assets, net, basis, nisab, due, missing, amount: due ? Math.round(net * RATE * 100) / 100 : 0 };
}
