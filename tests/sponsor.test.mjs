// The app's own ads: only the allowed kinds, a real picture, safe links, a text in every language, and only on the two
// places the owner agreed to (docs/ADS.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const at = p => new URL('../' + p, import.meta.url), read = p => fs.readFileSync(at(p), 'utf8');
globalThis.location ??= { search: '' }; globalThis.document ??= { referrer: '', documentElement: { style: {}, dataset: {}, classList: { toggle() {} } } }; globalThis.window ??= globalThis;
const { SPONSORS, KINDS } = await import('../public/js/sponsor.js');

test('every ad is of an allowed kind, with a picture, a safe link and a text in all 12 languages', () => {
  for (const bad of ['loan', 'music', 'film', 'adult', 'gambling', 'dating', 'insurance']) assert.ok(!KINDS.includes(bad), bad);
  assert.equal(new Set(SPONSORS.map(x => x.id)).size, SPONSORS.length);
  for (const x of SPONSORS) {
    assert.ok(KINDS.includes(x.kind), x.id); assert.ok(x.name && /^https:\/\//.test(x.href), x.id);
    assert.ok(!x.store || x.store.startsWith('https://play.google.com/store/apps/'), x.id); assert.ok(!x.until || /^\d{4}-\d\d-\d\d$/.test(x.until), x.id);
    assert.ok(fs.statSync(at('public' + x.img)).size > 1000, x.id);
    assert.equal(read('public/js/i18n.ads.js').split(`'${x.text}'`).length, 3, 'Hindi and English');
    for (const l of ['ur', 'ar', 'bn', 'gu', 'mr', 'ta', 'te', 'ml', 'kn', 'or']) { const w = JSON.parse(read(`data/lang/${l}.json`)); assert.ok(w[x.text] && w['ad.label'], l + ' ' + x.id); }
  }
});

test('ads stand only at the end of an article and on the first page of the wallpapers', () => {
  const used = fs.readdirSync(at('public/js'), { recursive: true }).filter(f => f.endsWith('.js') && f !== 'sponsor.js' && read('public/js/' + f).includes('sponsorCard')).sort();
  assert.deepEqual(used, ['pages/gallery.js', 'pages/libarticle.js']);
});
