// LiveKit RoomService client (Twirp over HTTPS), with a short admin token per call. Field names follow LiveKit's
// public API as understood here - UNVERIFIED against the pinned server version until Stage 4.
import { adminToken } from './jwt.js';

const TIMEOUT = 8000;

export function livekitClient(calls) {
  const { api, apiKey, apiSecret } = calls.livekit;
  async function twirp(method, body, grants) {
    const token = adminToken({ apiKey, apiSecret, grants });
    const res = await fetch(`${api}/twirp/livekit.RoomService/${method}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT),
    });
    const text = await res.text(); let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    if (res.status === 404 && data?.code === 'not_found') return { ok: true, notFound: true, data };
    if (!res.ok) { const e = new Error(`livekit ${method} ${res.status}`); e.status = res.status; throw e; }
    return { ok: true, data };
  }
  return {
    // creating an existing room returns it unchanged; max_participants enforced by LiveKit
    createRoom: (name, maxParticipants) => twirp('CreateRoom', { name, max_participants: maxParticipants }, { roomCreate: true }),
    deleteRoom: name => twirp('DeleteRoom', { room: name }, { roomCreate: true }),
    listRooms: async () => ((await twirp('ListRooms', {}, { roomList: true })).data?.rooms || []).map(r => r.name),
    listParticipants: async room => ((await twirp('ListParticipants', { room }, { roomAdmin: true, room })).data?.participants || []).map(p => p.identity),
    removeParticipant: (room, identity) => twirp('RemoveParticipant', { room, identity }, { roomAdmin: true, room }),
  };
}
