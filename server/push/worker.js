// Push worker: every few seconds takes the queued alerts from the database (push_claim, service role only - migration
// 022) and sends each to the member's devices. Devices the push service reports as gone (404 / 410) are removed
// (push_drop). If 022 is not applied yet, the worker notices it and backs off quietly (checks again every 10 minutes).
// One round at a time; a slow or failing push service never blocks the website.
import { sendPush } from './webpush.js';
import { alertPayload } from './text.js';

export function pushWorker(cfg, { sb, vapid, log = console, send = sendPush, intervalMs = 10_000 }) {
  let timer = null, running = false, missingUntil = 0;
  const stats = { rounds: 0, sent: 0, failed: 0, dropped: 0, dbFailures: 0 };

  async function round() {
    if (running || Date.now() < missingUntil) return stats;
    running = true; stats.rounds++;
    try {
      const r = await sb.rpc('push_claim', { p_limit: 50 });
      if (!r.ok) {
        // 404 / PGRST202: function not found -> migration 022 not applied on this project yet
        if (r.status === 404 || r.data?.code === 'PGRST202') { missingUntil = Date.now() + 600_000; if (stats.dbFailures++ === 0) log.warn?.('push: migration 022 is not applied; phone alerts are off'); }
        else { stats.dbFailures++; log.warn?.('push: push_claim failed ' + r.status); }
        return stats;
      }
      const gone = [];
      for (const n of Array.isArray(r.data) ? r.data : []) {
        const payload = alertPayload(n, n.language);
        const urgency = n.type === 'call' || n.type === 'message' ? 'high' : 'normal';
        for (const dev of Array.isArray(n.devices) ? n.devices : []) {
          try {
            const { status } = await send(dev, payload, { vapid, subject: cfg.push.subject, urgency });
            if (status >= 200 && status < 300) stats.sent++;
            else { stats.failed++; if (status === 404 || status === 410) gone.push(dev.id); }
          } catch { stats.failed++; }
        }
      }
      if (gone.length) { const d = await sb.rpc('push_drop', { p_ids: gone }); if (d.ok) stats.dropped += Number(d.data) || 0; }
    } catch (e) { stats.dbFailures++; log.warn?.('push: round failed ' + (e?.message || e)); }
    finally { running = false; }
    return stats;
  }

  return {
    round, stats,
    start() { if (!timer) { timer = setInterval(round, intervalMs); timer.unref?.(); } },
    stop() { clearInterval(timer); timer = null; },
  };
}
