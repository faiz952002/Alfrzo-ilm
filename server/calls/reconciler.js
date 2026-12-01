// LiveKit room reconciler (docs/CALLING_PLAN.md 4.8): keeps the media rooms in line with the database.
// Order per sweep: LiveKit rooms -> participants -> ONE call_room_status snapshot (service role).
//   * only rooms named <CALLS_ROOM_PREFIX>c_<32 hex> are ever touched (other environments / foreign rooms never)
//   * database call failed            -> nothing is removed; only deadlines known from the last good snapshot are
//                                        enforced (monotonic clock)
//   * known = false                   -> DeleteRoom ONLY after the room was reported unknown in UNKNOWN_SWEEPS
//                                        consecutive QUALIFYING sweeps AND at least UNKNOWN_MIN_AGE_MS after the first
//                                        such report (finding S4: the call row was deleted, e.g. by an account deletion
//                                        cascade, while someone was still connected). A sweep qualifies for a room only
//                                        if listing rooms and that room's participants worked, and the database answered
//                                        with a complete, well-formed snapshot containing that room with known = false.
//                                        A database outage, an incomplete / malformed snapshot or a failed listing
//                                        RESETS the count (never counts as a confirmation). Only DeleteRoom - nothing is
//                                        ever created or granted.
//   * known and not live              -> DeleteRoom (terminal state)
//   * live, identity not allowed      -> RemoveParticipant after CALLS_RECONCILE_CONFIRM consecutive successful
//                                        snapshots
//   * identity not in the app format  -> RemoveParticipant (not issued by this server)
// One sweep at a time per process; every action is idempotent, so several instances do not conflict.
import { performance } from 'node:perf_hooks';

const ROOM = /^c_[0-9a-f]{32}$/;
// S4: N = 3 consecutive qualifying sweeps and at least 2 minutes. With the recommended 30 s interval that is ~90-120 s;
// with a very short interval the 2-minute floor still applies. A call row exists before its LiveKit room is created
// (call_join commits before /token creates the room), so a correctly configured environment never reports its own
// live room as unknown; the repetition only guards against one-off anomalies.
export const UNKNOWN_SWEEPS = 3;
export const UNKNOWN_MIN_AGE_MS = 120_000;
const IDENT = /^p_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function reconciler(cfg, { lk, roomStatus, log = console, now = () => performance.now() }) {
  const calls = cfg.calls;
  const prefix = calls.roomPrefix;
  const misses = new Map();          // `${room}|${identity}` -> consecutive successful snapshots without permission
  const deadlines = new Map();       // LiveKit room name -> monotonic ms of its known deadline
  const unknown = new Map();         // LiveKit room name -> { n: consecutive qualifying sweeps, since: monotonic ms }
  let running = false, timer = null;
  const stats = { sweeps: 0, removed: 0, deleted: 0, orphansDeleted: 0, dbFailures: 0, incomplete: 0, skipped: 0 };

  async function sweep() {
    if (running) { stats.skipped++; return stats; }
    running = true; stats.sweeps++;
    try {
      let rooms;
      try { rooms = (await lk.listRooms()).filter(n => n.startsWith(prefix) && ROOM.test(n.slice(prefix.length))); }
      catch { unknown.clear(); log.warn?.('calls reconciler: LiveKit list failed; nothing done'); return stats; }
      const present = new Map();
      for (const r of rooms) {
        try { present.set(r, await lk.listParticipants(r)); } catch { unknown.delete(r); /* skipped this time; S4 count reset */ }
      }
      for (const r of unknown.keys()) if (!present.has(r)) unknown.delete(r);
      if (!present.size) { deadlines.clear(); misses.clear(); unknown.clear(); return stats; }
      let rows = null;
      try { rows = await roomStatus([...present.keys()].map(r => r.slice(prefix.length))); } catch { rows = null; }
      if (!Array.isArray(rows)) {
        stats.dbFailures++; unknown.clear();                                   // S4: an outage never confirms anything
        // outage: only deadlines known from the last successful snapshot
        for (const r of present.keys()) {
          const d = deadlines.get(r);
          if (d !== undefined && d <= now()) { try { await lk.deleteRoom(r); stats.deleted++; deadlines.delete(r); } catch { /* next time */ } }
        }
        return stats;
      }
      const byRoom = new Map(rows.map(x => [prefix + x?.room, x]));
      // S4: a snapshot counts for unknown rooms only if it is complete and well formed: exactly one row per asked room
      const asked = new Set([...present.keys()]);
      const complete = rows.length === asked.size && byRoom.size === asked.size
        && rows.every(x => x && typeof x.room === 'string' && asked.has(prefix + x.room) && typeof x.known === 'boolean');
      if (!complete) { stats.incomplete++; unknown.clear(); }
      for (const [r, identities] of present) {
        const s = byRoom.get(r);
        if (!s || s.known !== true) {
          if (!complete || !s || s.known !== false) { unknown.delete(r); continue; }   // ambiguous: count reset
          const u = unknown.get(r) || { n: 0, since: now() };
          u.n++; unknown.set(r, u);
          if (u.n >= UNKNOWN_SWEEPS && now() - u.since >= UNKNOWN_MIN_AGE_MS) {
            try { await lk.deleteRoom(r); stats.deleted++; stats.orphansDeleted++; unknown.delete(r); } catch { /* retried after the next qualifying sweep */ }
          }
          continue;
        }
        unknown.delete(r);                                                       // known: never an orphan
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
