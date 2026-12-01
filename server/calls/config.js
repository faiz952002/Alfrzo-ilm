// Calling configuration (docs/CALLING_PLAN.md 4.3), read ONLY from environment variables. Never sent to a browser
// except through publicCalls(). Values whose numbers are not decided by the owner have NO default here: when
// CALLS_PROVIDER=livekit and any of them is missing or invalid, LiveKit calls stay OFF and the reason is listed.
const str = v => (v == null ? '' : String(v).trim());
const posInt = (v, min, max) => { const s = str(v); if (!/^\d+$/.test(s)) return null; const n = Number(s); return n >= min && n <= max ? n : null; };

export function loadCallsConfig(env, base) {
  const problems = [];
  const provider = str(env.CALLS_PROVIDER).toLowerCase() === 'livekit' ? 'livekit' : 'jitsi';   // unset / unknown = jitsi (D4)
  const fallbackRaw = str(env.CALLS_FALLBACK).toLowerCase();
  const fallback = fallbackRaw === 'jitsi' ? 'jitsi' : fallbackRaw === 'none' ? 'none' : '';     // '' = not configured
  if (fallbackRaw && !fallback) problems.push('CALLS_FALLBACK must be "none" or "jitsi"; the fallback stays off');

  // rate limits and sizes (all PENDING OWNER APPROVAL - required, no default)
  const limits = {
    ipPerMin: posInt(env.CALLS_RATE_IP_PER_MIN, 1, 100000),
    authFailPerIpPerMin: posInt(env.CALLS_RATE_AUTH_FAIL_PER_IP_PER_MIN, 1, 100000),
    personPerMin: posInt(env.CALLS_RATE_PERSON_PER_MIN, 1, 100000),
    maxEntries: posInt(env.CALLS_LIMITER_MAX_ENTRIES, 100, 10000000),
  };
  const limitsReady = Object.values(limits).every(v => v !== null);

  // LiveKit
  const lkUrlRaw = str(env.LIVEKIT_URL);
  let livekitUrl = '', livekitApi = '';
  if (lkUrlRaw) {
    try {
      const u = new URL(lkUrlRaw);
      const local = ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
      if (u.protocol === 'wss:' || (u.protocol === 'ws:' && local)) {
        livekitUrl = lkUrlRaw.replace(/\/+$/, '');
        livekitApi = livekitUrl.replace(/^ws/, 'http');
      } else problems.push('LIVEKIT_URL must be a wss:// URL; LiveKit calls stay off');
    } catch { problems.push('LIVEKIT_URL is not a valid URL; LiveKit calls stay off'); }
  }
  const apiKey = str(env.LIVEKIT_API_KEY), apiSecret = str(env.LIVEKIT_API_SECRET);
  const maxParticipants = posInt(env.CALLS_MAX_PARTICIPANTS, 2, 50);           // never above the database bound (50)
  const reconcileIntervalS = posInt(env.CALLS_RECONCILE_INTERVAL_S, 1, 3600);
  const reconcileConfirm = posInt(env.CALLS_RECONCILE_CONFIRM, 1, 100);
  const roomPrefix = str(env.CALLS_ROOM_PREFIX);
  const prefixOk = /^[a-z0-9]{1,16}-$/.test(roomPrefix);                        // e.g. "prod-", "test-"

  let livekitReady = false;
  if (provider === 'livekit') {
    const missing = [];
    if (!base.supabaseReady) missing.push('SUPABASE_URL / SUPABASE_ANON_KEY');
    if (!base.serviceKeyOk) missing.push('SUPABASE_SERVICE_ROLE_KEY (room reconciler)');
    if (!livekitUrl) missing.push('LIVEKIT_URL');
    if (!apiKey) missing.push('LIVEKIT_API_KEY');
    if (apiSecret.length < 32) missing.push('LIVEKIT_API_SECRET (at least 32 characters)');
    if (maxParticipants === null) missing.push('CALLS_MAX_PARTICIPANTS (2-50)');
    if (reconcileIntervalS === null) missing.push('CALLS_RECONCILE_INTERVAL_S');
    if (reconcileConfirm === null) missing.push('CALLS_RECONCILE_CONFIRM');
    if (!prefixOk) missing.push('CALLS_ROOM_PREFIX (lower-case letters/digits ending in "-")');
    if (!limitsReady) missing.push('CALLS_RATE_IP_PER_MIN / CALLS_RATE_AUTH_FAIL_PER_IP_PER_MIN / CALLS_RATE_PERSON_PER_MIN / CALLS_LIMITER_MAX_ENTRIES');
    if (missing.length) problems.push('CALLS_PROVIDER=livekit but LiveKit calls stay OFF - missing or invalid: ' + missing.join(', '));
    else livekitReady = true;
  }
  const fallbackReady = fallback === 'jitsi' && base.supabaseReady && limitsReady;
  if (fallback === 'jitsi' && !fallbackReady) problems.push('CALLS_FALLBACK=jitsi but the fallback stays off: Supabase and the CALLS_RATE_* / CALLS_LIMITER_MAX_ENTRIES values are required');

  return {
    provider, livekitReady, fallback, fallbackReady, limits, limitsReady,
    livekit: { url: livekitUrl, api: livekitApi, apiKey, apiSecret },
    maxParticipants, reconcileIntervalS, reconcileConfirm, roomPrefix,
    tokenTtlS: 120,                                                               // D2
    problems,
  };
}

// browser-safe part only: never the API key or secret
export function publicCalls(calls) {
  return {
    FEATURES: { calls_provider: calls.livekitReady ? 'livekit' : 'jitsi', calls_fallback: calls.fallbackReady },
    LIVEKIT_URL: calls.livekitReady ? calls.livekit.url : '',
  };
}
