// /quiz: ten questions about the surahs, verses and Names of Allah, made from the app's own data (js/quiz.js). After each
// answer the right one is shown with a link to its place. Results stay on this device.
import { t, getLang } from '../i18n.js';
import '../i18n.daily.js';
import '../i18n.tools2.js';
import { h, icon } from '../ui.js';
import { pageTitle } from '../components.js';
import { surahName } from '../surahnames.js';
import { ROUND, TOPICS, makeRound, saveScore, scores } from '../quiz.js';
import { loadNames } from './names.js';

const get = async url => { const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
const ICON = { surah: 'quran', verse: 'search', next: 'list', names: 'star' };
let data = null;
async function load(topic) {
  data ||= { index: await get('/data/quran/index.json') };
  if (topic === 'names') data.names ||= await loadNames();
  if (topic === 'verse' || topic === 'next') data.verses ||= await get('/data/quran/all.json.gz');
  return data;
}

export default function quizPage(view, ctx) {
  ctx.setTitle(t('qz.title'), t('qz.intro'));
  const body = h('div.qz'); view.append(pageTitle(t('qz.title')), h('p.muted', t('qz.intro')), body);
  const sName = n => surahName(data.index.surahs[n - 1]);
  const label = (q, v) => (q.kind === 'surah' ? `${v}. ${sName(v)}` : q.kind === 'rev' ? t('qz.' + v) : q.kind === 'name' ? h('span', h('b.qz-oar', { lang: 'ar', dir: 'rtl' }, data.names[v - 1].arabic), h('small', data.names[v - 1].latin))
    : q.kind === 'mean' ? h('span', { lang: 'en', dir: 'ltr' }, data.names[v - 1].meaning) : q.kind === 'ar' ? h('span.qz-oar', { lang: 'ar', dir: 'rtl' }, v) : String(v));

  function start() {
    const sc = scores();
    body.replaceChildren(h('div.qz-topics', ...TOPICS.map(k => h('button.card.qz-topic', { type: 'button', 'data-topic': k, onclick: () => play(k) }, h('i.qz-ic', { 'aria-hidden': 'true' }, icon(ICON[k])),
      h('span.grow', h('b', t('qz.t.' + k)), h('small.muted', t('qz.d.' + k)), sc[k]?.played ? h('small.qz-best', icon('star'), t('qz.best', { n: sc[k].best, m: ROUND, p: sc[k].played })) : null), icon('chev')))),
    h('p.small.muted.center', t('qz.src'), getLang() === 'en' ? '' : ' ' + t('qz.enOnly')));
  }
  async function play(topic) {
    body.replaceChildren(h('div.skeleton'));
    let round; try { round = makeRound(topic, await load(topic)); } catch { if (ctx.alive()) body.replaceChildren(h('div.empty', icon('alert'), h('p', t('hd.error')), h('button.btn.ghost.sm', { type: 'button', onclick: () => play(topic) }, t('retry')))); return; }
    if (!ctx.alive()) return;
    let at = 0, right = 0; const wrong = [];
    const show = () => {
      const q = round[at], p = { ...q.p }; if (p.s) p.s = sName(p.s);
      const after = h('div.qz-after', { role: 'status' }), opts = h('div.qz-opts' + (q.kind === 'ar' ? '.wide' : ''), ...q.options.map((v, i) => h('button', { type: 'button', 'data-i': i, onclick: () => answer(i) }, label(q, v))));
      const answer = i => {
        const ok = i === q.right; if (ok) right++; else wrong.push(q);
        opts.querySelectorAll('button').forEach((b, k) => { b.disabled = true; if (k === q.right) b.classList.add('ok'); else if (k === i) b.classList.add('no'); });
        const next = h('button.btn', { type: 'button', 'data-next': '', onclick: () => { at++; if (at < round.length) show(); else end(); } }, t(at + 1 < round.length ? 'qz.next' : 'qz.result'));
        after.replaceChildren(h('b', { class: ok ? 'ok' : 'no' }, icon(ok ? 'check' : 'x'), t(ok ? 'qz.right' : 'qz.wrong')), h('a.small', { href: q.href, target: '_blank', rel: 'noopener' }, t('qz.see')), next); next.focus({ preventScroll: true });
      };
      body.replaceChildren(h('div.qz-top', h('button.iconbtn', { type: 'button', 'aria-label': t('qz.stop'), title: t('qz.stop'), onclick: start }, icon('x')), h('div.dy-bar', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(round.length), 'aria-valuenow': String(at + 1), 'aria-label': t('qz.title') }, h('i', { style: `width:${(at + 1) / round.length * 100}%` })), h('b', `${at + 1} / ${round.length}`)),
        h('section.card.qz-card', { 'data-right': q.right }, h('p.qz-ask', t('qz.q.' + q.ask, p)), q.ask === 'nameOf' ? h('p.qz-mean', { lang: 'en', dir: 'ltr' }, q.p.m) : null, q.ar ? h('p.qz-ar', { lang: 'ar', dir: 'rtl' }, q.ar) : null, q.latin ? h('p.muted.center', { style: 'margin:0' }, q.latin) : null, opts, after));
    };
    const end = () => {
      const best = saveScore(topic, right, round.length);
      body.replaceChildren(h('section.card.qz-end', h('div.nz-ring.qz-ring', { style: `--p:${right / round.length}` }, h('b', `${right}`)), h('h2', t('qz.end', { n: right, m: round.length })), h('p.muted', t(right === round.length ? 'qz.all' : right >= round.length * 0.6 ? 'qz.good' : 'qz.again.d')), best && right ? h('p.qz-best', icon('star'), t('qz.newbest')) : null,
        wrong.length ? h('div.qz-wrong', h('b', t('qz.learn')), h('ul', ...wrong.map(q => h('li', h('a', { href: q.href }, q.kind === 'mean' || q.kind === 'name' ? `${data.names[q.options[q.right] - 1].latin}: ${data.names[q.options[q.right] - 1].meaning}` : q.kind === 'ar' ? h('span', { lang: 'ar', dir: 'rtl' }, q.ar) : q.ar ? h('span', { lang: 'ar', dir: 'rtl' }, q.ar) : `${sName(q.p.s || q.options[q.right])}`))))) : null,
        h('div.row', { style: 'justify-content:center;gap:8px;flex-wrap:wrap' }, h('button.btn', { type: 'button', 'data-again': '', onclick: () => play(topic) }, icon('undo'), t('qz.again')), h('button.btn.ghost', { type: 'button', onclick: start }, t('qz.topics')))));
    };
    show();
  }
  start();
}
