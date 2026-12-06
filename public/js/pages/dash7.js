import { S, errMsg } from '../store.js';
import { t, getLang } from '../i18n.js';
import '../i18n.dash7.js';
import '../i18n.callnow.js';
import { h, icon, fmtMoney, timeAgo } from '../ui.js';
import { skeletons, empty, errorBox } from '../components.js';
import { tiles, rangeChips, hbars, missingFn } from '../charts.js';

// Scholar dashboard tabs added in Phase 7: Overview, Reviews, Earnings, Calls. Every figure is the scholar's own:
// the database functions of migration 020 read only auth.uid()'s rows and never return who the client was.
// Before 020, Overview and Earnings are not offered (has020() is false); Reviews needs 018, Calls works from 009.
let probe = null;
export function has020() {
  probe ??= S.sb.rpc('scholar_dashboard_stats', { p_days: 7 }).then(r => !r.error || !missingFn(r.error), () => false);
  return probe;
}
const dateText = d => new Date(d).toLocaleDateString(getLang() === 'hi' ? 'hi-IN' : 'en-IN', { dateStyle: 'medium' });
const dayChips = (cur, onPick) => rangeChips(cur, [7, 30, 90].map(d => [d, t('d7.days', { n: d })]), t('d7.period'), onPick);

// ---- Overview -----------------------------------------------------------------------------------
export async function overviewTab(body, still) {
  let days = 30;
  const box = h('div');
  body.append(dayChips(days, d => { days = d; load(); }), box);
  async function load() {
    box.replaceChildren(...skeletons(2));
    const r = await S.sb.rpc('scholar_dashboard_stats', { p_days: days });
    if (!still()) return;
    if (r.error) { box.replaceChildren(errorBox(load)); return; }
    const s = r.data, c = s.consultations, k = s.calls, q = s.call_requests;
    box.replaceChildren(
      tiles([
        { key: 'rating', n: s.reviews ? `★ ${Number(s.rating_avg).toFixed(1)}` : t('d7.norating'), label: t('d7.rating'), sub: t('d7.nrev', { n: s.reviews }), href: '/dashboard?tab=reviews' },
        { key: 'followers', n: s.followers, label: t('d7.followers') },
        { key: 'answers', n: s.answers, label: t('d7.answers'), sub: t('d7.new', { n: s.answers_new }), href: '/dashboard?tab=mine' },
        { key: 'done', n: c.completed, label: t('d7.done'), href: '/dashboard?tab=consults' },
        { key: 'upcoming', n: s.upcoming, label: t('d7.upcoming'), href: '/dashboard?tab=consults' },
        { key: 'net', n: fmtMoney(s.money.net), label: t('d7.net'), href: '/dashboard?tab=earnings', tone: 'gold' },
        { key: 'calls', n: k.answered, label: t('d7.calls.ans'), href: '/dashboard?tab=calls' },
        { key: 'missed', n: k.missed, label: t('d7.calls.missed'), href: '/dashboard?tab=calls', tone: k.missed ? 'warn' : '' },
        { key: 'minutes', n: k.minutes, label: t('d7.minutes') },
      ]),
      ...(c.cancelled || c.waiting_payment ? [h('p.small.muted', { style: 'margin:8px 2px 0' }, `${t('d7.cancelled')}: ${c.cancelled} · ${t('d7.waitpay')}: ${c.waiting_payment}`)] : []),
      ...(q.accepted + q.declined + q.expired ? [h('p.small.muted', { style: 'margin:4px 2px 0', 'data-k': 'requests' }, t('d7.req', { a: q.accepted, d: q.declined, e: q.expired }))] : []),
      h('div.card', { style: 'margin-top:12px' }, h('b', t('d7.stars')),
        hbars([5, 4, 3, 2, 1].map(n => ({ label: '★'.repeat(n), n: s.stars[n] || 0 }))),
        ...(s.reviews_hidden ? [h('p.small.muted', { style: 'margin:8px 0 0' }, t('d7.hidden.n', { n: s.reviews_hidden }))] : [])));
  }
  load();
}

// ---- Reviews (018; the scholar may read their own reviews, hidden ones too; the reviewer is never asked for) ----
export async function reviewsTab(body, still) {
  body.append(...skeletons(2));
  const r = await S.sb.from('scholar_reviews').select('id,rating,comment,hidden,created_at').eq('scholar_id', S.user.id).order('created_at', { ascending: false }).limit(100);
  if (!still()) return;
  body.replaceChildren();
  if (r.error) { body.append(errorBox(() => { body.replaceChildren(); reviewsTab(body, still); })); return; }
  const shown = r.data.filter(x => !x.hidden);
  const avg = shown.length ? shown.reduce((n, x) => n + x.rating, 0) / shown.length : 0;
  body.append(h('p.small.muted', { style: 'margin:0 0 8px' }, t('d7.rev.note')));
  if (!r.data.length) { body.append(empty('star', t('d7.rev.none'))); return; }
  body.append(tiles([{ key: 'rating', n: shown.length ? `★ ${avg.toFixed(1)}` : t('d7.norating'), label: t('d7.rating'), sub: t('d7.nrev', { n: shown.length }) }]));
  for (const x of r.data) {
    body.append(h('div.card.dash-review' + (x.hidden ? '.is-hidden' : ''), { 'data-review': x.id },
      h('div.row', { style: 'justify-content:space-between;gap:8px' },
        h('span.stars', { 'aria-label': `${x.rating} / 5` }, h('b', { 'aria-hidden': 'true' }, '★'.repeat(x.rating) + '☆'.repeat(5 - x.rating))),
        h('span.small.muted', timeAgo(x.created_at, getLang()))),
      x.comment ? h('p', { dir: 'auto', style: 'margin:6px 0 0' }, x.comment) : null,
      x.hidden ? h('div.small', { style: 'margin-top:6px' }, h('span.tag.warn', icon('eyeoff', ''), t('d7.rev.hidden')), ' ', h('span.muted', t('d7.rev.hidden.d'))) : null));
  }
}

// ---- Earnings (020): money members paid for this scholar's consultations; no client identity ----------------
export async function earningsTab(body, still) {
  let days = 30, offset = 0;
  const sum = h('div'), list = h('div'), more = h('button.btn.ghost.sm.block', { type: 'button', hidden: true }, t('d7.earn.more'));
  body.append(h('p.small.muted', { style: 'margin:0 0 8px' }, t('d7.earn.note')),
    rangeChips(days, [30, 90, 365].map(d => [d, t('d7.days', { n: d })]), t('d7.period'), d => { days = d; totals(); }), sum,
    h('h3', { style: 'margin:16px 0 8px' }, t('d7.earn.list')), list, more);
  async function totals() {
    sum.replaceChildren(...skeletons(1));
    const r = await S.sb.rpc('scholar_dashboard_stats', { p_days: days });
    if (!still()) return;
    if (r.error) { sum.replaceChildren(errorBox(totals)); return; }
    const m = r.data.money;
    sum.replaceChildren(tiles([
      { key: 'received', n: fmtMoney(m.received), label: t('d7.earn.received') },
      { key: 'refunded', n: fmtMoney(m.refunded), label: t('d7.earn.refunded'), tone: m.refunded ? 'warn' : '' },
      { key: 'net', n: fmtMoney(m.net), label: t('d7.earn.net'), tone: 'gold' },
      { key: 'paid', n: m.paid_consultations, label: t('d7.earn.paid') },
    ]));
  }
  async function page() {
    more.hidden = true;
    const r = await S.sb.rpc('scholar_earnings', { p_limit: 20, p_offset: offset });
    if (!still()) return;
    if (r.error) { list.append(h('p.small.muted', errMsg(r.error))); return; }
    if (!offset && !r.data.length) list.append(empty('inbox', t('d7.earn.none')));
    for (const x of r.data) {
      list.append(h('div.card.dash-pay', { 'data-pay': x.payment_status },
        h('div.row', { style: 'justify-content:space-between;gap:8px' },
          h('span', icon(x.kind === 'video' ? 'video' : 'phone', ''), ' ', t(x.kind === 'video' ? 'cn.video' : 'cn.voice'), ` · ${t('consult.min', { n: x.duration_min })}`),
          h('b', fmtMoney(x.amount_paise - x.refunded_paise))),
        h('div.small.muted', `${dateText(x.paid_at)} · ${t('consult.st.' + x.consultation_status)}`,
          x.refunded_paise ? h('span.tag.warn', { style: 'margin-left:6px' }, t('d7.earn.refund', { amt: fmtMoney(x.refunded_paise) })) : null)));
    }
    offset += r.data.length;
    more.hidden = r.data.length < 20;
  }
  more.onclick = page;
  totals(); page();
}

// ---- Calls (call_history, 009; totals from 020 when present) -------------------------------------------------
export async function callsTab(body, still) {
  body.append(...skeletons(2));
  const [hist, st] = await Promise.all([
    S.sb.from('call_history').select('id,video,is_group,status,created_at,started_at,ended_at,other_name,my_status').order('created_at', { ascending: false }).limit(30),
    has020().then(ok => ok ? S.sb.rpc('scholar_dashboard_stats', { p_days: 90 }) : null),
  ]);
  if (!still()) return;
  body.replaceChildren();
  if (st && !st.error) {
    const k = st.data.calls;
    body.append(tiles([
      { key: 'total', n: k.total, label: t('d7.calls.total'), sub: t('d7.days', { n: 90 }) },
      { key: 'answered', n: k.answered, label: t('d7.calls.ans') },
      { key: 'missed', n: k.missed, label: t('d7.calls.missed'), tone: k.missed ? 'warn' : '' },
      { key: 'minutes', n: k.minutes, label: t('d7.minutes') },
    ]));
  }
  body.append(h('div.row', { style: 'justify-content:space-between;margin:14px 0 8px' }, h('h3', { style: 'margin:0' }, t('d7.calls.recent')), h('a.small', { href: '/calls' }, t('d7.calls.all'))));
  if (hist.error) { body.append(errorBox(() => { body.replaceChildren(); callsTab(body, still); })); return; }
  if (!hist.data.length) { body.append(empty('phone', t('d7.calls.none'))); return; }
  const mins = c => c.started_at && c.ended_at ? Math.max(1, Math.round((new Date(c.ended_at) - new Date(c.started_at)) / 60000)) : 0;
  body.append(h('div.card.list', hist.data.map(c => {
    const missed = c.my_status === 'missed' || c.status === 'missed';
    return h('div.li', { 'data-call': c.status },
      icon(c.video ? 'video' : 'phone', 'l'),
      h('span.grow.dash-2l', h('span.one', { dir: 'auto' }, c.is_group ? t('d7.group') : (c.other_name || t('cn.in.anon'))),
        h('span.small.muted', `${timeAgo(c.created_at, getLang())}${mins(c) ? ' · ' + t('consult.min', { n: mins(c) }) : ''}`)),
      h('span.tag' + (missed ? '.warn' : ''), t(missed ? 'd7.call.st.missed' : 'd7.call.st.' + c.status)));
  })));
}
