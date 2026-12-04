// Two-step verification (TOTP authenticator app) - 015. Shared by the login page, the settings page and the admin page.
// The database decides what an admin may do (is_admin() needs the aal2 level once the owner switches it on);
// these screens only help the person reach that level.
import { S, errMsg } from './store.js';
import { t } from './i18n.js';
import './i18n.pages.js';
import { h, icon, toast, busy, clear } from './ui.js';

const CODE = /^\d{6}$/;
const codeInput = id => h('input', { id, type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', pattern: '[0-9]*', maxlength: 6, placeholder: '123456', style: 'max-width:160px;letter-spacing:4px;font-size:1.2rem' });
const wrongCode = e => /invalid|expired|code|422|400/i.test(e?.message || e?.code || '') ? t('mfa.bad') : errMsg(e);

// "Enter the code" form for an account that already has a verified factor. onDone runs after the session is aal2.
export function codeForm(factorId, onDone, { id = 'mfac', intro = t('mfa.login.d') } = {}) {
  const input = codeInput(id), err = h('div.err', { role: 'alert' });
  const btn = h('button.btn', { type: 'submit' }, icon('lock'), t('mfa.verify'));
  const f = h('form.card.mfa-form', { novalidate: true, onsubmit: async e => {
    e.preventDefault(); err.textContent = '';
    const c = input.value.replace(/\s/g, '');
    if (!CODE.test(c)) { err.textContent = t('mfa.bad'); input.focus(); return; }
    busy(btn, true); const r = await S.sb.auth.mfa.verify(factorId, c); busy(btn, false);
    if (r.error) { err.textContent = wrongCode(r.error); input.select(); return; }
    await onDone();
  } }, h('p', intro), h('label.f', { for: id }, t('mfa.code')), h('div.row', { style: 'gap:8px;flex-wrap:wrap' }, input, btn), err);
  setTimeout(() => input.focus(), 30);
  return f;
}

// Settings section: switch two-step verification on (QR code + first code) or off.
export async function settingsSection() {
  const box = h('section.card.set-sec.mfa-sec');
  const paint = async () => {
    clear(box).append(h('h3', icon('lock', ''), ' ', t('mfa.title')), h('p.muted.small', t('mfa.sec.d')));
    const f = await S.sb.auth.mfa.factors();
    if (f.error) { box.append(h('p.small.err', errMsg(f.error))); return; }
    const on = f.verified[0];
    if (on) {
      const off = h('button.btn.ghost.sm', { type: 'button', style: 'color:var(--danger)' }, t('mfa.remove'));
      off.onclick = async () => {
        // removing a verified factor needs the aal2 level: ask for a code first when the session is still aal1
        if (S.sb.auth.mfa.level() !== 'aal2') { clear(box).append(h('h3', t('mfa.title')), codeForm(on.id, async () => { await remove(on.id); }, { id: 'mfar', intro: t('mfa.need') })); return; }
        busy(off, true); await remove(on.id);
      };
      box.append(h('div.row', { style: 'gap:10px;align-items:center;flex-wrap:wrap' }, h('span.tag', t('mfa.on')), off));
      return;
    }
    // unfinished enrolments are removed so a new QR code can be shown
    for (const x of f.all.filter(x => x.status !== 'verified')) await S.sb.auth.mfa.unenroll(x.id);
    const start = h('button.btn.sm', { type: 'button' }, t('mfa.setup'));
    start.onclick = async () => {
      busy(start, true); const e = await S.sb.auth.mfa.enroll('Authenticator ' + new Date().toISOString().slice(0, 10)); busy(start, false);
      if (e.error) return toast(errMsg(e.error), true);
      clear(box).append(h('h3', icon('lock', ''), ' ', t('mfa.title')), h('p.small', t('mfa.setup.d')),
        e.qr ? h('img.mfa-qr', { src: e.qr, alt: 'QR code', width: 180, height: 180, style: 'background:#fff;padding:8px;border-radius:12px' }) : null,
        h('p.small.muted', t('mfa.secret'), ' ', h('code.mfa-secret', { style: 'word-break:break-all;user-select:all' }, e.secret || '')),
        codeForm(e.id, async () => { toast(t('mfa.done')); paint(); }, { id: 'mfae', intro: '' }),
        h('button.btn.ghost.sm', { type: 'button', onclick: async () => { await S.sb.auth.mfa.unenroll(e.id); paint(); } }, t('cancel')));
    };
    box.append(h('div.row', { style: 'gap:10px;align-items:center' }, h('span.tag.warn', t('mfa.off')), start));
  };
  const remove = async id => {
    const r = await S.sb.auth.mfa.unenroll(id);
    if (r.error) toast(errMsg(r.error), true); else toast(t('mfa.removed'));
    paint();
  };
  await paint().catch(e => clear(box).append(h('p.small.err', errMsg(e))));
  return box;
}
