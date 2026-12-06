import { S, requireAuth } from '../store.js';
import { t, getLang } from '../i18n.js';
import '../i18n.pages.js';
import '../i18n.dash7.js';
import '../i18n.callnow.js';
import { h, icon, timeAgo } from '../ui.js';
import { pageTitle, errorBox } from '../components.js';
import { tiles } from '../charts.js';
import { reviewsReady } from '../ulama.js';

// The member's hub (Phase 7): a summary of the signed-in person's own records. Every query below is a normal
// table / view read that row-level security already limits to this person; nothing new in the database.
export default async function hub(view, ctx) {
  ctx.setTitle(t('hub.title'));
  if (!requireAuth(ctx)) return;
  const me = S.user.id;
  const figures = h('div', { 'aria-busy': 'true' }, tiles(Array.from({ length: 6 }, () => ({ n: '…', label: ' ' }))));
  const nextBox = h('div'), callsBox = h('div'), reviewBox = h('div');
  view.append(pageTitle(t('hub.title')), h('p.muted', { style: 'margin:-6px 0 12px' }, t('hub.d')),
    h('div.hub-actions', { role: 'group', 'aria-label': t('hub.actions') },
      h('a.btn.sm', { href: '/ask' }, icon('qa'), t('hub.ask')),
      h('a.btn.sm.callnow', { href: '/ulama' }, icon('phone'), t('hub.call')),
      h('a.btn.ghost.sm', { href: '/scholars' }, icon('calendar'), t('hub.book'))),
    figures, reviewBox,
    h('div.section-h', h('h2', t('hub.next'))), nextBox,
    h('div.section-h', h('h2', t('d7.calls.recent')), h('a.small', { href: '/calls' }, t('d7.calls.all'))), callsBox);

  const [qs, up, done, sv, fo, ch, rv] = await Promise.all([
    S.sb.from('questions').select('status').eq('user_id', me).limit(500),
    S.sb.from('consultation_list').select('id,starts_at,kind,status,scholar_name,i_am_client', { count: 'exact' }).eq('i_am_client', true).eq('status', 'confirmed')
      .gte('starts_at', new Date(Date.now() - 60 * 60 * 1000).toISOString()).order('starts_at').limit(3),
    S.sb.from('consultations').select('id').eq('user_id', me).eq('status', 'completed').limit(200),
    S.sb.from('saved_answers').select('answer_id', { count: 'exact' }).eq('user_id', me).limit(1),
    S.sb.from('scholar_followers').select('scholar_id', { count: 'exact' }).eq('user_id', me).limit(1),
    S.sb.from('call_history').select('id,video,is_group,status,created_at,other_name,my_status', { count: 'exact' }).order('created_at', { ascending: false }).limit(5),
    reviewsReady().then(ok => ok ? S.sb.from('scholar_reviews').select('consultation_id').eq('user_id', me).limit(500) : null),
  ]).catch(() => []);
  if (!ctx.alive()) return;
  figures.removeAttribute('aria-busy');
  if (!qs || [qs, up, sv, fo].some(r => r.error)) { figures.replaceChildren(errorBox(() => S.go('/hub', true))); return; }

  const qrows = qs.data || [];
  const waiting = qrows.filter(q => q.status === 'open' || q.status === 'pending_review').length, answered = qrows.filter(q => q.status === 'answered').length;
  // finished consultations without a review yet (018); before 018 nothing is counted
  const reviewed = new Set((rv && !rv.error ? rv.data : []).map(x => x.consultation_id));
  const toReview = rv && !rv.error && !done.error ? done.data.filter(k => !reviewed.has(k.id)).length : 0;
  figures.replaceChildren(tiles([
    { key: 'upcoming', n: up.count ?? up.data.length, label: t('hub.upcoming'), href: '/consultations' },
    { key: 'waiting', n: waiting, label: t('hub.q.wait'), href: '/my-questions' },
    { key: 'answered', n: answered, label: t('hub.q.ans'), href: '/my-questions' },
    { key: 'msgs', n: S.unreadMsgs || 0, label: t('hub.msgs'), href: '/messages', tone: S.unreadMsgs ? 'warn' : '' },
    { key: 'saved', n: sv.count ?? 0, label: t('hub.saved'), href: '/saved' },
    { key: 'following', n: fo.count ?? 0, label: t('hub.following'), href: '/following' },
    { key: 'calls', n: ch.error ? 0 : (ch.count ?? ch.data.length), label: t('hub.calls'), href: '/calls' },
    ...(rv && !rv.error ? [{ key: 'toreview', n: toReview, label: t('hub.toreview'), href: '/consultations', tone: toReview ? 'gold' : '' }] : []),
  ]));
  if (toReview) reviewBox.append(h('a.notice', { href: '/consultations', style: 'margin-top:10px' }, icon('star'), h('div', t('hub.review.cta', { n: toReview }))));

  const when = d => new Date(d).toLocaleString(getLang() === 'hi' ? 'hi-IN' : 'en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  nextBox.append(up.data.length
    ? h('div.card.list', up.data.map(k => h('a.li', { href: '/consultations', 'data-booking': k.id }, icon(k.kind === 'video' ? 'video' : k.kind === 'audio' ? 'phone' : 'chat', 'l'),
        h('span.grow.dash-2l', h('span.one', { dir: 'auto' }, k.scholar_name || ''), h('span.small.muted', when(k.starts_at))), icon('chev', 'chev'))))
    : h('p.small.muted', t('hub.none.next')));

  if (ch.error || !ch.data.length) callsBox.append(h('p.small.muted', t('d7.calls.none')));
  else callsBox.append(h('div.card.list', ch.data.map(c => {
    const missed = c.my_status === 'missed' || c.status === 'missed';
    return h('div.li', icon(c.video ? 'video' : 'phone', 'l'),
      h('span.grow.dash-2l', h('span.one', { dir: 'auto' }, c.is_group ? t('d7.group') : (c.other_name || t('cn.in.anon'))), h('span.small.muted', timeAgo(c.created_at, getLang()))),
      h('span.tag' + (missed ? '.warn' : ''), t(missed ? 'd7.call.st.missed' : 'd7.call.st.' + c.status)));
  })));
}
