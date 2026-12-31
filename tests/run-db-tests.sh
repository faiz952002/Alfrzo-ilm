#!/usr/bin/env bash
# Runs every database test against the disposable test database, behind the mandatory guard.
# Local:  ALFRZO_TEST_DB=1 PGHOST=<socket dir or 127.0.0.1> PGPORT=<port> PGUSER=postgres bash tests/run-db-tests.sh
# CI:     the workflow sets ALFRZO_CI_TEST_DB=1 (see .github/workflows/tests.yml)
# While it runs, the blocking stand-ins in tests/lib/shims come first on PATH, so a test that tries to call
# psql / createdb / dropdb / pg_dump directly fails instead of reaching a database.
# Any failure stops the run with a non-zero exit code. Pass test names to run only those (e.g. db7 db8).
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$PWD/tests/lib/shims:$PATH"
bash tests/lib/db-guard.sh check

ALL=(db db3 db4 db5 db6 db7 db8 db9 db11 db12 db13 db14 db15 db17 db18 db19 db20 db21 db22 db23 db24 db25 db26 db27 db28 db29 db30 db31)
SEL=("$@"); [ ${#SEL[@]} -gt 0 ] || SEL=("${ALL[@]}")
for t in "${SEL[@]}"; do
  case "$t" in
    db|db3|db4|db5|db6|db7|db8|db9|db11|db12|db13|db14|db15|db17|db18|db19|db20|db21|db22|db23|db24|db25|db26|db27|db28|db29|db30|db31) bash tests/reset-db.sh main >/dev/null; node --test "tests/$t.test.mjs" ;;
    contact) bash tests/reset-db.sh main >/dev/null; node --test tests/contact.test.mjs ;;
    guard) node --test tests/guard.test.mjs ;;
    e1c) bash tests/reset-db.sh main >/dev/null; node --test tests/e1c.test.mjs ;;
    migrations) bash tests/migrations.sh ;;
    e2e) bash tests/reset-db.sh main >/dev/null; node --test tests/e2e/flows.test.mjs ;;
    e2ecalls) bash tests/reset-db.sh main >/dev/null; node --test tests/e2e/calls.test.mjs ;;
    e2edash) bash tests/reset-db.sh main >/dev/null; node --test tests/e2e/dashboards.test.mjs ;;
    e2esearch) bash tests/reset-db.sh main >/dev/null; node --test tests/e2e/search.test.mjs ;;
    e2ereels) bash tests/reset-db.sh main >/dev/null; node --test tests/e2e/reels-missing.test.mjs ;;
    e2esmoke) bash tests/reset-db.sh main >/dev/null; node --test tests/e2e/live-smoke.test.mjs ;;   # tools/live-smoke.mjs against the local test site
    e2enotif) bash tests/reset-db.sh main >/dev/null; node --test tests/e2e/notifications.test.mjs ;;
    e2epush) bash tests/reset-db.sh main >/dev/null; node --test tests/e2e/push.test.mjs ;;
    e2eonboard) bash tests/reset-db.sh main >/dev/null; node --test tests/e2e/onboarding.test.mjs ;;
    e2elegal) bash tests/reset-db.sh main >/dev/null; node --test tests/e2e/legal.test.mjs ;;   # /terms /refund /contact in both languages, links, public + sitemap
    e2edaily) bash tests/reset-db.sh main >/dev/null; node --test tests/e2e/daily.test.mjs ;;   # /daily /prayer /calendar /tasbeeh + Home strip, fixed clock
    e2eprayer) bash tests/reset-db.sh main >/dev/null; node --test tests/e2e/prayer-reminders.test.mjs ;;   # prayer reminders (024): card, saved setting, server worker
    e2etasbeeh) bash tests/reset-db.sh main >/dev/null; node --test tests/e2e/tasbeeh-sync.test.mjs ;;   # tasbeeh counts with the account (025)
    e2elibrary) bash tests/reset-db.sh main >/dev/null; node --test tests/e2e/library.test.mjs ;;   # the articles of every category: pages, reading tools, numbers of 028
    e2emarks) bash tests/reset-db.sh main >/dev/null; node --test tests/e2e/bookmarks-sync.test.mjs ;;   # Quran / hadith / dua bookmarks with the account (026)
    e2eqprogress) bash tests/reset-db.sh main >/dev/null; node --test tests/e2e/quran-progress.test.mjs ;;   # Quran reading progress with the account (027)
    e2eworship) bash tests/reset-db.sh main >/dev/null; node --test tests/e2e/worship.test.mjs ;;   # prayer record with the account (030), Ramadan, quiz, hifz, photo card, mosques, inheritance
    e2ebundle) node --test tests/e2e/bundle.test.mjs ;;   # all JavaScript as one file: same exports per module, two JS requests per page (no database)
    e2epay) bash tests/reset-db.sh main >/dev/null; node --test tests/e2e/payments.test.mjs ;;   # payment screens with a FAKE Razorpay (no real keys)
    calls-audio) bash tests/reset-db.sh main >/dev/null; node --test tests/e2e/calls-audio.test.mjs ;;   # real app screens + real LiveKit TEST server: two-way audio (needs LIVEKIT_TEST_*)
    livekit) bash tests/reset-db.sh main >/dev/null; node --test tests/e2e/livekit-real.test.mjs ;;   # real LiveKit TEST project (needs LIVEKIT_TEST_*)
    livekit-r0) bash tests/reset-db.sh main >/dev/null; node --test --test-name-pattern="^R0:" tests/e2e/livekit-real.test.mjs ;;   # connectivity only
    browserci) bash tests/reset-db.sh main >/dev/null; node --test tests/browserci.test.mjs ;;
    *) echo "unknown test set: $t" >&2; exit 2 ;;
  esac
done
echo "database tests finished: ${SEL[*]}"
