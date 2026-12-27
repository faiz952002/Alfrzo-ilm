// The tafsir of a verse, in a sheet over the page: Al-Mukhtasar in Hindi, As-Saadi in Urdu and Arabic, as they come from
// QuranEnc.com (public/data/quran/tafsir, built by tools/tafsir-import.mjs), each with its title, version and source.
import { t, getLang } from './i18n.js';
import { langChip } from './langsheet.js';
import './i18n.quran.js';
import { surahName } from './surahnames.js';
import { h, icon, modal } from './ui.js';
import { S } from './store.js';

const memo = new Map();
const get = url => {
  if (!memo.has(url)) memo.set(url, fetch(url).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).catch(e => { memo.delete(url); throw e; }));
  return memo.get(url);
};
export const loadTafsirIndex = () => get('/data/quran/tafsir/index.json');       // [{ id, lang, dir, title, by, version, url, rows }]
export const loadTafsir = (id, n) => get(`/data/quran/tafsir/${id}/${n}.json.gz`); // [text of a verse, ...] or rows [[from, to, kind, text], ...]
export const TF_NAME = { hindi_mokhtasar: 'हिन्दी · अल-मुख़्तसर', urdu_saadi: 'اردو · تفسیر السعدی', arabic_saadi: 'العربية · تفسير السعدي' };
const KEY = 'alfrzo.quran.tafsir';
const store = { get() { try { return localStorage.getItem(KEY); } catch { return null; } }, set(v) { try { localStorage.setItem(KEY, v); } catch { /* private mode */ } } };
// the tafsir chosen on this device, else the one in the app's language (English pages: Hindi, there is no English one)
export const tafsirChoice = list => (list.find(x => x.id === store.get()) || list.find(x => x.lang === getLang()) || list[0]).id;

// what a tafsir says about one verse: { from, to, near, parts: [text, ...] }. As-Saadi sometimes explains several verses
// together, and a few verses only along with the one before: then that one is given, and "near" is true.
// kinds: a = explanation, b = words before it, c = words after it, p / x = the passage itself, headings (not shown)
export function tafsirOf(x, data, v) {
  if (!x.rows) return data[v - 1] ? { from: v, to: v, near: false, parts: [data[v - 1]] } : null;
  const a = data.map((r, i) => [r, i]).filter(([r]) => r[2] === 'a' && r[3].trim());
  let hit = a.filter(([r]) => r[0] <= v && v <= r[1]), near = false;
  if (!hit.length) { near = true; const before = a.filter(([r]) => r[1] < v); hit = before.length ? [before[before.length - 1]] : a.slice(0, 1); }
  if (!hit.length) return null;
  const take = new Set(hit.map(([, i]) => i)), first = hit[0][1], last = hit[hit.length - 1][1];
  for (let i = first - 1; i >= 0 && data[i][2] !== 'a'; i--) if (data[i][2] === 'b') take.add(i);
  for (let i = last + 1; i < data.length && data[i][2] !== 'a'; i++) if (data[i][2] === 'c') take.add(i);
  return { from: hit[0][0][0], to: hit[hit.length - 1][0][1], near, parts: [...take].sort((p, q) => p - q).map(i => data[i][3]).filter(s => s.trim()) };
}

// opens the sheet at a verse; loadSurah(n) gives the Arabic. Returns a function that closes it
export function tafsirSheet(index, loadSurah, s, v) {
  let closeIt = null;
  modal((sheet, close) => {
    closeIt = close; sheet.classList.add('qn-sheet', 'qt-sheet');
    const pick = h('div.qt-pick', { role: 'group', 'aria-label': t('qt.which') });
    const selS = h('select', { 'aria-label': t('qn.surah'), onchange: () => { s = +selS.value; v = 1; fill(); show(); } }, ...index.surahs.map(x => h('option', { value: x.n }, `${x.n}. ${surahName(x)}`)));
    const selV = h('select', { 'aria-label': t('qt.verse'), onchange: () => { v = +selV.value; show(); } });
    const fill = () => { selS.value = String(s); selV.replaceChildren(...Array.from({ length: index.surahs[s - 1].ayas }, (_, i) => h('option', { value: i + 1 }, String(i + 1)))); selV.value = String(v); };
    const body = h('div.qt-body', { 'aria-live': 'polite', tabindex: 0 });
    const move = d => { v += d; if (v < 1) { s--; v = index.surahs[s - 1].ayas; } else if (v > index.surahs[s - 1].ayas) { s++; v = 1; } fill(); show(); };
    const prev = h('button.btn.ghost.sm', { type: 'button', onclick: () => move(-1) }, t('qa.prev')), next = h('button.btn.ghost.sm', { type: 'button', onclick: () => move(1) }, t('qa.next'));
    let list = null, id = null, turn = 0;
    async function show() {
      const my = ++turn; prev.disabled = s === 1 && v === 1; next.disabled = s === 114 && v === index.surahs[113].ayas;
      body.replaceChildren(h('div.skeleton'));
      try {
        if (!list) {
          list = await loadTafsirIndex(); id = tafsirChoice(list);
          pick.replaceChildren(...list.map(x => h('button.chip', { type: 'button', lang: x.lang, 'data-tafsir': x.id, onclick: () => { id = x.id; store.set(id); show(); } }, TF_NAME[x.id] || x.title)));
        }
        const x = list.find(y => y.id === id), [ar, data] = await Promise.all([loadSurah(s), loadTafsir(id, s)]);
        if (my !== turn) return;
        for (const b of pick.children) b.setAttribute('aria-pressed', String(b.dataset.tafsir === id));
        const r = tafsirOf(x, data, v);
        body.replaceChildren(...[
          h('p.qr-ar.qt-ar', { lang: 'ar', dir: 'rtl' }, ar[v - 1]),
          r?.near ? h('p.small.qt-near', t('qt.near', { v: r.from === r.to ? r.from : `${r.from}-${r.to}` })) : r && r.to > r.from ? h('p.small.muted.qt-near', t('qt.range', { a: r.from, b: r.to })) : null,
          ...(r?.parts || []).map(p => h('p.qr-tr.qt-text', { lang: x.lang, dir: x.dir }, p)),
          h('p.small.muted.qt-src', t('qt.by'), ' ', h('a', { href: x.url, target: '_blank', rel: 'noopener' }, h('bdi', x.title)), ' · ', h('bdi', x.by), ` · ${t('qr.trVer', { v: x.version })} · QuranEnc.com · ${t('qt.note')}`),
        ].filter(Boolean));
        body.scrollTop = 0;
      } catch { if (my === turn) body.replaceChildren(h('div.empty', icon('alert'), h('p', t('qt.error')), h('button.btn.ghost.sm', { type: 'button', onclick: show }, t('retry')))); }
    }
    sheet.append(h('div.qn-shead', h('h2', icon('quran'), t('qt.title')), h('div.qn-sbtns', langChip(close, 'tafsir'), h('button.iconbtn.sm', { type: 'button', 'aria-label': t('qn.close'), onclick: close }, icon('x')))),
      pick, ...(getLang() === 'en' ? [h('p.small.muted.qt-noen', t('qt.noEn'))] : []), h('div.qn-two', h('label', t('qn.surah'), selS), h('label', t('qt.verse'), selV)), body,
      h('div.row.qt-nav', prev, h('button.btn.sm.gold', { type: 'button', onclick: () => { close(); S.go(`/quran/${s}#v-${v}`); } }, t('qt.open')), next));
    fill(); show();
  });
  return closeIt;
}
