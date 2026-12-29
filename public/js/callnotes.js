// The scholar's written note after a consultation (migration 030): asked for once when a call ends, later from the list of
// bookings. Only the two people of the consultation can read it. Before 030 none of this is shown.
import { S, errMsg, isVerifiedScholar } from './store.js';
import { t } from './i18n.js';
import './i18n.callmore.js';
import { h, icon, toast, modal, busy } from './ui.js';
import { containsContactInfo } from './rules.js';

let ready = null;
export function notesReady() { ready ??= S.sb.from('consultation_notes').select('consultation_id').limit(1).then(r => !r.error, () => false); return ready; }
// consultation -> its note, for the bookings shown
export async function notesOf(ids) {
  if (!ids.length || !(await notesReady())) return null;
  const r = await S.sb.from('consultation_notes').select('consultation_id,body,updated_at').in('consultation_id', ids);
  return r.error ? null : new Map((r.data || []).map(x => [x.consultation_id, x]));
}
export function noteModal(id, name, old, done = () => {}) {
  modal((sheet, close) => {
    const text = h('textarea', { maxlength: 2000, rows: 5, dir: 'auto', placeholder: t('cnote.ph'), 'aria-label': t('cnote.ph') }); text.value = old || '';
    const err = h('div.err', { role: 'alert' }), save = h('button.btn.sm', { type: 'button', 'data-note-save': '' }, icon('check'), t('cnote.save'));
    save.onclick = async () => {
      const body = text.value.trim(); err.textContent = '';
      if (!body && !old) return close();
      if (containsContactInfo(body)) { err.textContent = t('err.contact'); return; }
      busy(save, true); const r = await S.sb.rpc('consultation_note_save', { p_consultation: id, p_body: body }); busy(save, false);
      if (r.error) { err.textContent = errMsg(r.error); return; }
      close(); toast(t(r.data === 'removed' ? 'cnote.removed' : 'cnote.saved')); done();
    };
    sheet.classList.add('cnote'); sheet.append(h('h2', t('cnote.title', { name })), h('p.small.muted', t('cnote.ask'), ' ', t('cnote.private')), text, err,
      h('div.row', { style: 'justify-content:flex-end;gap:8px;margin-top:12px' }, h('button.btn.ghost.sm', { type: 'button', onclick: close }, t('cnote.later')), save));
  });
}
// a call is over: the scholar of that consultation is asked for a note (not when there is one already)
export async function askNote(id) {
  if (!isVerifiedScholar() || !(await notesReady())) return;
  const [k, n] = await Promise.all([S.sb.from('consultation_list').select('i_am_client,client_name').eq('id', id).maybeSingle(), notesOf([id])]);
  if (!k.data || k.data.i_am_client || !n || n.has(id) || document.querySelector('.call-box,.sheet')) return;
  noteModal(id, k.data.client_name || t('consult.anon'), '');
}
export const noteCard = (note, mine) => h('div.cnote-card', h('b', icon('edit'), t(mine ? 'cnote.from' : 'cnote.mine')), h('p', { dir: 'auto' }, note.body));
