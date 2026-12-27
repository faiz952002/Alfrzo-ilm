// Downloads the content of HadeethEnc.com (the Encyclopedia of Translated Prophetic Hadiths) through its official API,
// https://hadeethenc.com/api/v1, in Arabic, Hindi and English, so it can be checked and pinned in the repository.
// Run by .github/workflows/hadeethenc-fetch.yml (the network there can reach hadeethenc.com); it writes files only into
// the folder it is given, never into public/data, so no existing Quran or Hadith data is touched.
//
// Nothing is changed: every hadeeth object is saved exactly as the API returned it (only sorted by id). Next to the data,
// MANIFEST.json keeps the API address, the time of the download, the ids, the counts, the version data the API gives,
// and the SHA-256 of every file.
//
// HadeethEnc's terms (https://hadeethenc.com/en/api-docs): keep the translated text without changes to its meaning,
// credit HadeethEnc.com clearly, no unsuitable ads beside it; storing it for offline use is allowed, and the
// translations must stay free to read. Recommended: show the version, keep version data, stay up to date.
//
//   node tools/hadeethenc-fetch.mjs <out folder>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const API = 'https://hadeethenc.com/api/v1';
export const LANGS = ['ar', 'hi', 'en'];
const UA = 'alfrzo-ilm-importer (+https://github.com/faiz952002/alfrzo-ilm)';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function api(p, { empty = null } = {}) {
  const url = API + p;
  for (let i = 1; ; i++) {
    await sleep(150);   // gentle on their server
    let r;
    try { r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } }); } catch (e) { if (i < 5) { await sleep(2000 * i); continue; } throw new Error(`${url}: ${e.message}`); }
    if (r.status === 204 || r.status === 404) return empty;      // the API answers "nothing" this way
    if (r.ok) return r.json();
    if (i < 5 && (r.status === 429 || r.status >= 500)) { await sleep(3000 * i); continue; }
    throw new Error(`${url}: HTTP ${r.status}`);
  }
}

async function main(out) {
  fs.mkdirSync(out, { recursive: true });
  const write = (name, data) => fs.writeFileSync(path.join(out, name), JSON.stringify(data, null, 1) + '\n');
  const languages = await api('/languages');
  write('languages.json', languages);
  for (const l of LANGS) if (!languages.some(x => x.code === l)) throw new Error(`language ${l} is not offered by the API`);

  // every id: from the hadeeth lists of every category, in every language
  const ids = new Set(), cats = {};
  for (const l of LANGS) {
    const list = await api(`/categories/list/?language=${l}`, { empty: [] });
    cats[l] = list; write(`categories-${l}.json`, list);
    for (const c of list) {
      for (let page = 1; ; page++) {
        const r = await api(`/hadeeths/list/?language=${l}&category_id=${c.id}&page=${page}&per_page=100`);
        if (!r?.data?.length) break;
        for (const x of r.data) ids.add(String(x.id));
        if (page >= Number(r.meta?.last_page || 1)) break;
      }
    }
    console.log(`${l}: ${list.length} categories, ${ids.size} ids so far`);
  }
  const all = [...ids].sort((a, b) => Number(a) - Number(b));

  // each hadeeth in each language, exactly as returned
  const counts = {}, missing = {};
  for (const l of LANGS) {
    const got = new Map();
    for (let i = 0; i < all.length; i += 50) {
      const batch = all.slice(i, i + 50), r = await api(`/hadeeths/multiple/?ids=${batch.join(',')}&language=${l}`, { empty: [] });
      for (const x of r || []) got.set(String(x.id), x);
    }
    // a hadeeth the batch left out is asked once more on its own, to tell "not translated" from a hiccup
    for (const id of all) if (!got.has(id)) { const x = await api(`/hadeeths/one/?id=${id}&language=${l}`); if (x && String(x.id) === id) got.set(id, x); }
    const rows = all.filter(id => got.has(id)).map(id => got.get(id));
    counts[l] = rows.length; missing[l] = all.filter(id => !got.has(id));
    write(`hadeeths-${l}.json`, rows);
    console.log(`${l}: ${rows.length} hadeeths, ${missing[l].length} not in this language`);
  }

  // version data, as far as the API and its description give it
  const openapi = await fetch('https://hadeethenc.com/openapi.json', { headers: { 'User-Agent': UA } }).then(r => (r.ok ? r.text() : null)).catch(() => null);
  if (openapi) fs.writeFileSync(path.join(out, 'openapi.json'), openapi);
  const files = {};
  for (const f of fs.readdirSync(out).sort()) {
    const b = fs.readFileSync(path.join(out, f));
    files[f] = { bytes: b.length, sha256: crypto.createHash('sha256').update(b).digest('hex') };
  }
  const versionFields = {};
  for (const l of LANGS) {
    const rows = JSON.parse(fs.readFileSync(path.join(out, `hadeeths-${l}.json`), 'utf8'));
    versionFields[l] = [...new Set(rows.flatMap(x => Object.keys(x)).filter(k => /version/i.test(k)))];
  }
  write('MANIFEST.json', {
    source: 'HadeethEnc.com - Encyclopedia of Translated Prophetic Hadiths', api: API, terms: 'https://hadeethenc.com/en/api-docs',
    fetched_at: new Date().toISOString(), languages: LANGS, ids: all, counts, missing, version_fields: versionFields,
    note: 'Every hadeeth object is exactly as the API returned it; files are sorted by id only.', files,
  });
  console.log('done', JSON.stringify({ ids: all.length, counts }));
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv[2] || 'hadeethenc-out').catch(e => { console.error(e.message); process.exit(1); });
