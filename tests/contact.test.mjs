// The contact-info rule must behave identically in the database and in the browser.
//   database: public.contains_contact_info(text)  (migration 001 expressions + migration 010 digit normalisation)
//   browser : containsContactInfo / normalizeDigits / DIGIT_MAP in public/js/rules.js, and CONTACT_RE in public/js/ui.js
// One shared case list (tests/fixtures/contact_info_cases.json) and one shared digit list (digit_scripts.json).
// The database is the disposable main test database (001-010), through the guard.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { sqlSync } from './lib/db.mjs';
import { fuzzStrings } from './lib/fuzz.mjs';
import { containsContactInfo, normalizeDigits, DIGIT_MAP } from '../public/js/rules.js';
import { CONTACT_RE } from '../public/js/ui.js';

const spec = JSON.parse(fs.readFileSync(new URL('./fixtures/contact_info_cases.json', import.meta.url), 'utf8'));
const scripts = JSON.parse(fs.readFileSync(new URL('./fixtures/digit_scripts.json', import.meta.url), 'utf8')).scripts;
const lit = t => { assert.ok(!t.includes('$c$')); return `$c$${t}$c$`; };
const db = texts => {
  const out = sqlSync(texts.map((t, i) => `select ${i}, public.contains_contact_info(${lit(t)});`).join('\n')).split('\n');
  const r = new Array(texts.length); for (const l of out) { const [i, v] = l.split('|'); r[+i] = v === 't'; } return r;
};

test('the shared case list is well formed (112 cases, every group present, no open known gaps)', () => {
  assert.equal(spec.cases.length, 112);
  for (const c of spec.cases) { assert.equal(typeof c.text, 'string'); assert.equal(typeof c.baseline, 'boolean'); assert.equal(typeof c.contact, 'boolean'); assert.ok(!('known_gap' in c)); }
  for (const g of ['original_40', 'script_phone', 'script_nine_digits', 'mixed_script', 'email_digits', 'false_positive', 'ascii_control'])
    assert.ok(spec.cases.some(c => c.group === g), g);
  assert.equal(spec.cases.filter(c => c.group === 'original_40').length, 40);
  assert.equal(spec.cases.filter(c => c.fixed_by_010).length, 2);
});

test('N1 / N2 (browser): DIGIT_MAP has exactly the 120 digits of the 12 scripts in the fixture order, each -> its ASCII digit', () => {
  assert.equal(scripts.length, 12); assert.equal(DIGIT_MAP.size, 120);
  const keys = [...DIGIT_MAP.keys()];
  scripts.forEach((s, k) => {
    const z = parseInt(s.zero.slice(2), 16);
    for (let i = 0; i < 10; i++) {
      assert.equal(keys[k * 10 + i], String.fromCodePoint(z + i), `${s.name} ${i} order`);
      assert.equal(normalizeDigits(String.fromCodePoint(z + i)), String(i), `${s.name} ${i}`);
    }
  });
  assert.equal(normalizeDigits('abc ٫ ,/ ＡＢＣ ａｌｉ x'), 'abc ٫ ,/ ＡＢＣ ａｌｉ x', 'letters are never normalised');
});

test('N3-N6: database, rules.js and ui.js CONTACT_RE give exactly the "contact" answer for all 112 cases', () => {
  const d = db(spec.cases.map(c => c.text));
  const wrong = [];
  spec.cases.forEach((c, i) => {
    if (d[i] !== c.contact) wrong.push(`db ${c.group}: ${JSON.stringify(c.text)}`);
    if (containsContactInfo(c.text) !== c.contact) wrong.push(`rules.js ${c.group}: ${JSON.stringify(c.text)}`);
    if (CONTACT_RE.test(c.text) !== c.contact) wrong.push(`ui.js ${c.group}: ${JSON.stringify(c.text)}`);
  });
  assert.deepEqual(wrong, []);
});

test('N7: 2,000 fixed-seed fuzz strings - database and browser give the same answer for every one', () => {
  const texts = fuzzStrings(2000, 20261129);
  assert.equal(new Set(texts).size > 1900, true, 'varied input');
  const d = db(texts);
  const diff = texts.filter((t, i) => d[i] !== containsContactInfo(t));
  assert.deepEqual(diff.slice(0, 10), [], `${diff.length} differences`);
  const hits = d.filter(Boolean).length;
  assert.ok(hits > 100 && hits < 1900, `the fuzz set has both answers (${hits} detected)`);
});
