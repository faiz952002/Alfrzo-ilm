#!/usr/bin/env bash
# Clean-up audit after browser / guard tests (P1-P3, T1). Fails (non-zero) if anything the tests start is still there:
#   P1 PostgREST processes          P2 Chromium / headless-shell processes          P3 database-guard processes
#   T1 alfrzo-guard.* temporary folders (after the guard's own sweep of folders whose owner process is gone)
# Only this user's processes are counted. Used as the last step of the CI browser job (if: always()) and locally.
set -uo pipefail
cd "$(dirname "$0")/../.."
me="$(id -u)"; bad=0
count() { pgrep -u "$me" "$@" 2>/dev/null | grep -vx "$$" | wc -l; }
# processes that were just told to stop may need a moment: look again for up to 10 s before calling it a leak
for i in $(seq 1 50); do
  p1="$(count -x postgrest)"
  p2="$(count -f 'chrome-headless-shell|headless_shell|chromium|/chrome( |$)')"
  p3="$(count -f 'tests/lib/db-guard\.sh')"
  bash tests/lib/db-guard.sh sweep >/dev/null 2>&1 || true
  t1="$(find "${TMPDIR:-/tmp}" -maxdepth 1 -name 'alfrzo-guard.*' 2>/dev/null | wc -l)"
  [ "$p1$p2$p3$t1" = 0000 ] && break
  sleep 0.2
done
printf 'P1 postgrest processes : %s\nP2 chromium processes  : %s\nP3 guard processes     : %s\nT1 guard temp folders  : %s\n' "$p1" "$p2" "$p3" "$t1"
for v in "$p1" "$p2" "$p3" "$t1"; do [ "$v" -eq 0 ] || bad=1; done
if [ "$bad" -ne 0 ]; then echo "CLEAN-UP AUDIT FAILED: something was left behind" >&2; exit 1; fi
echo "clean-up audit: nothing left behind"
