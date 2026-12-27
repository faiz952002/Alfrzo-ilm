// Shared app state + helpers used by every page. (Kept separate from app.js to avoid import cycles.)
import { createClient } from './sb.js';
import { t, getLang, has } from './i18n.js';

export const S = { sb: null, cfg: window.ASKDEEN || {}, user: null, profile: null, scholar: null, cats: [], premium: false, unread: 0, go: () => {}, refreshShell: () => {} };

export const isConfigured = () => !!(S.cfg.SUPABASE_URL && S.cfg.SUPABASE_ANON_KEY);
export function initClient() { S.sb = createClient(S.cfg.SUPABASE_URL, S.cfg.SUPABASE_ANON_KEY); return S.sb; }
export const isAdmin = () => S.profile?.role === 'admin';
export const isScholarRole = () => ['scholar', 'admin'].includes(S.profile?.role) && !!S.scholar;
export const isVerifiedScholar = () => isScholarRole() && S.scholar?.verified && !S.profile?.suspended;

export async function loadProfile() {
  S.user = S.sb.auth.user; S.profile = null; S.scholar = null; S.premium = false;
  if (!S.user) return;
  const p = await S.sb.from('profiles').select('*').eq('id', S.user.id).maybeSingle();
  S.profile = p.data;
  if (!S.profile) return;
  const [sc, sub] = await Promise.all([
    S.sb.from('scholars').select('*').eq('id', S.user.id).maybeSingle(),
    S.sb.from('subscriptions').select('status,current_period_end').eq('user_id', S.user.id).eq('status', 'active').limit(1),
  ]);
  S.scholar = sc.data || null;
  const s = sub.data?.[0]; S.premium = !!s && (!s.current_period_end || new Date(s.current_period_end) > new Date());
}
export async function loadCategories() {
  const { data } = await S.sb.from('categories').select('*').eq('active', true).order('sort_order');
  S.cats = data || [];
}
export const catById = id => S.cats.find(c => c.id === id);
// the database holds the Hindi and English names; the Urdu and Arabic ones of the site's own categories are app texts
// ("ct." + slug, "cd." + slug), a category added later shows its English name there
const inLang = (c, key, hi, en) => { const l = getLang(); return l === 'hi' ? hi : l !== 'en' && has(key + c.slug) ? t(key + c.slug) : en; };
export const catName = c => c ? inLang(c, 'ct.', c.name_hi, c.name_en) : '';
// Category groups (migration 016). Before 016 there are no groups: every category is a plain topic.
export const catGroups = () => S.cats.filter(c => c.is_group);
export const subsOf = g => S.cats.filter(c => c.parent_id === g.id);
export const topics = () => S.cats.filter(c => !c.is_group);   // the categories a question or reel can be filed under
export const groupOf = c => (c && c.parent_id ? S.cats.find(g => g.id === c.parent_id) : null);
export const catHref = c => c.is_group ? `/c/${c.slug}` : groupOf(c) ? `/c/${groupOf(c).slug}/${c.slug}` : `/qa?cat=${c.slug}`;
// IMG_V changes whenever the picture files change under the same names, so phones do not keep yesterday's copies
// (the server lets browsers keep images for a day).
export const IMG_V = 'hd1';
// Phase 11: the same pictures as lossless WebP (about a quarter smaller); the database keeps the .png name
export const catImg = c => (c?.image ? `/img/cats/${c.image.replace(/\.png$/, '.webp')}?v=${IMG_V}` : null);
export const catDesc = c => c ? inLang(c, 'cd.', c.description_hi, c.description_en) || '' : '';

// Turn database / network errors into friendly, translated messages.
const ERR_CODES = [
  [/CANNOT_BOOK_SELF/, 'err.bookself'], [/SLOT_TAKEN/, 'err.slottaken'], [/SERVICE_UNAVAILABLE|SCHOLAR_UNAVAILABLE/, 'err.unavailable'],
  [/NOT_CANCELLABLE/, 'err.notcancellable'], [/NOT_COMPLETABLE/, 'err.notcompletable'], [/SESSION_FULL/, 'err.full'],
  [/MEMBER_REMOVED/, 'err.removed'], [/CAPACITY_TOO_LARGE/, 'err.capacity'], [/BAD_TIME/, 'err.badtime'],
  [/NOTE_TOO_LONG/, 'err.toolong'], [/USER_NOT_FOUND/, 'err.nouser'], [/CONSULTATION_NOT_FOUND|NOT_FOUND/, 'err.notfound'],
  [/CANNOT_CHANGE_SELF|CANNOT_CHANGE_ADMIN/, 'err.forbidden'], [/NOT_AUTHENTICATED/, 'err.signin'], [/CALL_NOT_ALLOWED/, 'err.call'],
];
export function errMsg(e) {
  const m = `${e?.message || ''} ${e?.code || ''}`;
  if (/CONTACT_INFO/.test(m)) return t('err.contact');
  if (/BAD_NAME/.test(m)) return t('err.name');
  if (/RATE_LIMIT/.test(m)) return t('err.rate');
  if (/SUSPENDED/.test(m)) return t('err.suspended');
  if (/23505|duplicate key/.test(m)) return t('err.dup');
  if (/QUESTION_NOT_OPEN/.test(m)) return t('err.notopen');
  if (/TOO_LATE_TO_CANCEL/.test(m)) return t('err.toolate');
  if (/SLOT_OVERLAP/.test(m)) return t('err.overlap');
  if (/QUESTION_HAS_ANSWERS/.test(m)) return t('err.hasanswers');
  if (/row-level security|42501|FORBIDDEN|permission denied/.test(m)) return t('err.forbidden');
  if (/Invalid login/i.test(m)) return t('err.login');
  if (/already registered|already been registered/i.test(m)) return t('err.exists');
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return t('err.network');
  if (/email.*not.*confirmed/i.test(m)) return t('err.unconfirmed');
  if (/weak|at least \d+ char/i.test(m)) return t('err.weak');
  // database refusals a person can meet in the app: a readable sentence instead of the code
  for (const [re, key] of ERR_CODES) if (re.test(m)) return t(key);
  // any other bare database code (e.g. "NOT_PENDING") is never shown as it is
  if (/^\s*[A-Z][A-Z0-9_]{3,}(:|\s|$)/.test(e?.message || '')) return t('err.generic');
  return e?.message || t('err.generic');
}
export function requireAuth(ctx) {
  if (S.user && S.profile) return true;
  S.go('/login?next=' + encodeURIComponent(location.pathname + location.search), true); return false;
}
