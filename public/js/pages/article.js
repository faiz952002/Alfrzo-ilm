import { S, catById, catName, catHref, groupOf, isAdmin } from '../store.js';
import { t, locale } from '../i18n.js';
import { h, icon, toast, clear } from '../ui.js';
import { isSlug } from '../library.js';
import { pageTitle, empty, errorBox, skeletons } from '../components.js';
import { articlesReady, author, readMin, toggleArticleSave, articleCard, fetchArticles } from '../articles.js';
import { lookOf, lookClass, titleParts, descParts, keyWords, glassHead } from '../artlook.js';

// /articles/:id - one article. The public sees published articles (article_feed); the author and admins also see
// a draft / pending / rejected / hidden one, with a note that it is not public. Plain text only: paragraphs are
// separated by an empty line; nothing is read as HTML.
const paras = body => body.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean).map(p => h('p', { dir: 'auto' }, p));

async function share(title) {
  const url = location.href;
  try { if (navigator.share) { await navigator.share({ title, url }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); toast(t('share.copied')); } catch { prompt(t('share.copy'), url); }
}

export default async function article(view, ctx) {
  ctx.setTitle(t('art.title'));
  const id = ctx.params.id, box = h('div');
  view.append(pageTitle(t('art.title')), box); box.append(...skeletons(2));
  const notFound = () => { box.replaceChildren(empty('book', t('art.notfound'), h('a.btn.sm', { href: '/categories' }, t('cats.all')))); };
  if (!/^[0-9a-f-]{36}$/i.test(id || '')) {   // a name instead of an id: an article of the library (js/library.js)
    if (!isSlug(id)) return notFound();
    const m = await import('./libarticle.js'); if (!ctx.alive()) return;
    clear(view); return m.default(view, ctx);
  }
  if (!(await articlesReady())) { if (ctx.alive()) notFound(); return; }
  let a = null, own = null;
  const r = await S.sb.from('article_feed').select('*').eq('id', id).maybeSingle();
  if (!ctx.alive()) return;
  if (r.error) { box.replaceChildren(errorBox(() => S.go(location.pathname))); return; }
  a = r.data;
  if (S.user) {   // the author or an admin: the row itself (status, note)
    const o = await S.sb.from('articles').select('*').eq('id', id).maybeSingle();
    if (!ctx.alive()) return;
    own = o.data || null;
  }
  if (!a && !own) return notFound();
  let art = a;
  if (!art) {   // not public: the author's name from profiles (an admin may be looking at someone else's draft)
    const p = await S.sb.from('profiles').select('display_name').eq('id', own.author_id).maybeSingle();
    if (!ctx.alive()) return;
    art = { ...own, author_name: p.data?.display_name || '', by_admin: false };
  }
  const c = catById(art.category_id), g = groupOf(c);
  ctx.setTitle(art.title, art.summary || art.title);

  const saveBtn = h('button.btn.ghost.sm.art-save', { type: 'button' });
  const paintSave = on => { saveBtn.replaceChildren(icon('bookmark'), on ? t('art.unsave') : t('art.save')); saveBtn.setAttribute('aria-pressed', String(on)); };
  let saved = false;
  if (a && S.user) { const s = await S.sb.from('article_saves').select('article_id').eq('article_id', id).maybeSingle(); if (!ctx.alive()) return; saved = !!s.data; }
  paintSave(saved);
  saveBtn.onclick = async () => { saveBtn.disabled = true; if (await toggleArticleSave(id, !saved)) { saved = !saved; paintSave(saved); toast(t(saved ? 'art.saved' : 'art.removed')); } saveBtn.disabled = false; };

  const look = lookOf(null, id, g?.slug), canEdit = own && (own.author_id === S.user?.id || isAdmin());
  box.replaceChildren(
    h('article.art-view',
      h('div.art-crumbs', g ? h('a.crumb', { href: catHref(g) }, catName(g)) : null, g ? ' › ' : null, c ? h('a.crumb', { href: catHref(c) }, catName(c)) : null),
      own && own.status !== 'published' ? h('div.notice.warn', icon('clock'), h('div', t('art.preview', { st: t('art.st.' + own.status) }),
        own.review_note ? h('div.small', t('art.note', { note: own.review_note })) : null)) : null,
      h('header.art-top' + lookClass(look),
        h('h1', { dir: 'auto', lang: art.lang }, titleParts(art.title, keyWords(art.title, 2), look)),
        art.summary ? h('p.art-summary', { dir: 'auto', lang: art.lang }, descParts(art.summary, keyWords(art.summary, 3), look)) : null,
        h('div.small.art-meta', [t('art.by', { name: author(art) }), art.published_at ? new Date(art.published_at).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }) : null,
          t('art.min', { n: readMin(art.body) })].filter(Boolean).join(' · '))),
      h('div.art-body', { lang: art.lang }, paras(art.body)),
      h('div.row.art-acts', a ? saveBtn : null, a ? h('button.btn.ghost.sm', { type: 'button', onclick: () => share(art.title) }, icon('share'), t('art.share')) : null,
        canEdit ? h('a.btn.ghost.sm', { href: `/write/${id}` }, icon('edit'), t('art.edit')) : null)));

  // more from the same topic
  if (a && c) {
    try {
      const more = (await fetchArticles({ cats: [c.id], limit: 4 })).items.filter(x => x.id !== id).slice(0, 3);
      if (ctx.alive() && more.length) box.append(glassHead(t('art.articles') + ' · ' + catName(c)), h('div.art-list', more.map(articleCard)));
    } catch { /* the article itself is shown; the list is optional */ }
  }
}
