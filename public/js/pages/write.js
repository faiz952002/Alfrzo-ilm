import { S, requireAuth, isAdmin, catById, errMsg } from '../store.js';
import { t, getLang } from '../i18n.js';
import { h, icon, toast, busy, confirmBox } from '../ui.js';
import { pageTitle, empty, catSelect, skeletons } from '../components.js';
import { articlesReady, canWrite } from '../articles.js';
import { containsContactInfo } from '../rules.js';

// /write (new article, ?cat=<slug> pre-selects the topic) and /write/:id (edit). Verified scholars and admins only.
// A scholar saves a draft or sends it for review; an admin can also publish. The database enforces every rule
// (017: who may write, never under a group, no contact info, review); the form only helps.
export default async function write(view, ctx) {
  ctx.setTitle(t('art.write'));
  if (!requireAuth(ctx)) return;
  const id = ctx.params.id || null;
  view.append(pageTitle(id ? t('art.edit') : t('art.write'), true, h('a.iconbtn', { href: '/my-articles', 'aria-label': t('art.mine'), title: t('art.mine') }, icon('book'))));
  if (!(await articlesReady())) { if (ctx.alive()) view.append(empty('book', t('art.off'))); return; }
  if (!canWrite()) { view.append(empty('lock', t('art.only'))); return; }
  const box = h('div'); view.append(box); box.append(...skeletons(2));
  let row = null;
  if (id) {
    const r = await S.sb.from('articles').select('*').eq('id', id).maybeSingle();
    if (!ctx.alive()) return;
    if (!r.data) { box.replaceChildren(empty('book', t('art.notfound'))); return; }
    row = r.data;
  }
  const pre = row ? catById(row.category_id) : S.cats.find(c => c.slug === ctx.query.get('cat') && !c.is_group);
  const cat = catSelect({ id: 'ac', required: true }, pre?.id);
  const lang = h('select', { id: 'al' }, ['hi', 'en'].map(l => h('option', { value: l, selected: (row?.lang || getLang()) === l }, t('art.lang.' + l))));
  const title = h('input', { id: 'at', required: true, minlength: 5, maxlength: 150, value: row?.title || '', dir: 'auto' });
  const summary = h('textarea', { id: 'as', maxlength: 300, rows: 2, dir: 'auto' }, row?.summary || '');
  const body = h('textarea', { id: 'ab', required: true, minlength: 50, maxlength: 20000, rows: 14, dir: 'auto' }, row?.body || '');
  const count = h('span.small.muted'); const upd = () => { count.textContent = t('art.len', { n: body.value.trim().length }); };
  body.addEventListener('input', upd); upd();
  const field = (lbl, forId, el, hint) => h('div', h('label.f', { for: forId }, lbl), el, hint || null);

  async function save(status, btn) {
    if (!form.reportValidity()) return;
    if (containsContactInfo(`${title.value} ${summary.value} ${body.value}`)) { toast(t('err.contact'), true); return; }
    const data = { category_id: Number(cat.value), lang: lang.value, title: title.value.trim(), summary: summary.value.trim(), body: body.value.trim(), status };
    busy(btn, true);
    const r = row ? await S.sb.from('articles').update(data).eq('id', row.id).select('id,status').single()
      : await S.sb.from('articles').insert(data).select('id,status').single();
    busy(btn, false);
    if (r.error) { toast(errMsg(r.error), true); return; }
    toast(t('art.done.' + (r.data.status === 'published' ? 'published' : r.data.status === 'pending' ? 'pending' : 'draft')));
    S.go(`/articles/${r.data.id}`);
  }
  const btns = h('div.row', { style: 'flex-wrap:wrap;gap:8px;margin-top:6px' });
  const mk = (label, status, cls = '') => { const b = h('button.btn' + cls, { type: 'button' }, label); b.onclick = () => save(status, b); return b; };
  if (isAdmin()) btns.append(mk(t('art.publish'), 'published'));
  if (!isAdmin() || !row || row.author_id === S.user.id) btns.append(mk(t('art.submit'), 'pending', isAdmin() ? '.ghost' : ''), mk(t('art.draft'), 'draft', '.ghost'));
  if (row) {
    const del = h('button.btn.ghost.danger', { type: 'button' }, icon('trash'), t('art.delete'));
    del.onclick = async () => {
      if (!(await confirmBox(t('art.delete'), t('art.delete.q'), t('art.delete'), t('art.cancel'), true))) return;
      busy(del, true); const r = await S.sb.from('articles').delete().eq('id', row.id).select('id'); busy(del, false);
      if (r.error || !r.data?.length) { toast(errMsg(r.error || { message: 'FORBIDDEN' }), true); return; }
      toast(t('art.deleted')); S.go('/my-articles');
    };
    btns.append(del);
  }
  const form = h('form.card.art-form', { onsubmit: e => e.preventDefault() },
    row && row.status !== 'draft' ? h('div.notice' + (row.status === 'rejected' || row.status === 'hidden' ? '.bad' : '.warn'), icon('info'),
      h('div', h('b', t('art.st.' + row.status)), row.review_note ? h('div.small', t('art.note', { note: row.review_note })) : null,
        row.status === 'published' && !isAdmin() ? h('div.small', t('art.reedit')) : null)) : null,
    field(t('art.f.cat'), 'ac', cat), field(t('art.f.lang'), 'al', lang), field(t('art.f.title'), 'at', title),
    field(t('art.f.summary'), 'as', summary), field(t('art.f.body'), 'ab', body, h('div.small.muted', t('art.f.bodyhint'), ' ', count)), btns);
  box.replaceChildren(form);
}
