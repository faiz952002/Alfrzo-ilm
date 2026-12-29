// /hifz: learning verses by heart. The verses of a surah are hidden step by step; a tap shows a hidden word. What is known is
// marked on this device only. The text is the app's Quran text (Tanzil), the sound its recitation (js/quranaudio.js).
import { t } from '../i18n.js';
import '../i18n.daily.js';
import '../i18n.mushaf.js';
import '../i18n.quran.js';
import '../i18n.tools2.js';
import { h, icon, toast } from '../ui.js';
import { pageTitle } from '../components.js';
import { surahName } from '../surahnames.js';
import { now, onAudio, playFrom, stop } from '../quranaudio.js';

const KEY = 'alfrzo.hifz', LEVELS = ['all', 'some', 'first', 'none'];
const get = async url => { const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
const clean = x => (Array.isArray(x) ? [...new Set(x.filter(v => Number.isInteger(v) && v >= 1 && v <= 286))].sort((a, b) => a - b) : []);
// { s, from, to, level, done: { surah: [verses] }, seen: { surah: time of the last practice } }
function state() { let x = null; try { x = JSON.parse(localStorage.getItem(KEY)); } catch { /* private mode */ }
  const s = Number.isInteger(x?.s) && x.s >= 1 && x.s <= 114 ? x.s : 112, done = {}; for (const [k, v] of Object.entries(x?.done || {})) if (+k >= 1 && +k <= 114 && clean(v).length) done[+k] = clean(v);
  return { s, from: x?.from >= 1 ? Math.floor(x.from) : 1, to: x?.to >= 1 ? Math.floor(x.to) : 10, level: LEVELS.includes(x?.level) ? x.level : 'all', done, seen: x?.seen && typeof x.seen === 'object' ? x.seen : {} }; }
const save = st => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* private mode */ } };
// which words of a verse are hidden: always the same ones for the same verse, so that they can be learned
export const hiddenWord = (level, s, v, i, n) => (level === 'none' ? true : level === 'first' ? i > 0 : level === 'some' ? n > 1 && (i * 7 + v * 3 + s) % 3 === 0 : false);

export default async function hifzPage(view, ctx) {
  ctx.setTitle(t('hf.title'), t('hf.intro'));
  const st = state(), q = ctx.query; if (/^\d+$/.test(q.get('s') || '') && +q.get('s') >= 1 && +q.get('s') <= 114 && +q.get('s') !== st.s) { st.s = +q.get('s'); st.from = 1; st.to = 10; }
  const wait = h('div.skeleton'); view.append(pageTitle(t('hf.title')), h('p.muted', t('hf.intro')), wait);
  let index; try { index = await get('/data/quran/index.json'); } catch { if (ctx.alive()) wait.replaceWith(h('div.empty', icon('alert'), h('p', t('hd.error')), h('button.btn.ghost.sm', { type: 'button', onclick: () => location.reload() }, t('retry')))); return; }
  if (!ctx.alive()) return;
  let text = [], turn = 0;
  const range = () => { const n = index.surahs[st.s - 1].ayas; st.from = Math.min(n, Math.max(1, st.from)); st.to = Math.min(n, Math.max(st.from, st.to)); };
  range();
  const selS = h('select', { 'aria-label': t('qn.surah'), onchange: () => { st.s = +selS.value; st.from = 1; st.to = 10; open(); } }, ...index.surahs.map(x => h('option', { value: x.n, selected: x.n === st.s }, `${x.n}. ${surahName(x)}`)));
  const num = key => h('input', { type: 'number', inputmode: 'numeric', min: 1, 'aria-label': t('hf.' + key), 'data-hf': key, onchange: e => { st[key] = Math.floor(+e.target.value) || 1; if (key === 'from' && st.to < st.from) st.to = st.from + 4; range(); save(st); draw(); } });
  const from = num('from'), to = num('to'), list = h('div.hf-list'), sum = h('p.small.muted', { role: 'status' }), mine = h('div');
  const levels = h('div.chips', { role: 'group', 'aria-label': t('hf.level') }, ...LEVELS.map(l => h('button.chip', { type: 'button', 'data-level': l, onclick: () => { st.level = l; save(st); draw(); } }, t('hf.l.' + l))));

  function verse(v) {
    const words = text[v - 1].split(' '), done = (st.done[st.s] || []).includes(v);
    const line = h('p.hf-ar', { lang: 'ar', dir: 'rtl' }, ...words.flatMap((w, i) => [i ? ' ' : null, hiddenWord(st.level, st.s, v, i, words.length)
      ? h('button.hf-w', { type: 'button', 'aria-label': t('hf.word'), onclick: e => e.currentTarget.replaceWith(h('span.hf-seen', w)) }, w) : h('span', w)]).filter(Boolean));
    const know = h('button.btn.sm' + (done ? '' : '.ghost'), { type: 'button', 'aria-pressed': String(done), 'data-know': v, onclick: () => {
      const all = new Set(st.done[st.s] || []); if (all.has(v)) all.delete(v); else all.add(v);
      if (all.size) st.done[st.s] = clean([...all]); else delete st.done[st.s]; st.seen[st.s] = Date.now(); save(st);
      if (st.done[st.s]?.length === text.length && all.has(v)) toast(t('hf.surahDone', { s: surahName(index.surahs[st.s - 1]) })); card.replaceWith(verse(v)); summary();
    } }, icon('check'), t(done ? 'hf.known' : 'hf.know'));
    const card = h('section.card.hf-v' + (done ? '.done' : ''), { 'data-v': v }, h('div.hf-top', h('b', String(v)), h('span.grow'), h('button.iconbtn.sm', { type: 'button', 'aria-label': t('hf.show'), title: t('hf.show'), 'data-show': '', onclick: () => { card.querySelectorAll('.hf-w').forEach(b => b.replaceWith(h('span.hf-seen', b.textContent))); } }, icon('eye')),
      h('button.iconbtn.sm', { type: 'button', 'aria-label': t('qa.playV'), title: t('qa.playV'), onclick: () => { const a = now(); if (a?.playing && a.s === st.s && a.v === v) stop(); else playFrom(index, st.s, v); } }, icon('headphones'))), line, h('div.row', know));
    return card;
  }
  function summary() {
    const n = (st.done[st.s] || []).length, all = text.length; sum.textContent = t('hf.sum', { n, m: all });
    const rows = Object.entries(st.done).map(([s, v]) => [+s, v.length, index.surahs[s - 1].ayas]).sort((a, b) => (st.seen[a[0]] || 0) - (st.seen[b[0]] || 0));   // practised longest ago first
    mine.replaceChildren(...(rows.length ? [h('section.card', h('h2.dy-h', icon('star'), t('hf.mine')), h('p.small.muted', t('hf.mine.d', { v: rows.reduce((x, r) => x + r[1], 0), s: rows.filter(r => r[1] === r[2]).length })),
      h('ul.hf-mine', ...rows.map(([s, k, a]) => h('li', h('button', { type: 'button', 'data-s': s, onclick: () => { st.s = s; st.from = 1; st.to = a; st.level = 'none'; st.seen[s] = Date.now(); selS.value = String(s); open(); scrollTo({ top: 0 }); } }, h('b', surahName(index.surahs[s - 1])), h('span.muted', `${k} / ${a}`), h('small.muted', k === a ? t('hf.revise') : t('hf.go')))))))] : []));
  }
  function draw() {
    from.value = String(st.from); to.value = String(st.to); from.max = to.max = text.length;
    levels.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.level === st.level)));
    const vs = []; for (let v = st.from; v <= st.to; v++) vs.push(v);
    list.replaceChildren(...vs.map(verse)); summary(); sung();
  }
  const sung = () => { const a = now(); for (const c of list.children) c.classList.toggle('sung', !!a && a.s === st.s && a.v === +c.dataset.v); };
  async function open() {
    range(); save(st); const my = ++turn; let x; try { x = await get(`/data/quran/${st.s}.json.gz`); } catch { if (ctx.alive() && my === turn) list.replaceChildren(h('p.muted', t('hd.error'))); return; }
    if (!ctx.alive() || my !== turn) return; text = x; draw();
  }
  wait.replaceWith(h('section.card.hf-set', h('label', t('qn.surah'), selS), h('div.hf-two', h('label', t('hf.from'), from), h('label', t('hf.to'), to)), h('div', h('small.muted', t('hf.level')), levels), sum,
    h('div.dy-links', h('button.btn.ghost.sm', { type: 'button', 'data-again': '', onclick: draw }, icon('undo'), t('hf.hide')), h('a.btn.ghost.sm', { href: `/quran/${st.s}` }, icon('book'), t('hf.open')))), list, mine, h('p.small.muted.center', t('hf.device')));
  ctx.cleanup(onAudio(sung));
  await open();
}
