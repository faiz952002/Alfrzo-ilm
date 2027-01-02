// /premium inside the app of the Play Store: what a member has, and until when. Nothing can be bought here and no price or
// other way to pay is shown (rules of the store); the website keeps its own page (premium.js).
import { S, loadProfile } from '../store.js';
import { t, locale } from '../i18n.js';
import '../i18n.pages.js';
import { h, icon } from '../ui.js';
import { pageTitle } from '../components.js';

export default async function membership(view, ctx) {
  ctx.setTitle(t('prem.title'));
  const status = h('div');
  view.append(pageTitle(t('prem.title')), status, h('div.notice', { style: 'margin-top:12px' }, icon('info'), h('div', t('prem.note'))));
  if (S.user) await loadProfile();
  if (!S.premium) { status.append(h('div.notice', icon('crown'), h('div', t('prem.app')))); return; }
  const sub = await S.sb.from('subscriptions').select('current_period_end').eq('status', 'active').limit(1), end = sub.data?.[0]?.current_period_end;
  status.append(h('div.notice.good', icon('crown'), h('div', h('b', t('prem.active')), end ? h('div', t('prem.until', { date: new Date(end).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }) })) : null)),
    h('div.card.premium', h('ul', { style: 'max-width:420px;margin:0 auto;padding:0' }, ['prem.b1', 'prem.b2', 'prem.b3'].map(k => h('li', icon('check'), h('span', t(k)))))));
}
