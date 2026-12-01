#!/usr/bin/env bash
# S2: the PostgREST password must not appear in the PostgreSQL server log, even with log_statement=all.
# Needs a DISPOSABLE PostgreSQL like the GitHub service container (see tests/ci-emulation.sh), started with
# log_statement=all, and the path of its log file:
#   CI_EMU_PORT=55432 CI_EMU_LOG=/path/to/server.log bash tests/s2-postgres-log.sh
# Runs the guard in CI mode (emulated GitHub variables), starts the real, verified PostgREST once, stops it, then
# searches the server log. Exit code non-zero on any finding.
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${CI_EMU_PORT:?}"; LOG="${CI_EMU_LOG:?}"; PGRST="${ALFRZO_POSTGREST_BIN:?verified PostgREST binary}"
[ -f "$LOG" ] || { echo "no server log at $LOG" >&2; exit 2; }
T="$(mktemp -d)"; G=""; CLEANED=0
# Clean-up for every way out (normal end, failure, Ctrl-C, TERM, HUP). Idempotent: runs its work at most once.
# Stops only the guard this script started ($G). A guard that already stopped is a successful clean-up; a guard that
# is still alive afterwards, or a temporary folder that cannot be removed, is reported and makes the exit code non-zero.
cleanup() {
  local rc=$? err=0 i
  set +e
  [ "$CLEANED" = 1 ] && return 0
  CLEANED=1
  if [ -n "$G" ] && kill -0 "$G" 2>/dev/null; then
    kill -TERM "$G" 2>/dev/null
    for i in $(seq 1 50); do kill -0 "$G" 2>/dev/null || break; sleep 0.1; done
  fi
  [ -n "$G" ] && wait "$G" 2>/dev/null     # only reaps the child; its own exit status is not a clean-up result
  if [ -n "$G" ] && kill -0 "$G" 2>/dev/null; then echo "CLEAN-UP ERROR: guard process $G is still running" >&2; err=1; fi
  if [ -n "$P" ] && pgrep -f "postgrest main $P\$" >/dev/null; then echo "CLEAN-UP ERROR: guard for port $P still running" >&2; err=1; fi
  if [ -d "$T" ]; then rm -rf -- "$T" || { echo "CLEAN-UP ERROR: could not remove $T" >&2; err=1; }; fi
  [ "$rc" -eq 0 ] && [ "$err" -ne 0 ] && rc=1
  exit "$rc"
}
P=""
trap cleanup EXIT
trap 'exit 130' INT; trap 'exit 143' TERM; trap 'exit 129' HUP
ci() { env -i PATH="$PWD/tests/lib/shims:/usr/local/bin:/usr/bin:/bin" HOME=/tmp LANG=C.UTF-8 TMPDIR="${TMPDIR:-/tmp}" \
         CI=true GITHUB_ACTIONS=true GITHUB_WORKFLOW=Tests RUNNER_TEMP="$T" GITHUB_REPOSITORY=faiz952002/Alfrzo-ilm \
         ALFRZO_CI_TEST_DB=1 PGHOST=127.0.0.1 PGPORT="$PORT" PGUSER=postgres PGPASSWORD=postgres ALFRZO_POSTGREST_BIN="$PGRST" "$@"; }
start_line=$(($(wc -l < "$LOG") + 1))
ci bash tests/reset-db.sh main >/dev/null
P=$((4600 + RANDOM % 300))
# started directly (not through a shell function), so $! is the guard itself and TERM reaches it
env -i PATH="$PWD/tests/lib/shims:/usr/local/bin:/usr/bin:/bin" HOME=/tmp LANG=C.UTF-8 TMPDIR="${TMPDIR:-/tmp}" \
  CI=true GITHUB_ACTIONS=true GITHUB_WORKFLOW=Tests RUNNER_TEMP="$T" GITHUB_REPOSITORY=faiz952002/Alfrzo-ilm \
  ALFRZO_CI_TEST_DB=1 PGHOST=127.0.0.1 PGPORT="$PORT" PGUSER=postgres PGPASSWORD=postgres ALFRZO_POSTGREST_BIN="$PGRST" \
  bash tests/lib/db-guard.sh postgrest main "$P" <<<'test-secret-test-secret-test-secret-123456' 2>"$T/guard.err" &
G=$!
for i in $(seq 1 100); do grep -q 'postgrest ready' "$T/guard.err" 2>/dev/null && break; sleep 0.1; done
grep -q 'postgrest ready' "$T/guard.err" || { echo "PostgREST did not start:"; cat "$T/guard.err"; exit 1; }
code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$P/categories?select=id&limit=1")
kill -TERM "$G"; wait "$G" 2>/dev/null || true
for i in $(seq 1 50); do kill -0 "$G" 2>/dev/null || break; sleep 0.1; done
echo "guard and PostgREST stopped: $( (kill -0 "$G" 2>/dev/null || pgrep -f "postgrest main $P" >/dev/null) && echo NO || echo yes)"
tail -n +"$start_line" "$LOG" > "$T/new.log"
echo "PostgREST answered: HTTP $code"
echo "server log lines written during this test: $(wc -l < "$T/new.log")"
echo "statements logged (logging was really on): $(grep -c 'LOG:  statement:' "$T/new.log" || true)"
leak=$(grep -ciE 'password|alter role' "$T/new.log" || true)
echo "lines mentioning PASSWORD / ALTER ROLE: $leak"
echo "guard output mentioning a 64-hex secret: $(grep -cE '[0-9a-f]{64}' "$T/guard.err" || true)"
[ "$code" = 200 ] && [ "$(grep -c 'LOG:  statement:' "$T/new.log" || true)" -gt 0 ] && [ "$leak" -eq 0 ] && ! grep -qE '[0-9a-f]{64}' "$T/guard.err" \
  && echo "S2 PASSED" || { echo "S2 FAILED"; exit 1; }
