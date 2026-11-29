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

* Incoming calls ring only while Alfrzo Ilm is open in a tab. Background ringing would need Web Push (optional, later,
  with explicit permission) and still does not work reliably on every phone (iOS Safari: only for an installed web
  app, iOS 16.4+). Booked consultations have a fixed time, so both sides are expected to have the app open.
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

## 12. Implementation status (feature branch `feature/calling-livekit`, 2026-11-29)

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
* **Gap – late acceptance in groups:** a member who accepts a group invitation *after* the host started the call
  cannot find the live call in `/calls` (the call id is not in `group_session_list`, and they were not rung).
  Needs a small migration 013 (e.g. a `live_call_id` column in `group_session_list`) – **owner decision needed**.
* **OD20 – library version:** `livekit-client` 2.24.1 (UMD build, Apache-2.0, sha256
  `5527d144aeca06079576f0c0fd6e72d23752f424708023afd87a1d78837a46d9`) was chosen during implementation – owner review.
* **Identity scheme:** LiveKit identity `p_<call participant id>` (option C), name = the database label.
* **PENDING OWNER APPROVAL (no defaults in code; LiveKit stays off until set):** `CALLS_FALLBACK`, the four rate-limit
  values, `CALLS_LIMITER_MAX_ENTRIES`, `CALLS_MAX_PARTICIPANTS`, `CALLS_RECONCILE_INTERVAL_S`,
  `CALLS_RECONCILE_CONFIRM`, `CALLS_ROOM_PREFIX`.
* **Production (blocked – no access/credentials here):** backup, migrations 009 → 010 → 011 → 012 in Supabase,
  health check, LiveKit production keys and the values above in Render, then `CALLS_PROVIDER=livekit`.
