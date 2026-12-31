// Admin panel → Wallpapers (migration 031). Upload a photo, record where it comes from and its licence, publish it,
// feature it, delete it, and set the order of the categories. The database refuses to publish a photo whose rights
// are not recorded (source link, photographer, an allowed licence, "rights checked"), whatever this page does.
import { S, errMsg } from './store.js';
import { h, icon, toast, clear, busy, confirmBox } from './ui.js';
import { errorBox } from './components.js';

export const LICENCES = ['CC0 1.0', 'Public domain', 'CC BY 2.0', 'CC BY 2.5', 'CC BY 3.0', 'CC BY 4.0', 'CC BY-SA 2.0', 'CC BY-SA 2.5', 'CC BY-SA 3.0', 'CC BY-SA 4.0', 'Own photo', 'Written permission'];
const LIC_URL = {
  'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/', 'Public domain': 'https://en.wikipedia.org/wiki/Public_domain',
  'CC BY 2.0': 'https://creativecommons.org/licenses/by/2.0/', 'CC BY 2.5': 'https://creativecommons.org/licenses/by/2.5/', 'CC BY 3.0': 'https://creativecommons.org/licenses/by/3.0/', 'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
  'CC BY-SA 2.0': 'https://creativecommons.org/licenses/by-sa/2.0/', 'CC BY-SA 2.5': 'https://creativecommons.org/licenses/by-sa/2.5/', 'CC BY-SA 3.0': 'https://creativecommons.org/licenses/by-sa/3.0/', 'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
};
const needsPermission = l => l === 'Own photo' || l === 'Written permission';

/** What is still missing before a photo may be published (the same rules as the database). */
export function rightsMissing(w) {
  const miss = [];
  if (!/^https:\/\/\S+$/.test(w.source_url || '')) miss.push('source link (https://…)');
  if (!(w.photographer || '').trim()) miss.push('photographer');
  if (!LICENCES.includes(w.license)) miss.push('licence');
  if (needsPermission(w.license) && !(w.permission_note || '').trim()) miss.push('permission note');
  if (/^CC BY/.test(w.license || '') && !(w.attribution || '').trim()) miss.push('attribution text');
  if (!w.rights_verified) miss.push('"I checked the licence"');
  return miss;
}

// picture → webp of at most `maxW`×`maxH`; with `crop`, cut to 9:16 around the middle first
async function resized(file, maxW, maxH, crop, quality) {
  const bmp = await createImageBitmap(file);
  let sx = 0, sy = 0, sw = bmp.width, sh = bmp.height;
  if (crop) { const k = 9 / 16; if (sw / sh > k) { sw = Math.round(sh * k); sx = Math.round((bmp.width - sw) / 2); } else { sh = Math.round(sw / k); sy = Math.round((bmp.height - sh) / 2); } }
  const s = Math.min(1, maxW / sw, maxH / sh), w = Math.round(sw * s), hh = Math.round(sh * s);
  const c = document.createElement('canvas'); c.width = w; c.height = hh;
  c.getContext('2d').drawImage(bmp, sx, sy, sw, sh, 0, 0, w, hh);
  const blob = await new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('encode'))), 'image/webp', quality));
  return { blob, w, h: hh };
}

export default async function adminWallpapers(body, { live, show }) {
  const [c, w] = await Promise.all([
    S.sb.from('wallpaper_categories').select('*').order('sort_order'),
    S.sb.from('wallpapers').select('id,category,title,description,full_url,thumb_url,width,height,source_url,photographer,license,license_url,attribution,rights_verified,published,featured,views,downloads,created_at,published_at').order('created_at', { ascending: false }).limit(1000),
  ]);
  // who allowed a photo, and when, is for admins only (migration 032); before 032 it is a readable column
  let notes = w.error ? null : await S.sb.rpc('wallpaper_admin_notes');
  if (notes?.error) notes = await S.sb.from('wallpapers').select('id,permission_note').limit(1000);
  if (!live()) return; clear(body);
  if (c.error || w.error) {
    const missing = /wallpaper|relation|schema cache|404/i.test((c.error || w.error).message || '');
    return body.append(missing ? h('div.notice.warn', icon('info'), h('div', 'Run supabase/migrations/031_wallpapers.sql in the Supabase SQL editor first. Until then the gallery shows the photos shipped with the site.')) : errorBox(show));
  }
  const note = new Map((notes?.data || []).map(x => [x.id, x.permission_note]));
  const cats = c.data, items = w.data.map(x => ({ ...x, permission_note: note.get(x.id) ?? null }));
  const catLabel = s => cats.find(x => x.slug === s)?.name || s;

  // ---- upload ----
  const f = {
    file: h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', 'aria-label': 'Photo' }),
    crop: h('input', { type: 'checkbox', checked: true }),
    cat: h('select', { 'aria-label': 'Category' }, cats.map(x => h('option', { value: x.slug }, x.name))),
    title: h('input', { placeholder: 'Title (2–120)', maxlength: 120 }), desc: h('textarea', { placeholder: 'Description (optional, up to 600)', maxlength: 600, rows: 2 }),
    src: h('input', { placeholder: 'Source page (https://commons.wikimedia.org/wiki/File:…)', type: 'url' }), by: h('input', { placeholder: 'Photographer / author', maxlength: 200 }),
    lic: h('select', { 'aria-label': 'Licence' }, h('option', { value: '' }, '— licence —'), LICENCES.map(l => h('option', { value: l }, l))),
    licUrl: h('input', { placeholder: 'Licence link (filled for CC licences)', type: 'url' }), attr: h('input', { placeholder: 'Attribution text (required for CC BY / CC BY-SA)', maxlength: 400 }),
    perm: h('input', { placeholder: 'Permission (who allowed it, when, where it is kept) — for own / permitted photos', maxlength: 400 }),
    ok: h('input', { type: 'checkbox' }), feat: h('input', { type: 'checkbox' }), pub: h('input', { type: 'checkbox' }),
  };
  f.lic.addEventListener('change', () => { if (LIC_URL[f.lic.value]) f.licUrl.value = LIC_URL[f.lic.value]; });
  const send = h('button.btn.sm', { type: 'submit' }, icon('upload'), 'Upload');
  body.append(h('form.card', { novalidate: true, onsubmit: async e => {
    e.preventDefault();
    const file = f.file.files[0];
    if (!file) return toast('Choose a photo.', true);
    if (file.size > 25 * 1024 * 1024) return toast('The photo is larger than 25 MB.', true);
    if (f.title.value.trim().length < 2) return toast('Write a title.', true);
    const row = { category: f.cat.value, title: f.title.value.trim(), description: f.desc.value.trim() || null, source_url: f.src.value.trim() || null, photographer: f.by.value.trim() || null,
      license: f.lic.value || null, license_url: f.licUrl.value.trim() || null, attribution: f.attr.value.trim() || null, permission_note: f.perm.value.trim() || null,
      rights_verified: f.ok.checked, featured: f.feat.checked };
    const miss = rightsMissing(row);
    if (f.pub.checked && miss.length) return toast('Cannot publish yet. Missing: ' + miss.join(', '), true);
    busy(send, true);
    try {
      const full = await resized(file, 1440, 2560, f.crop.checked, 0.86), thumb = await resized(file, 480, 854, f.crop.checked, 0.78);
      if (full.w < 720) throw new Error('The photo is too small for a phone wallpaper (at least 720 px wide after cropping).');
      const id = crypto.randomUUID(), base = `${S.sb.url}/storage/v1/object/public/wallpapers/`;
      for (const [name, x] of [['full.webp', full], ['thumb.webp', thumb]]) {
        const up = await S.sb.storage.upload('wallpapers', `${id}/${name}`, new File([x.blob], name, { type: 'image/webp' }));
        if (up.error) throw up.error;
      }
      const ins = await S.sb.from('wallpapers').insert({ id, ...row, full_url: base + `${id}/full.webp`, thumb_url: base + `${id}/thumb.webp`, width: full.w, height: full.h, published: f.pub.checked && !miss.length });
      if (ins.error) { await S.sb.storage.remove('wallpapers', [`${id}/full.webp`, `${id}/thumb.webp`]); throw ins.error; }
      toast(f.pub.checked ? 'Uploaded and published' : 'Uploaded as a draft'); show();
    } catch (er) { toast(er.message?.match(/^[A-Z_]{4,}/)?.[0] || errMsg(er) || er.message, true); } finally { busy(send, false); }
  } },
  h('h3', 'Add a wallpaper'),
  h('p.small.muted', 'Only photos you may redistribute: CC0, public domain, CC BY, CC BY-SA (check the file page), your own photo, or written permission. Never images from Google or from sites that only allow viewing.'),
  h('div.stack', f.file, h('label.switch', f.crop, h('span', 'Cut to 9:16 for phones')), f.cat, f.title, f.desc, f.src, f.by, h('div.row', f.lic, f.licUrl), f.attr, f.perm,
    h('label.switch', f.ok, h('span', 'I checked the licence on the source page and it allows redistribution')),
    h('label.switch', f.feat, h('span', 'Featured')), h('label.switch', f.pub, h('span', 'Publish now'))),
  h('div', { style: 'margin-top:10px' }, send)));

  // ---- category order ----
  const order = h('div.card', h('h3', 'Category order'));
  const paintOrder = () => {
    clear(order).append(h('h3', 'Category order'));
    cats.forEach((x, i) => order.append(h('div.row', { style: 'justify-content:space-between;align-items:center;padding:4px 0' },
      h('span', `${i + 1}. ${x.name}`, h('small.muted', ` · ${items.filter(y => y.category === x.slug && y.published).length} published`)),
      h('span.row', { style: 'gap:6px' },
        h('button.btn.ghost.sm', { type: 'button', disabled: i === 0, 'aria-label': 'Move up', onclick: () => swap(i, i - 1) }, '↑'),
        h('button.btn.ghost.sm', { type: 'button', disabled: i === cats.length - 1, 'aria-label': 'Move down', onclick: () => swap(i, i + 1) }, '↓')))));
  };
  async function swap(a, b) {
    [cats[a], cats[b]] = [cats[b], cats[a]];
    const r = await Promise.all(cats.map((x, i) => (x.sort_order !== (i + 1) * 10 ? S.sb.from('wallpaper_categories').update({ sort_order: (i + 1) * 10 }).eq('slug', x.slug) : null)));
    cats.forEach((x, i) => { x.sort_order = (i + 1) * 10; });
    if (r.some(x => x?.error)) toast('Could not save the order', true); else toast('Order saved');
    paintOrder();
  }
  paintOrder(); body.append(order);

  // ---- every wallpaper ----
  const filter = h('select', { 'aria-label': 'Show' }, h('option', { value: '' }, 'All categories'), cats.map(x => h('option', { value: x.slug }, x.name)));
  const list = h('div.stack');
  body.append(h('div.row', { style: 'justify-content:space-between;align-items:center;margin:16px 0 8px' }, h('h3', `Wallpapers (${items.length}; ${items.filter(x => x.published).length} published)`), filter), list);
  const save = async (x, vals, ok) => {
    const r = await S.sb.from('wallpapers').update(vals).eq('id', x.id);
    if (r.error) { toast(/wallpapers_rights|check/i.test(r.error.message || '') ? 'Rights are not complete: ' + rightsMissing({ ...x, ...vals }).join(', ') : errMsg(r.error), true); return false; }
    Object.assign(x, vals); toast(ok); return true;
  };
  const paint = () => {
    clear(list);
    items.filter(x => !filter.value || x.category === filter.value).forEach(x => {
      const miss = rightsMissing(x);
      const edit = h('details', h('summary.small', 'Source and licence'), (() => {
        const e = { src: h('input', { value: x.source_url || '', type: 'url', placeholder: 'Source page' }), by: h('input', { value: x.photographer || '', placeholder: 'Photographer' }),
          lic: h('select', h('option', { value: '' }, '— licence —'), LICENCES.map(l => h('option', { value: l, selected: l === x.license }, l))), licUrl: h('input', { value: x.license_url || '', placeholder: 'Licence link' }),
          attr: h('input', { value: x.attribution || '', placeholder: 'Attribution text' }), perm: h('input', { value: x.permission_note || '', placeholder: 'Permission note' }),
          title: h('input', { value: x.title, maxlength: 120 }), cat: h('select', cats.map(y => h('option', { value: y.slug, selected: y.slug === x.category }, y.name))),
          ok: h('input', { type: 'checkbox', checked: x.rights_verified }) };
        e.lic.addEventListener('change', () => { if (LIC_URL[e.lic.value]) e.licUrl.value = LIC_URL[e.lic.value]; });
        return h('div.stack', { style: 'margin-top:8px' }, e.title, e.cat, e.src, e.by, h('div.row', e.lic, e.licUrl), e.attr, e.perm, h('label.switch', e.ok, h('span', 'I checked the licence')),
          h('div', h('button.btn.sm', { type: 'button', onclick: async () => { if (await save(x, { title: e.title.value.trim(), category: e.cat.value, source_url: e.src.value.trim() || null, photographer: e.by.value.trim() || null, license: e.lic.value || null,
            license_url: e.licUrl.value.trim() || null, attribution: e.attr.value.trim() || null, permission_note: e.perm.value.trim() || null, rights_verified: e.ok.checked }, 'Saved')) paint(); } }, 'Save')));
      })());
      list.append(h('div.card.row', { style: 'gap:12px;align-items:flex-start', 'data-id': x.id },
        h('img', { src: x.thumb_url, alt: '', width: 72, height: 128, loading: 'lazy', style: 'width:72px;height:128px;object-fit:cover;border-radius:10px;flex:none' }),
        h('div', { style: 'flex:1;min-width:0' },
          h('b', x.title), h('div.small.muted', `${catLabel(x.category)} · ${x.width}×${x.height} · ${x.views} views · ${x.downloads} downloads`),
          h('div.small', x.published ? '● Published' : '○ Draft', x.featured ? ' · ★ Featured' : '', ' · ', x.license || 'no licence', x.photographer ? ' · ' + x.photographer : ''),
          miss.length ? h('div.small', { style: 'color:var(--danger)' }, 'Not publishable — missing: ' + miss.join(', ')) : null,
          h('div.row', { style: 'gap:6px;margin-top:6px;flex-wrap:wrap' },
            h('button.btn.sm' + (x.published ? '.ghost' : ''), { type: 'button', disabled: !x.published && miss.length > 0, onclick: async () => { if (await save(x, { published: !x.published }, x.published ? 'Unpublished' : 'Published')) paint(); } }, x.published ? 'Unpublish' : 'Publish'),
            h('button.btn.ghost.sm', { type: 'button', onclick: async () => { if (await save(x, { featured: !x.featured }, x.featured ? 'Not featured' : 'Featured')) paint(); } }, x.featured ? 'Unfeature' : 'Feature'),
            h('a.btn.ghost.sm', { href: `/wallpapers/w/${x.id}`, target: '_blank' }, 'Open'),
            h('button.btn.ghost.sm.danger', { type: 'button', onclick: async () => {
              if (!await confirmBox('Delete this wallpaper?', `“${x.title}” will be removed for everyone. This cannot be undone.`, 'Delete', 'Cancel', true)) return;
              const r = await S.sb.from('wallpapers').delete().eq('id', x.id);
              if (r.error) return toast(errMsg(r.error), true);
              const m = /\/storage\/v1\/object\/public\/wallpapers\/([0-9a-f-]{36})\//.exec(x.full_url || '');
              if (m) await S.sb.storage.remove('wallpapers', [`${m[1]}/full.webp`, `${m[1]}/thumb.webp`]);
              items.splice(items.indexOf(x), 1); toast('Deleted'); paint();
            } }, icon('trash'), 'Delete')),
          edit)));
    });
    if (!list.children.length) list.append(h('p.muted', 'No wallpapers here yet.'));
  };
  filter.addEventListener('change', paint);
  paint();
}
