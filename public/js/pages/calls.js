// /calls - group sessions (free, voice only) and call history. Everything goes through the 009 / 011 database
// functions; this page never decides who may call whom. Shown fully only when LiveKit calls are on.
import { S, errMsg, requireAuth } from '../store.js';
import { t, addStrings } from '../i18n.js';
import { h, icon, toast, clear, busy } from '../ui.js';
import { pageTitle } from '../components.js';
import '../i18n.pages.js';
import { callsOn, joinCall } from '../call.js';

addStrings({
  'calls.off': 'ऐप के अंदर कॉल अभी चालू नहीं हैं। बुकिंग की कॉल "मेरी बुकिंग" से जुड़ें।',
  'calls.sessions': 'मेरे ग्रुप सेशन', 'calls.none': 'अभी कोई ग्रुप सेशन नहीं', 'calls.history': 'कॉल इतिहास', 'calls.create': 'नया ग्रुप सेशन',
  'calls.f.title': 'शीर्षक', 'calls.f.start': 'शुरू होने का समय', 'calls.f.duration': 'अवधि (मिनट)', 'calls.f.capacity': 'अधिकतम लोग',
  'calls.invite': 'अपनी बुकिंग से बुलाएँ', 'calls.start': 'कॉल शुरू करें', 'calls.join': 'कॉल से जुड़ें', 'calls.accept': 'स्वीकार करें',
  'calls.decline': 'मना करें', 'calls.host': 'होस्ट', 'calls.free': 'मुफ़्त · सिर्फ़ आवाज़', 'calls.created': 'सेशन बन गया', 'calls.invited': 'न्योता भेजा गया',
}, {
  'calls.off': 'In-app calls are not switched on yet. Join booking calls from "My bookings".',
  'calls.sessions': 'My group sessions', 'calls.none': 'No group sessions yet', 'calls.history': 'Call history', 'calls.create': 'New group session',
  'calls.f.title': 'Title', 'calls.f.start': 'Start time', 'calls.f.duration': 'Duration (minutes)', 'calls.f.capacity': 'Maximum people',
  'calls.invite': 'Invite through your bookings', 'calls.start': 'Start call', 'calls.join': 'Join call', 'calls.accept': 'Accept',
  'calls.decline': 'Decline', 'calls.host': 'Host', 'calls.free': 'Free · voice only', 'calls.created': 'Session created', 'calls.invited': 'Invitation sent',
});

export default async function calls(view) {
  if (!requireAuth()) return;
  clear(view);
  view.append(pageTitle(t('calls.title')));
  if (!callsOn()) { view.append(h('p.muted', t('calls.off'))); return; }
  view.append(h('a.btn.ghost.block.ct-link', { href: '/call-test', style: 'margin-bottom:12px' }, icon('sound'), t('ct.link')), h('a.btn.ghost.block', { href: '/settings#ringtone', style: 'margin-bottom:12px' }, icon('bell'), t('ring.link')));
  const sessionsBox = h('div'), historyBox = h('div');
  view.append(h('h3', t('calls.sessions')), sessionsBox);
  if (S.scholar?.verified || S.profile?.role === 'admin') view.append(createForm(() => load()));
  view.append(h('h3', t('calls.history')), historyBox);

  async function load() {
    const [ss, hist] = await Promise.all([
      S.sb.from('group_session_list').select('*').order('starts_at', { ascending: false }).limit(30),
      S.sb.from('call_history').select('id,is_group,status,created_at,other_name,my_status,group_session_id').order('created_at', { ascending: false }).limit(30),
    ]);
    if (ss.error) { sessionsBox.replaceChildren(h('p.muted', errMsg(ss.error))); } else {
      sessionsBox.replaceChildren(...(ss.data.length ? ss.data.map(g => sessionCard(g, hist.data || [], load)) : [h('p.muted', t('calls.none'))]));
    }
    historyBox.replaceChildren(...(hist.data || []).map(c => h('div.small', { style: 'padding:4px 0;border-bottom:1px solid var(--line, #333)' },
      `${new Date(c.created_at).toLocaleString()} · ${c.is_group ? t('calls.sessions') : (c.other_name || t('call.anon'))} · ${c.status}`,
      c.is_group && ['missed', 'left', 'declined'].includes(c.my_status) && ['ringing', 'active'].includes(c.status)
        ? h('button.btn.ghost.sm', { type: 'button', style: 'margin-left:8px', onclick: () => joinCall(c.id) }, t('calls.join')) : null)));
  }
  await load();
}

function sessionCard(g, history, reload) {
  const act = async (btn, fn, args, ok) => { busy(btn, true); const r = await S.sb.rpc(fn, args); busy(btn, false); if (r.error) return toast(errMsg(r.error), true); if (ok) toast(ok); reload(); return r.data; };
  // the running call: from the session list (migration 013 - also for members who accepted after the call started);
  // without 013, only calls this person was already part of (call_history)
  const liveId = g.live_call_id || history.find(c => c.group_session_id === g.id && ['ringing', 'active'].includes(c.status))?.id;
  const actions = h('div.row', { style: 'flex-wrap:wrap;gap:6px;margin-top:6px' });
  if (g.i_am_host && g.status === 'scheduled') {
    actions.append(h('button.btn.sm', { type: 'button', onclick: async e => { const id = await act(e.target, 'group_call_start', { p_session: g.id }); if (id) joinCall(id, g.title); } }, icon('phone'), t('calls.start')));
    actions.append(inviteBox(g, reload));
  } else if (g.my_status === 'invited') {
    actions.append(h('button.btn.sm', { type: 'button', onclick: e => act(e.target, 'group_session_respond', { p_session: g.id, p_accept: true }) }, t('calls.accept')),
      h('button.btn.ghost.sm', { type: 'button', onclick: e => act(e.target, 'group_session_respond', { p_session: g.id, p_accept: false }) }, t('calls.decline')));
  } else if (g.my_status === 'accepted' && liveId) {
    actions.append(h('button.btn.sm', { type: 'button', onclick: () => joinCall(liveId, g.title) }, icon('phone'), t('calls.join')));
  }
  return h('div.card', h('strong', { dir: 'auto' }, g.title), h('div.small.muted', `${new Date(g.starts_at).toLocaleString()} · ${t('consult.min', { n: g.duration_min })} · ${t('calls.free')}`),
    h('div.small', g.i_am_host ? t('calls.host') : (g.host_name || t('call.anon')), ` · ${g.accepted_count}/${g.capacity} · ${g.my_status}`), actions);
}

function inviteBox(g, reload) {
  const sel = h('select', { 'aria-label': t('calls.invite') }, h('option', { value: '' }, t('calls.invite')));
  // the host's own clients only (bookings where the host is the scholar); the database re-checks every invitation
  S.sb.from('consultation_list').select('id,starts_at,status,client_name,i_am_client').eq('i_am_client', false).in('status', ['confirmed', 'completed'])
    .order('starts_at', { ascending: false }).limit(50)
    .then(r => { for (const k of r.data || []) sel.append(h('option', { value: k.id }, `${k.client_name || t('call.anon')} · ${new Date(k.starts_at).toLocaleDateString()}`)); });
  sel.onchange = async () => {
    if (!sel.value) return;
    const r = await S.sb.rpc('group_session_invite', { p_session: g.id, p_consultation: sel.value });
    if (r.error) toast(errMsg(r.error), true); else toast(t('calls.invited'));
    reload();
  };
  return sel;
}

function createForm(reload) {
  const title = h('input', { maxlength: 120, required: true, dir: 'auto' });
  const start = h('input', { type: 'datetime-local', required: true });
  const dur = h('input', { type: 'number', min: 15, max: 180, value: 60 });
  const cap = h('input', { type: 'number', min: 2, max: 50, value: 5 });
  const lab = (k, el) => h('label.small', { style: 'display:block;margin:4px 0' }, t(k), h('br'), el);
  const form = h('form.card', { onsubmit: async e => {
    e.preventDefault();
    const r = await S.sb.rpc('group_session_create', { p_title: title.value.trim(), p_starts_at: new Date(start.value).toISOString(), p_duration_min: Number(dur.value), p_capacity: Number(cap.value) });
    if (r.error) return toast(errMsg(r.error), true);
    toast(t('calls.created')); form.reset(); reload();
  } }, h('strong', t('calls.create')), lab('calls.f.title', title), lab('calls.f.start', start), lab('calls.f.duration', dur), lab('calls.f.capacity', cap),
    h('button.btn.sm', { type: 'submit' }, t('calls.create')));
  return form;
}
