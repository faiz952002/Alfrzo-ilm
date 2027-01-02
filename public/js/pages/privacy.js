import { S } from '../store.js';
import { t } from '../i18n.js';
import '../i18n.pages.js';
import '../i18n.v2.js';
import '../i18n.worship.js';
import { h, icon } from '../ui.js';
import { pageTitle } from '../components.js';
import { POLICY_LINKS } from './legal.js';

// Every statement here describes what the code and database actually do (see supabase/schema.sql).
const SECTIONS = [['eyeoff', 'pv.anon'], ['lock', 'pv.phone'], ['shield', 'pv.who'], ['image', 'pv.img'], ['book', 'pv.refs'], ['chat', 'pv.chat'], ['check', 'pv.mine'], ['video', 'pv.reels'], ['trash', 'pv.delete'], ['alert', 'pv.disc']];

export default async function privacy(view, ctx) {
  ctx.setTitle(t('privacy.title'), t('pv.intro'));
  const mail = S.cfg.CONTACT_EMAIL;
  view.append(pageTitle(t('privacy.title')),
    h('div.notice.good', icon('shield'), h('div', t('pv.intro'))),
    ...SECTIONS.map(([ic, k]) => h('section.card', h('h2', { style: 'display:flex;gap:8px;align-items:center;color:var(--em-800);font-size:1.17em' }, icon(ic, ''), t(k + '.t')), h('p', { style: 'margin:8px 0 0' }, t(k + '.d')),
      k === 'pv.delete' ? h('a.btn.ghost.sm', { href: '/delete-account', style: 'margin-top:10px' }, t('da.how.t')) : null)),
    h('section.card', h('h2', { style: 'font-size:1.17em' }, t('pv.contact.t')), h('p', { style: 'margin:8px 0 0' }, mail ? [t('pv.contact.d'), ' ', h('a', { href: 'mailto:' + mail }, mail)] : t('pv.contact.none'))),
    h('section.card', h('h2', { style: 'font-size:1.17em' }, t('lg.more')), h('div.row', { style: 'gap:8px;flex-wrap:wrap;margin-top:8px' }, ...POLICY_LINKS.filter(([p]) => p !== '/privacy').map(([p, k]) => h('a.btn.ghost.sm', { href: p }, t(k))))),
    h('p.center.small.muted', t('pv.updated')));
}
