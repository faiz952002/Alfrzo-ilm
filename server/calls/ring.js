// An incoming call on a phone whose app is closed: the moment a call or a "call now" request starts, the devices of the
// people called get a Web Push (their browser shows it, public/sw.js). No change in the database: who is called and the
// devices they signed up (migration 022) are read with the service key; nothing of it leaves the server, and nothing is
// logged but numbers. Each call rings once. Without push keys, or if anything fails, the call itself goes on as before.
import { sendPush } from '../push/webpush.js';

const TEXT = {
  hi: { audio: 'वॉइस कॉल आ रही है', video: 'वीडियो कॉल आ रही है', group: 'ग्रुप सेशन शुरू हो गया', request: 'एक सदस्य अभी आपसे बात करना चाहता है' },
  en: { audio: 'Incoming voice call', video: 'Incoming video call', group: 'The group session has started', request: 'A member wants to talk to you now' },
  ur: { audio: 'وائس کال آ رہی ہے', video: 'ویڈیو کال آ رہی ہے', group: 'گروپ سیشن شروع ہو گیا', request: 'ایک رکن ابھی آپ سے بات کرنا چاہتا ہے' },
  ar: { audio: 'مكالمة صوتية واردة', video: 'مكالمة مرئية واردة', group: 'بدأت الجلسة الجماعية', request: 'أحد الأعضاء يريد التحدث إليك الآن' },
};
const clean = s => String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 60);
export function ringPayload({ id, what, name, until }, language) {
  const text = (TEXT[language] || TEXT.hi)[what], who = clean(name);
  return { title: `📞 ${text}`, body: who || 'Alfrzo Ilm', url: what === 'request' ? '/dashboard' : '/calls', tag: 'call-' + id, call: { until } };
}

export function ringer(cfg, { read, log = console, send = sendPush, now = () => Date.now() }) {
  const done = new Map();   // call or request -> when it rang here
  const stats = { sent: 0, failed: 0 };
  // o: { id, what: 'audio' | 'video' | 'group' | 'request', name, users: [ids] | async () => [ids], seconds }
  async function ring(o) {
    if (!cfg.push?.ready || done.has(o.id)) return stats;
    if (done.size > 500) for (const [k, at] of done) if (now() - at > 600_000) done.delete(k);
    done.set(o.id, now());
    try {
      const users = (typeof o.users === 'function' ? await o.users() : o.users).slice(0, 100); if (!users.length) return stats;
      const list = `in.(${users.join(',')})`;
      const [people, devices] = await Promise.all([read(`/rest/v1/profiles?id=${list}&suspended=eq.false&select=id,language`), read(`/rest/v1/push_subscriptions?user_id=${list}&select=user_id,endpoint,p256dh,auth&limit=500`)]);
      const lang = new Map(people.map(p => [p.id, p.language])), until = now() + o.seconds * 1000;
      await Promise.all(devices.filter(d => lang.has(d.user_id)).map(async d => {
        try { const { status } = await send(d, ringPayload({ ...o, until }, lang.get(d.user_id)), { vapid: cfg.push.vapid, subject: cfg.push.subject, ttl: o.seconds, urgency: 'high' }); if (status >= 200 && status < 300) stats.sent++; else stats.failed++; } catch { stats.failed++; }
      }));
    } catch (e) { stats.failed++; log.warn?.('calls: phone ring failed', e?.status || ''); }
    return stats;
  }
  return { ring, stats };
}
