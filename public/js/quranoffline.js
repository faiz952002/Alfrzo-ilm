// "Download" on /quran: the Quran, a translation and a tafsir kept on this device, so every surah opens without internet.
// They go into the same browser cache the service worker reads from when there is no internet (public/sw.js), which
// otherwise keeps only the surahs that were opened. The page itself and its code are kept by the service worker.
// The many small files come in packs (tools/quran-pack.mjs) and are kept one by one: some 25 trips to the server instead
// of 270. The percent is counted in bytes that arrived, so it moves evenly; a moment without internet does not end it.
import { t, getLang } from './i18n.js';
import { LANG_NAME, langChip } from './langsheet.js';
import './i18n.quran.js';
import { h, icon, modal, toast } from './ui.js';
import { TF_NAME, loadTafsirIndex, tafsirChoice } from './qurantafsir.js';
import { ALL, ARABIC, SURAHS, jobsFor, tfFiles, trFiles } from './quranfiles.js';

const CACHE = 'alfrzo-read-v1';   // READ in public/sw.js
// sizes in MB, as the files travel (checked by tests/quran.test.mjs)
export const MB = { arabic: 1.1, hindi_omari: 1, urdu_junagarhi: 1.9, english_rwwad: 0.6, bengali_rwwad: 0.9, gujarati_omari: 0.8, tamil_omar: 1, telugu_muhammad: 1.1, malayalam_kunhi: 1.1, kannada_hamza: 0.8,
  hindi_mokhtasar: 0.8, urdu_saadi: 3, arabic_saadi: 2 };
const usable = () => 'caches' in window && 'serviceWorker' in navigator;

const here = f => new URL(f, location.origin).href;
// the files kept on this device: looked up in the cache itself, not remembered
async function keptIn(c) {
  const have = new Set();
  for (const q of await c.keys()) { const f = new URL(q.url).pathname; if (f.startsWith('/data/quran/pack/')) await c.delete(q); else have.add(f); }   // a pack is only for the way (an older service worker kept it)
  return have;
}
// which parts are complete on this device
export async function savedParts(trs, tfs) {
  if (!usable()) return [];
  try {
    const have = await keptIn(await caches.open(CACHE)), full = l => l.every(f => have.has(f));
    return [full(ARABIC) && 'arabic', ...trs.filter(x => full(trFiles(x.id))).map(x => x.id), ...tfs.filter(x => full(tfFiles(x.id))).map(x => x.id)].filter(Boolean);
  } catch { return []; }
}
async function* chunks(r) {
  const rd = r.body?.getReader?.(); if (!rd) { yield new Uint8Array(await r.arrayBuffer()); return; }
  for (;;) { const { done, value } = await rd.read(); if (done) return; yield value; }
}
// one file or pack; add(bytes): what has arrived since the last call
async function fetchJob(c, j, add) {
  const r = await fetch(j.u, { priority: 'low', ...(j.pack ? { cache: 'no-store' } : {}) }); if (!r.ok) throw new Error(`${j.u}: HTTP ${r.status}`);
  const keep = (f, body, type = 'application/json; charset=utf-8') => c.put(here(f), new Response(body, { headers: { 'Content-Type': type } }));
  let bytes = 0; const count = n => { bytes += n; const now = Math.min(1, bytes / j.size[1]) * j.size[0]; if (now > (j.got || 0)) { add(now - (j.got || 0)); j.got = now; } };
  if (j.pack) {
    // a line is a file: "<address>":<content>, - kept as soon as it is complete
    const dec = new TextDecoder(), miss = new Set(j.gives); let rest = '';
    const line = async s => { const m = s.indexOf('":'); if (s[0] !== '"' || m < 0) return; const f = s.slice(1, m); if (miss.delete(f)) await keep(f, s.slice(m + 2).replace(/,$/, '')); };
    for await (const x of chunks(r)) {
      let from = rest.length; rest += dec.decode(x, { stream: true });
      for (let n; (n = rest.indexOf('\n', from)) >= 0; from = 0) { await line(rest.slice(0, n)); rest = rest.slice(n + 1); }
      count(x.length);
    }
    if (miss.size) throw new Error(`${j.u}: ${miss.size} files are missing`);
    return;
  }
  const parts = []; for await (const x of chunks(r)) { parts.push(x); count(x.length); }
  const body = new Blob(parts); await keep(j.u, body, r.headers.get('content-type') || undefined);
  if (j.u === ALL) { const all = JSON.parse(await body.text()); for (const [i, f] of SURAHS.entries()) await keep(f, JSON.stringify(all[i])); }
}
// everything that is not kept yet; onStep(0-1). A file that fails is tried three times
export async function save(files, onStep = () => {}, wait = 1500) {
  const ix = await fetch('/data/quran/pack/index.json', { cache: 'no-cache' }); if (!ix.ok) throw new Error('HTTP ' + ix.status);
  const c = await caches.open(CACHE), have = await keptIn(c), jobs = jobsFor(files, await ix.json()), all = jobs.reduce((n, j) => n + j.size[0], 0);
  let got = 0, bad = false; const add = n => { got += n; onStep(Math.min(1, got / all)); };
  const todo = jobs.filter(j => { const old = j.gives.every(f => have.has(f)); if (old) got += j.size[0]; return !old; }); add(0);
  // two of the five begin with the big ones, the others with the small ones: the bar moves from the start and does not wait at the end
  const big = todo.filter(j => j.size[0] > 60_000), small = todo.filter(j => j.size[0] <= 60_000);
  const work = async (_, n) => {
    for (let j; !bad && (j = n < 2 ? big.shift() || small.shift() : small.shift() || big.shift());) {
      for (let k = 1; ; k++) { try { await fetchJob(c, j, add); break; } catch (e) { if (k === 3 || bad) { bad = true; throw e; } await new Promise(x => setTimeout(x, wait * k)); } }
    }
  };
  await Promise.all(Array.from({ length: 5 }, work)); await keptIn(c);
}

// the download that is going on: it does not stop when the popup is closed, and is shown again when it is opened
let run = null;
function start(tr, tf) {
  const me = run = { tr, tf, p: 0, step: null, end: null };
  save([...ARABIC, ...(tr ? trFiles(tr) : []), ...(tf ? tfFiles(tf) : [])], p => { me.p = p; me.step?.(); }).then(() => true, () => false).then(ok => {
    run = null; if (me.end) me.end(ok); if (!me.end || !ok) toast(t(ok ? 'qo.done' : 'qo.fail'), !ok);
  });
}

export function offlineSheet(trs, trId) {
  let open = true;
  return modal((sheet, close) => {
    sheet.classList.add('qn-sheet');
    const head = h('div.qn-shead', h('h2', icon('download'), t('qo.title')), h('div.qn-sbtns', langChip(close, 'offline'), h('button.iconbtn.sm', { type: 'button', 'aria-label': t('qn.close'), onclick: close }, icon('x'))));
    if (!usable()) { sheet.append(head, h('p', t('qo.no'))); return; }
    const pick = (key, opts, val) => { const s = h('select', { 'data-pick': key, onchange: paint }, h('option', { value: '' }, t('qo.none')), ...opts); s.value = val; return s; };
    const size = h('b.qo-size'), fill = h('i'), pct = h('span.small'), bar = h('div.qo-bar', { hidden: true, role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': t('qo.title') }, fill);
    const go = h('button.btn.gold', { type: 'submit' }, icon('download'), t('qo.start')), saved = h('div.qo-saved'), more = h('p.small.muted', { hidden: true }, t('qo.goOn'));
    const tr = pick('tr', trs.map(a => h('option', { value: a.id }, LANG_NAME[a.lang] || a.lang)), run ? run.tr : trs.some(a => a.id === trId) ? trId : '');
    const tf = pick('tf', [], '');
    let tfs = [];
    function paint() { size.textContent = t('qo.size', { n: (MB.arabic + (MB[tr.value] || 0) + (MB[tf.value] || 0)).toFixed(1) }); }
    // the download that is going on, shown in this popup
    function follow() {
      const busy = on => { go.disabled = tr.disabled = tf.disabled = on; more.hidden = !on; for (const b of saved.querySelectorAll('button')) b.disabled = on; };
      const show = n => { fill.style.width = `${n * 100}%`; const p = n < 1 ? Math.min(99, Math.floor(n * 100)) : 100; if (bar.getAttribute('aria-valuenow') === String(p)) return; bar.setAttribute('aria-valuenow', p); pct.textContent = t('qo.progress', { n: p }); };
      bar.hidden = false; busy(true); show(run.p); run.step = () => show(Math.min(run.p, 0.999));
      run.end = ok => { if (ok) show(1); pct.textContent = t(ok ? 'qo.done' : 'qo.fail'); busy(false); paintSaved(); };
    }
    const nameOf = id => (id === 'arabic' ? t('qo.arabic') : trs.some(a => a.id === id) ? `${t('qo.tr')}: ${LANG_NAME[trs.find(a => a.id === id).lang]}` : `${t('qo.tf')}: ${TF_NAME[id]}`);
    async function paintSaved() {
      const parts = await savedParts(trs, tfs); if (!open) return;
      saved.replaceChildren(...(parts.length ? [h('b', t('qo.saved')), h('ul', ...parts.map(p => h('li', { 'data-saved': p }, icon('check'), nameOf(p)))),
        h('button.btn.ghost.sm.qo-remove', { type: 'button', disabled: !!run, onclick: async () => {
          const c = await caches.open(CACHE); for (const r of await c.keys()) if (/^\/(data|img)\/quran\/|^\/fonts\//.test(new URL(r.url).pathname)) await c.delete(r);
          toast(t('qo.removed')); bar.hidden = true; pct.textContent = ''; paintSaved();
        } }, icon('trash'), t('qo.remove'))] : []));
    }
    sheet.append(head, h('p', t('qo.intro')),
      h('form.qn-form', { onsubmit: e => { e.preventDefault(); if (!run) { start(tr.value, tf.value); follow(); } } },
      h('p.qo-ar', icon('check'), t('qo.arabic')), h('div.qn-two.even', h('label', t('qo.tr'), tr), h('label', t('qo.tf'), tf)), h('p.small.muted', size, ' · ', t('qo.audio')), go, bar, pct, more), saved);
    paint(); if (run) follow(); paintSaved();
    loadTafsirIndex().then(l => { tfs = l; tf.append(...l.map(a => h('option', { value: a.id }, TF_NAME[a.id]))); tf.value = run ? run.tf : getLang() === 'en' ? '' : tafsirChoice(l); paint(); paintSaved(); }).catch(() => {});
  }, () => { open = false; if (run) run.step = run.end = null; });
}
