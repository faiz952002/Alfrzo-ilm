import { S, catById, catName, catHref, groupOf, isAdmin, isVerifiedScholar, errMsg } from './store.js';
import { t, getLang } from './i18n.js';
import './i18n.articles.js';
import { h, icon, timeAgo, toast } from './ui.js';
import { needLogin } from './components.js';
import { lookOf, lookClass, titleParts, descParts, keyWords, glassHead } from './artlook.js';

// Articles (migration 017). Public reading only through article_feed (published, author not suspended).
// Before 017 is applied the feed does not exist: every list then simply stays hidden.
let ready = null;
export function articlesReady() {
  ready ??= S.sb.from('article_feed').select('id').limit(1).then(r => !r.error, () => false);
  return ready;
}
export const canWrite = () => !!S.user && (isAdmin() || isVerifiedScholar());
export const FIELDS = 'id,category_id,author_id,author_name,by_admin,title,summary,lang,published_at,saves_count';

export async function fetchArticles({ cats = null, limit = 10, offset = 0 } = {}) {
  if (!(await articlesReady())) return { items: [], off: true };
  let qb = S.sb.from('article_feed').select(FIELDS).order('published_at', { ascending: false }).range(offset, offset + limit - 1);
  if (cats) qb = cats.length ? qb.in('category_id', cats) : qb.eq('category_id', -1);
  const r = await qb;
  if (r.error) throw r.error;
  return { items: r.data || [] };
}

export const author = a => a.by_admin ? t('art.byadmin') : a.author_name;
export const readMin = body => Math.max(1, Math.round((body || '').trim().split(/\s+/).length / 200));

export function articleCard(a) {
  const c = catById(a.category_id), look = lookOf(null, a.id, groupOf(c)?.slug);
  return h('a.card.art-card' + lookClass(look), { href: `/articles/${a.id}` },
    h('span.art-ic', icon('book')),
    h('div.grow',
      h('h3', { dir: 'auto' }, titleParts(a.title, keyWords(a.title, 2), look)),
      a.summary ? h('p.small', { dir: 'auto' }, descParts(a.summary, keyWords(a.summary, 3), look)) : null,
      h('div.small.art-by', [author(a), c ? catName(c) : null, timeAgo(a.published_at, getLang())].filter(Boolean).join(' · '))));
}

export async function toggleArticleSave(id, on) {
  if (!S.user) return needLogin() && false;
  const r = on ? await S.sb.from('article_saves').insert({ article_id: id })
    : await S.sb.from('article_saves').delete().eq('article_id', id).eq('user_id', S.user.id);
  if (r.error && !/23505/.test(r.error.code)) { toast(errMsg(r.error), true); return false; }
  return true;
}

// a section with the newest articles of some categories; empty / before 017: nothing at all
export function articlesSection(ctx, cats, { limit = 5, writeCat = null, emptyArt = false, title = 'art.latest' } = {}) {
  const box = h('div.art-sec');
  (async () => {
    let r; try { r = await fetchArticles({ cats, limit }); } catch { return; }
    if (!ctx.alive() || r.off) return;
    const write = canWrite() ? h('a.btn.ghost.sm', { href: '/write' + (writeCat ? `?cat=${encodeURIComponent(writeCat.slug)}` : '') }, icon('edit'), t('art.write')) : null;
    if (!r.items.length && !write && !emptyArt) return;
    box.append(glassHead(t(title), write),
      r.items.length ? h('div.art-list', r.items.map(articleCard))
        : emptyArt ? h('div.art-empty', h('img', { src: '/img/learn/article-mosque.webp', alt: '', width: 96, height: 74, loading: 'lazy' }), h('p.small.muted', t('art.none')), h('span.art-go', icon('chev')))
        : h('p.small.muted', t('art.none')));
  })();
  return box;
}

export const catLink = id => { const c = catById(id); return c ? h('a.crumb', { href: catHref(c) }, catName(c)) : null; };
