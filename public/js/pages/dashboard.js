import '../i18n.onboard.js';
import { S, errMsg, requireAuth, isScholarRole, isVerifiedScholar, loadProfile, catById, catName, catGroups } from '../store.js';
import { t, getLang } from '../i18n.js';
import '../i18n.pages.js';
import { h, icon, toast, clear, timeAgo, busy, confirmBox, CONTACT_RE } from '../ui.js';
import '../i18n.articles.js';
import { pageTitle, skeletons, empty, errorBox, catTag, catSelect } from '../components.js';
import { specialtyPicker } from './becomescholar.js';
import { consultCard, housekeeping } from './consultations.js';
import { notesOf } from '../callnotes.js';
import { whenText } from './consult.js';
import { has018, reviewsReady, amAvailable, setAvailable } from '../ulama.js';
import { cities } from '../gsearch.js';
import { INDIA_STATES } from '../i18n.search.js';
import { has020, overviewTab, reviewsTab, earningsTab, callsTab } from './dash7.js';

// Scholar dashboard: question queue, my answers, my public profile.
// The queue is the `scholar_queue` view: it never contains who asked (only a Premium priority flag).
export default async function dashboard(view, ctx) {
  ctx.setTitle(t('dash.title'));
  if (!requireAuth(ctx)) return;
  if (!isScholarRole()) { S.go('/become-scholar', true); return; }
  let tab = ctx.query.get('tab') || 'queue';
  const body = h('div'), tabs = h('div.utabs', { role: 'tablist' });
  const stats = h('div.card.stat3');

  view.append(pageTitle(t('dash.title')));
  if (!isVerifiedScholar()) view.append(h('div.notice.warn', icon('clock'), h('div', t(S.profile.suspended ? 'err.suspended' : 'sa.notverified'))));
  const checklist = h('div');   // Phase 10: "complete your profile" (hidden once everything is done)
  view.append(stats, checklist, h('div.row', { style: 'gap:8px;flex-wrap:wrap;margin:0 0 10px' }, h('a.btn.ghost.sm', { href: '/my-articles' }, icon('book'), t('art.mine')), h('a.btn.ghost.sm', { href: '/write' }, icon('edit'), t('art.write'))), tabs, body);

  // Phase 7 tabs: Overview and Earnings need migration 020, Reviews needs 018; Calls is always there
  const can = { overview: false, earnings: false, reviews: false };
  const TABS = [['queue', 'dash.queue'], ['mine', 'dash.mine'], ['consults', 'dash.consults'], ['overview', 'dash.overview'], ['reviews', 'dash.reviews'],
    ['earnings', 'dash.earnings'], ['calls', 'dash.calls'], ['reels', 'dash.reels'], ['profile', 'dash.profile']];
  const paintTabs = () => {
    clear(tabs);
    TABS.filter(([k]) => can[k] !== false).forEach(([k, lk]) =>
      tabs.append(h('button', { type: 'button', role: 'tab', 'data-tab': k, 'aria-selected': String(tab === k), onclick: () => { tab = k; history.replaceState(null, '', '/dashboard?tab=' + k); paintTabs(); show(); } }, t(lk))));

    // keep the chosen tab in view on a narrow screen (the row scrolls sideways)
    const sel = tabs.querySelector('[aria-selected="true"]');
    if (sel) requestAnimationFrame(() => { const a = tabs.getBoundingClientRect(), b = sel.getBoundingClientRect(); if (b.left < a.left || b.right > a.right) tabs.scrollLeft += b.left - a.left - (a.width - b.width) / 2; });
  };
  const still = name => () => ctx.alive() && tab === name;
  const show = () => {
    clear(body);
    if (can[tab] === false) tab = 'queue';
    const p7 = { overview: () => overviewTab(body, still('overview')), reviews: () => reviewsTab(body, still('reviews')),
      earnings: () => earningsTab(body, still('earnings')), calls: () => callsTab(body, still('calls')) };
    (({ queue, mine, consults, reels: reelsTab, profile, ...p7 })[tab] || queue)();
  };

  // ---- profile checklist (Phase 10) -------------------------------------------
  (async () => {
    if (!isVerifiedScholar()) return;
    const sv = await S.sb.from('scholar_services').select('id', { count: 'exact' }).eq('scholar_id', S.user.id).eq('active', true).limit(1);
    if (!ctx.alive()) return;
    const sc = S.scholar || {};
    const items = [
      ['ob.check.photo', !!S.profile?.avatar_path, '/settings'],
      ['ob.check.bio', (sc.bio || '').trim().length >= 40, '/dashboard?tab=profile'],
      'languages' in sc ? ['ob.check.langs', (sc.languages || []).length > 0, '/dashboard?tab=profile'] : null,
      'city' in sc ? ['ob.check.city', !!sc.city, '/dashboard?tab=profile'] : null,
      sv.error ? null : ['ob.check.services', (sv.count || 0) > 0, '/dashboard?tab=consults'],
    ].filter(Boolean);
    const done = items.filter(x => x[1]).length;
    if (done === items.length) return;
    checklist.append(h('section.card.ob-check', { 'aria-labelledby': 'obc-h' },
      h('h2#obc-h', { style: 'font-size:1.17em' }, t('ob.check.title')), h('p.small.muted', { style: 'margin:2px 0 0' }, t('ob.check.d')),
      h('div.ob-bar', { role: 'progressbar', 'aria-labelledby': 'obc-h', 'aria-valuemin': 0, 'aria-valuemax': items.length, 'aria-valuenow': done }, h('span', { style: `width:${Math.round(100 * done / items.length)}%` })),
      h('div.small', t('ob.check.done', { n: done, m: items.length })),
      h('ul', items.map(([k, ok, href]) => h('li' + (ok ? '.fin' : '.todo'), h('span' + (ok ? '.ok' : '.no'), ok ? '✓' : '○'), h('span.grow', t(k)),
        ok ? null : h('a.btn.ghost.sm', { href }, t('ob.check.go')))))));
  })();

  // ---- stats ---------------------------------------------------------------
  (async () => {
    const [sd, mineCount] = await Promise.all([
      S.sb.from('scholar_directory').select('followers_count,answers_count').eq('id', S.user.id).maybeSingle(),
      S.sb.from('answers').select('id', { count: 'exact' }).eq('scholar_id', S.user.id).limit(1),
    ]);
    if (!ctx.alive()) return;
    const cell = (n, k) => h('div', h('b', String(n ?? 0)), h('span.small.muted', t(k)));
    clear(stats); stats.append(cell(mineCount.count, 'answers'), cell(sd.data?.followers_count, 'followers'), cell(S.scholar?.verified ? '✓' : '…', 'verified'));
  })();

  // ---- queue ----------------------------------------------------------------
  async function queue() {
    let onlyMine = false, cat = null;
    const list = h('div'), chips = h('div.chips');
    const myNames = () => (S.scholar?.specialties || []).map(s => s.toLowerCase());
    let rows = null;
    const paintChips = () => {
      clear(chips);
      chips.append(h('button.chip', { type: 'button', 'aria-pressed': String(onlyMine), onclick: () => { onlyMine = !onlyMine; paintChips(); render(); } }, icon('star', ''), t('dash.mine.spec')));
      chips.append(h('button.chip', { type: 'button', 'aria-pressed': String(!cat), onclick: () => { cat = null; paintChips(); render(); } }, t('cat.all')));
      // 016: with 80+ categories a list to choose from instead of one chip each
      if (catGroups().length) {
        const sel = catSelect({ 'aria-label': t('cat.title'), style: 'width:auto;padding:6px 8px' }, cat);
        sel.onchange = () => { cat = Number(sel.value) || null; paintChips(); render(); };
        chips.append(sel);
      } else S.cats.forEach(c => chips.append(h('button.chip', { type: 'button', 'aria-pressed': String(cat === c.id), onclick: () => { cat = c.id; paintChips(); render(); } }, c.icon + ' ' + catName(c))));
    };
    body.append(h('p.muted.small', { style: 'margin:0 0 8px' }, t('dash.queue.d')), chips, list); paintChips(); list.append(...skeletons(3));
    const [q, a] = await Promise.all([
      S.sb.from('scholar_queue').select('*').eq('status', 'open').order('created_at').limit(60),
      S.sb.from('answers').select('question_id').eq('scholar_id', S.user.id).limit(500),
    ]);
    if (!ctx.alive() || tab !== 'queue') return;
    if (q.error) { clear(list); list.append(errorBox(() => show())); return; }
    const done = new Set((a.data || []).map(x => x.question_id));
    // Premium questions first (priority answers), then oldest first.
    rows = q.data.filter(x => !done.has(x.id)).sort((x, y) => (y.is_premium - x.is_premium) || (new Date(x.created_at) - new Date(y.created_at)));
    render();
    function render() {
      if (!rows) return;   // a chip before the queue arrived: kept, applied when it arrives
      clear(list);
      const items = rows.filter(x => (!cat || x.category_id === cat) && (!onlyMine || (() => { const c = catById(x.category_id); return c && myNames().some(n => n === c.name_en.toLowerCase()); })()));
      if (!items.length) { list.append(empty('inbox', t('dash.queue.empty'))); return; }
      items.forEach(x => list.append(h('a.card.q', { href: `/q/${x.id}` },
        h('div.meta', catTag(x.category_id), h('span', timeAgo(x.created_at, getLang())), x.is_premium ? h('span.tag.gold', icon('crown', ''), t('dash.priority')) : null, x.visibility === 'private' ? h('span.tag.blue', icon('lock', ''), t('qd.private')) : null),
        h('h3', { dir: 'auto' }, x.title), x.body ? h('div.excerpt', { dir: 'auto' }, x.body) : null,
        h('div.foot', h('span.small.muted', `${x.answers_count} ${t('answers')}`), h('span.tag.gold', icon('edit', ''), t('sa.write'))))));
    }
  }

  // ---- my answers -----------------------------------------------------------
  async function mine() {
    const list = h('div'); body.append(list); list.append(...skeletons(2));
    const a = await S.sb.from('answers').select('id,question_id,body,status,created_at,updated_at,helpful_count').eq('scholar_id', S.user.id).order('created_at', { ascending: false }).limit(50);
    if (!ctx.alive() || tab !== 'mine') return;
    clear(list);
    if (a.error) { list.append(errorBox(() => show())); return; }
    if (!a.data.length) { list.append(empty('inbox', t('dash.mine.empty'))); return; }
    const qs = await S.sb.from('question_feed').select('id,title').in('id', [...new Set(a.data.map(x => x.question_id))]);
    const titles = new Map((qs.data || []).map(x => [x.id, x.title]));
    if (!ctx.alive() || tab !== 'mine') return;
    a.data.forEach(x => list.append(h('a.card.q', { href: `/q/${x.question_id}` },
      h('h3', { dir: 'auto' }, titles.get(x.question_id) || '…'), h('div.excerpt', { dir: 'auto' }, x.body),
      h('div.foot', x.status === 'hidden' ? h('span.tag.red', t('dash.hidden')) : h('span.tag', icon('check', ''), t('dash.published')),
        h('span.small.muted', `👍 ${x.helpful_count} · ${timeAgo(x.created_at, getLang())}`)))));
  }

  // ---- public profile ---------------------------------------------------------
  function profile() {
    const sc = S.scholar;
    const quals = h('textarea', { maxlength: 500, style: 'min-height:84px', dir: 'auto' }); quals.value = sc.qualifications || '';
    const bio = h('textarea', { maxlength: 1500, style: 'min-height:120px', dir: 'auto' }); bio.value = sc.bio || '';
    const picker = specialtyPicker(sc.specialties || []);
    // 018: languages, experience, education and the "available now" switch (hidden before 018)
    const x18 = has018(sc);
    const langs = h('input', { maxlength: 250, dir: 'auto', value: (sc.languages || []).join(', '), 'aria-label': t('ul.p.langs') });
    const exp = h('input', { type: 'number', min: 0, max: 80, step: 1, value: sc.experience_years ?? '', 'aria-label': t('ul.p.exp') });
    const edu = h('input', { maxlength: 300, dir: 'auto', value: sc.education || '', 'aria-label': t('ul.p.edu') });
    // 021: city and state only (optional; no address, no location tracking)
    const x21 = 'city' in sc;
    const city = h('input', { maxlength: 60, dir: 'auto', value: sc.city || '', list: 'dash-city-list', autocomplete: 'off', 'aria-label': t('city.city') });
    const state = h('input', { maxlength: 60, dir: 'auto', value: sc.state || '', list: 'dash-state-list', autocomplete: 'off', 'aria-label': t('city.state') });
    const cityList = h('datalist', { id: 'dash-city-list' }), stateList = h('datalist', { id: 'dash-state-list' }, INDIA_STATES.map(s => h('option', { value: s })));
    if (x21) cities().then(cs => cityList.append(...cs.map(c => h('option', { value: c.city }))));
    const placeBad = v => v && (v.length < 2 || v.length > 60 || /[0-9@:/\\<>]/.test(v));
    const avail = h('input', { type: 'checkbox', id: 'avnow', checked: amAvailable() });
    avail.onchange = async () => {
      avail.disabled = true;
      const r = await setAvailable(avail.checked);
      avail.disabled = false;
      if (r.error) { avail.checked = !avail.checked; toast(errMsg(r.error), true); return; }
      toast(t(avail.checked ? 'ul.p.on' : 'ul.p.off'));
    };
    if (x18) body.append(h('label.switch.card.avail-switch', avail, h('span', h('b', t('ul.p.avail')), h('div.small.muted', t('ul.p.avail.d')))));
    const err = h('div.err', { role: 'alert' });
    const btn = h('button.btn.block', { type: 'submit' }, t('set.save'));
    body.append(h('form.card', { novalidate: true, onsubmit: async e => {
      e.preventDefault(); err.textContent = '';
      if (quals.value.trim().length < 5) { err.textContent = t('bs.err.quals'); return; }
      if (CONTACT_RE.test(quals.value + ' ' + bio.value + (x18 ? ' ' + langs.value + ' ' + edu.value : ''))) { err.textContent = t('err.contact'); return; }
      if (x21 && (placeBad(city.value.trim()) || placeBad(state.value.trim()))) { err.textContent = t('city.err'); return; }
      busy(btn, true);
      const data = { qualifications: quals.value.trim(), bio: bio.value.trim(), specialties: picker.value };
      if (x18) Object.assign(data, { languages: langs.value.split(',').map(x => x.trim()).filter(Boolean).slice(0, 8).map(x => x.slice(0, 30)),
        experience_years: exp.value === '' ? null : Math.max(0, Math.min(80, Math.round(Number(exp.value)))), education: edu.value.trim() });
      if (x21) Object.assign(data, { city: city.value.trim() || null, state: state.value.trim() || null });
      const r = await S.sb.from('scholars').update(data).eq('id', S.user.id);
      busy(btn, false);
      if (r.error) { err.textContent = errMsg(r.error); return; }
      await loadProfile(); toast(t('set.saved'));
    } },
      h('div.notice', icon('info'), h('div', t('dash.profile.d'))),
      h('label.f', { style: 'margin-top:0' }, t('bs.quals')), quals, h('label.f', t('bs.spec')), picker.el, h('label.f', t('bs.bio')), bio,
      x18 ? [h('label.f', t('ul.p.langs')), langs, h('div.grid-2', h('div', h('label.f', t('ul.p.exp')), exp), h('div', h('label.f', t('ul.p.edu')), edu))] : null,
      x21 ? [h('div.grid-2.dash-place', h('div', h('label.f', t('city.city')), city, cityList), h('div', h('label.f', t('city.state')), state, stateList)),
        h('div.small.muted.dash-place-note', icon('pin', 'i'), h('span', t('city.note')))] : null, err, h('div', { style: 'margin-top:14px' }, btn)),
      h('a.btn.ghost.block', { href: `/scholar/${S.user.id}`, style: 'margin-top:10px' }, t('dash.viewpublic')));
  }

  // ---- consultations: my services, available / unavailable, my bookings ------------------
  async function consults() {
    const svcCard = h('div.card'), availCard = h('div.card.avail-card'), oldTimes = h('div'), bookings = h('div');
    body.append(svcCard, availCard, oldTimes, h('div.section-h', h('h2', t('dash.bookings'))), bookings);
    const sv = await S.sb.from('scholar_services').select('*').eq('scholar_id', S.user.id);
    if (!ctx.alive() || tab !== 'consults') return;
    const rows = ['audio', 'video', 'chat'].map(kind => {
      const ex = (sv.data || []).find(x => x.kind === kind);
      const on = h('input', { type: 'checkbox', checked: !!ex?.active });
      const price = h('input', { type: 'number', min: 0, max: 100000, step: 1, value: ex ? ex.price_paise / 100 : 0, 'aria-label': `${t('consult.' + kind)}: ${t('dash.price')}`, style: 'padding:10px 8px' });
      const dur = h('select', { 'aria-label': `${t('consult.' + kind)}: ${t('dash.duration')}`, style: 'padding:10px 6px' }, [15, 30, 45, 60].map(n => h('option', { value: n }, t('consult.min', { n }))));
      dur.value = String(ex?.duration_min || 30);
      return { kind, ex, on, price, dur };
    });
    const serr = h('div.err', { role: 'alert' });
    const sbtn = h('button.btn.sm', { type: 'button' }, t('set.save'));
    sbtn.onclick = async () => {
      serr.textContent = ''; busy(sbtn, true);
      for (const r of rows) {
        const vals = { price_paise: Math.max(0, Math.round(Number(r.price.value || 0) * 100)), duration_min: Number(r.dur.value), active: r.on.checked };
        const q = r.ex ? await S.sb.from('scholar_services').update(vals).eq('id', r.ex.id)
          : r.on.checked ? await S.sb.from('scholar_services').insert({ scholar_id: S.user.id, kind: r.kind, ...vals }) : { error: null };
        if (q.error) { busy(sbtn, false); serr.textContent = errMsg(q.error); return; }
      }
      busy(sbtn, false); toast(t('set.saved')); show();
    };
    svcCard.append(h('h3', t('dash.svc')), h('p.small.muted', { style: 'margin:4px 0 8px' }, t('dash.svc.d')),
      h('div.svcrow.head', h('span'), h('span', t('dash.price')), h('span', t('dash.duration'))),
      ...rows.map(r => h('div.svcrow', h('label.switch', { style: 'padding:0' }, r.on, h('b', t('consult.' + r.kind))), r.price, r.dur)), serr, h('div', { style: 'margin-top:10px' }, sbtn));

    // one button: available / unavailable (018). Members can ask for a call only while it is on (019).
    const callable = (sv.data || []).some(x => x.active && x.kind !== 'chat');
    const paintAvail = () => {
      const on = amAvailable();
      const btn = h('button.btn' + (on ? '.danger' : '.go-avail'), { type: 'button', id: 'avbtn' }, t(on ? 'ul.a.off' : 'ul.a.on'));
      btn.onclick = async () => {
        busy(btn, true);
        const r = await setAvailable(!on);
        if (!ctx.alive() || tab !== 'consults') return;
        paintAvail();
        if (r.error) return toast(errMsg(r.error), true);
        toast(t(on ? 'ul.p.off' : 'ul.p.on'));
      };
      clear(availCard);
      availCard.append(h('div.avail-row', h('div.grow', h('h3', t('ul.a.t')),
        h('div', { role: 'status', id: 'avstate' }, h('span.ul-live' + (on ? '' : '.off'), t(on ? 'ul.a.is' : 'ul.a.not')))), btn),
        h('p.small.muted', t(on ? 'ul.a.is.d' : 'ul.a.not.d')));
      if (on && !callable) availCard.append(h('div.notice.warn', icon('info'), h('div', t('ul.a.nosvc'))));
    };
    if (has018(S.scholar)) paintAvail(); else availCard.remove();

    // Times opened before the button replaced them: members can still book these, so the scholar can still remove them.
    // Nothing is shown when there are none; new times cannot be added.
    async function loadSlots() {
      await housekeeping();
      const r = await S.sb.from('scholar_slots').select('*').eq('scholar_id', S.user.id).eq('status', 'open').gt('starts_at', new Date().toISOString()).order('starts_at').limit(100);
      if (!ctx.alive() || tab !== 'consults') return; clear(oldTimes);
      if (!r.data?.length) return;
      oldTimes.append(h('div.card', h('h3', t('dash.slots')), h('p.small.muted', { style: 'margin:4px 0' }, t('dash.slots.old')),
        r.data.map(x => h('div.row', { style: 'justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--line)' }, h('span', whenText(x.starts_at)),
          h('button.act', { type: 'button', 'aria-label': t('delete'), onclick: async () => { const d = await S.sb.from('scholar_slots').delete().eq('id', x.id); if (d.error) return toast(errMsg(d.error), true); loadSlots(); } }, icon('trash'))))));
    }
    loadSlots();

    async function loadBookings() {
      clear(bookings); bookings.append(...skeletons(1));
      await housekeeping();
      const r = await S.sb.from('consultation_list').select('*').eq('i_am_client', false).eq('scholar_id', S.user.id).order('starts_at', { ascending: false }).limit(50);
      if (!ctx.alive() || tab !== 'consults') return; clear(bookings);
      if (r.error) return bookings.append(errorBox(loadBookings));
      if (!r.data.length) return bookings.append(empty('calendar', t('dash.nobookings')));
      const notes = await notesOf(r.data.map(k => k.id));
      if (!ctx.alive() || tab !== 'consults') return;
      r.data.forEach(k => bookings.append(consultCard(k, loadBookings, null, notes)));
    }
    loadBookings();
  }

  // ---- reels: upload + my reels ---------------------------------------------------
  function reelsTab() {
    const OK = { 'video/mp4': 'mp4', 'video/webm': 'webm' }, MAX = 30 * 1024 * 1024;
    const file = h('input', { type: 'file', id: 'rf', accept: 'video/mp4,video/webm', style: 'padding:9px' });
    const cap = h('textarea', { id: 'rc', maxlength: 300, style: 'min-height:70px', dir: 'auto', placeholder: t('reel.caption.ph') });
    const cat = catSelect({ id: 'rk' });
    const err = h('div.err', { role: 'alert' }), btn = h('button.btn.block', { type: 'submit' }, icon('upload'), t('reel.upload')), mineBox = h('div');
    const form = h('form.card', { novalidate: true, onsubmit: async e => {
      e.preventDefault(); err.textContent = '';
      const f = file.files[0], c = cap.value.trim();
      // some phones give an .mp4 / .webm file no type (or a generic one): the file name decides then
      const ext = (/\.(mp4|webm)$/i.exec(f?.name || '') || [])[1]?.toLowerCase();
      const type = OK[f?.type] ? f.type : ext ? 'video/' + ext : '';
      if (!f || !type) { err.textContent = t('reel.file.err'); return; }
      if (f.size > MAX) { err.textContent = t('reel.file.big', { mb: (f.size / 1048576).toFixed(1) }); return; }
      if (c.length < 3) { err.textContent = t('reel.err.caption'); cap.focus(); return; }
      if (CONTACT_RE.test(c)) { err.textContent = t('err.contact'); return; }
      btn.disabled = true; btn.lastChild.textContent = t('reel.uploading');
      const path = `${S.user.id}/${crypto.randomUUID()}.${OK[type]}`;
      const up = await S.sb.storage.upload('reels', path, f.type === type ? f : new File([f], f.name, { type }));
      const ins = up.error ? up : await S.sb.from('reels').insert({ scholar_id: S.user.id, video_path: path, caption: c, category_id: cat.value ? Number(cat.value) : null }).select('status').single();
      btn.disabled = false; btn.lastChild.textContent = t('reel.upload');
      if (ins.error) { if (!up.error) S.sb.storage.remove('reels', [path]); err.textContent = errMsg(ins.error); return; }
      file.value = ''; cap.value = ''; toast(t(ins.data?.status === 'pending' ? 'reel.sent' : 'reel.uploaded')); loadMine();
    } }, h('h3', t('reel.upload')), h('label.f', { for: 'rf' }, t('reel.file')), file, h('label.f', { for: 'rc' }, t('reel.caption')), cap, h('label.f', { for: 'rk' }, t('ask.cat')), cat, err, h('div', { style: 'margin-top:12px' }, btn));
    async function loadMine() {
      clear(mineBox);
      const r = await S.sb.from('reels').select('*').eq('scholar_id', S.user.id).order('created_at', { ascending: false }).limit(50);
      if (!ctx.alive() || tab !== 'reels') return;
      if (!(r.data || []).length) return mineBox.append(h('p.small.muted.center', t('reel.none')));
      r.data.forEach(x => mineBox.append(h('div.card.row', h('div.grow', h('div', { dir: 'auto', style: 'font-weight:700' }, x.caption),
          h('div.small.muted', `♥ ${x.likes_count} · ▶ ${x.views_count} · ${timeAgo(x.created_at, getLang())}`), x.status === 'hidden' ? h('span.tag.red', t('dash.hidden')) : x.status === 'pending' ? h('span.tag.warn', t('reel.pending'))
            : x.status === 'rejected' ? h('span.tag.red', t('reel.rejected')) : null,
          x.status === 'rejected' && x.review_note ? h('div.small', { dir: 'auto' }, t('reel.note') + ' ' + x.review_note) : null),
        h('button.act', { type: 'button', 'aria-label': t('delete'), onclick: async () => {
          if (!(await confirmBox(t('delete'), x.caption, t('delete'), t('cancel'), true))) return;
          const d = await S.sb.from('reels').delete().eq('id', x.id); if (d.error) return toast(errMsg(d.error), true);
          S.sb.storage.remove('reels', [x.video_path]); toast(t('reel.deleted')); loadMine();
        } }, icon('trash')))));
    }
    body.append(form, h('div.section-h', h('h2', t('reel.mine'))), mineBox, h('a.btn.ghost.block', { href: '/reels', style: 'margin-top:10px' }, icon('video'), t('home.reels')));
    loadMine();
  }

  // which Phase 7 tabs this database has (asked once; a tab named in the address waits for the answer)
  const known = Promise.all([has020(), reviewsReady()]).then(([a, b]) => { can.overview = can.earnings = a; can.reviews = b; }, () => {});
  if (['overview', 'earnings', 'reviews'].includes(tab)) await known;
  if (!ctx.alive()) return;
  paintTabs(); show();
  known.then(() => { if (ctx.alive()) paintTabs(); });
}
