# Alfrzo Ilm – In-app calling (LiveKit): Phase 2 architecture and implementation plan

Status: **Stage 1 done; Stage 2 decisions D1–D5 documented, Stage 2 implementation NOT approved.** Branch
`feature/calling-livekit` (from `integration-release-v1` @ `969078d`), pushed for CI only: last CI-tested commit `03ea281`,
GitHub Actions run #27 green (3/3 jobs). Nothing merged or deployed; no production SQL. Migrations 009 and 010 are
**not applied on production** (production is at 008). Confirmed database security decisions for the planned
migrations 011 / 012: section 11 (design only – **not implemented, not approved for implementation**).

## 1. Approved rules (owner decision 1) and how they are enforced

| # | Rule | Where it is enforced |
|---|---|---|
| 1 | A client can call only the scholar of their own confirmed booking | `call_start()` checks `auth.uid()` is that booking's client or scholar |
| 2 | A scholar can call only clients with valid confirmed bookings with them | same function, same booking |
| 3 | Calls start from the consultation / its chat | `call_start(p_consultation, …)` takes a booking id, nothing else; buttons only in the booking chat and "My bookings" |
| 4 | Cancelled, expired, unconfirmed bookings never allow calls | `consultation_callable()`: status `confirmed`, time window 10 min before start → 15 min after end; re-checked at every token request (`call_join()`) |
| 5 | Paid bookings need a verified payment | `consultation_callable()`: price 0, or a `payments` row `purpose='consultation'`, `status='paid'` (a refunded payment no longer counts) |
| – | A booking's kind is respected | `chat` bookings never become calls; `audio` → voice only; `video` → voice or video |
| 6 | Only scholars and admins create group calls | `group_host_ok()`: `is_scholar()` (verified, not suspended, from 002) or `is_admin()` + not suspended; re-checked at every host action (invite, remove, start); members cannot join a suspended host's call |
| 7 | Group members explicitly invited and authorised for the same session | host invites **through one of their own confirmed/completed bookings** (never by user id, also for admins); the client must **accept**; only accepted members get media access; a removed member is never re-invited; nothing can be accepted in a cancelled / ended / finished session |
| 8 | No mixing of unrelated users/bookings | each group belongs to one host's session; a call never pulls in anyone who has not accepted that session |
| 9 | Anonymity and privacy kept | other people are shown with the existing chat rule (scholar by name; client only if they do not keep questions anonymous), media identities are random per call, no user ids reach the browser, contact-info filter on session titles. **Group calls are voice only: no camera permission for anyone in a group call – not the host, not an admin** (enforced in the database by migration 009 and in every server token, section 4.1 safeguard 1) |

Suspended accounts cannot call. Group sessions are **free** in this version (paid group seats would need a new
payment flow – kept out on purpose, rule 5).

## 2. Architecture

```
Browser (existing app, plain JS)                    Node server (existing, no new npm packages)          Supabase (existing)
 ├─ public/js/call.js  call screen + LiveKit room     ├─ POST /api/v1/calls/token    ─┐                   ├─ call_join(call)  (RLS / auth.uid())
 ├─ public/vendor/livekit-client.umd.js (pinned)      ├─ POST /api/v1/calls/remove    ├─ verify login (/auth/v1/user)
 ├─ polls rpc call_incoming() every 4 s while open    ├─ POST /api/v1/calls/end       │  then DB function with   ├─ calls, call_participants,
                                                      ├─ POST /api/v1/calls/fallback ─┘
 └─ rpc call_start / call_answer / call_hangup …      └─ signs LiveKit JWT (HS256, node:crypto)  the user's token  ├─ group_sessions, …members
                     │                                         │  RoomService RemoveParticipant / DeleteRoom
                     └──────── WebRTC media (wss + UDP/TCP/TURN) ─────────►  LiveKit Cloud (TEST project first)
```

* **Media:** LiveKit Cloud (SFU, built-in STUN/TURN incl. TURN/TLS on 443). Self-hosting later = change `LIVEKIT_URL` + keys.
* **Signalling / state:** the database is the source of truth (ringing → active → ended / missed / declined / cancelled).
  LiveKit room events give the live view (who is connected, speaking, muted).
* **Incoming calls:** while the app is open and the person is logged in, `call_incoming()` is checked every 4 s
  (same approach as chat; no websocket exists in the app today). Supabase Realtime can replace polling later.
* **Provider and fallback (decision D4, section 4):** `CALLS_PROVIDER=jitsi` is the default; LiveKit is used only when
  `CALLS_PROVIDER=livekit` is set explicitly **and** `LIVEKIT_*` is configured. Otherwise the server reports LiveKit calls as off and the app keeps the existing
  Jitsi "Join" link exactly as today.

## 3. Database – migration 009 (draft, additive only)

| Object | Purpose |
|---|---|
| `group_sessions` | host, title, **voice only** (`video` is always false in this version: `check (video = false)`), start, duration, capacity (2–50), status |
| `group_session_members` | invited / accepted / declined / removed, with the booking that authorised the invitation |
| `calls` | room name (random, unguessable), voice/video, origin = exactly one of booking **or** group session, host, status, times |
| `call_participants` | per person: host/guest, ringing / joined / declined / missed / left / removed, times |
| `notifications.type` | adds `'call'` (missed call, group invitation) |
| functions | `call_start`, `call_answer`, `call_hangup`, `call_join` (token gate), `call_incoming`, `call_state`, `call_end_all`, `call_remove`, `group_session_create/invite/respond/remove`, `group_call_start`, `call_fallback_room` (Jitsi room under the same booking rules), `admin_get_settings`, `admin_set_setting` (admin only); internal: `call_label`, `consultation_callable`, `call_housekeeping` (45 s → missed, window over → ended), `group_host_ok`, `setting_bool`, `setting_int`, `setting_spec`, `setting_valid` |
| views | `call_history`, `group_session_list` (only my rows) |

* No client can read or write the 4 tables directly (`revoke all`); everything goes through the functions, which
  take the person from `auth.uid()`. Busy check, one live call per person, 6 calls / 10 min per caller.
* No tokens, keys or secrets are stored.
* Guard: `MISSING_PREVIOUS` before 008, `ALREADY_APPLIED` on a second run, one transaction.

**Checked by `tests/db7.test.mjs` (11 tests) and `tests/db8.test.mjs` (8 tests) on disposable databases, locally and in GitHub Actions (run #27):** stranger / chat booking / cancelled / unpaid paid booking /
booking in 3 days → refused; client → scholar call works; anonymous client stays anonymous; busy refused; stranger
and un-answered token requests refused; direct table read/insert refused; plain user cannot create a group; invite
through a cancelled booking refused; member must accept before joining; late acceptance joins the running call;
uninvited user refused; non-host cannot end for all; host removes a member who then cannot rejoin; 45-s missed call
+ notification; visitors cannot run any call function. All other database tests also pass with 009 applied.
Done in Stage 1: health-check expectations for 009 (rows 1, 2, 3, 4, 5, 9, 13, 16 – see `docs/STAGE1_REPORT.md`) and
`tests/db7.test.mjs` / `tests/db8.test.mjs`.

## 4. Server – Stage 2 (decisions D1–D5)

Decisions D1–D5 and the safeguards below were approved by the owner **for documentation** on 2026-11-29.
**Stage 2 implementation is NOT approved yet** – it needs a separate approval. Stage 2 is server code only: no
database migration, no browser call screen, no real LiveKit connection (LiveKit is mocked in every Stage 2 test).

### 4.1 Decisions

| # | Decision |
|---|---|
| D1 – payment safety | `server/payments.js` is **not modified**. No payment, refund or payment-related behaviour changes. The calling endpoints get their **own** helpers (login check, body reading, rate limit) in new files; payment code does not use them. |
| D2 – token lifetime | The LiveKit JWT lives **120 seconds**. The browser renews it through the same token endpoint before it expires. **Every** request – first token and every renewal – runs `call_join()` again as that person, so the booking rules, the person's membership of the call and its state are checked again each time; a refused check returns no token. |
| D3 – endpoints | Exactly four: `POST /api/v1/calls/token`, `POST /api/v1/calls/end`, `POST /api/v1/calls/remove`, `POST /api/v1/calls/fallback`. |
| D4 – feature flags | `CALLS_PROVIDER` = `jitsi` (default) \| `livekit`. LiveKit only through explicit configuration (`CALLS_PROVIDER=livekit` and all `LIVEKIT_*` set); anything else behaves as `jitsi`. `CALLS_FALLBACK` controls the fallback (section 4.3). The browser receives only the public `FEATURES` values and `LIVEKIT_URL`. `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` stay on the server. |
| D5 – maintenance mode | `MAINTENANCE_MODE` is **not part of Stage 2**. It needs its own future review and approval. |

**Non-negotiable safeguards**

1. Group calls **never** get camera permission – not for the host, not for an admin.
2. Camera permission only for an eligible **one-to-one video booking** (`camera_allowed` from `call_join()`).
3. Production calling stays **OFF by default** (`CALLS_PROVIDER` unset = `jitsi`, the behaviour of today).
4. **No new database migration** in Stage 2 (it uses the functions of 009).
5. **No payment or refund code changes.**
6. LiveKit secrets never appear in the browser configuration, in any API response or in any log.

### 4.2 Endpoints

Common to all four: `POST` only; `Authorization: Bearer <user session>` verified with Supabase (`/auth/v1/user`); the
database function runs **with the person's own token** (RLS / `auth.uid()`), never with the service key; the server
never takes a user id, room, identity or permission from the browser; body at most 4 KB; ids must be UUIDs; a rate limit
per person and endpoint – **the exact limit is PENDING OWNER APPROVAL** (no value is assumed); any refusal is a 4xx
without details from the database.

| Endpoint | Body | Checks | Does |
|---|---|---|---|
| `/api/v1/calls/token` | `{call_id}` | login; `call_join(call_id)` as that person – at the first request **and at every renewal** (D2) | returns `{url, token, expires_in: 120}`: room = that call's room only; identity = HMAC of the participant row (no user id); name = privacy label; publish = microphone, + camera **only** when `camera_allowed` (1:1 video booking; never a group); no room-admin, no hidden participant, no data publishing |
| `/api/v1/calls/end` | `{call_id}` | login; `call_end_all()` (host only) | LiveKit `DeleteRoom` (mocked in Stage 2) |
| `/api/v1/calls/remove` | `{call_id, participant}` | login; `call_remove()` (host only, a guest of that call) | LiveKit `RemoveParticipant` (mocked in Stage 2); the removed person's next renewal is refused by `call_join()` |
| `/api/v1/calls/fallback` | `{consultation_id, video}` | login; `call_fallback_room()` – the same booking rules as a call | returns the Jitsi room only when `CALLS_FALLBACK=jitsi` and the person may call; never for a group session |

Start / answer / hang-up go straight from the browser to the database functions (same as chat and booking today);
the server is only needed for the LiveKit token, ending / removing in LiveKit and the fallback room.

Without migration 009 on the database (production today) the endpoints answer "calls off" (4xx/503) instead of
failing; with the default `CALLS_PROVIDER=jitsi` nothing calls the 009 functions at all.

### 4.3 Configuration (server only; never in GitHub, never in chat)

| Variable | Values / example | Notes |
|---|---|---|
| `CALLS_PROVIDER` | `jitsi` (default) \| `livekit` | unset or unknown = `jitsi`; production stays `jitsi` until a separate approval |
| `CALLS_FALLBACK` | `none` \| `jitsi` – **default PENDING OWNER APPROVAL** (proposed: `none`; not decided) | whether `/api/v1/calls/fallback` may return a Jitsi room (1:1 bookings only) |
| `LIVEKIT_URL` | `wss://<project>.livekit.cloud` | public; the only LiveKit value the browser receives |
| `LIVEKIT_API_KEY` | `API…` | **server only** |
| `LIVEKIT_API_SECRET` | – | **secret, server only**; never in `config.js`, a response or a log |
| `CALLS_MAX_PARTICIPANTS` | value **PENDING OWNER APPROVAL** | server cap for group calls, set from the LiveKit plan and never above it. Proposed (pending confirmation): the lower of this value and the database setting `groups.max_capacity` (2–50, migration 009) applies |

The browser's `config.js` gets only `FEATURES` (e.g. which provider is active, whether the fallback is on) and
`LIVEKIT_URL`. With no calling variables set, `config.js` stays as today apart from the `FEATURES` defaults.

**Security headers** change only when `CALLS_PROVIDER=livekit`: `Permissions-Policy` camera/microphone `(self)`, CSP
`connect-src` + the LiveKit host (wss/https), `media-src blob:`. By default the headers stay exactly as today
(`camera=(), microphone=()`).

### 4.4 Likely files

New: `server/calls/service.js`, `server/calls/jwt.js` (HS256 with `node:crypto`, no npm package),
`server/calls/providers/jitsi.js`, `server/calls/providers/livekit.js`, `server/calls/http.js` (helpers for the calling
endpoints only – D1), `server/features.js`. Changed: `server/config.js`, `server/server.js` (routes),
`server/security.js` (conditional headers), `tests/server.test.mjs` or a new calls test file.
**Not changed:** `server/payments.js`, payment / refund behaviour, `supabase/migrations/*`, browser files.

### 4.5 Stage 2 tests (all with LiveKit mocked; nothing connects to LiveKit)

| Test | Proves |
|---|---|
| A1 | all existing server tests still pass |
| A2 | payment regression: payment endpoints answer exactly as before (D1) |
| A3 | token: room, identity, grants and 120-second expiry exactly as in 4.2 |
| A4 | room, identity or permissions sent by the browser are ignored |
| A5 | no login → 401; someone else's call → 403; removed member, ended call, refunded or expired booking → renewal refused |
| A6 | an expired token is not accepted / not renewed without a new database check |
| A7 | `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` appear in no `config.js`, response or log line |
| A8 | fallback: `none` → no room; `jitsi` → room only for an authorised 1:1 booking; group → never (the default value is PENDING OWNER APPROVAL, section 4.3) |
| A10 | `jitsi` and `livekit` providers follow the same rules |
| A11 | a group token never has camera permission – host and admin included |
| A12 | camera only for an eligible one-to-one video booking |
| H | headers: default exactly as today; `livekit` exactly the documented change |
| R | rate limit (value PENDING OWNER APPROVAL; the test uses the approved value), 4 KB body limit, UUID check; database without 009 → "calls off", no crash |

Plus the full regression (database suites, migrations, browser 29/0/0, cleanup audit, CI emulation) and a real GitHub
Actions run after an approved push. (A9 belonged to `MAINTENANCE_MODE` and is dropped with D5.)

### 4.6 Stage 2 risks

| Risk | Protection |
|---|---|
| a token with the wrong room or a camera in a group | the server alone sets every field; A3, A4, A11, A12 |
| a removed member returns with an old token | 120-second lifetime, full `call_join()` check at every renewal (A5, A6); the real behaviour on LiveKit is proven only in Stage 4 |
| secret leak | server environment only; A7 |
| payments affected | D1 – `server/payments.js` untouched; A2 |
| headers loosened by default | H – default byte-identical to today |
| production database without 009 | default `jitsi` calls no 009 function; R |

Rollback of Stage 2: nothing is switched on by default and there is no migration, so there is nothing to undo in the
database. Before a merge: revert the commit. After a later deploy (separate approval): leave / set
`CALLS_PROVIDER=jitsi` or roll back the Render deploy.

### 4.7 Stage 2 versus Stage 4

| | Stage 2 (server) | Stage 4 (real calls) |
|---|---|---|
| LiveKit | mocked; no network connection | the LiveKit **TEST** project (section 8) |
| Keys | none needed | `LIVEKIT_TEST_*` in the owner's personal environment |
| Proves | token contents, permission checks, refusals, headers, no secret leak | real connect / renew / remove / end, voice and video, reconnect |

No statement "calls work" is made after Stage 2 – only after the Stage 4 real-call tests.

## 5. Browser

* `public/js/call.js` – one call screen (overlay) used everywhere: outgoing (calling…/ringing), incoming (accept /
  decline), active voice (timer, mute, speaker), active video (camera on/off, switch front/back where supported,
  self preview, full screen; one-to-one video bookings only), group (**voice only – no camera controls at all**; names /
  avatars, active speaker, participant list, host: remove / end for all),
  reconnecting banner, audio-only fallback when the camera is not available, busy / declined / missed messages.
  Video: preview before joining; adaptive stream + dynacast + simulcast; 720p max, lower on poor networks.
  Clean-up on every exit: room disconnect, all tracks stopped, listeners and timers removed.
* Entry points: booking chat header (voice / video buttons when the booking allows it), "My bookings" (replaces the Jitsi
  link only when calls are on), `/calls` page (history + group sessions: create, invite from my bookings, accept, start/join).
* Incoming-call check every 4 s while open (paused when the tab is hidden), ringtone with the page's sound permission.
* Library: `livekit-client` **2.x pinned**, copied into `public/vendor/` (no CDN), loaded only when a call screen opens.

## 6. Configuration

See section 4.3 (decision D4). Production keys are added later, separately, in Render – only with the owner's approval.

## 7. Testing plan

| Level | What | Needs |
|---|---|---|
| Database (`db7`) | every rule in section 1, RLS, cross-user access, busy, missed, group membership, host-only actions | local Postgres ✅ |
| Server (Stage 2) | tests A1–A8, A10–A12, H, R of section 4.5 (LiveKit mocked) | none ✅ |
| Browser (mock LiveKit) | all screens and states, buttons only when allowed, clean-up, Jitsi fallback, phone layout | none ✅ |
| **Real calls** | 2 browsers with fake camera/mic → LiveKit **TEST** project: voice, video, toggles, reconnect, group join/leave/remove/end | **TEST project keys available to the test server** (see 8) |
| Devices | Android Chrome + desktop, by the owner, on a preview | owner |
| Regression | all existing suites (last local run, commit `03ea281` content: server 35; database 131 = db 19, db3 12, db4 12, db5 13, db6 7, db7 11, db8 8, db9 6, contact 4, guard 33, browserci 6; migration scenarios all passed; browser 29/0/0) | ✅ |

No statement "calls work" will be made before the real-call tests have connected to LiveKit.

## 8. How the TEST project keys reach the tests (no chat, no GitHub)

LiveKit tokens are **signed** with the secret, so the secret must be inside the test server's environment.
The owner adds, in this cloud environment's settings (**a personal environment for this repository, not the shared
Default**): `LIVEKIT_TEST_URL`, `LIVEKIT_TEST_API_KEY`, `LIVEKIT_TEST_API_SECRET` (TEST project only). A new session
picks them up. Production keys are added later, separately, in Render – only with the owner's approval.

## 9. Browser / OS limits (will be documented in the app's help)

* Ringing (built 2026-12-26): an open page rings with the ringtone chosen in Settings (`public/js/ring.js`, 20 tones made in
  the browser by `public/js/ringtones.js`), vibrates, and stops when the call is answered, declined, withdrawn or answered on
  another device; behind another tab it goes on asking (every 12 s, half an hour). A phone whose app is closed gets a Web
  Push the moment a call or a "call now" request starts (`server/calls/ring.js`, `POST /api/v1/calls/ring`, `public/sw.js`),
  if the member switched phone alerts on: that alert has the phone's own sound, a web app cannot choose it.
  Own ringtones (built 2026-12-27, `public/js/ringown.js`): a member chooses a sound file or a video of the phone, listens and
  chooses where it begins; 30 s of it are cut out in the browser and kept on that device only (IndexedDB `alfrzo-ring`, at
  most 10). Nothing is sent to the server. Files up to 60 MB; longer than 12 minutes only as MP3 (its frames are cut
  without decoding all of it). If the sound is lost (browser data cleared), the usual ringtone rings.
  (Before: Incoming calls ring only while Alfrzo Ilm is open in a tab. Background ringing would need Web Push (optional, later,
  with explicit permission) and still does not work reliably on every phone (iOS Safari: only for an installed web
  app, iOS 16.4+). Booked consultations have a fixed time, so both sides are expected to have the app open.)
* Speaker selection: desktop Chrome/Edge; on most phones the OS decides (earpiece/speaker/Bluetooth).
* Camera switching: phones with front/back cameras.
* Render free plan sleeps: the first token request after a pause can take ~1 min.

## 10. Stages (each one reviewable; nothing pushed without approval)

1. **Done:** migration 009 final + health check + `db7` / `db8` tests (record: `docs/STAGE1_REPORT.md`).
2. Server (section 4, decisions D1–D5): calling helpers, `FEATURES` / `CALLS_PROVIDER` / `CALLS_FALLBACK`, JWT signing
   (120 s, renewal re-checked), the 4 `/api/v1/calls/*` endpoints, conditional security headers, tests A1–A12 (no A9).
   No migration, no payment change, LiveKit mocked. **Done** (`3924b94`, section 12).
3. Browser: vendor library, `call.js`, entry points, `/calls` page, translations, mock-LiveKit browser tests.
   **Done** (`f45042c`, section 12).
4. Real-call tests against the LiveKit TEST project (needs section 8), fixes.
5. Full regression, security review, docs (env vars, deploy, rollback), report.
Deploy steps (later, each with a separate approval): run 009 in Supabase → add LiveKit **production** keys in Render →
merge → switch on with `CALLS_PROVIDER=livekit` (until then production stays on Jitsi).
Rollback: set `CALLS_PROVIDER=jitsi` (or remove it) / remove the `LIVEKIT_*` variables in Render (LiveKit calls switch
off, Jitsi returns) or roll back the deploy;
009 tables can stay (unused) – nothing else depends on them.
Migration 010 (contact-info digits) is **separate from calling**: it can run only after 009 (it refuses with
`MISSING_PREVIOUS` otherwise) and needs its own explicit approval – see `docs/DATABASE_MIGRATIONS.md`.

## 11. Confirmed database security decisions (planned migrations 011 / 012)

Owner-confirmed design decisions, recorded on 2026-11-29. **Design only:** migrations 011 and 012 are **not written,
not tested and not approved for implementation**; implementing them (Stage 1b) needs a separate written approval.

### 11.1 Why 011 is needed (verified defect in 009)

In migration 009 a **suspended group member** is not stopped: `group_session_respond`, `group_call_start`,
`call_answer` and the group branch of `call_join` check only the **host's** suspension, not the member's own
(009 lines 370–381, 396–414, 281–298, 473–483). This breaks "Suspended accounts cannot call" (section 1). One-to-one
calls are not affected (`consultation_callable` checks both people). Found by reading the code and confirmed by the
E1c test run (section 11.5: the suspended member received a `call_join` result).
Migration 009 itself is **not edited** – the fix is a forward migration (011).

### 11.2 Confirmed decisions

| # | Decision |
|---|---|
| Predicate volatility | The shared authorisation predicate `call_participant_allowed(uuid)` is **`STABLE`**, not `VOLATILE`. |
| Mandatory call order | Inside `call_join`: (1) housekeeping, (2) late-join insertion, (3) participant reactivation, then (4) the predicate in a **separate SQL statement**. The predicate must **never** be evaluated in the same SQL statement or CTE that performs those changes. Implementation and tests must keep this separation. |
| Evidence for the above (E0) | Run on a disposable local PostgreSQL **16.15**: a `STABLE` function (SQL and PL/pgSQL) called in a separate statement saw the earlier `INSERT`, the changes of a `PERFORM`ed function and a later `UPDATE`, under READ COMMITTED, REPEATABLE READ and SERIALIZABLE; inside the **same** statement (data-modifying CTE) it did **not** see the change. |
| OD1b – dependency | Migration 011 requires **009, not 010** (it only replaces 009 functions). Planned technical order: 008 → 009 → 011 → 012 and 009 → 010. |
| OD7 – 012 security | Migration 012 (`call_room_status(text[])`) uses **`SECURITY DEFINER`**. |
| OD16 – incoming calls | Migration 011 also covers `call_incoming`, so suspended users do not receive incoming calls. |
| OD17 – deadline | Deadline checks are **strict** (`now() < deadline`): at the exact deadline the call is no longer allowed. |
| `row_security = off` (012 only) | Approved **only together with** explicit checks of the expected function owner, `SECURITY DEFINER`, the pinned `search_path` and the execute ACL; an unexpected owner or privilege must make the migration fail. `row_security = off` alone is **not** an owner protection, and no unnecessary superuser privileges are used. |
| Groups | Group calls stay **voice only**: no camera permission for anyone in a group call, host and admin included. |

### 11.3 Still open (not decided)

*Recorded before implementation; the current status is in section 12.*

* **E1c** – behaviour with concurrent sessions and simultaneous commits: verified on 009 / PostgreSQL 16.15 within the
  forceable lock wait points (section 11.5); the 011 / 012 cases and PostgreSQL 17 are not verified.
* **PostgreSQL 17** (production, assumed) – compatibility of the E0 result: not verified.
* Exact LiveKit token claims, permission defaults, reconnection and revocation behaviour: **UNVERIFIED**.
* Exact pinned `livekit-client` version.
* `CALLS_FALLBACK` default, all rate-limit values, `CALLS_MAX_PARTICIPANTS`, limiter maximum entries:
  **PENDING OWNER APPROVAL** (sections 4.2 and 4.3).
* All other proposals from the security reviews (reconciler, identity scheme, further owner decisions) remain
  proposals until separately approved.

### 11.4 E1c test design – concurrent sessions

Test of behaviour under concurrent sessions and simultaneous commits. Implemented in `tests/e1c.test.mjs` (not part
of `npm run test:db` or CI); results in section 11.5.

**Facts from the code (009 / 007 / test tools):**

* Row locks (`for update`): `call_start` locks the booking; `call_answer`, `call_hangup`, `call_end_all`,
  `call_remove` and `call_join` lock the call row; `group_session_invite` and `group_call_start` lock the session.
* `call_join` runs housekeeping **before** it locks the call row.
* No call-row lock in `group_session_respond`, `group_session_remove` and `call_housekeeping` (only the implicit row
  locks of its `UPDATE`s). The refund (`apply_payment_refund`, 007) locks only the payment row.
* The guard's `run` command reads the whole script before psql starts, so a session cannot be driven step by step.

**Harness (no new dependency, through the guard):** each session receives a complete, self-synchronising script via
the existing `sqlAsync`. Sessions identify themselves with `set application_name = 'e1c_<scenario>_<role>'`; a lock
holder takes the row lock, waits (polling `pg_stat_activity`) until the test session is blocked on that lock, then
makes the concurrent change and commits. Every wait loop has a test-only maximum wait and then fails, so no test
hangs. Interleavings can only be forced at **lock wait points**; points inside a running function rely on E0 and
PostgreSQL's per-statement snapshots. Isolation: READ COMMITTED (assumed to be what the application uses –
not verified); optionally REPEATABLE READ only to document serialization errors. Each scenario runs on 009 (today's
behaviour, including the 11.1 defect) and later on 009 + 011 (+ 012).

| ID | Scenario | Expected |
|---|---|---|
| E1c-1 | Capacity race: two members, one free slot, both blocked on the call lock | exactly one `joined`, the other `SESSION_FULL` |
| E1c-2 | Refund committed while `call_join` waits on the lock / after `call_join` committed | refused / joined, then not allowed by the predicate |
| E1c-3 | Suspension (member, host, client, scholar), same pattern | like E1c-2 (member case only with 011) |
| E1c-4 | `call_remove` vs `call_join`, both orders | remove first → join refused; join first → removed afterwards |
| E1c-5 | `group_session_remove` (no call lock) during `call_join` | join may succeed; afterwards not allowed (documented limit) |
| E1c-6 | Two sessions run housekeeping on the same timed-out call | exactly one missed-call notification per participant |
| E1c-7 | `call_start` twice for the same booking | one call, the second `BUSY` |
| E1c-8 | `group_call_start` twice for the same session | one live call per session |
| E1c-9 | `call_answer` vs ring timeout | either joined + active, or missed – never mixed |
| E1c-10 | Deadlock probe: `call_join` holding the call lock vs housekeeping of another session on that call | desired: no deadlock (see risk below) |
| E1c-11 | Accepting a session while `group_call_start` runs | the late member gets in through the late-join path |
| E1c-12 | `call_room_status` during a concurrent commit | consistent per statement; only checkable at lock points |

Invariants after every scenario: at most one live call per booking or session; no `joined` participant in a call
that is not live (after housekeeping); joined count ≤ capacity; no `removed` person joined; no duplicate
notifications; `unique(call_id, user_id)` holds.

**Risk found by reading the code – NOT VERIFIED:** a `call_join` holding a call lock and another session's
housekeeping updating a timed-out participant row of the same call could wait on each other, and PostgreSQL would
abort one with a deadlock error (`40P01`). E1c-10 is meant to confirm or rule this out; if confirmed, how to fix it in
011 (e.g. lock order) is a separate owner decision. (Narrowed after a closer reading and the run in 11.5: a cycle
seems to need a session window that ends exactly between two statements of `call_join`, which cannot be forced.)

### 11.5 E1c results (local, disposable database)

Run on 2026-11-29 on a disposable local PostgreSQL **16.15** (Unix socket only, no TCP; database rebuilt with
`tests/reset-db.sh main`, migrations 001–010; **011 and 012 not present**), READ COMMITTED.
Command: `node --test tests/e1c.test.mjs`. Result: **18 tests – 16 pass, 0 fail, 2 todo, 0 skipped.**

| Test | Result |
|---|---|
| E1c-1 capacity race | exactly one member joined, the other `SESSION_FULL` |
| E1c-2a / 2b refund during the wait / after the join | refused / next check refused |
| E1c-3 suspension of client, scholar, group host | refused |
| E1c-3 suspension of a group **member** (todo) | **admitted on 009** – confirms the 11.1 defect; expected to pass only with 011 |
| E1c-4a / 4b `call_remove` vs `call_join`, both orders | refused / removed afterwards, no rejoin |
| E1c-5a / 5b `group_session_remove` | refused during the wait; after the join the participant row stays `joined` (documented limit) and the renewal is refused |
| E1c-6 two housekeeping runs | exactly one missed-call notification |
| E1c-7 `call_start` twice | one call, the second `BUSY` |
| E1c-8 `group_call_start` twice | one live call, both got the same id |
| E1c-9 answer vs ring timeout | `gone`; participant and call `missed`; one notification |
| E1c-10 deadlock probe (forceable part) | no deadlock |
| E1c-11 accept during `group_call_start` | the member is part of the call |
| E1c-12 `call_room_status` (todo) | not run – migration 012 not present |

The invariants held after every passing scenario. A first run failed 6 tests because of a defect in the test harness
(`pg_stat_activity` is a snapshot per transaction); after adding `pg_stat_clear_snapshot()` to the wait loop, the
rerun above passed. **Limits:** only lock wait points can be forced; E1c-10 covers only the forceable part of the
deadlock risk; only PostgreSQL 16.15 (production 17 not verified); E1c is not run by GitHub Actions.

## 12. Implementation status (feature branch `feature/calling-livekit`, 2026-11-29; superseded by section 13)

Nothing below is applied to production. Production stays on Jitsi until the deploy steps of section 10 are done.

| Part | Commit | Verified by |
|---|---|---|
| Migrations 011 / 012, rollbacks, health-check rows 22 / 23 | `716ff59` | `db11` (8), `db12` (6), migration suite (M11 / M12 / R11 / R12), E1c 18/18 – PostgreSQL 16.15 local + CI |
| Server: `/api/v1/calls/token`, `end`, `remove`, `fallback`; JWT; rate limits; reconciler | `3924b94` | `tests/calls.test.mjs` (15), Supabase and LiveKit faked |
| Browser: `call.js`, `/calls` page, booking buttons, vendored `livekit-client` 2.24.1 | `f45042c` | `tests/e2e/calls.test.mjs` (8): real database and server, LiveKit library and RoomService faked |

What the browser tests prove (app behaviour only): in-app buttons appear only when `CALLS_PROVIDER=livekit` is fully
configured; with the default configuration the Jitsi link, the `/calls` "not switched on" note and
`Permissions-Policy: camera=()` are unchanged and the LiveKit library is never loaded; a 1:1 video booking gets a token for
one room with microphone + camera; both sides join the same room; leaving ends the call; group calls get the
microphone only (host and members), no camera control, room size `CALLS_MAX_PARTICIPANTS`, host "end for everyone"
deletes the room; a refused token request returns 403 without database details; the browser config holds no key.

### 12.1 Still not verified / open

* **Real LiveKit media** (audio/video, reconnection, token expiry, RemoveParticipant / DeleteRoom effect, exact claim
  names): **UNVERIFIED** – no LiveKit TEST keys in this environment, and docs.livekit.io is not reachable from it.
  Stage 4 needs the TEST project (section 8).
* **PostgreSQL 17:** the CI database job runs on `postgres:16` **and** `postgres:17` (with a step proving the server
  major version). Compatibility is claimed only for the runs that actually passed on 17.
* ~~Gap – late acceptance in groups~~ – fixed locally by migration 013 (section 13.3); not committed, not on production.
* **OD20 – library version:** `livekit-client` 2.24.1 (UMD build, Apache-2.0, sha256
  `5527d144aeca06079576f0c0fd6e72d23752f424708023afd87a1d78837a46d9`) was chosen during implementation – owner review.
* **Identity scheme:** LiveKit identity `p_<call participant id>` (option C), name = the database label.
* ~~PENDING OWNER APPROVAL~~ – **approved 2026-12-01** (13.4); still to be entered in Render: `CALLS_FALLBACK`, the four rate-limit
  values, `CALLS_LIMITER_MAX_ENTRIES`, `CALLS_MAX_PARTICIPANTS`, `CALLS_RECONCILE_INTERVAL_S`,
  `CALLS_RECONCILE_CONFIRM`, `CALLS_ROOM_PREFIX`.
* **Production (blocked – no access/credentials here):** backup, migrations 009 → 010 → 011 → 012 in Supabase,
  health check, LiveKit production keys and the values above in Render, then `CALLS_PROVIDER=livekit`.

## 13. Current state (2026-11-30) – the authoritative description

Sections 1–12 are the plan and its history; where they differ from this section (e.g. 4.2 "identity = HMAC" – the
implementation uses option C, `p_<participant id>`), **this section describes the code as it is**. Nothing here is
applied on production; production stays on Jitsi.

### 13.1 Architecture

```
browser (public/js/call.js, pages/calls.js)
  ├─ call_start / call_answer / call_hangup / call_state / call_incoming / group_* ──► Supabase (PostgREST, person's own JWT)
  └─ POST /api/v1/calls/token | end | remove | fallback ──► our server (server/calls/*)
        ├─ verifies the login (Supabase /auth/v1/user), rate limits, runs call_join / call_end_all / call_remove /
        │   call_fallback_room WITH THE PERSON'S TOKEN (the database decides every permission)
        ├─ signs a 120 s LiveKit token for exactly that room (server/calls/jwt.js) and calls LiveKit RoomService
        │   (CreateRoom / DeleteRoom / RemoveParticipant) with short admin tokens
        └─ reconciler (every CALLS_RECONCILE_INTERVAL_S): LiveKit rooms -> one call_room_status snapshot (service role)
            -> deletes ended rooms, removes participants who lost permission (after CALLS_RECONCILE_CONFIRM sweeps),
               deletes orphan rooms (unknown to the database) after 3 qualifying sweeps and 2 minutes (13.11)
browser ──WebRTC──► LiveKit (media only; never sees a user id - identity p_<call participant id>)
```

Source of truth for call state: the `calls` / `call_participants` tables (migration 009, rules 011, read-only status
012, late-accept discovery 013). LiveKit holds only media; the reconciler makes LiveKit follow the database.

### 13.2 Behaviour

| | One-to-one (booking) | Group session |
|---|---|---|
| Who | the two people of a confirmed booking, inside its time window, paid if not free, verified scholar, nobody suspended | the host (verified scholar / admin) and members invited through the host's own bookings who **accepted** |
| Start | either person: `call_start`; the other side is rung (`call_incoming` poll, 4 s) and answers (`call_answer`) | host: `group_call_start` – accepted members are rung |
| Media | microphone; camera **only** for a video booking (token `canPublishSources` = microphone + camera) | **microphone only for everyone, host and admin included** – no camera right in the token, no camera control |
| Late join | – | a member who accepts after the start sees **Join call** (013 `live_call_id`) and joins through `call_join` (capacity, deadline, suspension re-checked) |
| End | either person leaves → the call ends | host: **End for everyone** (`/end` → `call_end_all` + DeleteRoom); members leave individually; host can remove a member (`/remove`) |
| Lost connection | short loss: the library resumes; lost for good: the app asks `/token` again (call_join re-check) and rejoins, at most 3 times; any refusal closes the call | same |
| LiveKit fails | the in-app call is hung up; with `CALLS_FALLBACK=jitsi` the booking's Jitsi room is offered (same rules, `call_fallback_room`) | no fallback (groups have no Jitsi room) |
| Calls off (default) | the unchanged Jitsi link of the booking | `/calls` says "not switched on" |

### 13.3 Migrations

| # | Purpose | Requires | Rollback | Tests |
|---|---|---|---|---|
| 009 | call tables, functions, views, settings | 008 | none (tables can stay unused) | db7, db8, E1c |
| 010 | contact info with other digits (not calling) | 009 | `rollback/010_…` | db9, contact |
| 011 | suspended members; shared STABLE predicate; strict deadline | 009 | `rollback/011_…` (refuses while 012 exists) | db11, E1c-3 |
| 012 | `call_room_status(text[])` for the reconciler, service_role only | 011 | `rollback/012_…` | db12, E1c-12 |
| 013 | `group_session_list.live_call_id` – late acceptance | 011 | `rollback/013_…` (refuses with a dependent view) | db13 (8), E1c-13/14, browser late-accept |

013 root cause: `call_join` already admitted a late acceptor, but the only way to learn the call id was
`call_history`, which lists calls the person already has a participant row for; a late acceptor has none and is not
rung. Fix: the view shows the live call id (from `calls`, no second source of truth) to the host and accepted members
only, never when the viewer or host is suspended, never the room name. Duplicate joins create no second row
(`unique (call_id, user_id)` + the call row lock; E1c-13 forces two simultaneous joins).

### 13.4 Configuration – APPROVED by the owner on 2026-12-01 ("Approve all recommended values")

All 12 values in the "Recommended" column below are the owner's decision. The code still has no defaults: the
values take effect only when the owner enters them in Render (production) or the staging service.

| Variable | Current | Recommended | Reasoning / security / operations | Change needed |
|---|---|---|---|---|
| `CALLS_PROVIDER` | unset (= jitsi) | `jitsi` until Stage 4 passes, then `livekit` | switch-on is one Render variable; rollback = unset it | Render env only |
| `CALLS_FALLBACK` | unset (off) | `jitsi` | now offered only when LiveKit itself fails on a 1:1 call, under the same database rules (`call_fallback_room`); Jitsi rooms are the bookings' 128-bit random rooms used today | Render env only |
| `CALLS_RATE_IP_PER_MIN` | unset | `120` | mobile carriers / offices share one IP (CGNAT); a call needs 1 token + ≤ 3 rejoins + end/remove; 120 still stops loops | Render env |
| `CALLS_RATE_AUTH_FAIL_PER_IP_PER_MIN` | unset | `10` | failed logins only; real users rarely fail more than a few times | Render env |
| `CALLS_RATE_PERSON_PER_MIN` | unset | `20` (per endpoint) | a host removing several members or several rejoins stays far below; scripted abuse is cut | Render env |
| `CALLS_LIMITER_MAX_ENTRIES` | unset | `50000` | about 10 MB at most; when full, new keys share a coarser bucket (fails closed, never unbounded memory) | Render env |
| `CALLS_MAX_PARTICIPANTS` | unset | `50`, **and** set the database setting `groups.max_capacity` to the size actually wanted (default 50) | every group room is created with this LiveKit limit; if it were lower than a session's database capacity, LiveKit would refuse members the database admitted. The database stays the real limit | Render env (+ admin setting) |
| `CALLS_RECONCILE_INTERVAL_S` | unset | `30` | an ended room is deleted within ~30 s; per sweep 1 ListRooms + 1 ListParticipants per live room + 1 database query | Render env |
| `CALLS_RECONCILE_CONFIRM` | unset | `2` | a revoked participant is removed after 2 consecutive snapshots (≤ ~60–90 s), so a single racing snapshot never kicks someone; immediate cases (end / remove) do not wait for it | Render env |
| `CALLS_ROOM_PREFIX` | unset | `prod-` (production), `test-` (TEST project) | the reconciler only ever touches rooms with its own prefix; use separate LiveKit projects per environment as well | Render env |
| `livekit-client` | 2.24.1 (vendored, sha256 above) | keep for the first release; update only together with a Stage 4 run | pinned file, no CDN; Apache-2.0 licence shipped next to it | none |
| identity | `p_<call participant id>` | keep | not the user id; one participant row per person and call, so a second device has the same identity and LiveKit keeps one connection (real test R5); the comment "hashed by the server" in 009 is outdated | none |

The 009 database settings (`calls.window_before_min` 10, `calls.window_after_min` 15, `calls.ring_timeout_seconds` 45,
`groups.max_capacity` 50) keep their defaults unless the owner changes them in the admin settings.

### 13.5 Security audit (2026-11-30, code review + tests)

Checked: authentication, authorisation, membership, suspension, refused / removed members, token contents and expiry,
secrets, rate limits, room isolation, database access and RLS, races, group camera, clean-up, error responses.

| # | Finding | Severity | Status |
|---|---|---|---|
| S1 | Late acceptors could not find a live call (functional; not a permission leak) | medium | **fixed** (013) |
| S2 | The browser never renewed a token: a call lost for good ended without a re-check, and the server's "renewal" path was unused | medium | **fixed**: rejoin with a new token (`call_join` re-check), max 3; tests 4 (rejoin) and 9 (removed → refused) |
| S3 | The Jitsi fallback was only tried when the database refused `call_start` – where the same rules refuse it too – so it never helped when LiveKit failed | medium | **fixed**: offered after a LiveKit failure, 1:1 only; window opened from the click |
| S4 | A `calls` row deleted by cascade (account deletion) makes its room `known=false`; the reconciler never touched unknown rooms, so a remaining participant stayed connected until they left | low | **fixed (owner decision "delete after N sweeps", 2026-11-30)** – see 13.11 |
| S5 | `CALLS_MAX_PARTICIPANTS` lower than a session capacity would make LiveKit refuse admitted members | low (availability) | documented (13.4) |
| S6 | LiveKit token claim names, permission enforcement, refresh and revocation behaviour are taken from public SDK knowledge | – | **UNVERIFIED** until the real suite runs (13.6) |
| – | No secret in browser code or `config.js` (test 1 checks the served config); no token / key logged; refusals are 4xx without database text (test 7); every database call runs as the person; group tokens can never carry the camera (server forces it off even if the database said otherwise); room names 128-bit random + prefix; the reconciler only removes, never grants | – | verified by tests |

### 13.6 Tests and evidence

| Suite | What | Result (local, PostgreSQL 16.15) |
|---|---|---|
| `npm test` | server + calling API incl. S4 (Supabase / LiveKit faked) | 57 passed, 0 failed, 0 skipped |
| `npm run test:db` | db … db13, E1c (20), contact, guard, browserci, migrations | 174 passed, 0 failed, 0 skipped (15 suites) + migration suite 139 checks, all passed |
| `npm run test:e2e` | 29 app flows + 11 call flows (LiveKit library + RoomService faked) | 40 passed, 0 failed, 0 skipped |
| `npm run test:livekit` | **real** LiveKit: R0–R14 (1:1 video / voice, group voice-only with camera refused by LiveKit, late accept, duplicate join, remove, reconciler removal, end for everyone, expired / forged token, max participants, reconnect, leave + room clean-up, unknown-room isolation, token lifetime) | **LiveKit TEST cloud project: 15 passed, 0 failed, 0 skipped** (CI run #51, commit `f070ffd`, manual job "LiveKit TEST Cloud", 2026-12-01). **LOCAL LIVEKIT SERVER** (official open-source `livekit-server` 1.9.4, sha256-verified, 127.0.0.1 only, deleted afterwards), 2026-11-30: **15 passed, 0 failed, 0 skipped** (13.12) |

PostgreSQL 17: only in CI (`postgres:17` service, run #36 green for 009–012); 013 on 17 is verified only after the next
CI run. Locally only PostgreSQL 16.15 is installed.

### 13.7 Real-call testing (Stage 4) – how to run

1. Create a LiveKit **TEST** project (never the production one). 2. On a machine or CI runner that can reach it and
the disposable test database: set `LIVEKIT_TEST_URL`, `LIVEKIT_TEST_API_KEY`, `LIVEKIT_TEST_API_SECRET` as environment
variables of that run only. 3. `ALFRZO_TEST_DB=1 PGHOST=… PGPORT=… PGUSER=postgres npm run test:livekit`.
The suite refuses when the TEST values equal `LIVEKIT_URL` / `LIVEKIT_API_KEY`, uses a random room prefix and deletes
only its own rooms. Manual checks still needed on real phones: audio quality, Bluetooth headsets, iOS Safari
background behaviour, switching Wi-Fi ↔ mobile data.

### 13.8 CI and branch protection

Jobs: `Server (config, security headers, payments, SEO)`, `Database on PostgreSQL 16 (…)`, `Database on PostgreSQL 17
(…)`, `Browser (Chromium + verified PostgREST + disposable PostgreSQL)`. On 2026-11-30 **no branch is protected**
(GitHub branch list: `protected: false` for all, including `integration-release-v1` and `main`), so no required
status check refers to the old job name. Recommendation (owner, GitHub settings): protect `integration-release-v1`
and require exactly these four checks.

### 13.9 Production deployment checklist (each step needs the owner's approval)

1. Supabase backup (point-in-time or dump) and a restore test.
2. Run `000_preflight_check.sql`, then 009 → 010 → 011 → 012 → 013 in the SQL editor, one at a time; the
   health check must show **24 of 24**.
3. Stage 4 suite green against the LiveKit TEST project; manual phone checks.
4. LiveKit production project: keys into Render (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`) + the
   values of 13.4 + `SUPABASE_SERVICE_ROLE_KEY` (already used by payments) – never in GitHub or chat.
5. Merge to `integration-release-v1` (Render deploys); with `CALLS_PROVIDER` still unset, nothing changes for users.
6. Set `CALLS_PROVIDER=livekit`; watch the server log line `Calls :` and the first calls.
7. Rollback: unset `CALLS_PROVIDER` (Jitsi returns at once); database rollbacks only if really needed, newest first.

### 13.10 External dependencies still open

LiveKit TEST project credentials (Stage 4 against the real cloud project); LiveKit production project and keys; Supabase production access for
backup and migrations; Render access for the variables; owner decision: the values in 13.4.

### 13.11 S4 – orphan rooms (owner decision 2026-11-30: delete after N sweeps)

`server/calls/reconciler.js` deletes a LiveKit room whose call row no longer exists (e.g. the account deletion cascade
`auth.users → profiles → consultations / group_sessions → calls`) – and only such a room – when **all** of these hold:

* the name is `<CALLS_ROOM_PREFIX>c_<32 hex>` (this environment's prefix; other prefixes and other names are never
  listed for action), listed with this server's LiveKit keys (its own project);
* the room was reported `known = false` in **N = 3 consecutive qualifying sweeps** and at least **2 minutes** passed
  since the first of them (monotonic clock; with the recommended 30 s interval ≈ 90–120 s; a very short interval
  cannot shorten the 2 minutes);
* a sweep qualifies only if ListRooms and this room's ListParticipants worked and `call_room_status` answered with a
  complete, well-formed snapshot (exactly one row per asked room, `known` a boolean) containing this room with
  `known = false`.

Anything else **resets** the series: a database error or outage, an incomplete or malformed snapshot, a missing row, a
failed LiveKit listing, the room reported known, or the room gone. Only `DeleteRoom` is used – nothing is created or
granted; a failed delete is retried only on a later qualifying sweep. Why these numbers: a call row is always committed
before its room is created (`call_join` runs before `/token` creates the room), so a correctly configured environment
never reports its own live room as unknown; three sweeps over two minutes rule out one-off anomalies (a single bad
snapshot, a restart) while still ending an orphaned call within a few minutes. **Requirement:** every environment that
shares a LiveKit project must use its own `CALLS_ROOM_PREFIX` (separate LiveKit projects are better still) – two
environments with the same prefix would see each other's rooms as orphans.

Tests: `tests/calls.test.mjs` S4 (7: N and the floor, first / N-1 / Nth sweep, time floor, outage, incomplete and
malformed snapshots, failed listing, known in between, idempotent repetition, failed delete; two mutation checks showed
the outage and incomplete-snapshot tests fail without the reset), `tests/db12.test.mjs` M012-7 (account deletion →
`known = false`), real suite R13 (orphan after account deletion, unknown room, foreign prefix untouched).

### 13.13 LiveKit Cloud TEST project results (2026-12-01)

CI job "LiveKit TEST Cloud" (manual), run #51 on `f070ffd`: **R0–R14 15 passed, 0 failed, 0 skipped** against the
separate LiveKit Cloud TEST project (EU, Frankfurt), secrets only as repository secrets, never printed. Earlier runs:
#40–#41 URL secret missing / misnamed; #42–#48 `401 invalid token` (key / secret pasted wrongly – the diagnostic of
`95c48b9` showed a 155-character secret with spaces); #49 13/15 – R12 / R13 read LiveKit Cloud's eventually
consistent ListRooms too early (fixed in the test, `f070ffd`; no app change). Still not verified: real phones and
networks (docs/CALLING_DEVICE_TESTS.md).

### 13.12 Local LiveKit server results (2026-11-30) – NOT the LiveKit TEST cloud project

Official `livekit_1.9.4_linux_amd64.tar.gz` (sha256 `b52f868f…ec145`, equal to the release's `checksums.txt`), run in
this container bound to **127.0.0.1 only** (HTTP/signalling 7880/tcp, media 7882/udp; the RTC TCP fallback was switched
off because it listens on all interfaces; `enable_loopback_candidate` on), random throwaway keys, every socket of the
process checked every 2 s (always 127.0.0.1). Binary, keys, configuration and server data were deleted after the run.
Chromium with fake microphone and camera, the real app server, PostgREST and PostgreSQL.

| Result | Tests |
|---|---|
| **15 passed, 0 failed, 0 skipped** (`npm run test:livekit`, run 3) | R0–R14 |

What this shows against a real LiveKit server (1.9.4): our token format and every grant are read as written (server log:
`CanPublishSources` `["microphone","camera"]` for 1:1 video, `["microphone"]` for voice and groups; data, metadata,
admin, record, hidden all false); 1:1 video and voice media flow; the **camera is refused by LiveKit** in voice and
group calls (host included); late acceptance (013) joins the same room; a second connection of the same participant
replaces the first; `/remove` disconnects at once and the next token is refused (403); the reconciler removes a
suspended member after 2 sweeps; `/end` deletes the room and disconnects everybody; expired and forged tokens and a
third connection to a 1:1 room are refused; a simulated signal reconnect resumes; leave + database end → room
deleted; **S4**: the orphan room of a deleted account survives 2 sweeps and is deleted after 3 sweeps + 2 minutes, an
unknown prefixed room too, another prefix never; a participant stays connected after the 120 s token expired.

Earlier runs, kept for honesty: run 1 was stopped before testing media because the RTC TCP port listened on 0.0.0.0;
run 2 had 8 passed / 7 failed because the test left earlier calls open in the database (correct `BUSY` answers) – a
test set-up bug, fixed (`freeLines()`), not an app or LiveKit defect.

Still **not verified**: the LiveKit Cloud TEST project (TURN, regions, cloud limits), real phones and networks
(Wi-Fi ↔ mobile switch, iOS background), a full ICE restart, and in-browser token refresh by the app during a lost
connection against real LiveKit (the app's rejoin path is tested with the faked library only).
