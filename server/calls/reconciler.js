// LiveKit room reconciler (docs/CALLING_PLAN.md 4.8): keeps the media rooms in line with the database.
// Order per sweep: LiveKit rooms -> participants -> ONE call_room_status snapshot (service role).
//   * only rooms named <CALLS_ROOM_PREFIX>c_<32 hex> are ever touched (other environments / foreign rooms never)
//   * database call failed            -> nothing is removed; only deadlines known from the last good snapshot are
//                                        enforced (monotonic clock)
//   * known = false                   -> nothing (never "may be deleted")
//   * known and not live              -> DeleteRoom (terminal state)
//   * live, identity not allowed      -> RemoveParticipant after CALLS_RECONCILE_CONFIRM consecutive successful
//                                        snapshots
//   * identity not in the app format  -> RemoveParticipant (not issued by this server)
// One sweep at a time per process; every action is idempotent, so several instances do not conflict.
import { performance } from 'node:perf_hooks';

const ROOM = /^c_[0-9a-f]{32}$/;
const IDENT = /^p_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function reconciler(cfg, { lk, roomStatus, log = console, now = () => performance.now() }) {
  const calls = cfg.calls;
  const prefix = calls.roomPrefix;
  const misses = new Map();          // `${room}|${identity}` -> consecutive successful snapshots without permission
  const deadlines = new Map();       // LiveKit room name -> monotonic ms of its known deadline
  let running = false, timer = null;
  const stats = { sweeps: 0, removed: 0, deleted: 0, dbFailures: 0, skipped: 0 };

  async function sweep() {
    if (running) { stats.skipped++; return stats; }
    running = true; stats.sweeps++;
    try {
      let rooms;
      try { rooms = (await lk.listRooms()).filter(n => n.startsWith(prefix) && ROOM.test(n.slice(prefix.length))); }
      catch { log.warn?.('calls reconciler: LiveKit list failed; nothing done'); return stats; }
      const present = new Map();
      for (const r of rooms) {
        try { present.set(r, await lk.listParticipants(r)); } catch { /* this room is skipped this time */ }
      }
      if (!present.size) { deadlines.clear(); misses.clear(); return stats; }
      let rows = null;
      try { rows = await roomStatus([...present.keys()].map(r => r.slice(prefix.length))); } catch { rows = null; }
      if (!Array.isArray(rows)) {
        stats.dbFailures++;
        // outage: only deadlines known from the last successful snapshot
        for (const r of present.keys()) {
          const d = deadlines.get(r);
          if (d !== undefined && d <= now()) { try { await lk.deleteRoom(r); stats.deleted++; deadlines.delete(r); } catch { /* next time */ } }
        }
        return stats;
      }
      const byRoom = new Map(rows.map(x => [prefix + x.room, x]));
      for (const [r, identities] of present) {
        const s = byRoom.get(r);
        if (!s || s.known !== true) continue;                                    // unknown: never touched
        if (s.live !== true) { try { await lk.deleteRoom(r); stats.deleted++; } catch { /* retried next sweep */ } deadlines.delete(r); continue; }
        if (Number.isFinite(s.seconds_remaining)) deadlines.set(r, now() + s.seconds_remaining * 1000);
        const allowed = new Set((s.allowed_participants || []).map(id => 'p_' + id));
        for (const ident of identities) {
          const k = `${r}|${ident}`;
          if (!IDENT.test(ident)) { try { await lk.removeParticipant(r, ident); stats.removed++; } catch { /* next time */ } continue; }
          if (allowed.has(ident)) { misses.delete(k); continue; }
          const n = (misses.get(k) || 0) + 1; misses.set(k, n);
          if (n >= calls.reconcileConfirm) { try { await lk.removeParticipant(r, ident); stats.removed++; misses.delete(k); } catch { /* next time */ } }
        }
      }
      for (const k of misses.keys()) { const [r, i] = k.split('|'); if (!(present.get(r) || []).includes(i)) misses.delete(k); }
      for (const r of deadlines.keys()) if (!present.has(r)) deadlines.delete(r);
      return stats;
    } finally { running = false; }
  }

  return {
    sweep, stats,
    start() { if (!timer) { timer = setInterval(() => { sweep().catch(() => {}); }, calls.reconcileIntervalS * 1000); timer.unref(); } },
    stop() { if (timer) clearInterval(timer); timer = null; },
  };
}
