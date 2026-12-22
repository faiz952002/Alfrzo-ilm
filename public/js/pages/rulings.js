// /rulings and /rulings/:kind - which act is farz, wajib, sunnat, mustahab, makruh or haram, shown with a picture.
// The ruling and the name of each act are always written in Hindi, Urdu and English; the explanation follows the app's
// language. Needs no database.
import { t, getLang } from '../i18n.js';
import '../i18n.daily.js';      // the rl.* texts
import { h, icon } from '../ui.js';
import { S } from '../store.js';
import { pageTitle } from '../components.js';
import { KINDS, ACTS, SOURCES, REVIEWED, isKind, refHref } from '../rulingsdata.js';

const at = () => ({ hi: 0, ur: 1 })[getLang()] ?? 2;      // the language of single-language text (Arabic pages: English)
const TAG = [['hi', 'ltr'], ['ur', 'rtl'], ['en', 'ltr']];
const say = (tag, words, i, extra = {}) => h(tag, { lang: TAG[i][0], dir: TAG[i][1], ...extra }, words[i]);
const three = (tag, words) => TAG.map((_, i) => say(tag, words, i));

const source = r => h('a.rl-ref', { href: refHref(r) }, icon('book'), h('span', `${SOURCES[r[0]][at()]} `, h('bdi', r[0] === 'q' ? `${r[1]}:${r[2]}` : String(r[2]))));
function card(a, kind) {
  const i = at();
  return h('article.card.rl-card.rl-' + a.k, { id: `r-${a.id}` },
    h('div.rl-pic', h('img', { src: `/img/rulings/${a.id}.svg`, alt: a.name[i], width: 400, height: 300, loading: 'lazy', decoding: 'async' })),
    h('p.rl-badge', three('b', kind.name)),
    h('div.rl-body', h('h3.rl-names', three('span', a.name)),
      a.sub ? h('p.rl-subs', say('span', a.sub, i)) : null,
      say('p', a.text, i, { class: 'rl-text' }),
      h('div.rl-foot', h('div.rl-refs', { role: 'group', 'aria-label': t('rl.src') }, source(a.ref), a.also ? source(a.also) : null),
        h('span.rl-mark' + (kind.do ? '' : '.no'), icon(kind.do ? 'check' : 'x'), t(kind.do ? 'rl.do' : 'rl.avoid')))));
}

const section = kind => h('section.rl-sec.rl-' + kind.k, { 'data-k': kind.k },
  h('div.rl-head', h('h2', three('span', kind.name)), h('div.rl-mean', three('p', kind.mean))),
  h('div.rl-grid', ACTS.filter(a => a.k === kind.k).map(a => card(a, kind))));

export default async function rulingsPage(view, ctx) {
  const want = ctx.params?.kind, i = at();
  if (want && !isKind(want)) return S.go('/rulings', true);
  const shown = isKind(want) ? KINDS.filter(x => x.k === want) : KINDS;
  ctx.setTitle(shown.length === 1 ? `${shown[0].name[i]} · ${t('rl.title')}` : t('rl.title'), shown.length === 1 ? shown[0].mean[i] : t('rl.sub'));
  const tab = (href, label, n, on, k) => h('a.rl-tab' + (k ? '.rl-' + k : ''), { href, ...(on ? { 'aria-current': 'page' } : {}) }, label, h('small', String(n)));
  view.append(pageTitle(t('rl.title')), h('p.muted.rl-intro', t('rl.sub')),
    h('nav.rl-tabs', { 'aria-label': t('rl.kinds') }, tab('/rulings', t('rl.all'), ACTS.length, shown.length > 1),
      KINDS.map(x => tab(`/rulings/${x.k}`, x.name[i], ACTS.filter(a => a.k === x.k).length, shown.length === 1 && shown[0] === x, x.k))),
    ...shown.map(section),
    h('div.card.rl-note', icon('info'), h('div', h('p', t('rl.note')), REVIEWED ? null : h('p', h('b', t('rl.pending'))), h('p.small.muted', t('rl.art'))), h('a.btn.sm', { href: '/ulama' }, t('rl.ask'))));
}
