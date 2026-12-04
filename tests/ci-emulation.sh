#!/usr/bin/env bash
# LOCAL EMULATION of the GitHub Actions "database" job (.github/workflows/tests.yml), for checking CI mode before
# anything is pushed. It needs a separate DISPOSABLE PostgreSQL that looks like the GitHub service container:
# TCP on 127.0.0.1, password authentication (scram), superuser postgres / password postgres - never a real database.
#   CI_EMU_PORT=55432 bash tests/ci-emulation.sh
# Behind an intercepting HTTPS proxy also set ALFRZO_EMU_CA_BUNDLE=<the proxy's CA bundle> (used by npm only, see below).
# It sets the same variables GitHub Actions sets, then runs the job's steps in the same order. This is NOT a GitHub
# Actions run; the real CI result only exists after a push (with the owner's approval).
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${CI_EMU_PORT:?set CI_EMU_PORT to the port of the disposable emulation server}"
TMP_RUNNER="$(mktemp -d)"; trap 'rm -rf "$TMP_RUNNER"' EXIT
# start from an empty environment: nothing from this machine (local-mode flags, other PG* settings) leaks in
run_ci() {
  env -i PATH="/usr/local/bin:/usr/bin:/bin" HOME="${HOME:-/tmp}" LANG=C.UTF-8 \
    CI=true GITHUB_ACTIONS=true GITHUB_WORKFLOW=Tests RUNNER_TEMP="$TMP_RUNNER" GITHUB_REPOSITORY=faiz952002/Alfrzo-ilm \
    ALFRZO_CI_TEST_DB=1 PGHOST=127.0.0.1 PGPORT="$PORT" PGUSER=postgres PGPASSWORD=postgres TMPDIR="${TMPDIR:-/tmp}" ${PLAYWRIGHT_BROWSERS_PATH:+PLAYWRIGHT_BROWSERS_PATH="$PLAYWRIGHT_BROWSERS_PATH"} "$@"
}
step() { echo "=== STEP: $1"; }

step "Guard must REFUSE a production-like configuration"
if run_ci env PGHOST=db.example.supabase.co bash tests/lib/db-guard.sh check; then echo "guard did not refuse"; exit 1; fi
if run_ci env RENDER=true bash tests/lib/db-guard.sh check; then echo "guard did not refuse"; exit 1; fi
if run_ci env ALFRZO_CI_TEST_DB= bash tests/lib/db-guard.sh check; then echo "guard did not refuse"; exit 1; fi
echo "refused as expected"
for t in guard db db3 db4 db5 db6 db7 db8 db9 contact migrations; do
  step "$t"
  run_ci bash tests/run-db-tests.sh "$t"
done
echo "=== DATABASE JOB STEPS PASSED"
# browser job (only with a PostgREST binary that tests/lib/verify-postgrest.sh has verified)
if [ -n "${ALFRZO_POSTGREST_BIN:-}" ]; then
  # L2 runs a real "npm ci" against registry.npmjs.org. In a sandbox whose HTTPS goes through an intercepting proxy,
  # npm must trust that proxy's CA, which the empty environment above removes. Give it back to npm ONLY, via an npm
  # user config holding just "cafile" (NPM_CONFIG_USERCONFIG is read by npm alone; TLS verification stays on). The
  # guard still starts psql and PostgREST with its own env -i, so they get nothing extra. GitHub runners need none of this.
  NPM_EMU=()
  if [ -n "${ALFRZO_EMU_CA_BUNDLE:-}" ]; then
    [ -f "$ALFRZO_EMU_CA_BUNDLE" ] && [ -r "$ALFRZO_EMU_CA_BUNDLE" ] || { echo "ALFRZO_EMU_CA_BUNDLE is not a readable file" >&2; exit 2; }
    printf 'cafile=%s\n' "$ALFRZO_EMU_CA_BUNDLE" > "$TMP_RUNNER/npmrc"
    NPM_EMU=(NPM_CONFIG_USERCONFIG="$TMP_RUNNER/npmrc")
  fi
  step "browserci"; run_ci env ALFRZO_POSTGREST_BIN="$ALFRZO_POSTGREST_BIN" "${NPM_EMU[@]}" bash tests/run-db-tests.sh browserci
  step "e2e (must be 29 passed, 0 failed, 0 skipped)"
  run_ci env ALFRZO_POSTGREST_BIN="$ALFRZO_POSTGREST_BIN" bash tests/run-db-tests.sh e2e > "$TMP_RUNNER/e2e.txt" 2>&1 || { tail -40 "$TMP_RUNNER/e2e.txt"; exit 1; }
  grep -E '^# (pass|fail|skipped) ' "$TMP_RUNNER/e2e.txt"
  grep -qx '# pass 31' "$TMP_RUNNER/e2e.txt" && grep -qx '# fail 0' "$TMP_RUNNER/e2e.txt" && grep -qx '# skipped 0' "$TMP_RUNNER/e2e.txt" || { echo "browser results not 31/0/0"; exit 1; }
  step "clean-up audit"; run_ci bash tests/lib/cleanup-audit.sh
  echo "=== BROWSER JOB STEPS PASSED"
fi
echo "=== CI EMULATION: ALL STEPS PASSED"
