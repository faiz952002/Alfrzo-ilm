// "Download" on /quran: the Quran, a translation and a tafsir kept on this device, so every surah opens without internet.
// They go into the same browser cache the service worker reads from when there is no internet (public/sw.js), which
// otherwise keeps only the surahs that were opened. The page itself and its code are kept by the service worker.
import { t, getLang } from './i18n.js';
import { langChip } from './langsheet.js';
import './i18n.quran.js';
import { h, icon, modal, toast } from './ui.js';
import { TF_NAME, loadTafsirIndex, tafsirChoice } from './qurantafsir.js';

const CACHE = 'alfrzo-read-v1';   // READ in public/sw.js
// sizes in MB, as the files travel (checked by tests/quran.test.mjs)
export const MB = { arabic: 1.3, hindi_omari: 1.1, urdu_junagarhi: 2, english_rwwad: 0.7, hindi_mokhtasar: 0.9, urdu_saadi: 3.1, arabic_saadi: 2.1 };
const TR_NAME = { hi: 'हिन्दी', ur: 'اردو', en: 'English' };
const all = f => Array.from({ length: 114 }, (_, i) => f(i + 1));
export const ARABIC = ['/data/quran/index.json', '/data/quran/all.json.gz', '/data/quran/LICENSE.txt', '/data/quran/tr/index.json', '/data/quran/tafsir/index.json', ...all(n => `/data/quran/${n}.json.gz`),
  '/fonts/UthmanicHafs-v3.ttf', '/data/quran/mushaf/index.json', '/data/quran/mushaf/LICENSE.txt', ...Array.from({ length: 31 }, (_, i) => `/data/quran/mushaf/${i + 1}.json.gz`),
  ...['hero', 'hero-s', 'lantern', 'niche', 'foot-l', 'foot-r', 'mq-lantern', 'mq-plant'].map(x => `/img/quran/${x}.webp`)];
export const trFiles = id => [`/data/quran/tr/${id}/INFO.txt`, `/data/quran/tr/${id}/text.json.gz`, ...all(n => `/data/quran/tr/${id}/${n}.json.gz`)];
export const tfFiles = id => [`/data/quran/tafsir/${id}/INFO.txt`, ...all(n => `/data/quran/tafsir/${id}/${n}.json.gz`)];
const usable = () => 'caches' in window && 'serviceWorker' in navigator;

// which parts are complete on this device: looked up in the cache itself, not remembered
export async function savedParts(trs, tfs) {
  if (!usable()) return [];
  try {
    const c = await caches.open(CACHE), have = new Set((await c.keys()).map(r => new URL(r.url).pathname)), full = l => l.every(f => have.has(f));
    return [full(ARABIC) && 'arabic', ...trs.filter(x => full(trFiles(x.id))).map(x => x.id), ...tfs.filter(x => full(tfFiles(x.id))).map(x => x.id)].filter(Boolean);
  } catch { return []; }
}
// six files at a time; onStep(done, total). Files already kept are not fetched again
export async function save(files, onStep = () => {}, alive = () => true) {
  const c = await caches.open(CACHE); let i = 0, done = 0;
  const work = async () => {
    while (i < files.length && alive()) {
      const f = files[i++], url = new URL(f, location.origin).href;
      if (!await c.match(url)) { const r = await fetch(url); if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`); await c.put(url, r); }
      onStep(++done, files.length);
    }
  };
  await Promise.all(Array.from({ length: 6 }, work));
}

export function offlineSheet(trs, trId) {
  let closeIt = null, open = true;
  modal((sheet, x) => {
    const close = () => { open = false; x(); }; closeIt = close;
    sheet.classList.add('qn-sheet');
    const head = h('div.qn-shead', h('h2', icon('download'), t('qo.title')), h('div.qn-sbtns', langChip(close, 'offline'), h('button.iconbtn.sm', { type: 'button', 'aria-label': t('qn.close'), onclick: close }, icon('x'))));
    if (!usable()) { sheet.append(head, h('p', t('qo.no'))); return; }
    const pick = (key, opts, val) => { const s = h('select', { 'data-pick': key, onchange: paint }, h('option', { value: '' }, t('qo.none')), ...opts); s.value = val; return s; };
    const size = h('b.qo-size'), fill = h('i'), pct = h('span.small'), bar = h('div.qo-bar', { hidden: true, role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': t('qo.title') }, fill);
    const go = h('button.btn.gold', { type: 'submit' }, icon('download'), t('qo.start')), saved = h('div.qo-saved');
    const tr = pick('tr', trs.map(a => h('option', { value: a.id }, TR_NAME[a.lang] || a.lang)), trs.some(a => a.id === trId) ? trId : '');
    const tf = pick('tf', [], '');
    let tfs = [];
    function paint() { size.textContent = t('qo.size', { n: (MB.arabic + (MB[tr.value] || 0) + (MB[tf.value] || 0)).toFixed(1) }); }
    const nameOf = id => (id === 'arabic' ? t('qo.arabic') : trs.some(a => a.id === id) ? `${t('qo.tr')}: ${TR_NAME[trs.find(a => a.id === id).lang]}` : `${t('qo.tf')}: ${TF_NAME[id]}`);
    async function paintSaved() {
      const parts = await savedParts(trs, tfs); if (!open) return;
      saved.replaceChildren(...(parts.length ? [h('b', t('qo.saved')), h('ul', ...parts.map(p => h('li', { 'data-saved': p }, icon('check'), nameOf(p)))),
        h('button.btn.ghost.sm.qo-remove', { type: 'button', onclick: async () => {
          const c = await caches.open(CACHE); for (const r of await c.keys()) if (/^\/(data|img)\/quran\/|^\/fonts\//.test(new URL(r.url).pathname)) await c.delete(r);
          toast(t('qo.removed')); bar.hidden = true; pct.textContent = ''; paintSaved();
        } }, icon('trash'), t('qo.remove'))] : []));
    }
    sheet.append(head, h('p', t('qo.intro')),
      h('form.qn-form', { onsubmit: async e => {
        e.preventDefault(); go.disabled = true; bar.hidden = false;
        try {
          await save([...ARABIC, ...(tr.value ? trFiles(tr.value) : []), ...(tf.value ? tfFiles(tf.value) : [])], (n, all) => {
            const p = Math.floor((n / all) * 100); fill.style.width = p + '%'; bar.setAttribute('aria-valuenow', p); pct.textContent = t('qo.progress', { n: p });
          }, () => open);
          if (open) pct.textContent = t('qo.done');
        } catch { if (open) { pct.textContent = t('qo.fail'); toast(t('qo.fail'), true); } }
        go.disabled = false; paintSaved();
      } },
      h('p.qo-ar', icon('check'), t('qo.arabic')), h('div.qn-two.even', h('label', t('qo.tr'), tr), h('label', t('qo.tf'), tf)), h('p.small.muted', size, ' · ', t('qo.audio')), go, bar, pct), saved);
    paint(); paintSaved();
    loadTafsirIndex().then(l => { tfs = l; tf.append(...l.map(a => h('option', { value: a.id }, TF_NAME[a.id]))); tf.value = getLang() === 'en' ? '' : tafsirChoice(l); paint(); paintSaved(); }).catch(() => {});
  });
  return () => closeIt?.();
}
