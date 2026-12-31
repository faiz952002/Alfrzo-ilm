import { S, errMsg, requireAuth, isAdmin, catName, catById, loadCategories } from '../store.js';
import { h, icon, toast, clear, timeAgo, confirmBox, modal, busy, fmtMoney, debounce } from '../ui.js';
import { pageTitle, skeletons, empty, errorBox, catTag } from '../components.js';
import { withReelSrc } from './reels.js';
import { codeForm } from '../mfa.js';
import { tiles, rangeChips, barChart, hbars, downloadCsv, missingFn } from '../charts.js';

// Admin panel. The UI check below is only for convenience: every action is an RPC / table write that the
// database authorises with is_admin() (see supabase/schema.sql), so a non-admin gets "FORBIDDEN" from the server.
// Admin tooling is English-only on purpose (operator-facing).
const TABS = [['overview', 'Overview'], ['analytics', 'Analytics'], ['moderation', 'Questions'], ['reports', 'Reports'], ['reels', 'Reels'], ['articles', 'Articles'], ['reviews', 'Reviews'], ['scholars', 'Scholars'], ['consults', 'Consultations'], ['users', 'Users'], ['categories', 'Categories'], ['wallpapers', 'Wallpapers'], ['payments', 'Payments'], ['settings', 'Settings'], ['audit', 'Audit log']];
const ago = d => timeAgo(d, 'en');

export default async function admin(view, ctx) {
  ctx.setTitle('Admin');
  if (!requireAuth(ctx)) return;
  if (!isAdmin()) { view.append(pageTitle('Admin'), h('div.notice.bad', icon('alert'), h('div', 'Administrators only.'))); return; }
  // 015: once the owner makes two-step verification compulsory, the database refuses admin actions without it (aal2)
  const st = await S.sb.rpc('my_admin_status'); if (!ctx.alive()) return;   // missing before 015: nothing to check
  if (st.data && st.data.admin_role && !st.data.admin) {
    view.append(pageTitle('Admin'));
    const f = await S.sb.auth.mfa.factors(); if (!ctx.alive()) return;
    if (f.verified?.length) view.append(h('div.notice.warn', icon('lock'), h('div', 'Two-step verification is required for admin work.')), codeForm(f.verified[0].id, async () => S.go('/admin?tab=' + (ctx.query.get('tab') || 'overview'), true), { id: 'mfaa', intro: 'Enter the 6-digit code from your authenticator app.' }));
    else view.append(h('div.notice.bad', icon('lock'), h('div', 'Two-step verification is required for admin work. Turn it on in ', h('a', { href: '/settings' }, 'Settings'), ' first.')));
    return;
  }
  let tab = ctx.query.get('tab') || 'overview';
  const chips = h('div.chips', { style: 'margin-bottom:12px' }), body = h('div');
  view.append(pageTitle('Admin panel'), chips, body);
  const paintTabs = () => { clear(chips); TABS.forEach(([k, l]) => chips.append(h('button.chip', { type: 'button', 'aria-pressed': String(tab === k), onclick: () => { tab = k; history.replaceState(null, '', '/admin?tab=' + k); paintTabs(); show(); } }, l))); };
  const live = () => ctx.alive();
  const loading = () => { clear(body); body.append(...skeletons(2)); };
  const show = () => { loading(); const fn = { overview, analytics, moderation, reports, reels, articles, reviews, scholars, consults, users, categories, wallpapers, payments, settings, audit }[tab]; fn().catch(e => { if (live()) { clear(body); body.append(errorBox(show)); console.error(e); } }); };
  // run an RPC, toast the result, then refresh the current tab
  const act = async (btn, fn, args, ok) => {
    busy(btn, true); const r = await S.sb.rpc(fn, args); busy(btn, false);
    if (r.error) { toast(r.error.message?.match(/^[A-Z_]{4,}/)?.[0] || errMsg(r.error), true); return false; }
    toast(ok); return true;
  };
  const btn = (label, cls, fn) => h('button.btn.sm' + (cls ? '.' + cls : ''), { type: 'button', onclick: fn }, label);

  // ---------------------------------------------------------------------------
  async function overview() {
    // admin_stats (always) + the 30-day totals of admin_analytics (020, when present) - each figure opens its tab
    const [r, a] = await Promise.all([S.sb.rpc('admin_stats'), S.sb.rpc('admin_analytics', { p_days: 30 })]); if (!live()) return; clear(body);
    if (r.error) return body.append(errorBox(show));
    const s = r.data, x = a.error ? null : a.data.totals;
    const tab = k => '/admin?tab=' + k;
    body.append(tiles([
      { key: 'users', n: s.users, label: 'Users', href: tab('users') },
      { key: 'scholars', n: s.scholars, label: 'Verified scholars', href: tab('scholars') },
      { key: 'questions', n: s.questions, label: 'Questions', href: tab('moderation') },
      { key: 'pending', n: s.pending, label: 'Waiting for review', href: tab('moderation'), tone: s.pending ? 'warn' : '' },
      { key: 'answered', n: s.answered, label: 'Answered', href: tab('moderation') },
      { key: 'answers', n: s.answers, label: 'Answers' },
      { key: 'reports', n: s.open_reports, label: 'Open reports', href: tab('reports'), tone: s.open_reports ? 'warn' : '' },
      { key: 'premium', n: s.active_subscriptions, label: 'Active Premium', href: tab('payments') },
      { key: 'q7', n: s.questions_7d, label: 'Questions (7 days)', href: tab('analytics') },
      { key: 'a7', n: s.answers_7d, label: 'Answers (7 days)', href: tab('analytics') },
      { key: 'revenue', n: fmtMoney(s.revenue_paise || 0), label: 'Revenue (paid)', href: tab('payments'), tone: 'gold' },
      ...(x ? [
        { key: 'refunds_due', n: x.refunds_due, label: 'Refunds due', href: tab('consults'), tone: x.refunds_due ? 'warn' : '' },
        { key: 'applications', n: x.pending_applications, label: 'Scholar applications', href: tab('scholars'), tone: x.pending_applications ? 'warn' : '' },
        { key: 'articles', n: x.pending_articles, label: 'Articles to review', href: tab('articles'), tone: x.pending_articles ? 'warn' : '' },
        { key: 'received30', n: fmtMoney(x.received_premium + x.received_consultations), label: 'Received (30 days)', href: tab('analytics') },
        { key: 'refunded30', n: fmtMoney(x.refunded), label: 'Refunded (30 days)', href: tab('analytics') },
        { key: 'requests30', n: x.call_requests.accepted, label: 'Call-now accepted (30 days)', sub: `${x.call_requests.declined} declined · ${x.call_requests.expired} unanswered`, href: tab('analytics') },
      ] : []),
    ], '.kpis', '.kpi'));
    if (s.pending > 0) body.append(h('div.notice.warn', { style: 'margin-top:12px' }, icon('clock'), h('div', `${s.pending} question(s) waiting for review. `, h('a', { href: '/admin?tab=moderation' }, 'Review now'))));
    if (s.open_reports > 0) body.append(h('div.notice.bad', icon('flag'), h('div', `${s.open_reports} open report(s). `, h('a', { href: '/admin?tab=reports' }, 'Open reports'))));
    if (x?.refunds_due > 0) body.append(h('div.notice.warn', icon('alert'), h('div', `${x.refunds_due} refund(s) due. `, h('a', { href: '/admin?tab=consults' }, 'Open consultations'))));
  }

  // ---------------------------------------------------------------------------
  // Analytics (020): totals per day in India time; no member is named. CSV holds the same totals only.
  async function analytics() {
    let days = 30;
    const box = h('div');
    clear(body);
    body.append(rangeChips(days, [[7, '7 days'], [30, '30 days'], [90, '90 days'], [365, '1 year']], 'Period', d => { days = d; load(); }), box);
    async function load() {
      clear(box); box.append(...skeletons(2));
      const r = await S.sb.rpc('admin_analytics', { p_days: days });
      if (!live() || tab !== 'analytics') return; clear(box);
      if (r.error) return box.append(missingFn(r.error) ? h('div.notice', icon('info'), h('div', 'Analytics needs database update 020 (supabase/migrations/020_dashboards.sql).')) : errorBox(load));
      const a = r.data, x = a.totals, sum = k => a.series.reduce((n, d) => n + Number(d[k]), 0);
      const money = n => fmtMoney(n || 0);
      const csv = h('button.btn.ghost.sm', { type: 'button', 'data-csv': '' }, icon('upload'), 'Download CSV');
      csv.onclick = () => downloadCsv(`alfrzo-analytics-${a.since}-${days}d.csv`,
        ['day', 'new_users', 'questions', 'answers', 'consultations', 'received_inr', 'refunded_inr', 'calls', 'call_minutes'],
        a.series.map(d => [d.day, d.users, d.questions, d.answers, d.consultations, (d.received / 100).toFixed(2), (d.refunded / 100).toFixed(2), d.calls, d.call_minutes]));
      box.append(
        h('div.row', { style: 'justify-content:space-between;gap:8px;flex-wrap:wrap;margin:4px 0 10px' }, h('span.small.muted', `From ${a.since} (India time) · totals only, no member names`), csv),
        tiles([
          { key: 'users', n: sum('users'), label: 'New users', sub: `${x.users} in all` },
          { key: 'questions', n: x.questions_asked, label: 'Questions asked', sub: `${x.questions_answered} answered` },
          { key: 'answers', n: sum('answers'), label: 'Answers' },
          { key: 'consultations', n: sum('consultations'), label: 'Bookings made' },
          { key: 'received', n: money(x.received_premium + x.received_consultations), label: 'Received', sub: `Premium ${money(x.received_premium)} · Bookings ${money(x.received_consultations)}`, tone: 'gold' },
          { key: 'refunded', n: money(x.refunded), label: 'Refunded', tone: x.refunded ? 'warn' : '' },
          { key: 'calls', n: sum('calls'), label: 'Calls', sub: `${sum('call_minutes')} minutes` },
          { key: 'requests', n: x.call_requests.accepted, label: 'Call-now accepted', sub: `${x.call_requests.declined} declined · ${x.call_requests.expired} unanswered · ${x.call_requests.cancelled} withdrawn` },
        ], '.kpis', '.kpi'),
        h('div.dash-charts',
          barChart(a.series, 'users', { title: 'New users' }),
          barChart(a.series, 'questions', { title: 'Questions' }),
          barChart(a.series, 'answers', { title: 'Answers' }),
          barChart(a.series, 'consultations', { title: 'Bookings' }),
          barChart(a.series, 'received', { title: 'Money received', fmt: money }),
          barChart(a.series, 'refunded', { title: 'Refunds', fmt: money }),
          barChart(a.series, 'calls', { title: 'Calls' }),
          barChart(a.series, 'call_minutes', { title: 'Call minutes' })),
        h('div.dash-two',
          h('div.card', h('b', 'Top categories (questions)'),
            a.top_categories.length ? hbars(a.top_categories.map(c => ({ label: c.name_en, n: c.questions }))) : h('p.small.muted', 'No questions in this period.')),
          h('div.card', { 'data-top': 'scholars' }, h('b', 'Top scholars'),
            a.top_scholars.length ? h('div.table-wrap', h('table.dash-table',
              h('thead', h('tr', h('th', 'Scholar'), h('th', 'Bookings'), h('th', 'Answers'), h('th', 'Rating'))),
              h('tbody', a.top_scholars.map(s => h('tr', h('td', h('a', { href: `/scholar/${s.id}`, dir: 'auto' }, s.name || '—')), h('td', String(s.consultations)), h('td', String(s.answers)),
                h('td', s.reviews ? `★ ${Number(s.rating_avg).toFixed(1)} (${s.reviews})` : '—'))))))
              : h('p.small.muted', 'No verified scholars yet.'))));
    }
    load();
  }

  // ---------------------------------------------------------------------------
  async function moderation() {
    let st = 'pending_review';
    const list = h('div'), sub = h('div.chips');
    const paint = () => { clear(sub); [['pending_review', 'Waiting for review'], ['open', 'Published (open)']].forEach(([k, l]) => sub.append(h('button.chip', { type: 'button', 'aria-pressed': String(st === k), onclick: () => { st = k; paint(); load(); } }, l))); };
    clear(body); body.append(sub, list); paint();
    async function load() {
      clear(list); list.append(...skeletons(2));
      const r = await S.sb.from('scholar_queue').select('*').eq('status', st).order('created_at').limit(50);
      if (!live()) return; clear(list);
      if (r.error) return list.append(errorBox(load));
      if (!r.data.length) return list.append(empty('check', st === 'pending_review' ? 'Nothing is waiting for review.' : 'No open questions.'));
      r.data.forEach(q => {
        const card = h('div.card.q', h('div.meta', catTag(q.category_id), h('span', ago(q.created_at)), q.language ? h('span.tag', q.language.toUpperCase()) : null),
          h('h3', { dir: 'auto' }, q.title), q.body ? h('div.excerpt', { dir: 'auto', style: 'display:block;-webkit-line-clamp:unset' }, q.body) : null);
        const row = h('div.row', { style: 'margin-top:10px;flex-wrap:wrap' });
        if (q.image_path) row.append(btn('View image', 'ghost', async () => {
          const u = await S.sb.storage.signedUrl('question-images', q.image_path, 300);
          if (u.error) return toast(errMsg(u.error), true);
          modal(sheet => sheet.append(h('img', { src: u.url, alt: 'Attached image', style: 'max-width:100%;border-radius:12px' })));
        }));
        if (st === 'pending_review') {
          row.append(btn('Approve', '', async e => { if (await act(e.target, 'moderate_question', { p_id: q.id, p_status: 'open' }, 'Approved')) card.remove(); }),
            btn('Reject', 'danger', async e => { if (await act(e.target, 'moderate_question', { p_id: q.id, p_status: 'rejected' }, 'Rejected')) card.remove(); }));
        } else {
          row.append(btn('Unpublish', 'danger', async e => { if (!(await confirmBox('Unpublish question', 'It will be hidden from everyone.', 'Unpublish', 'Cancel', true))) return; if (await act(e.target, 'admin_hide_content', { p_type: 'question', p_id: q.id }, 'Unpublished')) card.remove(); }),
            h('a.btn.ghost.sm', { href: `/q/${q.id}` }, 'Open'));
        }
        card.append(row); list.append(card);
      });
    }
    load();
  }

  // ---------------------------------------------------------------------------
  async function reports() {
    const r = await S.sb.rpc('admin_reports'); if (!live()) return; clear(body);
    if (r.error) return body.append(errorBox(show));
    if (!r.data.length) return body.append(empty('check', 'No reports.'));
    r.data.forEach(x => {
      const card = h('div.card', h('div.row', { style: 'flex-wrap:wrap' }, h('span.tag' + (x.status === 'open' ? '.red' : ''), x.status), h('span.tag', x.target_type), h('span.small.muted', ago(x.created_at))),
        h('p', { style: 'margin:8px 0 4px' }, h('b', 'Reason: '), x.reason), x.snippet ? h('blockquote', { dir: 'auto', style: 'margin:6px 0;padding:8px 12px;border-left:3px solid var(--line);color:var(--muted)' }, x.snippet) : h('p.small.muted', 'Content no longer exists.'));
      if (x.status === 'open') {
        card.append(h('div.row', { style: 'flex-wrap:wrap;margin-top:8px' },
          x.target_type === 'question' ? h('a.btn.ghost.sm', { href: `/q/${x.target_id}` }, 'Open') : null,
          !['question', 'answer', 'reel'].includes(x.target_type) ? null : btn('Hide content', 'danger', async e => { if (!(await confirmBox('Hide content', 'Hide the reported content and resolve the report?', 'Hide', 'Cancel', true))) return; if (await act(e.target, 'admin_hide_content', { p_type: x.target_type, p_id: x.target_id }, 'Content hidden') && await act(e.target, 'resolve_report', { p_id: x.id, p_status: 'resolved' }, 'Resolved')) show(); }),
          btn('Mark resolved', '', async e => { if (await act(e.target, 'resolve_report', { p_id: x.id, p_status: 'resolved' }, 'Resolved')) show(); }),
          btn('Dismiss', 'ghost', async e => { if (await act(e.target, 'resolve_report', { p_id: x.id, p_status: 'dismissed' }, 'Dismissed')) show(); })));
      }
      body.append(card);
    });
  }

  // ---------------------------------------------------------------------------
  // 015: the first reels of every scholar wait here ('pending') until an admin approves or rejects them
  async function reels() {
    const [r, pub] = await Promise.all([
      S.sb.from('reels').select('id,scholar_id,video_path,caption,created_at').eq('status', 'pending').order('created_at').limit(50),
      S.sb.from('reels').select('id,scholar_id,video_path,caption,created_at').eq('status', 'published').order('created_at', { ascending: false }).limit(50)]);
    if (!live()) return; clear(body);
    if (r.error || pub.error) return body.append(errorBox(show));
    const ids = [...new Set([...r.data, ...pub.data].map(x => x.scholar_id))];
    const names = ids.length ? await S.sb.from('profiles').select('id,display_name').in('id', ids) : { data: [] }; if (!live()) return;
    const nm = new Map((names.data || []).map(p => [p.id, p.display_name]));
    const published = () => {
      if (!pub.data.length) return;
      const missing = h('span.tag.red', { hidden: true }), list = h('div.adm-reels');
      let nMissing = 0;
      body.append(h('div.section-h', h('h2', 'Published reels'), missing),
        h('p.small.muted', 'Newest 50. Hide takes a reel out of the public feed (nothing is deleted; it stays visible to its scholar). A reel whose video file is missing is marked "File missing".'), list);
      pub.data.forEach(x => {
        const tag = h('span.tag.red', { hidden: true }, 'File missing');
        const card = h('div.card.reel-review.adm-reel', { 'data-id': x.id }, h('div.row', { style: 'flex-wrap:wrap' }, h('b', nm.get(x.scholar_id) || 'Scholar'), h('span.tag', 'published'), tag, h('span.small.muted', ago(x.created_at))),
          h('div.adm-reel-v', withReelSrc(h('video', { controls: true, playsinline: true, preload: 'metadata', 'aria-label': x.caption, style: 'width:100%;max-height:240px;border-radius:12px;margin:8px 0;background:#000' }), x.video_path,
            () => { tag.hidden = false; card.classList.add('is-missing'); missing.hidden = false; missing.textContent = `${++nMissing} file(s) missing`; })),
          h('p', { dir: 'auto', style: 'margin:4px 0 8px' }, x.caption),
          h('div.row', btn('Hide', 'danger', async e => {
            if (!(await confirmBox('Hide reel', 'Hide this reel from the public feed? Nothing is deleted. There is no "unhide" button in the admin panel yet.', 'Hide', 'Cancel', true))) return;
            if (await act(e.target, 'admin_hide_content', { p_type: 'reel', p_id: x.id }, 'Reel hidden')) card.remove();
          })));
        list.append(card);
      });
    };
    if (!r.data.length) { body.append(empty('check', 'No reels are waiting for review.')); return published(); }
    body.append(h('p.small.muted', `${r.data.length} reel(s) waiting. Approved reels appear in the public feed; rejected ones stay visible only to the scholar, with your note.`));
    r.data.forEach(x => {
      const note = h('input', { maxlength: 300, placeholder: 'Note to the scholar (optional, shown if rejected)', 'aria-label': 'Note to the scholar' });
      const card = h('div.card.reel-review', h('div.row', { style: 'flex-wrap:wrap' }, h('b', nm.get(x.scholar_id) || 'Scholar'), h('span.tag.warn', 'pending'), h('span.small.muted', ago(x.created_at))),
        withReelSrc(h('video', { controls: true, playsinline: true, preload: 'metadata', 'aria-label': x.caption, style: 'width:100%;max-height:360px;border-radius:12px;margin:8px 0;background:#000' }), x.video_path),
        h('p', { dir: 'auto', style: 'margin:4px 0 8px' }, x.caption), note,
        h('div.row', { style: 'margin-top:8px' },
          btn('Approve', '', async e => { if (await act(e.target, 'admin_review_reel', { p_reel: x.id, p_approve: true, p_note: null }, 'Reel published')) card.remove(); }),
          btn('Reject', 'danger', async e => { if (await act(e.target, 'admin_review_reel', { p_reel: x.id, p_approve: false, p_note: note.value.trim() || null }, 'Reel rejected')) card.remove(); })));
      body.append(card);
    });
    published();
  }

  // ---------------------------------------------------------------------------
  // 017: articles of scholars wait here ('pending') until an admin publishes them or sends them back with a note;
  // a published article can be hidden. Every review is written to the audit log by the database.
  async function articles() {
    let st = 'pending';
    const list = h('div'), sub = h('div.chips');
    const paint = () => { clear(sub); [['pending', 'Waiting for review'], ['published', 'Published'], ['hidden', 'Hidden']].forEach(([k, l]) => sub.append(h('button.chip', { type: 'button', 'aria-pressed': String(st === k), onclick: () => { st = k; paint(); load(); } }, l))); };
    clear(body); body.append(h('p.small', h('a', { href: '/write' }, 'Write an article'), ' · ', h('a', { href: '/my-articles' }, 'My articles')), sub, list); paint();
    async function load() {
      clear(list); list.append(...skeletons(2));
      const r = await S.sb.from('articles').select('id,author_id,category_id,title,summary,body,lang,status,review_note,updated_at').eq('status', st).order('updated_at', { ascending: st === 'pending' }).limit(50);
      if (!live()) return; clear(list);
      if (r.error) { list.append(/relation|does not exist|42P01/.test(r.error.message || '') ? empty('book', 'Articles need migration 017.') : errorBox(load)); return; }
      if (!r.data.length) { list.append(empty('check', st === 'pending' ? 'No articles are waiting for review.' : 'Nothing here.')); return; }
      const names = await S.sb.from('profiles').select('id,display_name').in('id', [...new Set(r.data.map(x => x.author_id))]); if (!live()) return;
      const nm = new Map((names.data || []).map(p => [p.id, p.display_name]));
      r.data.forEach(x => {
        const note = h('input', { maxlength: 300, placeholder: 'Note to the author (shown when sent back or hidden)', 'aria-label': 'Note to the author' });
        const set = async (b, status, ok) => {
          busy(b, true); const u = await S.sb.from('articles').update({ status, review_note: note.value.trim() || null }).eq('id', x.id).select('id'); busy(b, false);
          if (u.error || !u.data?.length) { toast(errMsg(u.error || { message: 'FORBIDDEN' }), true); return; }
          toast(ok); card.remove();
        };
        const card = h('div.card', h('div.row', { style: 'flex-wrap:wrap' }, h('b', nm.get(x.author_id) || 'Author'), h('span.tag' + (st === 'pending' ? '.warn' : ''), x.status), h('span.small.muted', `${catName(catById(x.category_id)) || ''} · ${x.lang} · ${ago(x.updated_at)}`)),
          h('h3', { dir: 'auto', style: 'margin:8px 0 4px' }, h('a', { href: `/articles/${x.id}` }, x.title)),
          x.summary ? h('p.small', { dir: 'auto' }, x.summary) : null,
          h('details', h('summary.small', 'Read the article'), h('div', { dir: 'auto', style: 'white-space:pre-wrap;margin-top:6px' }, x.body)),
          st === 'hidden' ? null : note,
          h('div.row', { style: 'margin-top:8px;flex-wrap:wrap' },
            st !== 'published' ? btn('Publish', '', e => set(e.target, 'published', 'Article published')) : null,
            st === 'pending' ? btn('Send back', 'danger', e => set(e.target, 'rejected', 'Sent back to the author')) : null,
            st === 'published' ? btn('Hide', 'danger', async e => { if (await confirmBox('Hide article', 'It will be hidden from everyone.', 'Hide', 'Cancel', true)) set(e.target, 'hidden', 'Article hidden'); }) : null));
        list.append(card);
      });
    }
    load();
  }

  // ---------------------------------------------------------------------------
  // 018: reviews after finished consultations. An admin can hide an unfair or abusive review (audited) or show it again.
  async function reviews() {
    const r = await S.sb.from('scholar_reviews').select('id,scholar_id,rating,comment,hidden,created_at').order('created_at', { ascending: false }).limit(100);
    if (!live()) return; clear(body);
    if (r.error) return body.append(/relation|does not exist|42P01/.test(r.error.message || '') ? empty('star', 'Reviews need migration 018.') : errorBox(show));
    if (!r.data.length) return body.append(empty('star', 'No reviews yet.'));
    const names = await S.sb.from('profiles').select('id,display_name').in('id', [...new Set(r.data.map(x => x.scholar_id))]); if (!live()) return;
    const nm = new Map((names.data || []).map(p => [p.id, p.display_name]));
    body.append(h('p.small.muted', 'Newest 100 reviews. Reviewer names are never shown to the public.'));
    r.data.forEach(x => {
      const tag = h('span.tag' + (x.hidden ? '.red' : ''), x.hidden ? 'hidden' : 'shown');
      const b = btn(x.hidden ? 'Show' : 'Hide', x.hidden ? '' : 'danger', async e => {
        busy(e.target, true); const u = await S.sb.from('scholar_reviews').update({ hidden: !x.hidden }).eq('id', x.id).select('id'); busy(e.target, false);
        if (u.error || !u.data?.length) { toast(errMsg(u.error || { message: 'FORBIDDEN' }), true); return; }
        x.hidden = !x.hidden; tag.className = 'tag' + (x.hidden ? ' red' : ''); tag.textContent = x.hidden ? 'hidden' : 'shown';
        e.target.textContent = x.hidden ? 'Show' : 'Hide'; e.target.className = 'btn sm' + (x.hidden ? '' : ' danger'); toast(x.hidden ? 'Review hidden' : 'Review shown');
      });
      body.append(h('div.card', h('div.row', { style: 'flex-wrap:wrap' }, h('b', nm.get(x.scholar_id) || 'Scholar'), h('span.stars', '★'.repeat(x.rating) + '☆'.repeat(5 - x.rating)), tag, h('span.small.muted', ago(x.created_at))),
        x.comment ? h('p', { dir: 'auto', style: 'margin:6px 0' }, x.comment) : null, h('div', b)));
    });
  }

  // ---------------------------------------------------------------------------
  async function consults() {
    const r = await S.sb.from('consultation_list').select('*').order('starts_at', { ascending: false }).limit(100); if (!live()) return; clear(body);
    if (r.error) return body.append(errorBox(show));
    if (!r.data.length) return body.append(empty('calendar', 'No consultations yet.'));
    const due = r.data.filter(k => k.refund_due);
    if (due.length) body.append(h('div.notice.bad', icon('alert'), h('div', `${due.length} cancelled paid booking(s) need a refund. Refund in the Razorpay dashboard, then press "Refund done".`)));
    [...due, ...r.data.filter(k => !k.refund_due)].forEach(k => body.append(h('div.card', h('div.row', { style: 'flex-wrap:wrap' }, h('span.tag', k.kind), h('span.tag' + (k.status === 'cancelled' ? '.red' : k.status === 'pending_payment' ? '.warn' : ''), k.status), k.refund_due ? h('span.tag.gold', 'refund due') : null),
      h('p', { style: 'margin:8px 0 2px' }, h('b', k.scholar_name), ' with ', k.client_name || 'anonymous user'), h('div.small.muted', `${new Date(k.starts_at).toLocaleString('en-IN')} · ${k.duration_min} min · ${fmtMoney(k.price_paise)}`),
      k.refund_due ? h('div', { style: 'margin-top:8px' }, btn('Refund done', '', async e => { if (await act(e.target, 'admin_refund_done', { p_id: k.id }, 'Marked as refunded')) show(); })) : null)));
  }

  // ---------------------------------------------------------------------------
  async function scholars() {
    const [apps, list, rows] = await Promise.all([S.sb.rpc('admin_list_applications'), S.sb.rpc('admin_list_scholars'),
      S.sb.from('scholar_applications').select('*')]); if (!live()) return; clear(body);
    if (apps.error || list.error) return body.append(errorBox(show));
    // 015: certificates in the private scholar-docs bucket; 023: the profile fields the applicant filled in
    const extra = new Map((rows.data || []).map(d => [d.id, d]));
    const openDoc = async path => {
      const u = await S.sb.storage.signedUrl('scholar-docs', path, 120);
      if (u.error || !u.url) return toast(errMsg(u.error || {}), true);
      // a real link (a click by the admin) - window.open after an await is blocked by many phone browsers
      modal(sheet => sheet.append(h('h3', 'Certificate'),
        /\.pdf$/.test(path) ? h('p.small.muted', 'PDF file. The link works for 2 minutes.') : h('img', { src: u.url, alt: 'Certificate', style: 'max-width:100%;border-radius:12px' }),
        h('a.btn.block.doc-open', { href: u.url, target: '_blank', rel: 'noopener noreferrer', style: 'margin-top:10px' }, 'Open file')));
    };
    const REASONS = ['', 'Not enough proof of qualification - please add a certificate or a referee.', 'The certificate files could not be read - please upload clear photos or PDFs.',
      'Please describe your institution and the year of your qualification.', 'Duplicate application.'];
    const filterBar = (chipsDef, current, onPick, search) => h('div.adm-filter',
      chipsDef.map(([k, l]) => h('button.chip', { type: 'button', 'aria-pressed': String(current() === k), 'data-filter': k, onclick: e => { onPick(k); e.currentTarget.parentNode.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.filter === k))); } }, l)),
      h('form.searchbar', { onsubmit: e => e.preventDefault() }, icon('search', 'i'), search));
    const has = (x, term) => !term || x.toLowerCase().includes(term);

    // ---- applications ----
    const count = st => apps.data.filter(a => st === 'all' || a.status === st).length;
    let appSt = apps.data.some(a => a.status === 'pending') ? 'pending' : 'all';
    const appQ = h('input', { type: 'search', placeholder: 'Search applicant…', maxlength: 80, 'aria-label': 'Search applications', oninput: debounce(() => paintApps(), 200) });
    const appList = h('div');
    body.append(h('div.section-h', h('h2', `Applications (${count('pending')} pending)`)),
      filterBar([['pending', `Pending (${count('pending')})`], ['approved', `Approved (${count('approved')})`], ['rejected', `Rejected (${count('rejected')})`], ['all', `All (${count('all')})`]],
        () => appSt, k => { appSt = k; paintApps(); }, appQ), appList);
    function paintApps() {
      clear(appList);
      const term = appQ.value.trim().toLowerCase();
      const shown = apps.data.filter(a => (appSt === 'all' || a.status === appSt) && has(`${a.display_name} ${a.email} ${a.qualifications}`, term));
      if (!shown.length) appList.append(empty('inbox', apps.data.length ? 'No applications match.' : 'No applications yet.'));
      shown.forEach(a => {
        const x = extra.get(a.id) || {};
        const docs = x.documents || [];
        const facts = [x.languages?.length ? ['Languages', x.languages.join(', ')] : null, x.experience_years != null ? ['Experience', `${x.experience_years} years`] : null,
          x.education ? ['Education', x.education] : null, x.city || x.state ? ['Place', [x.city, x.state].filter(Boolean).join(', ')] : null].filter(Boolean);
        const card = h('div.card.adm-app', { 'data-id': a.id }, h('div.row', { style: 'flex-wrap:wrap' }, h('b', a.display_name), h('span.small.muted', a.email), h('span.tag' + (a.status === 'pending' ? '.warn' : a.status === 'approved' ? '' : '.red'), a.status), h('span.small.muted', ago(a.created_at))),
          h('p', { style: 'margin:8px 0 2px' }, h('b', 'Qualifications: '), a.qualifications), a.specialties?.length ? h('div.small', h('b', 'Specialties: '), a.specialties.join(', ')) : null,
          facts.map(([k, v]) => h('div.small', h('b', k + ': '), v)),
          a.bio ? h('p.small', { style: 'margin:4px 0' }, h('b', 'Bio: '), a.bio) : null,
          h('div.notice', { style: 'margin:8px 0' }, icon('lock'), h('div', h('b', 'Private credentials note: '), a.credentials_note)),
          docs.length ? h('div.row.app-docs', { style: 'flex-wrap:wrap;gap:6px;margin:4px 0 8px' }, h('b.small', 'Certificates:'),
            docs.map((d, i) => btn(`File ${i + 1} (${d.split('.').pop().toUpperCase()})`, 'ghost', () => openDoc(d)))) : h('div.small.muted', { style: 'margin:4px 0 8px' }, 'No certificate files attached.'),
          a.admin_note ? h('div.small.muted', 'Decision note: ' + a.admin_note) : null);
        if (a.status === 'pending') {
          const note = h('input', { maxlength: 500, placeholder: 'Note to applicant (optional when approving, required when rejecting)', 'aria-label': 'Note to applicant' });
          const reason = h('select', { 'aria-label': 'Reason', onchange: () => { if (reason.value) note.value = reason.value; } },
            REASONS.map(r => h('option', { value: r }, r || 'Choose a reason…')));
          card.append(h('div.grid-2', { style: 'gap:8px' }, reason, note), h('div.row', { style: 'margin-top:8px;gap:8px;flex-wrap:wrap' },
            btn('Approve & verify', '', async e => { if (await act(e.target, 'admin_review_application', { p_id: a.id, p_approve: true, p_note: note.value }, 'Scholar verified')) show(); }),
            btn('Reject', 'danger', async e => {
              if (note.value.trim().length < 5) { toast('Write a short reason for the applicant (or choose one).', true); note.focus(); return; }
              if (!(await confirmBox('Reject this application?', `${a.display_name} will be told: "${note.value.trim()}"`, 'Reject', 'Cancel', true))) return;
              if (await act(e.target, 'admin_review_application', { p_id: a.id, p_approve: false, p_note: note.value.trim() }, 'Rejected')) show();
            })));
        }
        appList.append(card);
      });
    }
    paintApps();

    // ---- scholars ----
    let schSt = 'all';
    const sCount = k => list.data.filter(x => k === 'all' || (k === 'verified' ? x.verified && !x.suspended : k === 'unverified' ? !x.verified : x.suspended)).length;
    const schQ = h('input', { type: 'search', placeholder: 'Search scholar…', maxlength: 80, 'aria-label': 'Search scholars', oninput: debounce(() => paintSch(), 200) });
    const schList = h('div');
    body.append(h('div.section-h', h('h2', `Scholars (${list.data.length})`)),
      filterBar([['all', `All (${sCount('all')})`], ['verified', `Verified (${sCount('verified')})`], ['unverified', `Not verified (${sCount('unverified')})`], ['suspended', `Suspended (${sCount('suspended')})`]],
        () => schSt, k => { schSt = k; paintSch(); }, schQ), schList);
    function paintSch() {
      clear(schList);
      const term = schQ.value.trim().toLowerCase();
      const shown = list.data.filter(x => (schSt === 'all' || (schSt === 'verified' ? x.verified && !x.suspended : schSt === 'unverified' ? !x.verified : x.suspended))
        && has(`${x.display_name} ${x.email} ${x.qualifications || ''} ${(x.specialties || []).join(' ')}`, term));
      if (!shown.length) schList.append(empty('scholars', list.data.length ? 'No scholars match.' : 'No scholar accounts.'));
      shown.forEach(x => schList.append(h('div.card.row.adm-sch', { 'data-id': x.id }, h('div.grow', h('b', x.display_name), ' ', h('span.small.muted', x.email), h('div.small.muted', `${x.qualifications || '—'} · ${x.answers_count} answers`),
        h('div', { style: 'margin-top:4px' }, h('span.tag' + (x.verified ? '' : '.warn'), x.verified ? 'verified' : 'not verified'), x.suspended ? h('span.tag.red', 'suspended') : null)),
        h('div.row', { style: 'gap:6px;flex-wrap:wrap;justify-content:flex-end' },
          x.verified ? h('a.btn.sm.ghost', { href: `/scholar/${x.id}` }, 'Profile') : null,
          btn(x.verified ? 'Remove verification' : 'Verify', x.verified ? 'ghost' : '', async e => { if (await act(e.target, 'admin_set_verified', { p_id: x.id, p_verified: !x.verified }, x.verified ? 'Verification removed' : 'Verified')) show(); }),
          btn(x.suspended ? 'Unsuspend' : 'Suspend', x.suspended ? 'ghost' : 'danger', async e => {
            if (!x.suspended && !(await confirmBox('Suspend this scholar?', `${x.display_name} can no longer answer, take calls or be booked until unsuspended.`, 'Suspend', 'Cancel', true))) return;
            if (await act(e.target, 'admin_set_suspended', { p_id: x.id, p_suspended: !x.suspended }, x.suspended ? 'Unsuspended' : 'Suspended')) show();
          })))));
    }
    paintSch();
  }

  // ---------------------------------------------------------------------------
  async function users() {
    const r = await S.sb.rpc('admin_list_users'); if (!live()) return; clear(body);
    if (r.error) return body.append(errorBox(show));
    const q = h('input', { type: 'search', placeholder: 'Search name or email…', maxlength: 80 });
    const email = h('input', { type: 'email', placeholder: 'Make scholar by email', maxlength: 120 });
    const list = h('div');
    body.append(h('div.card', h('div.row', { style: 'gap:8px' }, email, btn('Make scholar', '', async e => { if (!email.value.trim()) return; if (await act(e.target, 'admin_make_scholar', { p_email: email.value.trim() }, 'Account is now a scholar (still needs verification)')) { email.value = ''; show(); } }))),
      h('form.searchbar', { style: 'margin:0 0 12px', onsubmit: e => e.preventDefault() }, icon('search', 'i'), q), list);
    const render = () => {
      clear(list); const term = q.value.trim().toLowerCase();
      r.data.filter(u => !term || `${u.display_name} ${u.email}`.toLowerCase().includes(term)).slice(0, 100).forEach(u => {
        const isAdm = u.role === 'admin', me = u.id === S.user.id;
        list.append(h('div.card', h('div.row', { style: 'flex-wrap:wrap' }, h('b', u.display_name), h('span.tag' + (isAdm ? '.red' : ''), u.role), u.verified ? h('span.tag', 'verified') : null, u.premium ? h('span.tag.gold', 'premium') : null, u.suspended ? h('span.tag.red', 'suspended') : null),
          h('div.small.muted', { style: 'word-break:break-all' }, `${u.email} · joined ${ago(u.created_at)}`),
          isAdm || me ? null : h('div.row', { style: 'flex-wrap:wrap;margin-top:8px' },
            btn(u.suspended ? 'Unsuspend' : 'Suspend', u.suspended ? '' : 'danger', async e => { if (!u.suspended && !(await confirmBox('Suspend user', `${u.display_name} will not be able to ask or answer.`, 'Suspend', 'Cancel', true))) return; if (await act(e.target, 'admin_set_suspended', { p_id: u.id, p_suspended: !u.suspended }, u.suspended ? 'Unsuspended' : 'Suspended')) show(); }),
            btn(u.role === 'scholar' ? 'Make regular user' : 'Make scholar', 'ghost', async e => { if (await act(e.target, 'admin_set_role', { p_id: u.id, p_role: u.role === 'scholar' ? 'user' : 'scholar' }, 'Role updated')) show(); }),
            btn('Premium…', 'ghost', () => premiumModal(u)))));
      });
      if (!list.children.length) list.append(empty('search', 'No users match.'));
    };
    q.addEventListener('input', debounce(render, 200)); render();
  }
  function premiumModal(u) {
    modal((sheet, close) => {
      const days = h('input', { type: 'number', min: 0, max: 3650, value: 30 });
      sheet.append(h('h2', 'Premium for ' + u.display_name), h('p.muted.small', 'Manual grant (support). Enter 0 to revoke. This is not a payment.'), h('label.f', 'Days'), days,
        h('div', { style: 'margin-top:14px' }, btn('Apply', '', async e => { if (await act(e.target, 'admin_set_premium', { p_id: u.id, p_days: Number(days.value) }, 'Premium updated')) { close(); show(); } })));
    });
  }

  // ---------------------------------------------------------------------------
  async function categories() {
    const r = await S.sb.from('categories').select('*').order('sort_order'); if (!live()) return; clear(body);
    if (r.error) return body.append(errorBox(show));
    const save = async (id, vals) => { const x = await S.sb.from('categories').update(vals).eq('id', id); if (x.error) { toast(errMsg(x.error), true); return false; } await loadCategories(); toast('Saved'); return true; };
    // 016: groups and their subcategories (a question can only be filed under a subcategory)
    const groups = r.data.filter(c => c.is_group);
    const parentSel = (cur) => h('select', { 'aria-label': 'Group', style: 'width:auto' }, h('option', { value: '' }, '— no group —'), groups.map(g => h('option', { value: g.id, selected: g.id === cur }, g.icon + ' ' + g.name_en)));
    const fp = groups.length ? parentSel(null) : null;
    const f = { slug: h('input', { placeholder: 'slug (a-z, 0-9, -)', maxlength: 40 }), hi: h('input', { placeholder: 'Hindi name', maxlength: 40 }), en: h('input', { placeholder: 'English name', maxlength: 40 }), ic: h('input', { placeholder: 'Emoji', maxlength: 4, style: 'max-width:90px' }), ord: h('input', { type: 'number', placeholder: 'Order', value: r.data.length + 1, style: 'max-width:90px' }) };
    body.append(h('form.card', { novalidate: true, onsubmit: async e => {
      e.preventDefault();
      if (!/^[a-z0-9-]{2,40}$/.test(f.slug.value.trim()) || !f.hi.value.trim() || !f.en.value.trim()) return toast('Fill slug, Hindi and English names (slug: a-z, 0-9, -).', true);
      const x = await S.sb.from('categories').insert({ slug: f.slug.value.trim(), name_hi: f.hi.value.trim(), name_en: f.en.value.trim(), icon: f.ic.value.trim() || '📖', sort_order: Number(f.ord.value) || 0, ...(fp ? { parent_id: Number(fp.value) || null } : {}) });
      if (x.error) return toast(errMsg(x.error), true);
      await loadCategories(); toast('Category added'); show();
    } }, h('h3', 'Add category'), h('div.stack', f.slug, f.hi, f.en, h('div.row', f.ic, f.ord), fp), h('div', { style: 'margin-top:10px' }, h('button.btn.sm', { type: 'submit' }, 'Add'))));
    r.data.forEach(c => {
      const hi = h('input', { value: c.name_hi, maxlength: 40 }), en = h('input', { value: c.name_en, maxlength: 40 }), ic = h('input', { value: c.icon, maxlength: 4, style: 'max-width:90px' }), ord = h('input', { type: 'number', value: c.sort_order, style: 'max-width:90px' });
      const act2 = h('input', { type: 'checkbox', checked: c.active });
      const par = groups.length && !c.is_group ? parentSel(c.parent_id) : null;
      body.append(h('div.card', h('div.small.muted', c.slug, c.is_group ? ' · GROUP' : ''), h('div.stack', hi, en, h('div.row', ic, ord), par),
        h('label.switch', act2, h('span', 'Visible to users')),
        h('div', btn('Save', '', e => save(c.id, { name_hi: hi.value.trim(), name_en: en.value.trim(), icon: ic.value.trim() || '📖', sort_order: Number(ord.value) || 0, active: act2.checked, ...(par ? { parent_id: Number(par.value) || null } : {}) })))));
    });
  }

  // photo wallpapers (031): its own module, loaded only here
  async function wallpapers() { const m = await import('../wpadmin.js'); await m.default(body, { live, show }); }

  // ---------------------------------------------------------------------------
  async function payments() {
    const [p, s] = await Promise.all([S.sb.from('payments').select('*').order('created_at', { ascending: false }).limit(100), S.sb.from('subscriptions').select('*').eq('status', 'active').order('created_at', { ascending: false }).limit(100)]);
    if (!live()) return; clear(body);
    if (p.error || s.error) return body.append(errorBox(show));
    const table = (head, rows) => h('div.card.scroll-x', h('table.t', h('thead', h('tr', head.map(x => h('th', x)))), h('tbody', rows.map(r => h('tr', r.map(c => h('td', String(c ?? '—'))))))));
    body.append(h('div.section-h', h('h2', `Payments (${p.data.length})`)), p.data.length ? table(['When', 'Amount', 'Status', 'Provider', 'Order'], p.data.map(x => [ago(x.created_at), fmtMoney(x.amount_paise, x.currency), x.status, x.provider, x.provider_order_id])) : empty('inbox', 'No payments yet.'),
      h('div.section-h', h('h2', `Active subscriptions (${s.data.length})`)), s.data.length ? table(['Since', 'Plan', 'Until', 'Source'], s.data.map(x => [ago(x.created_at), x.plan, x.current_period_end ? new Date(x.current_period_end).toLocaleDateString('en-IN') : 'no end', x.provider])) : empty('inbox', 'No active subscriptions.'));
  }

  async function audit() {
    const r = await S.sb.from('audit_logs').select('*').order('id', { ascending: false }).limit(100); if (!live()) return; clear(body);
    if (r.error) return body.append(errorBox(show));
    if (!r.data.length) return body.append(empty('inbox', 'No activity logged yet.'));
    body.append(h('div.card.scroll-x', h('table.t', h('thead', h('tr', ['When', 'Action', 'Target', 'Details'].map(x => h('th', x)))),
      h('tbody', r.data.map(x => h('tr', h('td', ago(x.created_at)), h('td', x.action), h('td', { style: 'word-break:break-all;max-width:140px' }, x.target || '—'), h('td', { style: 'word-break:break-all' }, JSON.stringify(x.meta || {}))))))));
  }

  // ---------------------------------------------------------------------------
  // App settings (table app_settings). The database checks every value (setting_valid) and writes the change to the audit log.
  async function settings() {
    const r = await S.sb.rpc('admin_get_settings'); if (!live()) return; clear(body);
    if (r.error) return body.append(errorBox(show));
    body.append(h('p.small.muted', 'Changes apply at once to new calls, bookings and uploads. Every change is written to the audit log.'),
      h('div.notice', icon('lock'), h('div', 'Two-step verification for admins: every admin must first turn it on in Settings, otherwise they lose admin access when it becomes required. It can only be switched on from a session that used the code.')));
    r.data.forEach(x => {
      const label = SETTING_LABEL[x.key] || x.key;
      const isBool = x.kind === 'bool';
      const input = isBool
        ? h('select', { 'aria-label': label }, h('option', { value: 'true' }, 'On'), h('option', { value: 'false' }, 'Off'))
        : h('input', { type: 'number', inputmode: 'numeric', min: String(x.min_value), max: String(x.max_value), step: '1', 'aria-label': label, style: 'max-width:110px' });
      input.value = String(x.value);
      const save = btn('Save', '', async e => {
        let v;
        if (isBool) v = input.value === 'true';
        else { v = Number(input.value); if (!Number.isInteger(v) || v < x.min_value || v > x.max_value) return toast(`Enter a whole number from ${x.min_value} to ${x.max_value}`, true); }
        if (await act(e.target, 'admin_set_setting', { p_key: x.key, p_value: v }, 'Saved')) show();
      });
      body.append(h('div.card', h('div.row', { style: 'flex-wrap:wrap;gap:10px;align-items:center' },
        h('div.grow', { style: 'min-width:180px' }, h('b', label), h('div.small.muted', x.key + ' · default ' + String(x.default_value) + (isBool ? '' : ` · ${x.min_value}–${x.max_value}`) + (x.updated_at ? ' · changed ' + ago(x.updated_at) : ''))),
        input, save)));
    });
  }

  paintTabs(); show();
}

const SETTING_LABEL = {
  'calls.ring_timeout_seconds': 'Ringing time before "no answer" (seconds)',
  'calls.window_before_min': 'Calls open before the booked time (minutes)',
  'calls.window_after_min': 'Calls stay open after the booked time ends (minutes)',
  'calls.max_starts_per_10min': 'Call attempts per person per 10 minutes',
  'groups.max_capacity': 'Largest group session (people)',
  'calls.one_to_one_camera_on': 'Camera on at the start of 1:1 video calls',
  'reels.review_first': 'New scholars: reels need admin approval (number of first reels)',
  'admin.mfa_required': 'Admins must use two-step verification (2FA)',
};
