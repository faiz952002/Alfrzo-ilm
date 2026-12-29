import { S, requireAuth } from '../store.js';
import { t, getLang } from '../i18n.js';
import { h, icon, clear, timeAgo, toast, busy, confirmBox } from '../ui.js';
import { pageTitle, skeletons, empty, errorBox } from '../components.js';
import '../i18n.callnow.js';
import '../i18n.callmore.js';
import '../i18n.onboard.js';
import { addStrings } from '../i18n.js';
addStrings({ 'n.delete': 'हटाएँ', 'n.clearall': 'सब हटाएँ', 'n.clearall.ask': 'आपकी सारी सूचनाएँ हट जाएँगी। क्या आप पक्का हटाना चाहते हैं?', 'n.cleared': 'सूचनाएँ हटा दी गईं।' }, { 'n.delete': 'Remove', 'n.clearall': 'Clear all', 'n.clearall.ask': 'All your notifications will be removed. Are you sure?', 'n.cleared': 'Notifications removed.' });

const ICON = { answer: 'check', followed: 'scholars', status: 'info', system: 'bell', message: 'chat', consult: 'calendar', call: 'phone' };
// calls (009) and "call now" requests (019): missed calls, requests missed / accepted / declined / expired
function callText(d) {
  const kind = t(d.video ? 'n.kind.video' : 'n.kind.voice');
  if (d.msg === 'missed') return d.group ? t('n.call.missed.group') : d.name ? t('n.call.missed', { kind, name: d.name }) : t('n.call.missed.anon', { kind });
  const name = d.name || t('n.call.someone');
  if (d.msg === 'request_accepted' && d.paid) return t('n.call.request_accepted.paid', { name });
  if (['request_missed', 'request_accepted', 'request_declined', 'request_expired', 'scholar_free'].includes(d.msg)) return t('n.call.' + d.msg, { name });
  return t('n.call.missed.anon', { kind });
}
function text(n) {
  const d = n.data || {};
  if (n.type === 'answer') return t('n.answer', { scholar: d.scholar || '' });
  if (n.type === 'followed') return t('n.followed', { scholar: d.scholar || '' });
  if (n.type === 'message') return t('n.message');
  if (n.type === 'consult') return t('n.consult.' + (['confirmed', 'booked', 'cancelled', 'note'].includes(d.msg) ? d.msg : 'confirmed'));
  if (n.type === 'status') return t('n.status.' + (d.status || 'open'));
  if (n.type === 'call') return callText(d);
  if (d.msg === 'premium_granted') return t('n.premium');
  if (d.msg === 'premium_activated') return t('n.premium.on');
  if (d.msg === 'scholar_approved') return t('n.scholar.ok');
  if (d.msg === 'scholar_rejected') return t('n.scholar.no');
  if (d.msg === 'scholar_application') return t('n.scholar.app');   // 023: to admins
  return t('n.system');
}
export default async function notifications(view, ctx) {
  ctx.setTitle(t('nav.notifications'));
  if (!requireAuth(ctx)) return;
  const list = h('div'); const mark = h('button.btn.ghost.sm', { type: 'button' }, t('n.markall'));
  view.append(pageTitle(t('nav.notifications'), true, mark), h('div.small.muted', { style: 'margin:-6px 0 10px' }, t('n.note'), ' ', h('a', { href: '/settings' }, t('set.title'))), list); list.append(...skeletons(3));
  const r = await S.sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(50);
  if (!ctx.alive()) return; clear(list);
  if (r.error) { list.append(errorBox(() => S.go('/notifications'))); return; }
  if (!r.data.length) { list.append(empty('bell', t('n.empty'))); mark.remove(); return; }
  r.data.forEach(n => {
    const link = (n.link || '').replace(/^#/, '') || '/notifications';
    const el = h('a.card.notif' + (n.read ? '' : '.unread'), { href: link.startsWith('/') ? link : '/notifications', onclick: () => { if (!n.read) { n.read = true; S.sb.from('notifications').update({ read: true }).eq('id', n.id).then(() => S.pollUnread()); } } },
      h('span.ic', icon(ICON[n.type] || 'bell')), h('div.grow', h('div.notif-text', text(n)), h('div.small.muted', timeAgo(n.created_at, getLang()))));
    // remove one notification (the database allows a person to delete their own rows)
    const del = h('button.btn.ghost.sm.notif-del', { type: 'button', 'aria-label': t('n.delete') }, icon('x'));
    del.onclick = async () => {
      if (del.disabled) return;
      busy(del, true);
      const x = await S.sb.from('notifications').delete().eq('id', n.id);
      busy(del, false);
      if (!ctx.alive()) return;
      if (x.error) return toast(t('err.generic'), true);
      if (!n.read) { S.unread = Math.max(0, (S.unread || 0) - 1); S.refreshShell(); }
      row.remove(); showMark(); if (!list.querySelector('.notif-row')) list.replaceChildren(empty('bell', t('n.empty')));
    };
    const row = h('div.notif-row', el, del);
    list.append(row);
  });
  // one request per tap: the button is disabled while it runs and disappears once nothing is unread
  const showMark = () => { mark.hidden = !list.querySelector('.unread'); clearAll.hidden = !list.querySelector('.notif-row'); };
  // remove everything in this list (after a confirmation); only the person's own notifications are affected
  const clearAll = h('button.btn.ghost.sm', { type: 'button' }, t('n.clearall'));
  clearAll.onclick = async () => {
    const ok = await confirmBox(t('n.clearall'), t('n.clearall.ask'), t('n.clearall'), t('cancel'), true);
    if (!ok || !ctx.alive()) return;
    busy(clearAll, true);
    const x = await S.sb.from('notifications').delete().eq('user_id', S.user.id);
    busy(clearAll, false);
    if (!ctx.alive()) return;
    if (x.error) return toast(t('err.generic'), true);
    S.unread = 0; S.refreshShell(); list.replaceChildren(empty('bell', t('n.empty'))); mark.remove(); clearAll.remove(); toast(t('n.cleared'));
  };
  view.querySelector('.page-title')?.append(clearAll);
  showMark();
  mark.onclick = async () => {
    if (mark.disabled) return;
    busy(mark, true);
    const x = await S.sb.from('notifications').update({ read: true }).eq('read', false);
    busy(mark, false);
    if (!ctx.alive()) return;
    if (x.error) return toast(t('err.generic'), true);
    r.data.forEach(n => { n.read = true; });
    list.querySelectorAll('.unread').forEach(e => e.classList.remove('unread'));
    showMark(); S.unread = 0; S.refreshShell(); toast(t('n.allread'));
  };
}
