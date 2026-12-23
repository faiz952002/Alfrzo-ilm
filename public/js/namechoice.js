import { S, errMsg } from './store.js';
import { t } from './i18n.js';
import { h, icon, toast, busy } from './ui.js';

// "Show my name" / "Hide my name" for bookings, calls and chats with scholars. It is the member's own privacy setting
// (profiles.default_anonymous, also in Settings): the database decides with it what the scholar gets to see
// (consultation_list, call_label, conversation list), so it counts for earlier bookings too.
export function nameChoice() {
  const box = h('div.card.name-choice');
  const paint = () => {
    const hidden = !!S.profile.default_anonymous;
    const btn = h('button.btn.sm' + (hidden ? '' : '.ghost'), { type: 'button', 'data-name-choice': hidden ? 'show' : 'hide' }, t(hidden ? 'nm.show' : 'nm.hide'));
    btn.onclick = async () => {
      busy(btn, true);
      let r; try { r = await S.sb.from('profiles').update({ default_anonymous: !hidden }).eq('id', S.user.id).select('default_anonymous').maybeSingle(); } catch (e) { r = { error: e }; }
      if (r.error || !r.data) { busy(btn, false); return toast(errMsg(r.error || {}), true); }
      S.profile.default_anonymous = r.data.default_anonymous; paint();
      toast(t(r.data.default_anonymous ? 'nm.done.hidden' : 'nm.done.shown'));
    };
    box.replaceChildren(h('div.avail-row', h('div.grow', { role: 'status' }, h('b', icon(hidden ? 'eyeoff' : 'user', 'i'), ' ', hidden ? t('nm.is.hidden') : t('nm.is.shown', { name: S.profile.display_name }))), btn),
      h('p.small.muted', t(hidden ? 'nm.hidden.d' : 'nm.shown.d')));
  };
  paint();
  return box;
}
