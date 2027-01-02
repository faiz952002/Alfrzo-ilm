import { S, isConfigured, initClient, loadProfile, loadCategories, isAdmin, isScholarRole } from './store.js';
import { t, getLang, setLang, initLang, loadLang } from './i18n.js';
import { followLang, langCode, langSheet } from './langsheet.js';
import { watchFit } from './fit.js';
import { applyTextSize } from './textsize.js';
import './i18n.v2.js';
import './i18n.ui3.js';
import './i18n.home5.js';
import './i18n.legal.js';
import './sponsor.js';
import { IN_PLAY } from './inplay.js';
import './i18n.daily.js';
import './i18n.quran.js';
import { h, icon, logo, clear, toast, bullets } from './ui.js';
import { callsOn, initCalls } from './call.js';
import { freshLoad, watchVersion } from './fresh.js';
import { applyNight, band, homeLook, isNight, lookImg, paintPills, pills, setNight } from './night.js';
import { watchInstall, pushSync, pushSignedIn, pushBeforeSignOut } from './push.js';
import { syncMarks, syncPending as marksPending } from './bookmarksync.js';
import { syncProgress, syncPending as progressPending } from './quransync.js';
import { syncWorship, worshipPending } from './worshipdata.js';

const routes = [
  ['/', 'home'], ['/explore', 'explore'], ['/qa', 'feed'], ['/ask', 'ask'], ['/q/:id', 'detail'], ['/scholars', 'scholars'], ['/scholar/:id', 'scholar'],
  ['/categories', 'categories'], ['/c/:group', 'category'], ['/c/:group/:sub', 'category'], ['/search', 'search'], ['/profile', 'profile'], ['/my-questions', 'myquestions'], ['/saved', 'saved'],
  ['/following', 'following'], ['/settings', 'settings'], ['/notifications', 'notifications'], ['/login', 'auth'], ['/signup', 'auth'],
  ['/forgot', 'auth'], ['/reset', 'auth'], ['/dashboard', 'dashboard'], ['/become-scholar', 'becomescholar'], ['/admin', 'admin'],
  ['/premium', 'premium'], ['/privacy', 'privacy'], ['/terms', 'legal'], ['/refund', 'legal'], ['/contact', 'legal'], ['/delete-account', 'legal'],
  ['/reels', 'reels'], ['/consult/:id', 'consult'], ['/consultations', 'consultations'], ['/messages', 'messages'], ['/messages/:id', 'messages'], ['/calls', 'calls'], ['/call-test', 'calltest'],
  ['/articles/:id', 'article'], ['/write', 'write'], ['/write/:id', 'write'], ['/my-articles', 'myarticles'], ['/ulama', 'ulama'], ['/hub', 'hub'],
  ['/daily', 'daily'], ['/prayer', 'daily'], ['/calendar', 'daily'], ['/tasbeeh', 'tasbeeh'], ['/qibla', 'tools'], ['/zakat', 'zakat'], ['/wallpapers', 'gallery'], ['/wallpapers/make', 'wallpapers'], ['/wallpapers/c/:cat', 'gallery'], ['/wallpapers/w/:id', 'gallery'],
  ['/namaz', 'worship'], ['/ramadan', 'worship'], ['/quiz', 'quiz'], ['/hifz', 'hifz'], ['/mosques', 'mosques'], ['/inheritance', 'inheritance'],
  ['/hadith', 'hadith'], ['/hadith/:c', 'hadith'], ['/hadith/:c/:b', 'hadith'], ['/dua', 'dua'], ['/dua/:cat', 'dua'], ['/learn', 'learn'], ['/rulings', 'rulings'], ['/rulings/:kind', 'rulings'], ['/rulings/:kind/:id', 'rulings'], ['/asma-ul-husna', 'names'], ['/quran', 'quran'], ['/quran/:s', 'quran'],
].map(([p, m]) => ({ re: new RegExp('^' + p.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '/?$'), mod: m === 'premium' && IN_PLAY ? 'membership' : m, path: p }));

let token = 0, cleanups = [], view, topbarEl, navEl, bellEl, msgEl, footEl;
// pages without the picture band at the end: /quran has its own; video, chat, tools and forms need the room
const NO_BAND = /^\/(quran|reels|messages|admin|dashboard|login|signup|forgot|reset|call-test|write)(\/|$)/;

function setMeta(title, desc, canonical) {
  const full = title ? `${title} · Alfrzo Ilm` : 'Alfrzo Ilm – ' + t('tagline');
  document.title = full;
  const set = (sel, attr, val) => { const el = document.querySelector(sel); if (el && val) el.setAttribute(attr, val); };
  if (desc) { set('meta[name=description]', 'content', desc); set('meta[property="og:description"]', 'content', desc); }
  set('meta[property="og:title"]', 'content', full);
  set('link[rel=canonical]', 'href', canonical || location.origin + location.pathname);
}

export function navigate(path, replace = false) {
  if (path === location.pathname + location.search && !replace) { render(); return; }
  if (freshLoad(path, replace)) return;   // a new version is online: this change of page loads it
  history[replace ? 'replaceState' : 'pushState'](null, '', path); render();
}
S.go = navigate;

// ---------------- instant revisits ----------------
// The database is far away (Australia), so every page waits for it. When a page that was already seen in this
// tab is opened again, a picture of it (a copy of what was on screen, not clickable) is shown at once while the
// real page loads fresh data behind it; the real page replaces it as soon as its loading placeholders are gone.
// Copies live in memory only, belong to one signed-in person and language, and are dropped when anyone signs
// in or out. Pages with forms, chat, video or admin tools are never copied.
const SNAP_SKIP = /^\/(login|signup|forgot|reset|ask|settings|messages|reels|admin|dashboard|consult\/|become-scholar)/;
const SNAP_MAX = 12, SNAP_AGE = 10 * 60 * 1000;
const snaps = new Map();
let shown = null, snapEl = null, snapObs = null, snapTimer = null;
const snapKey = path => `${S.user?.id || '-'}|${getLang()}|${path}`;
const loading = () => !!view.querySelector('.skeleton, .skel');
function keepSnap() {
  if (!shown || view.classList.contains('pending') || !view.firstChild || loading() || SNAP_SKIP.test(shown.path)) return;
  const c = view.cloneNode(true);
  c.removeAttribute('id'); c.removeAttribute('tabindex'); c.className = 'snap';
  c.querySelectorAll('[id]').forEach(e => e.removeAttribute('id'));
  c.querySelectorAll('video,audio,iframe,input[type=file]').forEach(e => e.remove());
  snaps.delete(shown.key); snaps.set(shown.key, { el: c, at: Date.now() });
  while (snaps.size > SNAP_MAX) snaps.delete(snaps.keys().next().value);
}
function dropSnap() {
  snapObs?.disconnect(); snapObs = null; clearTimeout(snapTimer);
  snapEl?.remove(); snapEl = null; view.classList.remove('pending'); view.removeAttribute('aria-hidden');
}
export function forgetSnaps() { snaps.clear(); }
S.forgetSnaps = forgetSnaps;
// the real page is ready when it has finished rendering and shows no loading placeholders
function revealWhenReady(my) {
  if (!snapEl) return;
  const done = () => { if (my === token) dropSnap(); };
  if (!loading()) return done();
  snapObs = new MutationObserver(() => { if (!loading()) done(); });
  snapObs.observe(view, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
}

async function render() {
  const my = ++token;
  keepSnap();
  cleanups.forEach(f => { try { f(); } catch {} }); cleanups = [];
  closeDrawer(); dropSnap();
  const url = new URL(location.href);
  const route = routes.find(r => r.re.test(url.pathname));
  const params = route ? url.pathname.match(route.re).groups || {} : {};
  clear(view); view.className = 'fade-in'; window.scrollTo(0, 0);
  homeLook(url.pathname === '/');
  document.body.dataset.page = route ? route.mod : 'notfound';
  footEl.replaceChildren(...(NO_BAND.test(url.pathname) ? [] : [band()]));
  paintNav(url.pathname);
  shown = null;
  if (!isConfigured()) return renderSetup();
  if (offline && !NO_DB.test(url.pathname)) return renderOffline();
  const key = snapKey(url.pathname + url.search), old = snaps.get(key);
  if (old && Date.now() - old.at < SNAP_AGE && !SNAP_SKIP.test(url.pathname)) {
    snapEl = old.el.cloneNode(true); snapEl.inert = true; snapEl.setAttribute('aria-hidden', 'true');
    view.before(snapEl); view.classList.add('pending'); view.setAttribute('aria-hidden', 'true');
    snapTimer = setTimeout(() => { if (my === token) dropSnap(); }, 8000);   // never hide the real page for long
  }
  const ctx = {
    params, query: url.searchParams, path: url.pathname, alive: () => my === token,
    cleanup: fn => cleanups.push(fn), setTitle: (a, b, c) => setMeta(a, b, c),
  };
  setMeta(null);
  try {
    const mod = await import(`./pages/${route ? route.mod : 'notfound'}.js`);
    if (my !== token) return;
    await mod.default(view, ctx);
    if (my === token) { shown = { key, path: url.pathname }; revealWhenReady(my); }
  } catch (e) {
    console.error(e);
    if (my === token) { dropSnap(); clear(view).append(h('div.empty', icon('alert'), h('p', t('err.generic')), h('button.btn.ghost.sm', { onclick: () => render() }, t('retry')))); }
  }
}

// The database could not be reached while starting (no internet, wrong SUPABASE_URL, paused Supabase project).
// Show a clear message with a retry button instead of an empty page.
function renderOffline() {
  setMeta(null);
  const btn = h('button.btn.ghost.sm', { type: 'button', onclick: async () => {
    btn.disabled = true;
    if (await connect()) { pollUnread(); }
    btn.disabled = false; render();
  } }, t('retry'));
  view.append(h('div.empty', { role: 'alert' }, icon('alert'), h('p', t('err.network')), btn));
}

function renderSetup() {
  setMeta('Setup');
  view.append(h('div.cfgwarn', h('div.logo-lg', logo(70)), h('h1', 'Alfrzo Ilm setup needed'),
    h('p', 'Supabase is not configured yet, so there is no data to show (the app never fakes data).'),
    h('p', 'Set ', h('code', 'SUPABASE_URL'), ' and ', h('code', 'SUPABASE_ANON_KEY'), ' as environment variables (server) or edit ', h('code', 'public/js/config.js'), '. See README.md.')));
}

// ---------------- bottom navigation ----------------
// Home, Quran, Reels, Learn, Profile. Search, Saved and Bookings are in the side menu (and Search on Home).
const NAV = [['/', 'nav-home.webp', 'nav.home'], ['/quran', 'nav-quran.webp', 'qr.menu'], ['/reels', 'nav-reels.webp', 'menu.reels'], ['/learn', 'nav-learn.webp', 'ln.title'], ['/profile', 'nav-profile.webp', 'nav.profile']];
function activeFor(p) {
  if (p === '/') return '/';
  if (/^\/quran(\/|$)/.test(p)) return '/quran';
  if (p === '/reels') return '/reels';
  if (/^\/(?:(learn|rulings|hadith|dua|asma-ul-husna|daily|prayer|calendar|tasbeeh|qibla|zakat|wallpapers|namaz|ramadan|quiz|hifz|mosques|inheritance|articles|categories|qa)(\/|$)|c\/|q\/)/.test(p)) return '/learn';
  if (/^\/(profile|settings|my-questions|saved|consultations|consult\/|following|notifications|dashboard|admin|become-scholar|premium|login|signup|forgot|reset)/.test(p)) return '/profile';
  return null;
}
function paintNav(path) {
  const a = activeFor(path);
  navEl.querySelectorAll('a').forEach(el => el.getAttribute('href') === a ? el.setAttribute('aria-current', 'page') : el.removeAttribute('aria-current'));
  paintPills(path);
}

// ---------------- side drawer ----------------
let drawerEl = null, drawerPrev = null;
function closeDrawer() { if (!drawerEl) return; drawerEl.remove(); drawerEl = null; document.removeEventListener('keydown', drawerKey); drawerPrev?.focus?.(); }
const drawerKey = e => { if (e.key === 'Escape') closeDrawer(); };
// "Night Mode" in the side menu: the menu stays open, so the change is seen at once
function nightRow() {
  const b = h('button.dl.night', { type: 'button', 'aria-pressed': String(isNight()), onclick: () => { const on = !isNight(); setNight(on); b.setAttribute('aria-pressed', String(on)); b.replaceChild(icon(on ? 'moon' : 'sun'), b.firstChild); } },
    icon(isNight() ? 'moon' : 'sun'), t('qn.f.night'), h('i.sw', { 'aria-hidden': 'true' }));
  return b;
}
function openDrawer() {
  if (drawerEl) return;
  drawerPrev = document.activeElement;
  const link = (href, ic, label) => h('a', { href }, icon(ic), label);
  const panel = h('nav.drawer', { 'aria-label': t('menu.open') },
    h('div.dhead', logo(40), h('b', 'Alfrzo Ilm'), h('div.spacer', { style: 'flex:1' }), h('button.iconbtn', { type: 'button', 'aria-label': t('cancel'), onclick: closeDrawer }, icon('x'))),
    link('/', 'home', t('nav.home')), link('/search', 'search', t('nav.search')), link('/ask', 'plus', t('home.ask')), link('/qa', 'qa', t('menu.browse')),
    S.user ? h('a', { href: '/messages' }, icon('chat'), t('menu.messages'), S.unreadMsgs > 0 ? h('span.tag.red', { style: 'margin-left:auto' }, String(S.unreadMsgs)) : null) : null,
    link('/learn', 'grid', t('ln.title')), link('/reels', 'video', t('menu.reels')), link('/daily', 'clock', t('dy.menu')), link('/quran', 'book', t('qr.menu')), link('/hadith', 'book', t('hd.menu')), link('/dua', 'lotus', t('du.title')), link('/rulings', 'scales', t('rl.title')),
    link('/scholars', 'scholars', t('menu.book')), S.user ? link('/consultations', 'calendar', t('menu.consults')) : null, link('/saved', 'bookmark', t('nav.saved')),
    S.user && callsOn() ? link('/calls', 'phone', t('calls.title')) : null,
    isScholarRole() ? link('/dashboard', 'dash', t('dash.title')) : null, isAdmin() ? link('/admin', 'shield', t('admin.title')) : null,
    h('hr'), IN_PLAY && !S.premium ? null : link('/premium', 'crown', t('menu.plans')), link('/privacy', 'info', t('menu.about')),
    link('/terms', 'book', t('lg.terms')), link('/refund', 'crown', t('lg.refund')), link('/contact', 'mail', t('lg.contact')),
    h('button.dl', { type: 'button', onclick: () => { closeDrawer(); langSheet(); } }, icon('globe'), t('lang.title'), h('span.muted.small', { style: 'margin-left:auto' }, t('lang.cur'))),
    nightRow(),
    S.user ? link('/settings', 'settings', t('set.title')) : null,
    h('hr'),
    S.user ? h('button.dl.danger', { type: 'button', onclick: async () => { closeDrawer(); await S.sb.auth.signOut(); toast(t('logout.done')); navigate('/', true); } }, icon('logout'), t('logout'))
      : link('/login', 'user', t('login')));
  drawerEl = h('div.drawer-ov', { onclick: e => { if (e.target === drawerEl) closeDrawer(); } }, panel);
  document.body.append(drawerEl); document.addEventListener('keydown', drawerKey);
  panel.querySelector('button')?.focus();
}

function buildShell(root) {
  clear(root); watchFit(root);
  bellEl = h('a.iconbtn', { href: '/notifications', 'aria-label': t('nav.notifications') }, icon('bell'));
  topbarEl = h('header.topbar', h('button.iconbtn.menu', { type: 'button', 'aria-label': t('menu.open'), onclick: openDrawer }, icon('menu')),
    h('a.brand', { href: '/' }, lookImg('img.brand-logo', 'logo.webp', { width: 62, height: 56 }), h('span', 'Alfrzo ', h('em', h('i', 'I'), h('i', 'l'), h('i', 'm')), h('small', bullets(t('home3.tagline'))))),
    pills('.in-top'),
    h('div.top-r', h('button.iconbtn.lang-btn', { type: 'button', 'aria-haspopup': 'dialog', 'aria-label': `${t('lang.pick')}: ${t('lang.cur')}`, onclick: langSheet }, icon('globe'), h('span', { 'aria-hidden': 'true' }, langCode())), h('a.iconbtn.qn-search', { href: '/search', 'aria-label': t('search') }, icon('search')), bellEl, IN_PLAY ? null : h('a.premium-btn', { href: '/premium', 'aria-label': t('home5.premium') }, lookImg('img', 'premium.webp', { width: 49, height: 44 }))));
  navEl = h('nav.bottomnav', { 'aria-label': t('nav.main') }, NAV.map(([href, pic, key]) =>
    h('a', { href, style: 'position:relative' }, lookImg('img', pic, { width: 30, height: 30, decoding: 'async' }), h('span', t(key)))));
  msgEl = navEl.querySelector('a[href="/messages"]');
  view = h('main#view', { tabindex: '-1' }); footEl = h('div.footwrap');
  root.append(h('a.skip', { href: '#view' }, t('skip')), h('div.app', topbarEl, view, footEl), navEl, h('div#toasts.toasts', { 'aria-live': 'polite' }));
  addEventListener('scroll', () => topbarEl.classList.toggle('scrolled', scrollY > 6), { passive: true });
}
S.refreshShell = () => {
  if (!bellEl) return;
  bellEl.querySelector('.badge-dot')?.remove();
  if (S.unread > 0) bellEl.append(h('span.badge-dot', S.unread > 9 ? '9+' : String(S.unread)));
  msgEl?.querySelector('.badge-dot')?.remove();
  if (S.unreadMsgs > 0) msgEl?.append(h('span.badge-dot', { style: 'top:4px;right:22%' }, S.unreadMsgs > 9 ? '9+' : String(S.unreadMsgs)));
};
async function pollUnread() {
  if (!S.user) { S.unread = 0; S.unreadMsgs = 0; S.refreshShell(); return; }
  let r, m;
  try {
    [r, m] = await Promise.all([
      S.sb.from('notifications').select('id', { count: 'exact' }).eq('read', false).limit(1),
      S.sb.from('conversation_list').select('unread').gt('unread', 0),
    ]);
  } catch { return; }   // offline: keep the last badge counts, try again on the next poll
  if (!r.error) S.unread = r.count || 0;
  if (!m.error) S.unreadMsgs = (m.data || []).reduce((n, x) => n + x.unread, 0);
  S.refreshShell();
}
S.pollUnread = pollUnread;
// "call now" requests (migration 019) reach scholars only: loaded for them alone
function scholarRequests() { if (isScholarRole()) import('./callnow.js').then(m => m.initCallRequests()).catch(() => {}); }

// the language is saved on the account too (profiles.language). If the database does not accept a language yet
// (the languages of migrations 033 and 034), it stays on this device only; the page language always changes at once.
async function setAppLang(code) {
  if (code === getLang()) { setLang(code); forgetSnaps(); view.querySelector('.h9-lang')?.remove(); return; }   // (English chosen on the first visit)
  await loadLang(code);
  // the same place on the page, and what was typed there, after it is drawn in the new language
  const y = scrollY, boxes = () => [...view.querySelectorAll('textarea,input')].filter(e => /^(textarea|text|search|number|email|tel|url)$/.test(e.type));
  const typed = boxes().map((e, i) => (e.value && e.value !== e.defaultValue ? [i, e.id, e.value] : null)).filter(Boolean);
  setLang(code); followLang(code);
  if (S.user && S.profile) {
    S.sb.from('profiles').update({ language: code }).eq('id', S.user.id).then(r => { if (!r.error && S.profile) S.profile.language = code; }, () => {});
  }
  closeDrawer(); buildShell(document.getElementById('root')); S.refreshShell(); render();
  const my = token, end = Date.now() + 8000;
  const back = () => {
    if (my !== token || scrollY > 4) return;                                 // another page meanwhile, or the reader moved on
    if ((!view.firstChild || loading() || document.documentElement.scrollHeight < y + innerHeight) && Date.now() < end) return setTimeout(back, 60);
    const now = boxes();
    for (const [i, id, v] of typed) { const e = (id && document.getElementById(id)) || now[i]; if (e && !e.value) { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); } }
    scrollTo(0, y);
  };
  if (y > 4 || typed.length) setTimeout(back, 60);
}
S.setAppLang = setAppLang;

document.addEventListener('click', e => {
  const a = e.target.closest?.('a[href]');
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || a.target || a.hasAttribute('download')) return;
  const href = a.getAttribute('href');
  if (href.startsWith('/') && !href.startsWith('//')) { e.preventDefault(); navigate(href); }
});
addEventListener('popstate', render);
watchVersion();
// bookmarks changed by another device of this account (js/bookmarksync.js): the open list shows them
addEventListener('alfrzo:marks', () => { if (/^\/(quran|hadith|dua|saved)$/.test(location.pathname)) render(); });
// the Quran reading progress changed on another device (js/quransync.js): /quran shows the new verse and khatam
addEventListener('alfrzo:quran', () => { if (location.pathname === '/quran') render(); });

// Load the signed-in profile and the categories. Returns false (and remembers it) when the database is unreachable.
let offline = false;
// pages that need no database (their texts are static files; the service worker keeps a copy for reading offline);
// the daily tools are worked out on the phone (only a signed-in member's alerts and tasbeeh sync use the database)
const NO_DB = /^\/(quran|hadith|dua|asma-ul-husna|rulings|daily|prayer|calendar|tasbeeh|qibla|zakat|namaz|ramadan|quiz|hifz|mosques|inheritance|wallpapers)(\/|$)/;
async function connect() {
  try { await Promise.all([loadProfile(), loadCategories()]); offline = false; }
  catch (e) { console.error('Could not reach the database:', e?.message || e); offline = true; }
  return !offline;
}

// Start downloading the page's code while the session and profile load (the page only runs after that).
function prefetchPage() {
  const route = routes.find(r => r.re.test(location.pathname));
  import(`./pages/${route ? route.mod : 'notfound'}.js`).catch(() => {});
}

async function boot() {
  initLang();
  const words = loadLang(getLang());      // the texts of the chosen language; nothing to wait for in Hindi and English
  applyTextSize(); applyNight();
  prefetchPage();
  watchInstall();
  const root = document.getElementById('root');
  // on a very slow connection the page opens with English words and is drawn again when the texts are there
  if (!await Promise.race([words, new Promise(r => setTimeout(r, 4000))])) { const l = getLang(); words.then(ok => { if (ok && getLang() === l) { buildShell(root); S.refreshShell(); render(); } }); }
  buildShell(root);
  if (isConfigured()) {
    initClient();
    const r = await S.sb.auth.consumeUrlSession().catch(() => null);
    if (r?.error) toast(r.error.message, true);
    await S.sb.auth.restore().catch(() => {});
    S.sb.auth.beforeSignOut(pushBeforeSignOut);   // this device stops this member's phone alerts first (js/push.js)
    // pages that need no database (Quran, hadith, dua, daily tools...) do not wait for the profile and categories:
    // they draw at once, and the profile (language, name, unread) is applied when it arrives
    const quick = NO_DB.test(location.pathname);
    const dbReady = connect();
    const applyProfile = async () => {
      let savedLang = null; try { savedLang = localStorage.getItem('askdeen.lang'); } catch { /* storage blocked */ }
      if (S.profile?.language && !savedLang && S.profile.language !== getLang()) { await loadLang(S.profile.language); setLang(S.profile.language); buildShell(root); if (quick) render(); }
      else if (quick) S.refreshShell?.();
    };
    if (quick) dbReady.then(applyProfile);
    else { await dbReady; await applyProfile(); }
    S.sb.auth.onChange(async ev => {
      if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') forgetSnaps();
      try { await loadProfile(); } catch { /* offline: keep the current state */ }
      pollUnread();
      if (ev === 'SIGNED_IN') { initCalls(); scholarRequests(); pushSignedIn(); syncMarks(); syncProgress(); syncWorship(); }
      if (ev === 'SIGNED_OUT') { S.unread = 0; S.unreadMsgs = 0; S.refreshShell(); if (/^\/(profile|my-|saved|following|settings|notifications|dashboard|admin|ask|messages|consult|calls)/.test(location.pathname)) navigate('/login', true); }
    });
    if (r?.type === 'recovery') history.replaceState(null, '', '/reset');
    setInterval(pollUnread, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) pollUnread(); else { marksPending(); progressPending(); worshipPending(); } });
    addEventListener('pagehide', () => { marksPending(); progressPending(); worshipPending(); });
    pollUnread();
    // in-app calls: only when the server reports LiveKit on (call.js); bookmarks: the same on every device (js/bookmarksync.js)
    if (S.user) { initCalls(); scholarRequests(); pushSync(); syncMarks(); syncProgress(); syncWorship(); }
  }
  // legacy "#/q/<id>" links created by database notifications
  if (location.hash.startsWith('#/')) history.replaceState(null, '', location.hash.slice(1));
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('/sw.js').catch(() => {});
  render();
}
boot();
