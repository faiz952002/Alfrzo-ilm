// /terms, /refund, /contact: the policies Razorpay (and every buyer) needs to see. /delete-account: how to delete an
// account, readable without signing in (the Play Store asks for this address). One module, four pages.
// Texts: js/i18n.legal.js (written to match what the app and database really do).
import { S } from '../store.js';
import { t } from '../i18n.js';
import '../i18n.legal.js';
import '../i18n.pages.js';
import { h, icon, fmtMoney } from '../ui.js';
import { pageTitle } from '../components.js';

const PAGES = {
  '/terms': { title: 'lg.terms', intro: 'tm.intro', sections: [['book', 'tm.svc'], ['info', 'tm.adv'], ['user', 'tm.acc'], ['shield', 'tm.use'], ['lock', 'tm.susp'], ['crown', 'tm.pay'], ['alert', 'tm.liab'], ['pin', 'tm.law'], ['clock', 'tm.chg']] },
  '/refund': { title: 'lg.refund', intro: 'rf.intro', sections: [['crown', 'rf.prem'], ['calendar', 'rf.cons'], ['mail', 'rf.how'], ['clock', 'rf.time']] },
  '/contact': { title: 'lg.contact', intro: 'ct.intro', sections: [] },
  '/delete-account': { title: 'pv.delete.t', intro: 'pv.delete.d', sections: [] },
};
export const POLICY_LINKS = [['/terms', 'lg.terms'], ['/refund', 'lg.refund'], ['/privacy', 'lg.privacy'], ['/contact', 'lg.contact']];

const mailLink = () => { const m = S.cfg.CONTACT_EMAIL; return m ? h('a', { href: 'mailto:' + m }, m) : h('span.muted', t('ct.mail.none')); };

// "By paying you agree to the Terms and the Refund policy" with both as links (premium and booking payments)
export function payAgreement() {
  const parts = t('lg.agree').split(/(\{terms\}|\{refund\})/);
  return h('p.small.muted.center', { style: 'margin:8px 0 0' }, ...parts.map(p => p === '{terms}' ? h('a', { href: '/terms' }, t('lg.terms'))
    : p === '{refund}' ? h('a', { href: '/refund' }, t('lg.refund')) : p));
}

export default async function legal(view, ctx) {
  const pg = PAGES[ctx.path.replace(/\/$/, '')] || PAGES['/terms'];
  ctx.setTitle(t(pg.title), t(pg.intro));
  const cfg = S.cfg.PAYMENTS || {};
  const vars = { price: fmtMoney(cfg.amountPaise || 9900), days: cfg.days || 30 };
  const card = (ic, title, ...body) => h('section.card', h('h2', { style: 'display:flex;gap:8px;align-items:center;color:var(--em-800);font-size:1.17em' }, icon(ic, ''), title), ...body);
  const row = (label, value) => h('p', { style: 'margin:8px 0 0' }, h('b', label + ': '), value);

  view.append(pageTitle(t(pg.title)), h('div.notice', icon('info'), h('div', t(pg.intro))),
    ...pg.sections.map(([ic, k]) => card(ic, t(k + '.t'), h('p', { style: 'margin:8px 0 0' }, t(k + '.d', vars)))));
  if (ctx.path.startsWith('/contact')) {
    view.append(card('mail', 'Alfrzo Ilm', row(t('ct.name'), 'Alfrzo Ilm'), row(t('ct.addr'), t('ct.place')), row(t('ct.mail'), mailLink())),
      h('div.notice', icon('help'), h('div', t('ct.help'))));
  } else if (ctx.path.startsWith('/delete-account')) {
    view.append(card('trash', t('da.how.t'), h('p', { style: 'margin:8px 0 12px' }, t('da.how.d', { btn: t('set.del') })),
      h('a.btn.ghost.sm', { href: S.user ? '/settings' : '/login?next=/settings' }, t('da.open'))),
    card('mail', t('lg.contact'), h('p', { style: 'margin:8px 0 0' }, t('da.mail'), ' ', mailLink())));
  } else if (ctx.path.startsWith('/refund')) {
    view.append(card('mail', t('lg.contact'), h('p', { style: 'margin:8px 0 0' }, mailLink())));
  }
  view.append(h('section.card', h('h2', { style: 'font-size:1.17em' }, t('lg.more')), h('div.row', { style: 'gap:8px;flex-wrap:wrap;margin-top:8px' },
    ...POLICY_LINKS.filter(([p]) => p !== ctx.path).map(([p, k]) => h('a.btn.ghost.sm', { href: p }, t(k))))),
  h('p.center.small.muted', t('lg.updated')));
}
