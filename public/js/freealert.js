// "Tell me when the scholar is free" (migration 030): one notification when the scholar can take a call, asked for on the
// scholar's page or when a call was not possible; kept for 24 hours. Before 030 the button is not shown.
import { S, errMsg } from './store.js';
import { t } from './i18n.js';
import './i18n.callmore.js';
import { h, icon, toast, busy } from './ui.js';

let mine = null;   // scholars I wait for; null: not known yet, false: not available
async function load() {
  if (mine !== null || !S.user) return mine;
  const r = await S.sb.from('scholar_free_alerts').select('scholar_id,created_at');
  mine = r.error ? false : new Set((r.data || []).filter(x => Date.now() - new Date(x.created_at) < 86_400_000).map(x => x.scholar_id));
  return mine;
}
export const forgetAlerts = () => { mine = null; };
// an empty place that gets the button when it is known whether it can be used
export function freeAlert(s) {
  const box = h('span.free-alert');
  if (!S.user || s.id === S.user.id) return box;
  const paint = () => {
    const on = mine.has(s.id), b = h('button.btn.sm' + (on ? '.ghost' : ''), { type: 'button', 'data-free': on ? 'on' : 'off', 'aria-pressed': String(on) }, icon('bell'), t(on ? 'free.on' : 'free.ask'));
    b.onclick = async () => {
      busy(b, true); const r = await S.sb.rpc('free_alert_set', { p_scholar: s.id, p_on: !on }); busy(b, false);
      if (r.error) return toast(errMsg(r.error), true);
      if (r.data) { mine.add(s.id); toast(t('free.done', { name: s.display_name })); } else mine.delete(s.id);
      paint();
    };
    box.replaceChildren(b);
  };
  load().then(x => { if (x) paint(); }).catch(() => {});
  return box;
}
