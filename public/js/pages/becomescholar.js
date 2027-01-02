import { S, errMsg, requireAuth, catName } from '../store.js';
import { t, getLang, langName } from '../i18n.js';
import '../i18n.pages.js';
import '../i18n.onboard.js';
import '../i18n.ulama.js';
import '../i18n.search.js';
import { INDIA_STATES } from '../i18n.search.js';
import { h, icon, toast, confirmBox, busy, clear, timeAgo, CONTACT_RE } from '../ui.js';
import { pageTitle, skeletons } from '../components.js';

// Specialty chips shared by the application form and the scholar dashboard profile editor.
export function specialtyPicker(selected = []) {
  const chosen = new Set(selected);
  const box = h('div.chips', { role: 'group', 'aria-label': t('bs.spec') });
  const paint = () => {
    clear(box);
    S.cats.forEach(c => {
      const v = c.name_en; // stored in English so filtering works in both languages
      box.append(h('button.chip', { type: 'button', 'aria-pressed': String(chosen.has(v)), onclick: () => {
        if (chosen.has(v)) chosen.delete(v); else if (chosen.size < 10) chosen.add(v);
        paint();
      } }, c.icon + ' ' + catName(c)));
    });
  };
  paint();
  return { el: box, get value() { return [...chosen]; } };
}

export default async function becomeScholar(view, ctx) {
  ctx.setTitle(t('bs.title'));
  if (!requireAuth(ctx)) return;
  view.append(pageTitle(t('bs.title')));

  if (S.scholar) {
    view.append(h('div.card.center', h('span.tag', S.scholar.verified ? t('verified') : t('sch.pending')),
      h('p.muted', S.scholar.verified ? t('bs.already') : t('bs.already.pending')),
      h('a.btn.block', { href: '/dashboard' }, icon('dash'), t('dash.title'))));
    return;
  }

  const holder = h('div'); view.append(holder); holder.append(...skeletons(2));
  const r = await S.sb.from('scholar_applications').select('*').order('created_at', { ascending: false }).limit(5);
  if (!ctx.alive()) return;
  clear(holder);
  if (r.error) { holder.append(h('div.notice.bad', icon('alert'), h('div', errMsg(r.error)))); return; }
  const latest = r.data[0];

  if (latest?.status === 'pending') {
    const withdraw = h('button.btn.ghost.sm', { type: 'button', onclick: async () => {
      if (!(await confirmBox(t('bs.withdraw'), t('bs.withdraw.d'), t('bs.withdraw'), t('cancel'), true))) return;
      const d = await S.sb.from('scholar_applications').delete().eq('id', latest.id);
      if (d.error) return toast(errMsg(d.error), true);
      if (latest.documents?.length) S.sb.storage.remove('scholar-docs', latest.documents).catch(() => {});
      toast(t('bs.withdrawn')); S.go('/become-scholar', true);
    } }, t('bs.withdraw'));
    holder.append(tracker(2), h('div.card.center', h('span.tag.warn', icon('clock', ''), t('bs.pending')),
      h('p.muted', t('bs.pending.d')), h('div.small.muted', t('bs.sent') + ' ' + timeAgo(latest.created_at, getLang())),
      latest.documents?.length ? h('div.small.muted', icon('lock', ''), ' ', t('bs.docs.n', { n: latest.documents.length })) : null, h('div', { style: 'margin-top:12px' }, withdraw)));
    return;
  }

  if (latest?.status === 'rejected') {
    holder.append(h('div.notice.bad', icon('info'), h('div', h('b', t('bs.rejected')), h('div', latest.admin_note || t('bs.rejected.d')))));
  }

  const quals = h('textarea', { id: 'bq', maxlength: 500, style: 'min-height:84px', dir: 'auto', required: true, placeholder: t('bs.quals.ph') });
  const bio = h('textarea', { id: 'bb', maxlength: 1500, style: 'min-height:110px', dir: 'auto', placeholder: t('bs.bio.ph') });
  const note = h('textarea', { id: 'bn', maxlength: 1000, style: 'min-height:90px', dir: 'auto', required: true, placeholder: t('bs.note.ph') });
  const picker = specialtyPicker([]);
  // 023: the same profile fields a verified scholar has (018 / 021); copied to the profile on approval
  const langs = languagePicker([]);
  const exp = h('input', { id: 'bx', type: 'number', min: 0, max: 80, step: 1, inputmode: 'numeric' });
  const edu = h('input', { id: 'be', maxlength: 300, dir: 'auto', placeholder: t('ob.edu.ph') });
  const city = h('input', { id: 'bc', maxlength: 60, dir: 'auto', autocomplete: 'address-level2' });
  const state = h('input', { id: 'bs', maxlength: 60, dir: 'auto', list: 'bs-states', autocomplete: 'address-level1' });
  const states = h('datalist', { id: 'bs-states' }, INDIA_STATES.map(x => h('option', { value: x })));
  const placeBad = v => v && (v.length < 2 || v.length > 60 || /[0-9@:/\\<>]/.test(v));
  // 015: certificates go into the private scholar-docs bucket (own folder); the application lists them
  const DOC = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }, DOC_MAX = 5 * 1024 * 1024;
  const docs = h('input', { id: 'bd', type: 'file', multiple: true, accept: 'application/pdf,image/jpeg,image/png,image/webp', style: 'padding:9px' });
  const err = h('div.err', { role: 'alert' });
  const btn = h('button.btn.block', { type: 'submit' }, icon('send'), t('bs.submit'));
  const step = (n, title) => h('h2.ob-step', h('span.ob-num', String(n)), h('span', h('span.small.muted', t('ob.step', { n })), h('br'), title));
  const form = h('form.card.ob-form', { novalidate: true, onsubmit: async e => {
    e.preventDefault(); err.textContent = '';
    const q = quals.value.trim(), b = bio.value.trim(), n = note.value.trim(), sp = picker.value;
    const ex = exp.value === '' ? null : Number(exp.value), ed = edu.value.trim(), ci = city.value.trim(), st = state.value.trim();
    if (q.length < 5) { err.textContent = t('bs.err.quals'); quals.focus(); return; }
    if (n.length < 10) { err.textContent = t('bs.err.note'); note.focus(); return; }
    if (!sp.length) { err.textContent = t('bs.err.spec'); return; }
    if (ex !== null && !(Number.isInteger(ex) && ex >= 0 && ex <= 80)) { err.textContent = t('ob.err.exp'); exp.focus(); return; }
    if (placeBad(ci) || placeBad(st)) { err.textContent = t('city.err'); city.focus(); return; }
    if (CONTACT_RE.test([q, b, ed, ci, st, ...langs.value].join(' '))) { err.textContent = t('err.contact'); return; }
    const files = [...docs.files];
    if (files.length > 5) { err.textContent = t('bs.docs.many'); return; }
    if (files.some(f => !DOC[f.type])) { err.textContent = t('bs.docs.type'); return; }
    if (files.some(f => f.size > DOC_MAX)) { err.textContent = t('bs.docs.big'); return; }
    busy(btn, true);
    const paths = [];
    for (const f of files) {
      const path = `${S.user.id}/${crypto.randomUUID()}.${DOC[f.type]}`;
      const up = await S.sb.storage.upload('scholar-docs', path, f);
      if (up.error) { if (paths.length) S.sb.storage.remove('scholar-docs', paths).catch(() => {}); busy(btn, false); err.textContent = errMsg(up.error); return; }
      paths.push(path);
    }
    const row = { user_id: S.user.id, qualifications: q, specialties: sp, bio: b, credentials_note: n };
    if (paths.length) row.documents = paths;   // only sent when there are files (works before and after 015)
    const extra = { languages: langs.value, experience_years: ex, education: ed, city: ci || null, state: st || null };
    let ins = await S.sb.from('scholar_applications').insert({ ...row, ...extra });
    // before migration 023 the database does not know the profile fields yet: send the application without them
    if (ins.error && (ins.error.code === 'PGRST204' || /column .* does not exist|schema cache/i.test(ins.error.message || ''))) ins = await S.sb.from('scholar_applications').insert(row);
    busy(btn, false);
    if (ins.error) {
      if (paths.length) S.sb.storage.remove('scholar-docs', paths).catch(() => {});
      err.textContent = /ALREADY_SCHOLAR/.test(ins.error.message) ? t('bs.already') : errMsg(ins.error); return;
    }
    toast(t('bs.done')); S.go('/become-scholar', true);
  } },
    h('div.notice', icon('info'), h('div', t('bs.intro'))),
    step(1, t('ob.s1')),
    h('label.f', { for: 'bb', style: 'margin-top:0' }, t('bs.bio')), bio,
    h('label.f', t('ob.langs')), langs.el, h('div.hint', t('ob.langs.d')),
    h('div.grid-2', h('div', h('label.f', { for: 'bc' }, t('city.city')), city), h('div', h('label.f', { for: 'bs' }, t('city.state')), state, states)),
    h('div.hint', icon('pin', ''), ' ', t('city.note')),
    step(2, t('ob.s2')),
    h('label.f', { for: 'bq', style: 'margin-top:0' }, t('bs.quals')), quals,
    h('label.f', t('bs.spec')), picker.el, h('div.hint', t('bs.spec.d')),
    h('label.f', { for: 'be' }, t('ob.edu')), edu,
    h('label.f', { for: 'bx' }, t('ob.exp')), exp,
    h('div.hint', icon('info', ''), ' ', t('ob.public')),
    step(3, t('ob.s3')),
    h('label.f', { for: 'bn', style: 'margin-top:0' }, t('bs.note')), note, h('div.hint', icon('lock', ''), ' ', t('bs.note.d')),
    h('label.f', { for: 'bd' }, t('bs.docs')), docs, h('div.hint', icon('lock', ''), ' ', t('bs.docs.d')),
    err, h('div', { style: 'margin-top:14px' }, btn));
  holder.append(tracker(1), form);
}

// Review progress: 1 = filling in, 2 = sent and with the admin, 3 = decided
function tracker(at) {
  const steps = [t('ob.track.sent'), t('ob.track.review'), t('ob.track.done')];
  return h('ol.ob-track', { 'aria-label': t('bs.title') }, steps.map((s, i) => h('li' + (i + 1 < at ? '.done' : i + 1 === at ? '.now' : ''),
    { 'aria-current': i + 1 === at ? 'step' : null }, h('span.ob-dot', i + 1 < at ? '✓' : String(i + 1)), h('span', s))));
}

// Languages: common ones as chips, plus one free field (stored as typed; the database cleans repeats)
const COMMON_LANGS = ['Urdu', 'Hindi', 'English', 'Arabic', 'Bengali', 'Gujarati', 'Marathi', 'Tamil', 'Telugu', 'Malayalam', 'Kannada', 'Odia', 'Persian'];
export function languagePicker(selected = []) {
  const chosen = new Set(selected.filter(l => COMMON_LANGS.includes(l)));
  const other = h('input', { maxlength: 30, dir: 'auto', placeholder: t('ob.langs.other'), 'aria-label': t('ob.langs.other'),
    value: selected.filter(l => !COMMON_LANGS.includes(l)).join(', ') });
  const box = h('div.chips', { role: 'group', 'aria-label': t('ob.langs') });
  const paint = () => {
    clear(box);
    COMMON_LANGS.forEach(l => box.append(h('button.chip', { type: 'button', 'aria-pressed': String(chosen.has(l)), onclick: () => {
      if (chosen.has(l)) chosen.delete(l); else if (chosen.size < 8) chosen.add(l);
      paint();
    } }, langName(l))));
  };
  paint();
  return { el: h('div', box, h('div', { style: 'margin-top:8px' }, other)),
    get value() { return [...chosen, ...other.value.split(',').map(x => x.trim()).filter(Boolean)].slice(0, 8).map(x => x.slice(0, 30)); } };
}
