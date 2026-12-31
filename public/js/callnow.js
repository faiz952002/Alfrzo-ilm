import { S, errMsg, isVerifiedScholar } from './store.js';
import { t } from './i18n.js';
import './i18n.callnow.js';
import { h, icon, toast, modal, busy, fmtMoney } from './ui.js';
import { containsContactInfo } from './rules.js';
import { api, callsOn, expectCall, startCall } from './call.js';
import { askWhen, mayAsk, readyToRing, startRing, stopRing } from './ring.js';
import { nameChoice } from './namechoice.js';
import { freeAlert } from './freealert.js';
import { payForConsultation } from './pages/consult.js';

// "Call now" (migration 019): a member asks an available scholar for a call; the scholar accepts within 2 minutes;
// a normal consultation for now is made (free: confirmed at once; paid: paid through the existing payment flow),
// then the call starts exactly like a booked one. Before 019 none of this is shown.
let ready = null;
export function callNowReady() {
  if (!S.user) return Promise.resolve(true);   // a guest may not read this table: the button is shown and leads to the login
  ready ??= S.sb.from('call_requests').select('id').limit(1).then(r => !r.error || !/does not exist|schema cache|404|PGRST20/.test(`${r.error.message} ${r.error.code}`), () => false);
  return ready;
}
const mmss = s => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;
const reqErr = e => {
  const m = `${e?.message || ''}`;
  if (/SCHOLAR_UNAVAILABLE/.test(m)) return t('cn.err.unavailable');
  if (/SERVICE_UNAVAILABLE/.test(m)) return t('cn.err.service');
  if (/ALREADY_WAITING/.test(m)) return t('cn.err.waiting');
  if (/BUSY/.test(m)) return t('cn.err.busy');
  if (/CANNOT_BOOK_SELF/.test(m)) return t('cn.err.self');
  return errMsg(e);
};

// the button on the directory card and on the profile; s = a scholar_directory row (018 columns)
export function callNowButton(s, cls = '') {
  return h('button.btn.sm.callnow' + cls, { type: 'button', 'data-callnow': s.id, onclick: e => { e.preventDefault(); e.stopPropagation(); openCallNow(s); } }, icon('phone'), t('cn.btn'));
}

export async function openCallNow(s) {
  if (!S.user) { toast(t('cn.login')); return S.go(`/login?next=${encodeURIComponent(location.pathname)}`); }
  const sv = await S.sb.from('scholar_services').select('kind,price_paise,duration_min').eq('scholar_id', s.id).eq('active', true).in('kind', ['audio', 'video']);
  const services = (sv.data || []).sort((a, b) => (a.kind === 'video') - (b.kind === 'video'));
  if (!services.length) return toast(t('cn.err.service'), true);
  modal((sheet, close) => {
    let kind = services.find(x => x.kind === 'video')?.kind || services[0].kind;
    const kinds = h('div.cn-kinds', { role: 'radiogroup', 'aria-label': t('cn.kind') });
    const paidNote = h('p.small.muted');
    const paint = () => {
      kinds.replaceChildren(...services.map(x => h('button.chip', { type: 'button', role: 'radio', 'aria-checked': String(x.kind === kind), 'data-kind': x.kind,
        onclick: () => { kind = x.kind; paint(); } }, icon(x.kind === 'video' ? 'video' : 'phone'), t(x.kind === 'video' ? 'cn.video' : 'cn.voice'),
        h('span.small', ` · ${x.price_paise > 0 ? fmtMoney(x.price_paise) : t('consult.free')} · ${t('cn.mins', { n: x.duration_min })}`))));
      paidNote.textContent = services.find(x => x.kind === kind)?.price_paise > 0 ? t('cn.paidnote') : '';
    };
    paint();
    const topic = h('textarea.cn-topic', { maxlength: 300, rows: 2, dir: 'auto', placeholder: t('cn.topic'), 'aria-label': t('cn.topic') });
    const err = h('div.err', { role: 'alert' }), free = h('div');
    const send = h('button.btn.sm', { type: 'button', 'data-cn-send': '' }, icon('phone'), t('cn.send'));
    send.onclick = async () => {
      err.textContent = '';
      if (containsContactInfo(topic.value)) { err.textContent = t('err.contact'); return; }
      busy(send, true);
      const r = await S.sb.rpc('call_request_create', { p_scholar: s.id, p_kind: kind, p_topic: topic.value.trim() });
      busy(send, false);
      if (/BUSY/.test(r.error?.message || '')) {   // "busy" with me: the time of my last call with this scholar is still open
        const k = await openTime(s.id, kind).catch(() => null);
        if (k && callsOn()) { close(); toast(t('cn.again')); return startCall(k.id, kind === 'video' && k.kind === 'video', s.display_name); }
      }
      if (r.error) { err.textContent = reqErr(r.error); if (/BUSY|SCHOLAR_UNAVAILABLE/.test(r.error.message || '')) free.replaceChildren(freeAlert(s)); return; }
      close(); waitFor(r.data, s);
      api('ring', { request_id: r.data }).catch(() => {});   // the scholar's phone, if the app is closed there
    };
    sheet.append(h('h2', t('cn.title', { name: s.display_name })), kinds, paidNote, topic, nameChoice(), h('p.small.muted', t('cn.note')), err, free,
      h('div.row', { style: 'justify-content:flex-end;gap:8px;margin-top:12px' }, h('button.btn.ghost.sm', { type: 'button', onclick: close }, t('cn.cancel')), send));
  });
}

// my own confirmed consultation with this scholar that runs right now (the last call ended early, or the line broke)
async function openTime(scholar, kind) {
  const r = await S.sb.from('consultation_list').select('id,kind,starts_at,duration_min').eq('i_am_client', true).eq('scholar_id', scholar).eq('status', 'confirmed')
    .in('kind', ['audio', 'video']).order('starts_at', { ascending: false }).limit(5);
  const now = Date.now(), open = (r.data || []).filter(k => { const a = new Date(k.starts_at).getTime(); return a <= now && now < a + k.duration_min * 60000; });
  return open.find(k => k.kind === kind) || open[0] || null;
}

// the asker waits (up to 2 minutes): the state is read every 2 seconds
function waitFor(id, s) {
  const name = s.display_name;
  modal((sheet, close) => {
    let timer = null, done = false;
    const stop = () => { done = true; clearInterval(timer); };
    const shut = () => { stop(); close(); };
    const ring = h('div.cn-ring', { 'aria-hidden': 'true' }, icon('phone'));
    const msg = h('p', { role: 'status', 'aria-live': 'polite', 'data-cn-state': 'waiting' }, t('cn.waiting', { name }));
    const left = h('p.small.muted');
    const acts = h('div.row', { style: 'justify-content:flex-end;gap:8px;margin-top:12px' });
    const cancel = h('button.btn.ghost.sm', { type: 'button', onclick: async () => {
      busy(cancel, true); await S.sb.rpc('call_request_cancel', { p_request: id }).catch(() => null); shut(); toast(t('cn.cancelled'));
    } }, t('cn.cancel'));
    acts.append(cancel);
    const finish = (state, text, ...buttons) => {
      stop(); msg.dataset.cnState = state; msg.textContent = text; left.textContent = ''; ring.remove();
      acts.replaceChildren(...buttons, h('button.btn.ghost.sm', { type: 'button', onclick: shut }, t('cn.close')));
    };
    const tick = async () => {
      if (done) return;
      const r = await S.sb.rpc('call_request_state', { p_request: id }).catch(() => null);
      if (done || !r || r.error || !r.data) return;
      const st = r.data;
      left.textContent = t('cn.left', { t: mmss(Math.round((new Date(st.expires_at) - Date.now()) / 1000)) });
      if (st.status === 'pending') return;
      if (st.status === 'accepted' && st.consultation_status === 'confirmed') {
        if (!callsOn()) return finish('accepted', t('cn.accepted.off', { name }), h('a.btn.sm', { href: '/consultations', onclick: shut }, t('menu.consults')));
        finish('accepted', t('cn.accepted', { name }));
        setTimeout(() => { shut(); startCall(st.consultation_id, st.kind === 'video', name, true); }, 300);
        return;
      }
      if (st.status === 'accepted' && st.consultation_status === 'pending_payment') {
        const pay = h('button.btn.sm', { type: 'button', onclick: async () => {
          busy(pay, true);
          try { await payForConsultation(st.consultation_id); shut(); toast(t('consult.booked'));
            if (callsOn()) startCall(st.consultation_id, st.kind === 'video', name); else S.go('/consultations'); }
          catch (x) { busy(pay, false); if (!x?.cancelled) toast(x?.failed ? t('prem.pay.fail') : t('prem.pay.pending'), true); }
        } }, t('cn.pay'));
        return finish('pay', t('cn.accepted.pay', { name }), pay);
      }
      if (st.status === 'declined') return finish('declined', t('cn.declined', { name }), freeAlert(s));
      if (st.status === 'expired') return finish('expired', t('cn.expired', { name }), freeAlert(s));
      finish('gone', t('cn.in.gone'));
    };
    sheet.append(h('h2', t('cn.title', { name })), ring, msg, left, acts);
    timer = setInterval(tick, 2000); tick();
    // closing the sheet any other way (Esc, tap outside) also withdraws a request still waiting
    const obs = new MutationObserver(() => { if (!sheet.isConnected) { obs.disconnect(); if (!done) { stop(); S.sb.rpc('call_request_cancel', { p_request: id }).catch(() => null); } } });
    obs.observe(document.body, { childList: true });
  });
}

// ---------------------------------------------------------------- the scholar ---------------------------------
let pollId = null; const shown = new Set(), boxes = new Map();   // request -> takes its box away
function requestBox(rq) {
  const shut = () => { box.remove(); boxes.delete(rq.id); stopRing(rq.id); };
  const kind = rq.kind === 'video' ? t('n.kind.video') : t('n.kind.voice');
  const box = h('div.card.cn-in', { role: 'alertdialog', 'aria-label': t('cn.in.title'), 'data-request': rq.id },
    h('div.cn-ring', { 'aria-hidden': 'true' }, icon(rq.kind === 'video' ? 'video' : 'phone')),
    h('strong', t('cn.in.title')),
    h('div', t('cn.in.from', { name: rq.caller_name || t('cn.in.anon'), kind })),
    h('div.small.muted', `${rq.price_paise > 0 ? fmtMoney(rq.price_paise) : t('consult.free')} · ${t('cn.mins', { n: rq.duration_min })}`),
    rq.topic ? h('p.small', { dir: 'auto', style: 'margin:6px 0 0' }, rq.topic) : null);
  const answer = async yes => {
    box.querySelectorAll('button').forEach(b => { b.disabled = true; }); stopRing(rq.id);
    // a free call starts by itself now: Accept is pressed once. A paid one rings when the member has paid
    const call = yes && callsOn() && !(rq.price_paise > 0) ? expectCall({ name: rq.caller_name, video: rq.kind === 'video' }, how => { shut(); if (how === false && !call.refuse) toast(t('cn.in.nocall', { name: rq.caller_name || t('cn.in.anon') }), true); }) : null;
    const r = await S.sb.rpc('call_request_respond', { p_request: rq.id, p_accept: yes });
    if (call && !r.error && r.data?.status === 'accepted') return connecting(call);
    call?.end(null); shut();
    if (r.error) return toast(/BUSY/.test(r.error.message || '') ? t('cn.in.busy') : errMsg(r.error), true);
    if (r.data?.status === 'gone') return toast(t('cn.in.gone'), true);
    if (r.data?.status === 'accepted') toast(r.data.price_paise > 0 ? t('cn.in.accepted.pay') : t('cn.in.accepted'));
  };
  // accepted: the box stays until the member's call is there (a few seconds)
  const connecting = call => {
    if (!box.isConnected) return;   // the call was faster than the answer
    clearTimeout(late); boxes.delete(rq.id); box.dataset.due = '';
    box.replaceChildren(h('div.cn-ring', { 'aria-hidden': 'true' }, icon(rq.kind === 'video' ? 'video' : 'phone')),
      h('strong', { role: 'status' }, t('cn.in.connect', { name: rq.caller_name || t('cn.in.anon') })),
      h('div.row', { style: 'gap:8px;margin-top:8px' }, h('button.btn.ghost.sm', { type: 'button', 'data-answer': 'stop', onclick: () => { call.refuse = true; shut(); } }, t('cn.cancel'))));
  };
  box.append(h('div.row', { style: 'gap:8px;margin-top:8px' },
    h('button.btn.sm', { type: 'button', 'data-answer': 'accept', onclick: () => answer(true) }, icon('phone'), t('cn.in.accept')),
    h('button.btn.ghost.sm', { type: 'button', 'data-answer': 'decline', onclick: () => answer(false) }, t('cn.in.decline'))));
  document.body.append(box); boxes.set(rq.id, shut); startRing(rq.id);
  const late = setTimeout(shut, Math.max(1000, new Date(rq.expires_at) - Date.now()));
}
async function pollRequests(n = 0) {
  // requests reach only a scholar who switched "available now" on (018); nothing to ask for otherwise
  if (!S.user || !mayAsk(n) || !isVerifiedScholar() || S.scholar?.available_now === false) return;
  const r = await S.sb.rpc('call_requests_incoming');
  if (r.error) { if (/does not exist|schema cache|PGRST202|404/.test(`${r.error.message} ${r.error.code}`)) { clearInterval(pollId); pollId = null; } return; }
  for (const [id, shut] of boxes) if (!(r.data || []).some(x => x.id === id)) shut();   // withdrawn, or answered on another device
  for (const rq of r.data || []) if (!shown.has(rq.id)) { shown.add(rq.id); requestBox(rq); }
}
// started after login (app.js); only verified scholars are asked
export function initCallRequests() {
  if (pollId) return;
  let n = 0; const ask = x => { pollRequests(x).catch(() => {}); };
  pollId = setInterval(() => ask(++n), 5000); ask(0); askWhen(() => ask(0)); readyToRing();
}
