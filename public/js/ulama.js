import { S, errMsg, loadProfile } from './store.js';
import { t } from './i18n.js';
import './i18n.ulama.js';
import { h, icon, toast, modal, busy } from './ui.js';
import { containsContactInfo } from './rules.js';

// Scholar profile fields and reviews (migration 018). Before 018 the directory has no such columns and the
// review feed does not exist: everything here then stays hidden.
let ready = null;
export function reviewsReady() {
  ready ??= S.sb.from('scholar_review_feed').select('id').limit(1).then(r => !r.error, () => false);
  return ready;
}
export const has018 = s => s && 'available_now' in s;

// "Available now" of the signed-in scholar. The database shows it for 12 hours after it was switched on.
export const amAvailable = () => { const sc = S.scholar; return !!sc?.available_now && !!sc.available_since && Date.now() - new Date(sc.available_since) < 12 * 3600e3; };
export async function setAvailable(on) {
  const put = v => S.sb.from('scholars').update({ available_now: v }).eq('id', S.user.id);
  // run out after 12 hours: the row still says true, and the 12 hours only start again on a change from false to true
  if (on && !amAvailable()) { const off = await put(false); if (off.error) return off; }
  const r = await put(on);
  if (!r.error) await loadProfile();
  return r;
}

// ★★★★☆ 4.5 (12)
export function stars(avg, n) {
  if (!n) return h('span.stars.none', t('ul.noreviews'));
  const full = Math.round(avg || 0);
  return h('span.stars', { title: `${avg} / 5`, 'aria-label': `${avg} / 5 · ${t('ul.nrev', { n })}` },
    h('b', { 'aria-hidden': 'true' }, '★'.repeat(full) + '☆'.repeat(5 - full)), ` ${Number(avg).toFixed(1)} (${n})`);
}

// rate a completed consultation (or change / delete one's review). onDone(review | null)
export function reviewModal(consultationId, existing, onDone) {
  modal((sheet, close) => {
    let rating = existing?.rating || 0;
    const row = h('div.rate-stars', { role: 'radiogroup', 'aria-label': t('ul.rate.t') });
    const paint = () => { row.replaceChildren(...[1, 2, 3, 4, 5].map(n => h('button', { type: 'button', role: 'radio', 'aria-checked': String(n === rating), 'aria-label': `${n} / 5`,
      class: n <= rating ? 'on' : '', onclick: () => { rating = n; paint(); } }, '★'))); };
    paint();
    const comment = h('textarea', { maxlength: 500, rows: 3, dir: 'auto', placeholder: t('ul.rate.c'), 'aria-label': t('ul.rate.c') }, existing?.comment || '');
    const err = h('div.err', { role: 'alert' });
    const send = h('button.btn.sm', { type: 'button' }, t('ul.rate.send'));
    send.onclick = async () => {
      err.textContent = '';
      if (!rating) { err.textContent = t('ul.rate.pick'); return; }
      if (containsContactInfo(comment.value)) { err.textContent = t('err.contact'); return; }
      busy(send, true);
      const data = { rating, comment: comment.value.trim() };
      const r = existing ? await S.sb.from('scholar_reviews').update(data).eq('id', existing.id).select('*').single()
        : await S.sb.from('scholar_reviews').insert({ consultation_id: consultationId, ...data }).select('*').single();
      busy(send, false);
      if (r.error) { err.textContent = errMsg(r.error); return; }
      close(); toast(t('ul.rate.done')); onDone?.(r.data);
    };
    const del = existing ? h('button.btn.ghost.sm.danger', { type: 'button', onclick: async e => {
      busy(e.target, true); const r = await S.sb.from('scholar_reviews').delete().eq('id', existing.id); busy(e.target, false);
      if (r.error) { err.textContent = errMsg(r.error); return; }
      close(); toast(t('ul.rate.deleted')); onDone?.(null);
    } }, icon('trash'), t('ul.rate.del')) : null;
    sheet.append(h('h2', t('ul.rate.t')), row, comment, h('p.small.muted', t('ul.rate.note')), err,
      h('div.row', { style: 'justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:12px' }, del,
        h('button.btn.ghost.sm', { type: 'button', onclick: close }, t('ul.cancel')), send));
  });
}
