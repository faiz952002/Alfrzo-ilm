// The words of a phone / desktop alert - the same sentences the Notifications page shows
// (public/js/i18n.js, i18n.v2.js, i18n.callnow.js; the other languages from data/lang), in the member's language.
import { readFileSync } from 'node:fs';

const read = l => { try { return JSON.parse(readFileSync(new URL(`../../data/lang/${l}.json`, import.meta.url), 'utf8')); } catch { return {}; } };
const T = {
  ...Object.fromEntries(['ur', 'ar', 'bn', 'gu', 'mr', 'ta', 'te', 'ml', 'kn', 'or'].map(l => [l, read(l)])),
  hi: {
    'n.answer': '{scholar} ने आपके सवाल का जवाब दिया।', 'n.followed': '{scholar} ने एक नया जवाब दिया।',
    'n.status.open': 'आपका सवाल मंज़ूर हो गया और अब सबको दिख रहा है।', 'n.status.answered': 'आपके सवाल का जवाब आ गया है।',
    'n.status.rejected': 'आपका सवाल मंज़ूर नहीं हुआ।', 'n.status.pending_review': 'आपका सवाल जाँच में है।',
    'n.premium': 'आपको Premium मिल गया है। शुक्रिया!', 'n.premium.on': 'आपका Premium चालू हो गया है।', 'n.system': 'Alfrzo Ilm की तरफ़ से सूचना।',
    'n.scholar.ok': 'बधाई! आपका आलिम खाता सत्यापित हो गया है।', 'n.scholar.no': 'आपका आलिम आवेदन अभी मंज़ूर नहीं हुआ।', 'n.scholar.app': 'नया आलिम आवेदन जाँच के लिए आया है।',
    'n.message': 'आपके लिए नया संदेश आया है।', 'n.consult.confirmed': 'आपकी मशविरा बुकिंग पक्की हो गई।', 'n.consult.booked': 'आपके साथ एक नया मशविरा बुक हुआ है।', 'n.consult.cancelled': 'एक मशविरा बुकिंग रद्द हो गई।',
    'n.call.missed': '{name} की मिस्ड {kind}', 'n.call.missed.anon': 'मिस्ड {kind}', 'n.call.missed.group': 'मिस्ड ग्रुप कॉल',
    'n.call.request_missed': '{name} की कॉल रिक्वेस्ट का जवाब नहीं दिया गया', 'n.call.request_accepted': '{name} ने आपकी कॉल रिक्वेस्ट मान ली',
    'n.call.request_accepted.paid': '{name} ने आपकी कॉल रिक्वेस्ट मान ली — पेमेंट करके कॉल करें', 'n.call.request_declined': '{name} ने अभी कॉल नहीं ली',
    'n.call.request_expired': '{name} ने आपकी कॉल रिक्वेस्ट का जवाब नहीं दिया', 'n.call.scholar_free': '{name} अब कॉल के लिए फ़्री हैं', 'n.consult.note': 'आलिम ने आपकी बातचीत का नोट लिखा है।', 'n.call.someone': 'कोई सदस्य', 'n.kind.voice': 'वॉइस कॉल', 'n.kind.video': 'वीडियो कॉल',
  },
  en: {
    'n.answer': '{scholar} answered your question.', 'n.followed': '{scholar} posted a new answer.',
    'n.status.open': 'Your question was approved and is now public.', 'n.status.answered': 'Your question has been answered.',
    'n.status.rejected': 'Your question was not approved.', 'n.status.pending_review': 'Your question is under review.',
    'n.premium': 'You have been given Premium. Thank you!', 'n.premium.on': 'Your Premium is now active.', 'n.system': 'A notice from Alfrzo Ilm.',
    'n.scholar.ok': 'Congratulations! Your scholar account is verified.', 'n.scholar.no': 'Your scholar application was not approved yet.', 'n.scholar.app': 'A new scholar application is waiting for review.',
    'n.message': 'You have a new message.', 'n.consult.confirmed': 'Your consultation booking is confirmed.', 'n.consult.booked': 'A new consultation was booked with you.', 'n.consult.cancelled': 'A consultation booking was cancelled.',
    'n.call.missed': 'Missed {kind} from {name}', 'n.call.missed.anon': 'Missed {kind}', 'n.call.missed.group': 'Missed group call',
    'n.call.request_missed': 'You did not answer a call request from {name}', 'n.call.request_accepted': '{name} accepted your call request',
    'n.call.request_accepted.paid': '{name} accepted your call request - pay to start the call', 'n.call.request_declined': '{name} could not take your call now',
    'n.call.request_expired': '{name} did not answer your call request', 'n.call.scholar_free': '{name} is free for a call now', 'n.consult.note': 'The scholar wrote a note about your consultation.', 'n.call.someone': 'a member', 'n.kind.voice': 'voice call', 'n.kind.video': 'video call',
  },
};
const clip = (s, n) => { const v = String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim(); return v.length > n ? v.slice(0, n - 1) + '…' : v; };

export function alertText(n, language) {
  const L = T[language]?.['n.system'] ? T[language] : T.hi, rtl = L === T.ur || L === T.ar;
  // (a name in Latin letters is kept apart in Urdu and Arabic, as on the pages)
  const t = (k, v = {}) => (L[k] || L['n.system']).replace(/\{(\w+)\}/g, (_, x) => { const w = clip(v[x], 60); return rtl && /[a-z]/i.test(w) ? `\u2068${w}\u2069` : w; });
  const d = n.data && typeof n.data === 'object' ? n.data : {};
  if (n.type === 'answer') return t('n.answer', { scholar: d.scholar || '' });
  if (n.type === 'followed') return t('n.followed', { scholar: d.scholar || '' });
  if (n.type === 'message') return t('n.message');
  if (n.type === 'consult') return t('n.consult.' + (['confirmed', 'booked', 'cancelled', 'note'].includes(d.msg) ? d.msg : 'confirmed'));
  if (n.type === 'status') return t('n.status.' + (['open', 'answered', 'rejected', 'pending_review'].includes(d.status) ? d.status : 'open'));
  if (n.type === 'call') {
    const kind = t(d.video ? 'n.kind.video' : 'n.kind.voice');
    if (d.msg === 'missed') return d.group ? t('n.call.missed.group') : d.name ? t('n.call.missed', { kind, name: d.name }) : t('n.call.missed.anon', { kind });
    const name = d.name || t('n.call.someone');
    if (d.msg === 'request_accepted' && d.paid) return t('n.call.request_accepted.paid', { name });
    if (['request_missed', 'request_accepted', 'request_declined', 'request_expired', 'scholar_free'].includes(d.msg)) return t('n.call.' + d.msg, { name });
    return t('n.call.missed.anon', { kind });
  }
  if (d.msg === 'premium_granted') return t('n.premium');
  if (d.msg === 'premium_activated') return t('n.premium.on');
  if (d.msg === 'scholar_approved') return t('n.scholar.ok');
  if (d.msg === 'scholar_rejected') return t('n.scholar.no');
  if (d.msg === 'scholar_application') return t('n.scholar.app');
  return t('n.system');
}

// Where a tap on the alert opens: only a path on this site (old "#/q/<id>" links included), otherwise /notifications.
export function alertLink(link) {
  let p = String(link || '');
  if (p.startsWith('#/')) p = p.slice(1);
  return /^\/(?!\/)[A-Za-z0-9_\-/.?=&%]{0,300}$/.test(p) && !p.includes('..') ? p : '/notifications';
}

export const alertPayload = (n, language) => ({ title: 'Alfrzo Ilm', body: alertText(n, language), url: alertLink(n.link), tag: 'n-' + n.notification_id });
