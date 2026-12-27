// The language of the app, chosen anywhere: a button in the header of every page, in the side menu, on the profile, and in
// the popups of the Quran and hadith books (langChip). The page is drawn again in the new language at the same place; the
// translation shown under verses and hadith goes with it, unless "Arabic only" was chosen. Kept on this device, and with
// the account when signed in (S.setAppLang in app.js).
import { t, getLang } from './i18n.js';
import { h, icon, modal } from './ui.js';
import { S } from './store.js';

export const LANGS = [['en', 'English', 'EN'], ['hi', 'हिन्दी', 'हि'], ['ur', 'اردو', 'اُر'], ['ar', 'العربية', 'عر']];
export const langCode = () => LANGS.find(([c]) => c === getLang())[2];

// the four languages, each in its own letters
export const langRow = pick => h('div.lang-row', { role: 'group', 'aria-label': t('lang.title') }, LANGS.map(([c, name]) =>
  h('button', { type: 'button', lang: c, 'data-lang': c, 'aria-pressed': String(c === getLang()), onclick: () => pick(c) }, name)));

export function langSheet() {
  modal((sheet, close) => {
    sheet.classList.add('lang-sheet');
    sheet.append(h('div.qn-shead', h('h2', icon('globe'), t('lang.pick')), h('button.iconbtn.sm', { type: 'button', 'aria-label': t('qn.close'), onclick: close }, icon('x'))),
      langRow(c => { close(); S.setAppLang(c); }), h('p.small.muted', t('lang.note')));
    requestAnimationFrame(() => sheet.querySelector('[aria-pressed=true]')?.focus());
  });
}

// the same choice inside a popup: a small button in its heading opens the four languages below it. The popup named by
// "key" is opened again in the new language once the page behind it is drawn (takeReopen, js/openbook.js).
let reopen = null;
export const takeReopen = () => { const k = reopen; reopen = null; return k && k.path === location.pathname && Date.now() - k.at < 15000 ? k.key : null; };
export function langChip(close, key) {
  let row = null;
  const b = h('button.lang-chip', { type: 'button', 'aria-label': `${t('lang.pick')}: ${t('lang.cur')}`, 'aria-expanded': 'false', onclick: () => {
    if (row) { row.remove(); row = null; } else {
      row = langRow(c => { if (c === getLang()) return b.click(); reopen = { key, at: Date.now(), path: location.pathname }; close(); S.setAppLang(c); });
      b.closest('.qn-shead').after(row);
    }
    b.setAttribute('aria-expanded', String(!!row));
  } }, icon('globe'), h('span', langCode()));
  return b;
}

// the translations and the tafsir chosen earlier: the ones of the new language are shown from now on. "Arabic only" stays.
const read = k => { try { return localStorage.getItem(k); } catch { return null; } };
const drop = k => { try { localStorage.removeItem(k); } catch { /* storage blocked */ } };
export function followLang(code) {
  if (read('alfrzo.quran.tr') !== 'none') drop('alfrzo.quran.tr');      // without a choice: the one of the app's language
  drop('alfrzo.quran.tafsir');
  try {
    const K = 'alfrzo.hadith.book', x = JSON.parse(read(K) || '{}') || {}, id = { hi: 'he-hi', en: 'he-en' }[code];   // the ids of data/hadith/tr.json
    if (!x.tr || (x.tr === 'none' && !x.trBack)) return;
    if (id) { x.tr = id; delete x.trBack; } else if (code === 'ar') { x.tr = 'none'; x.trBack = true; } else return;    // Urdu: there is none yet, the one shown stays
    localStorage.setItem(K, JSON.stringify(x));
  } catch { /* storage blocked or unreadable: nothing to change */ }
}
