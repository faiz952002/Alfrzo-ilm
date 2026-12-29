// Messages during a one-to-one call: the same chat as on /messages (it belongs to the consultation, is kept after the call and
// follows the same rules: no phone numbers, e-mails or links to other sites). A page of this app can be sent with one tap.
import { S, errMsg } from './store.js';
import { t, locale } from './i18n.js';
import './i18n.callmore.js';
import { h, icon, toast } from './ui.js';
import { containsContactInfo } from './rules.js';

const PAGE = /^\/(?:quran|hadith|dua|articles|rulings|asma-ul-husna|c|q)(?:\/[\w-]+){0,3}(?:\?[\w=&-]{1,40})?$/;
// addresses of pages of this app inside a message become links; everything else stays plain text
export const msgBody = text => String(text ?? '').split(/(\s+)/).map(x => (PAGE.test(x) ? h('a', { href: x, dir: 'ltr' }, x) : x));
export const thisPage = () => { const p = location.pathname + location.search; return PAGE.test(p) ? p : PAGE.test(location.pathname) ? location.pathname : ''; };

export function callChat(consultation, { changed, small }) {
  let id = null, last = null, open = false, unread = 0, over = false, timer = null, first = true; const seen = new Set();
  const list = h('div.thread.cc-list', { 'aria-live': 'polite' }, h('p.small.muted.cc-none', t('call.chat.none')));
  const input = h('input', { type: 'text', maxlength: 2000, dir: 'auto', placeholder: t('msg.ph'), 'aria-label': t('msg.ph'), autocomplete: 'off' });
  const page = h('button.btn.ghost.sm.cc-page', { type: 'button', onclick: () => { const p = thisPage(); if (!p) return toast(t('call.chat.pagehint')); post(`${document.title.split(/ [|·–-] /)[0].slice(0, 80)}\n${p}`); } }, icon('book'), t('call.chat.page'));
  const form = h('form.cc-form', { onsubmit: async e => { e.preventDefault(); const b = input.value.trim(); if (b && await post(b)) { input.value = ''; input.focus(); } } }, input, h('button.btn.sm', { type: 'submit', 'aria-label': t('msg.send') }, icon('send')));
  const panel = h('div.call-chat', { hidden: true }, list, page, form);
  list.addEventListener('click', e => { if (e.target.closest('a')) small(); });   // a page opens behind the call: the call gets small
  const add = m => {
    if (seen.has(m.id)) return false; seen.add(m.id); last = m.created_at; list.querySelector('.cc-none')?.remove();
    list.append(h('div.bub' + (m.sender_id === S.user?.id ? '.me' : ''), { dir: 'auto' }, ...msgBody(m.body), h('time', new Date(m.created_at).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' })))); return true;
  };
  const down = () => { list.scrollTop = list.scrollHeight; };
  async function post(body) {
    if (!id) return false;
    if (containsContactInfo(body)) { toast(t('err.contact'), true); return false; }
    const r = await S.sb.from('messages').insert({ conversation_id: id, sender_id: S.user.id, body }).select('id,sender_id,body,created_at').single();
    if (r.error) { toast(errMsg(r.error), true); return false; }
    add(r.data); down(); return true;
  }
  async function pull() {
    if (!id) {
      const c = (await S.sb.from('conversation_list').select('id,status').eq('consultation_id', consultation).maybeSingle()).data;
      if (over || !c || c.status !== 'confirmed') return; id = c.id; changed();
    }
    // the first time: only what is there already (the last messages); afterwards what is new
    let q = S.sb.from('messages').select('id,sender_id,body,created_at').eq('conversation_id', id);
    q = last ? q.gt('created_at', last).order('created_at').limit(50) : q.order('created_at', { ascending: false }).limit(30);
    const r = await q; if (over || r.error) return;
    const fresh = (last ? r.data : r.data.slice().reverse()).filter(add), others = fresh.filter(m => m.sender_id !== S.user?.id);
    if (fresh.length) down();
    if (others.length && open) S.sb.rpc('mark_conversation_read', { p_id: id }).catch(() => {});
    else if (others.length && !first) { unread += others.length; changed(); toast(`${t('call.chat')}: ${others.at(-1).body.replace(/\s+/g, ' ').slice(0, 90)}`); }
    first = false;
  }
  const loop = () => { pull().catch(() => {}).finally(() => { if (!over) timer = setTimeout(loop, open ? 2500 : 5000); }); };
  loop();
  return {
    panel, ready: () => !!id, unread: () => unread, isOpen: () => open,
    toggle() { open = !open; panel.hidden = !open; if (open) { unread = 0; down(); input.focus({ preventScroll: true }); if (id) S.sb.rpc('mark_conversation_read', { p_id: id }).catch(() => {}); clearTimeout(timer); loop(); } changed(); },
    stop() { over = true; clearTimeout(timer); },
  };
}
