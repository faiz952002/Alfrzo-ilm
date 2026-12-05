import { S, requireAuth, catById, catName } from '../store.js';
import { t, getLang } from '../i18n.js';
import { h, icon, timeAgo } from '../ui.js';
import { pageTitle, empty, errorBox, skeletons } from '../components.js';
import { articlesReady, canWrite } from '../articles.js';

// /my-articles - the articles I wrote, with their status and the admin's note.
const TAG = { draft: '', pending: '.warn', published: '.blue', rejected: '.red', hidden: '.red' };
export default async function myarticles(view, ctx) {
  ctx.setTitle(t('art.mine'));
  if (!requireAuth(ctx)) return;
  const list = h('div');
  view.append(pageTitle(t('art.mine'), true, canWrite() ? h('a.btn.sm', { href: '/write' }, icon('plus'), t('art.write')) : null), list);
  if (!(await articlesReady())) { if (ctx.alive()) list.append(empty('book', t('art.off'))); return; }
  list.append(...skeletons(2));
  const r = await S.sb.from('articles').select('id,category_id,title,status,review_note,updated_at').eq('author_id', S.user.id).order('updated_at', { ascending: false });
  if (!ctx.alive()) return;
  list.replaceChildren();
  if (r.error) { list.append(errorBox(() => S.go('/my-articles'))); return; }
  if (!r.data.length) { list.append(empty('book', canWrite() ? t('art.mine.empty') : t('art.only'), canWrite() ? h('a.btn.sm', { href: '/write' }, t('art.write')) : null)); return; }
  r.data.forEach(a => list.append(h('div.card.art-mine',
    h('div.row', { style: 'flex-wrap:wrap;gap:6px' }, h(`span.tag${TAG[a.status] || ''}`, t('art.st.' + a.status)),
      h('span.small.muted', [catName(catById(a.category_id)), timeAgo(a.updated_at, getLang())].filter(Boolean).join(' · '))),
    h('h3', { dir: 'auto' }, h('a', { href: `/articles/${a.id}` }, a.title)),
    a.review_note && a.status !== 'published' ? h('p.small', t('art.note', { note: a.review_note })) : null,
    a.status === 'hidden' ? null : h('a.btn.ghost.sm', { href: `/write/${a.id}` }, icon('edit'), t('art.edit')))));
}
