// /inheritance: who gets which part (js/inherit.js). For understanding only: a scholar has not checked it yet, and the page
// says so first. Nothing that is typed here is stored or sent.
import { t } from '../i18n.js';
import '../i18n.daily.js';
import '../i18n.tools2.js';
import { h, icon } from '../ui.js';
import { pageTitle } from '../components.js';
import { HEIRS, MAX, shares, toDivide } from '../inherit.js';

const GROUPS = [['ih.g.family', ['wife', 'husband', 'son', 'daughter', 'father', 'mother']], ['ih.g.more', ['sonSon', 'sonDaughter', 'grandfather', 'gmFather', 'gmMother']], ['ih.g.sib', ['brother', 'sister', 'pBrother', 'pSister', 'mSibling']]];
const money = n => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(Math.round(n * 100) / 100);
const part = f => (f.n === 0 ? '0' : f.d === 1 ? '1' : `${f.n}/${f.d}`), pct = f => `${Math.round(f.n / f.d * 10000) / 100}%`;

export default function inheritancePage(view, ctx) {
  ctx.setTitle(t('ih.title'), t('ih.intro'));
  let who = 'man'; const n = Object.fromEntries(HEIRS.map(k => [k, 0])), cash = { total: '', funeral: '', debts: '', will: '' }, out = h('div.ih-out', { 'aria-live': 'polite' }), form = h('div');
  const field = (k, hint) => h('label.ih-money', t('ih.' + k), h('input', { type: 'number', inputmode: 'decimal', min: 0, step: 'any', 'data-ih': k, placeholder: '0', oninput: e => { cash[k] = e.target.value; result(); } }), hint ? h('small.muted', t(hint)) : null);
  const row = k => { const num = h('b.ih-n', { 'aria-live': 'polite' }, String(n[k])), max = MAX[k] || 20, set = d => { n[k] = Math.max(0, Math.min(max, n[k] + d)); num.textContent = String(n[k]); less.disabled = !n[k]; plus.disabled = n[k] >= max; result(); };
    const less = h('button.iconbtn', { type: 'button', 'aria-label': `${t('ih.h.' + k)} −1`, disabled: !n[k], onclick: () => set(-1) }, '−'), plus = h('button.iconbtn', { type: 'button', 'aria-label': `${t('ih.h.' + k)} +1`, disabled: n[k] >= max, onclick: () => set(1) }, '+');
    return h('li', { 'data-heir': k }, h('span.grow', t('ih.h.' + k)), less, num, plus); };
  const draw = () => {
    form.replaceChildren(h('div.chips', { role: 'group', 'aria-label': t('ih.who') }, ...['man', 'woman'].map(x => h('button.chip', { type: 'button', 'data-who': x, 'aria-pressed': String(who === x), onclick: () => { who = x; n.husband = 0; n.wife = 0; draw(); result(); } }, t('ih.' + x)))),
      ...GROUPS.map(([title, list], i) => { const ul = h('ul.ih-heirs', ...list.filter(k => k !== (who === 'man' ? 'husband' : 'wife')).map(row)); return i ? h('details.ih-more', { open: list.some(k => n[k]) }, h('summary', t(title)), ul) : h('div', h('b', t(title)), ul); }));
  };
  function result() {
    const r = shares(n), m = toDivide(cash), list = Object.entries(r.shares), has = Number(cash.total) > 0;
    if (!list.length) return out.replaceChildren(h('p.muted.center', t('ih.empty')));
    const notes = [has && m.cut ? 'ih.n.cut' : null, r.awl ? 'ih.n.awl' : null, r.radd ? 'ih.n.radd' : null, r.left.n ? 'ih.n.left' : null, n.grandfather && !r.blocked.grandfather && ['brother', 'sister', 'pBrother', 'pSister'].some(k => n[k]) ? 'ih.n.grand' : null].filter(Boolean);
    out.replaceChildren(h('section.card', h('h2.dy-h', icon('scales'), t('ih.result')), has ? h('p.small', t('ih.net', { n: money(m.net) }), m.will ? ' · ' + t('ih.netwill', { n: money(m.will) }) : '') : null,
      h('div.rz-scroll', h('table.ih-table', h('thead', h('tr', ...['ih.c.heir', 'ih.c.part', 'ih.c.each', ...(has ? ['ih.c.sum'] : [])].map(k => h('th', { scope: 'col' }, t(k))))),
        h('tbody', ...list.map(([k, x]) => h('tr', { 'data-share': k, 'data-part': part(x.all) }, h('td', h('b', t('ih.h.' + k), x.n > 1 ? ` × ${x.n}` : ''), h('small.muted', t('ih.w.' + x.why))), h('td', h('b', part(x.all)), h('small.muted', pct(x.all))), h('td', h('b', part(x.each)), h('small.muted', pct(x.each))), has ? h('td', h('b', money(m.net * x.each.n / x.each.d)), x.n > 1 ? h('small.muted', t('ih.eachone')) : null) : null))))),
      ...notes.map(k => h('p.small.ih-note', icon('alert'), ' ', t(k, { p: part(r.left) }))),
      Object.keys(r.blocked).length ? h('p.small.muted', h('b', t('ih.blocked')), ' ', Object.entries(r.blocked).map(([k, by]) => t('ih.by', { a: t('ih.h.' + k), b: t('ih.h.' + by) })).join(' · ')) : null));
  }
  draw(); result();
  view.append(pageTitle(t('ih.title')), h('p.muted', t('ih.intro')), h('div.notice.ih-warn', { role: 'note' }, icon('alert'), h('div', h('b', t('ih.warn')), h('p.small', t('ih.warn.d')), h('a.btn.sm', { href: '/scholars' }, icon('scholar'), t('zk.ask')))),
    h('div.dy-grid', h('div', h('section.card', h('h2.dy-h', icon('user'), t('ih.who')), form), h('section.card', h('h2.dy-h', icon('list'), t('ih.money')), h('p.small.muted', t('ih.money.d')), h('div.ih-cash', field('total'), field('funeral'), field('debts'), field('will', 'ih.will.d')))),
      h('div', out, h('section.card', h('h2.dy-h', icon('book'), t('ih.src')), h('ul.ih-src', ...[['/quran/4#v-11', 'ih.s.11'], ['/quran/4#v-12', 'ih.s.12'], ['/quran/4#v-176', 'ih.s.176'], ['/hadith/bukhari#h-6732', 'ih.s.6732'], ['/hadith/bukhari#h-2744', 'ih.s.2744'], ['/hadith/bukhari#h-6736', 'ih.s.6736']].map(([href, k]) => h('li', h('a', { href }, t(k))))),
        h('p.small.muted', t('ih.limits'))))), h('p.small.muted.center', t('ih.private')));
}
