import { S, requireAuth } from '../store.js';
import { t, getLang } from '../i18n.js';
import { h, icon, clear, timeAgo, toast } from '../ui.js';
import { pageTitle, skeletons, empty, toggleSave } from '../components.js';
import { scholarMap } from '../data.js';
import { articlesReady, articleCard, FIELDS } from '../articles.js';
import { glassHead } from '../artlook.js';
import '../i18n.daily.js';
import { savedLibrary } from '../catlibrary.js';
import { marks as quranMarks } from './quran.js';
import { marks as hadithMarks } from './hadith.js';
import { marks as duaMarks } from './dua.js';

// Quran verses, hadith and duas bookmarked on this device (kept in this browser, and with the account once migration
// 026 is run: js/bookmarksync.js): a count for each, linking to its list (on /quran, /hadith and /dua)
function deviceMarks() {
  const rows = [['/quran', 'quran', 'saved.dev.quran', quranMarks().length], ['/hadith', 'book', 'saved.dev.hadith', hadithMarks().length],
    ['/dua', 'lotus', 'saved.dev.dua', duaMarks().length]].filter(r => r[3] > 0);
  if (!rows.length) return null;
  return h('section.sv-device', h('div.section-h', h('h2', t('saved.device'))),
    h('div.card.list', ...rows.map(([href, ic, key, n]) => h('a.li', { href, 'data-k': href.slice(1) }, icon(ic, 'l'), h('span.grow', t(key)), h('b.sv-n', String(n)), icon('chev')))),
    h('p.small.muted', t('saved.dev.d')));
}

export default async function saved(view, ctx) {
  ctx.setTitle(t('saved.title'));
  if (!requireAuth(ctx)) return;
  const arts = h('div'), list = h('div'); view.append(pageTitle(t('saved.title')), ...[deviceMarks()].filter(Boolean), savedLibrary(ctx), arts, list); list.append(...skeletons(2));
  (async () => {   // saved articles (017); nothing before 017 or when none are saved
    if (!(await articlesReady())) return;
    const sv = await S.sb.from('article_saves').select('article_id,created_at').order('created_at', { ascending: false }).limit(50);
    if (!ctx.alive() || !sv.data?.length) return;
    const a = await S.sb.from('article_feed').select(FIELDS).in('id', sv.data.map(x => x.article_id));
    if (!ctx.alive() || !a.data?.length) return;
    const by = new Map(a.data.map(x => [x.id, x]));
    arts.append(glassHead(t('art.savedlist')), h('div.art-list', sv.data.map(x => by.get(x.article_id)).filter(Boolean).map(articleCard)), h('div.section-h', h('h2', t('saved.title'))));
  })();
  const sv = await S.sb.from('saved_answers').select('answer_id,created_at').order('created_at', { ascending: false });
  if (!ctx.alive()) return;
  clear(list);
  if (!sv.data?.length) { list.append(empty('bookmark', t('saved.empty'), h('a.btn.sm', { href: '/qa' }, t('nav.qa')))); return; }
  const a = await S.sb.from('answers').select('id,question_id,scholar_id,body,created_at').in('id', sv.data.map(x => x.answer_id));
  const qs = await S.sb.from('question_feed').select('id,title').in('id', [...new Set((a.data || []).map(x => x.question_id))]);
  const sm = await scholarMap((a.data || []).map(x => x.scholar_id));
  const titles = new Map((qs.data || []).map(q => [q.id, q.title])), byId = new Map((a.data || []).map(x => [x.id, x]));
  if (!ctx.alive()) return;
  sv.data.forEach(row => {
    const ans = byId.get(row.answer_id); if (!ans) return;
    const card = h('div.card', h('a.q', { href: `/q/${ans.question_id}` }, h('h3', { dir: 'auto' }, titles.get(ans.question_id) || '…'), h('div.excerpt', { dir: 'auto' }, ans.body)),
      h('div.row', { style: 'margin-top:8px' }, h('span.small.muted.grow', (sm.get(ans.scholar_id)?.display_name || t('scholar')) + ' · ' + timeAgo(ans.created_at, getLang())),
        h('button.act.on', { type: 'button', onclick: async () => { if (await toggleSave(ans.id, false)) { card.remove(); toast(t('saved.removed')); if (!list.children.length) list.append(empty('bookmark', t('saved.empty'))); } } }, icon('bookmark'), t('saved.remove'))));
    list.append(card);
  });
}
