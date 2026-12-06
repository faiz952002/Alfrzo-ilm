# Calling – real-device test checklist (Android / iOS)

For the in-app calls (LiveKit) of `docs/CALLING_PLAN.md`. Run it on a **staging / TEST** setup only: a disposable or
staging Supabase project with migrations 009–013, a server with `CALLS_PROVIDER=livekit`, the LiveKit **TEST** project
keys and the values of `CALLING_PLAN.md` 13.4 (with `CALLS_ROOM_PREFIX=test-`). Never production keys, never real
customers. Record for every case: device, OS version, browser version, network, result (pass / fail + note), time.

## Which part is automated and which needs a person

| Area | Automated (where) | Needs physical devices |
|---|---|---|
| Who may call / join (bookings, groups, suspension, removal, deadlines) | database tests db7–db13, E1c (PostgreSQL 16 + 17 in CI) | – |
| Token contents, camera never in groups, 403 refusals, rate limits | `tests/calls.test.mjs`; browser `tests/e2e/calls.test.mjs` | – |
| Media through a real LiveKit server (1:1 video/voice, group voice, camera refused, remove, end, reconciler, expired / forged tokens, max participants, reconnect, token lifetime, S4 orphan rooms) | `npm run test:livekit` – passed 15/15 against a **local** livekit-server 1.9.4; **not yet run against the LiveKit TEST cloud project** | – |
| Rejoin with a new token after a lost connection; Jitsi offer when LiveKit fails | browser tests with a **faked** LiveKit library | yes – sections D and G |
| Two-way audio through the **real app screens** (bug 2026-12-04): mic on → heard, Mute → silence one way only, Unmute → heard, both sides independently; video call audio; camera off/on keeps audio; rejoin restores audio; Leave releases microphone + camera | `tests/e2e/calls-audio.test.mjs` (`run-db-tests.sh calls-audio`, needs LIVEKIT_TEST_*) – measures the sound each browser **really receives**; passed 6/6 (3 runs) against a **local** livekit-server 1.9.4 with Chrome's fake microphone; **not yet run against LiveKit Cloud** | yes – section V |
| Mute button state, permission-denied / busy / no-mic messages, camera failure keeps voice, one audio element per track, the other side's mute shown, cleanup | browser tests with a **faked** LiveKit library (`tests/e2e/calls.test.mjs`) | yes – section V |
| Microphone / camera permission prompts, OS privacy settings | – (headless Chromium grants permissions) | yes – section A |
| Audio quality, echo, speaker / earpiece / Bluetooth, screen lock, app in background, incoming phone call | – | yes – sections B, C, E |
| Network change Wi-Fi ↔ mobile data, weak network, TURN over restrictive networks | – | yes – section D |

## Device matrix (minimum)

| # | Device | Browser |
|---|---|---|
| 1 | Android 13+ (mid-range) | Chrome (current) |
| 2 | Android 10/11 (older, low memory) | Chrome |
| 3 | Android | Samsung Internet |
| 4 | iPhone, iOS 17+ | Safari |
| 5 | iPhone, iOS 16 | Safari |
| 6 | iPhone | Chrome (WebKit) |
| 7 | Desktop | Chrome + Firefox + Safari (reference side of calls) |

Accounts: client A, client B, client C (members), scholar S (verified, host), one suspended account X, one account to
delete D. Bookings: a confirmed **voice** booking A↔S and a confirmed **video** booking B↔S inside the call window.

## A. Permissions

| # | Step | Expected |
|---|---|---|
| A1 | First call on a device: tap Voice call | the browser asks for the **microphone only**; no camera prompt |
| A2 | Video booking: tap Video call | microphone **and** camera prompts |
| A3 | Deny the microphone | message "Microphone permission was not given"; the call is hung up; no stuck overlay |
| A4 | Allow later in browser / OS settings, call again | works without reload issues |
| A5 | Group call as host and as member | **never** a camera prompt, no camera button, note "Group calls are voice only" |
| A6 | iOS: Settings → Safari → Camera/Microphone = Deny | clear refusal, no crash |

## B. One-to-one calls

| # | Step | Expected |
|---|---|---|
| B1 | A calls S (voice) | S sees "Incoming call" within ~4 s with the caller label (or "Anonymous") |
| B2 | S accepts | both hear each other; status "In call" |
| B3 | Mute / unmute on both sides | the other side hears silence / audio again |
| B4 | B↔S video | both see and hear each other; camera off/on works |
| B5 | S declines | A sees "The call was declined" |
| B6 | Nobody answers (45 s) | A sees "No answer"; S gets a missed-call notification |
| B7 | Either side taps Leave | the call ends for both within a few seconds |
| B8 | Start a call outside the booking window / on a cancelled or refunded booking | refused, no call |
| B9 | A tries to call while S is in another call | "That person is on another call" |
| B10 | Speaker / earpiece / Bluetooth headset switch (phone) | audio follows the OS route; no one-way audio |

## V. Voice / video audio regression (bug report 2026-12-04: "heard only when muted", "no voice in video calls")

Two phones (at least one Android with Chrome, e.g. the Vivo where it was reported) **and** one laptop. Speak a counted
sentence ("one, two, three…") for each check. Repeat the whole section once with the "phone audio fix" on
(`/call-test`, step 3) on the Android phone.

| # | Step | Expected |
|---|---|---|
| V1 | Voice call, both unmuted | both hear each other; under the title: "Your microphone is on"; button shows **Mute** with a microphone icon |
| V2 | Phone 1 taps **Mute** | phone 2 hears **nothing** from phone 1; phone 1 still hears phone 2; phone 1 shows "Your microphone is off (muted)", red **Unmute** button with a crossed microphone; phone 2 shows "The other person has turned off their microphone" |
| V3 | Phone 1 taps **Unmute** | phone 2 hears phone 1 again within ~1 s; the note on phone 2 disappears |
| V4 | Same as V2–V3 from phone 2 | independent of phone 1 |
| V5 | Video call (video booking) | both see **and hear** each other from the first second |
| V6 | Camera off, speak; camera on, speak | audio never stops; the microphone state does not change |
| V7 | Cover / block the camera in another app first, then start a video call | toast "The camera could not start – the call continues with voice"; the call goes on with audio |
| V8 | Deny the microphone, then call | "Microphone access was not allowed…" (how to allow it); the call is hung up; no overlay left |
| V9 | Another app holds the microphone (voice recorder) | "Another app is using the microphone…" |
| V10 | Airplane mode ~20 s during a call, then off | after "Reconnecting…" the call rejoins and **both** hear each other; a muted microphone stays muted |
| V11 | Normal phone call arrives during the in-app call, then ends | if the phone paused the microphone: "The phone paused your microphone – press Unmute"; after Unmute the other side hears again |
| V12 | Phone with sound blocked until a tap (autoplay) | a "Tap to turn on the sound" button appears (or a tap anywhere in the call starts the sound) |
| V13 | Leave | the browser's / Android's microphone (and camera) indicator turns off on both phones within a few seconds |

Record per row: device, Android/iOS version, browser version, network, pass/fail, note. A fail in V1–V6 blocks release.

## C. Group calls (voice only)

| # | Step | Expected |
|---|---|---|
| C1 | S creates a session, invites A and B through their bookings; A accepts | A sees "accepted" |
| C2 | S starts the call | A is rung; A accepts and talks to S |
| C3 | B accepts **after** the start | B sees **Join call** on /calls and joins (migration 013) |
| C4 | C was invited but did not accept | C has no Join button and cannot join |
| C5 | S removes A (Remove) | A is disconnected at once and cannot rejoin |
| C6 | S taps End for everyone | everybody is disconnected within a few seconds |
| C7 | Session full (capacity) | the extra member gets "The session is full" |
| C8 | 6–10 members on mixed phones | audio stays usable; note CPU / battery / heat |

## D. Connection loss, reconnect, token renewal

| # | Step | Expected |
|---|---|---|
| D1 | Switch Wi-Fi → mobile data during a call | short "Reconnecting…", then "In call" again, audio back |
| D2 | Airplane mode 5 s, then off | reconnect; if the connection was lost for good, the app fetches a **new token** and rejoins (max 3 tries) |
| D3 | Airplane mode 60 s | the call ends cleanly on this device ("Call ended"), no stuck microphone indicator |
| D4 | Stay in a call 10+ minutes (token lifetime 120 s) | the call continues without interruption |
| D5 | While D2 is in progress, S removes the member / ends the call | the rejoin is refused; the call closes |
| D6 | Weak network (throttled ~150 kbps) | audio degrades but stays connected; no crash |
| D7 | Corporate / hotel Wi-Fi that blocks UDP | the call still connects (LiveKit TURN/TCP) – verify on the TEST cloud project |

## E. Phone behaviour

| # | Step | Expected |
|---|---|---|
| E1 | Lock the screen during a call | Android: audio continues; iOS Safari: note the behaviour (may pause) – document it in the help text |
| E2 | Switch to another app and back | call continues or reconnects; no duplicate participant |
| E3 | Receive a normal phone call during the in-app call | in-app audio pauses; after the phone call the in-app call continues or rejoins |
| E4 | Open the same account on two devices and join both | only one connection stays (the newer one) |
| E5 | Close the tab during a call | the other side sees the person leave; the call row ends after housekeeping |

## F. Accounts and abuse

| # | Step | Expected |
|---|---|---|
| F1 | Admin suspends member X during a group call | X is removed within ~1–2 minutes (reconciler, 2 sweeps) and cannot rejoin |
| F2 | Suspended X tries to accept / join | refused |
| F3 | Account D deletes itself during a 1:1 call | the other side is disconnected within ~2–3 minutes (S4 orphan cleanup) |
| F4 | Many quick taps on Call / Join | rate limit answers ("Too many requests"), nothing breaks |

## G. Jitsi fallback (`CALLS_FALLBACK=jitsi`)

| # | Step | Expected |
|---|---|---|
| G1 | Make LiveKit unreachable for the test server (e.g. wrong TEST URL on staging), start a 1:1 call | the in-app call is hung up; a card "Open external call" appears |
| G2 | Tap it | the booking's Jitsi room opens in a new tab (pop-up not blocked); both sides can meet there |
| G3 | Group call with LiveKit unreachable | no fallback (groups have no Jitsi room); clear message |
| G4 | `CALLS_PROVIDER` unset (default) | the old Jitsi link on the booking, unchanged |

## H. After the test session

* Delete the test rooms in the LiveKit TEST project (prefix `test-`), remove test accounts, keep the filled-in sheet.
* Any failure: note device, OS, browser, network, time, and what the person saw; attach the server log lines `Calls :`
  and reconciler warnings (they contain no tokens or keys).

---

# Part 2 – LiveKit TEST environment setup (nothing here is done yet; each step needs the owner)

Goal: run `npm run test:livekit` (R0–R14) against a **LiveKit Cloud TEST project**. It has so far passed 15/15 only
against a local livekit-server 1.9.4.

## T1. Create the TEST project (owner, LiveKit Cloud dashboard)
1. A **separate** LiveKit Cloud project, e.g. `alfrzo-test` – never the production project.
2. Create one API key pair for it. Note: `wss://<project>.livekit.cloud`, API key, API secret.
3. No webhooks, egress, ingress or recording are needed.

## T2. Where the test runs – pick one
| Option | How | Pros / cons |
|---|---|---|
| **A. GitHub Actions (recommended)** | repository secrets `LIVEKIT_TEST_URL`, `LIVEKIT_TEST_API_KEY`, `LIVEKIT_TEST_API_SECRET`; a new **manually started** (`workflow_dispatch`) job that builds the disposable database + PostgREST like the browser job and runs `npm run test:livekit` | runners have normal internet + UDP for WebRTC media; secrets never in chat or git. Needs: a workflow change (commit + push) and adding secrets – both owner approvals |
| B. This cloud session | owner adds the three values as **environment variables** of the cloud environment and allows the host `<project>.livekit.cloud` under Network access; a new session picks them up | the API secret must be a plain variable (the server signs tokens itself; header-injected "network secrets" cannot sign JWTs) and is readable by every session of that environment – acceptable only for a disposable TEST key. Media may still fail here: outbound traffic goes through an HTTPS proxy and WebRTC needs UDP / TURN – a failure here would not prove an app defect |
| C. A developer machine | export the three variables in one shell, then the command below | simplest; the developer must keep the values out of shell history and files |

Command (any option): `ALFRZO_TEST_DB=1 PGHOST=… PGPORT=… PGUSER=postgres npm run test:livekit`
The suite refuses when the TEST values equal `LIVEKIT_URL` / `LIVEKIT_API_KEY`, uses a random room prefix
(`t<6 hex>-`) and deletes only its own rooms. Pass criterion: **15 passed, 0 failed, 0 skipped**.

## T3. After the run
Record the result in `CALLING_PLAN.md` 13.6 as "LiveKit TEST cloud project". Rotate or delete the TEST key if it was ever
exposed. Remove the variables from wherever they were set when no further runs are planned.

---

# Part 3 – Safe staging procedure for device tests

Never production: no production Supabase, Render service, LiveKit project or real customer accounts.

## S1. Staging stack (owner creates; nothing exists yet)
| Piece | Requirement |
|---|---|
| Supabase | a **separate staging project** (free tier is enough); run migrations 001 → 013 in order; health check must show **24 of 24** |
| App server | a separate Render service (or a local server reachable by the phones over HTTPS) deploying `feature/calling-livekit`; **HTTPS is required** – phones refuse microphone access on plain http |
| LiveKit | the TEST project from T1 |
| Variables (staging server only) | `SUPABASE_URL` / `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` of **staging**; `CALLS_PROVIDER=livekit`; `LIVEKIT_URL` / `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` of the **TEST** project; `CALLS_ROOM_PREFIX=test-`; the other 13.4 values (proposed numbers are fine for staging); `CALLS_FALLBACK=jitsi`; payments variables **unset** (payments stay off) |

## S2. Test data
Create staging-only accounts (client A/B/C, scholar S verified by a staging admin, suspended X, deletable D) with
throw-away e-mail addresses; free bookings (price 0) so no payment is needed. Never copy production data.

## S3. Run
Work through sections A–G of Part 1 on the device matrix; record each result. Two people with two phones minimum.

## S4. Clean-up
Delete the `test-` rooms in the LiveKit TEST project, delete the staging accounts (or the whole staging project), and
remove the staging variables when testing ends.

---

# Part 4 – Option C runbook: LiveKit TEST run on a trusted developer machine

Prepared only – nothing here has been executed. Every external step (creating the LiveKit project, its keys) is the
owner's. Result required: **15 passed, 0 failed, 0 skipped**.

## C0. Machine requirements
* **Linux or WSL2** (the database guard uses `runuser` / `setpriv`; macOS is not supported by the guard).
* Run everything as a **normal user, not root** (as root the test harness would start PostgREST as a user `claude`,
  which exists only in the project's cloud container). `/tmp/pgrst` must be empty or absent before C1.
* Node.js 22, git, PostgreSQL **16 or 17** server binaries (`pg_ctl`, `initdb`, `psql`, `pg_dump` of the same version).
* Outbound internet to `<test-project>.livekit.cloud` on **443 (wss/https)** and LiveKit media: **UDP** (ICE, ports
  chosen by LiveKit Cloud) or, if UDP is blocked, TURN over TLS 443. A corporate proxy or VPN that blocks UDP / TURN
  makes R1–R14 fail for network reasons, not app reasons.
* No production values in the shell: the guard refuses to run when `LIVEKIT_API_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`,
  `RAZORPAY_*_SECRET` are set or a variable contains a Supabase host / live key.

## C1. Code and tools (no credentials needed)
```bash
git clone https://github.com/faiz952002/Alfrzo-ilm && cd Alfrzo-ilm
git checkout 9e5463d                       # the verified commit
npm ci --ignore-scripts
npx playwright install chromium            # version locked to 1.63.0 by package.json
# PostgREST 12.2.3 (pinned, checksum-verified by the repository's own script):
curl -fsSL -o /tmp/pgrst.tar.xz https://github.com/PostgREST/postgrest/releases/download/v12.2.3/postgrest-v12.2.3-linux-static-x64.tar.xz
mkdir -p /tmp/pgrst && bash tests/lib/verify-postgrest.sh /tmp/pgrst.tar.xz /tmp/pgrst   # must print OK; refuses on any mismatch
```

## C2. Disposable local PostgreSQL (socket only, never a real database)
```bash
export PGBIN=/usr/lib/postgresql/16/bin          # adjust to the installed 16 or 17
sudo -u postgres $PGBIN/initdb -D /tmp/pgdata_alfrzo -U postgres
sudo mkdir -p /tmp/pgsock && sudo chown postgres /tmp/pgsock
sudo -u postgres $PGBIN/pg_ctl -D /tmp/pgdata_alfrzo -o "-p 54329 -k /tmp/pgsock -c listen_addresses=" -l /tmp/pgdata_alfrzo/log.txt -w start
export ALFRZO_TEST_DB=1 PGHOST=/tmp/pgsock PGPORT=54329 PGUSER=postgres
```

## C3. Dry run without credentials (proves the toolchain, must be skipped – not passed)
```bash
npm run test:livekit        # expected: tests 15, pass 0, fail 0, skipped 15
npm run test:e2e            # optional sanity check: e2e 37, e2ecalls 20, e2edash 8, e2esearch 9
```

## C4. The TEST credentials – one shell session only, never printed, never stored
In the **same** terminal (a new one loses them on purpose):
```bash
set +x                                   # no command tracing
export HISTCONTROL=ignorespace           # bash: lines starting with a space are not saved in history
 read -r  -p 'LiveKit TEST URL (wss://...livekit.cloud): ' LIVEKIT_TEST_URL
 read -r  -p 'LiveKit TEST API key: ' LIVEKIT_TEST_API_KEY
 read -rs -p 'LiveKit TEST API secret (hidden): ' LIVEKIT_TEST_API_SECRET; echo
 export LIVEKIT_TEST_URL LIVEKIT_TEST_API_KEY LIVEKIT_TEST_API_SECRET
case "$LIVEKIT_TEST_URL" in wss://*.livekit.cloud) echo "URL format ok";; *) echo "STOP: not a LiveKit Cloud wss URL";; esac
[ "${#LIVEKIT_TEST_API_SECRET}" -ge 32 ] && echo "secret length ok" || echo "STOP: secret shorter than 32 characters"
```
Rules: never `echo` / `env` / `printenv` the secret; never write it to `.env`, a file or a script; never paste it into
chat, an issue or a commit. Production values must never be entered here (the suite also refuses when the TEST values
equal `LIVEKIT_URL` / `LIVEKIT_API_KEY`).

## C5. The run (about 6–7 minutes; R13 and R14 wait about 2 minutes each on purpose)
```bash
npm run test:livekit 2>&1 | tee /tmp/livekit-test-run.txt
grep -E '^# (tests|pass|fail|skipped)' /tmp/livekit-test-run.txt
```
The test output never contains the secret or a participant token (only room names and identities). Check anyway before
sharing the file: `grep -c -- "$LIVEKIT_TEST_API_SECRET" /tmp/livekit-test-run.txt` must print `0`.

## C6. Clean-up
1. The suite deletes its own rooms (random prefix `t<6 hex>-`) at the end. Rooms of an interrupted run close by
   themselves in LiveKit Cloud once empty; they can also be checked / deleted in the LiveKit Cloud dashboard (Rooms).
2. End the credentials: `unset LIVEKIT_TEST_URL LIVEKIT_TEST_API_KEY LIVEKIT_TEST_API_SECRET`, then close the terminal.
3. Stop and remove the disposable database: `sudo -u postgres $PGBIN/pg_ctl -D /tmp/pgdata_alfrzo stop && sudo rm -rf /tmp/pgdata_alfrzo /tmp/pgsock`.
4. If the key was ever shown, pasted or stored anywhere: revoke it in the LiveKit TEST project and create a new one.

## C7. Reading the result
| Symptom | Meaning |
|---|---|
| 15 / 0 / 0 | pass – record it in `CALLING_PLAN.md` 13.6 as "LiveKit TEST cloud project" |
| 0 / 0 / 15 skipped | the three variables were not set in this shell |
| "REFUSED: the TEST credentials equal the production …" | stop – production values were entered |
| R0 fails (status 401) | wrong key / secret pair or wrong project |
| R0 fails (fetch failed / ENOTFOUND / TLS) | **network**: DNS, proxy or firewall to `<project>.livekit.cloud` |
| R1+ fail with "could not establish pc connection" | **network**: UDP and TURN blocked for WebRTC media (try another network) |
| R13 / R14 time out | slow network or machine; rerun once before treating it as a defect |
| any other failure | send the failing test's lines from `/tmp/livekit-test-run.txt` (after the secret check in C5) |
