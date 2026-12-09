// Zakat: the arithmetic only. Rates and nisab weights are the commonly used ones (2.5%; nisab = 87.48 g of gold
// or 612.36 g of silver). Prices are typed in by the person (we do not fetch or guess market prices).
// Rulings beyond this (which jewellery counts, debts, a full lunar year) differ by school: the page says to ask a scholar.
export const RATE = 0.025;
export const NISAB_G = { gold: 87.48, silver: 612.36 };

// v: { cash, goldG, goldPrice, silverG, silverPrice, business, owed, debts, basis: 'silver'|'gold' } (rupees, grams)
export function zakat(v) {
  const n = k => { const x = Number(v[k]); return Number.isFinite(x) && x > 0 ? x : 0; };
  const gold = n('goldG') * n('goldPrice'), silver = n('silverG') * n('silverPrice');
  const assets = n('cash') + gold + silver + n('business') + n('owed');
  const net = Math.max(0, assets - n('debts'));
  const basis = v.basis === 'gold' ? 'gold' : 'silver';
  const price = basis === 'gold' ? n('goldPrice') : n('silverPrice');
  const nisab = price ? NISAB_G[basis] * price : null; // unknown until the price is entered
  const due = nisab != null && net >= nisab;
  return { gold, silver, assets, net, basis, nisab, due, amount: due ? Math.round(net * RATE * 100) / 100 : 0 };
}
