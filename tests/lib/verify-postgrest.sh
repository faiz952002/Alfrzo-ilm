#!/usr/bin/env bash
# Verifies the PostgREST release used by the browser tests BEFORE it may run (C1-C3).
#   bash tests/lib/verify-postgrest.sh <tarball> <empty-output-dir>
# Pinned values (independently checked by the owner's session on 2026-11-29: the official GitHub release asset
# downloaded on 2026-11-11 and again on 2026-11-29 gave the same tarball hash; the extracted binary matched a separately
# installed copy and reported "PostgREST 12.2.3"):
PGRST_VERSION='PostgREST 12.2.3'
PGRST_TARBALL_SHA256='9f71269e61ac3a940281e93ff415760f5957e430e475ba4c3889f3ede7d5527c'   # postgrest-v12.2.3-linux-static-x64.tar.xz
PGRST_BINARY_SHA256='870a77f49508479bc87c5504b6b0c3715c7220926932d916b0d73952b297c617'    # the 'postgrest' file inside it
# On ANY mismatch the extracted file is deleted and the exit code is non-zero, so nothing can start PostgREST.
set -euo pipefail
fail() { echo "POSTGREST VERIFICATION FAILED: $1" >&2; [ -n "${OUT:-}" ] && rm -f "$OUT/postgrest"; exit 1; }

check_version() {   # $1 = binary; exact version line
  local v; v="$(env -i "$1" --version 2>/dev/null | head -1 || true)"   # empty environment: no PGRST_* / PG* settings
  [ "$v" = "$PGRST_VERSION" ] || fail "version is '$v', expected '$PGRST_VERSION'"
}

if [ "${1:-}" = --check-version-only ]; then   # test hook for C3: checks only the version line of a given binary
  [ $# -eq 2 ] && [ -x "$2" ] || { echo "usage: --check-version-only <binary>" >&2; exit 2; }
  OUT=""; check_version "$2"; echo "version ok"; exit 0
fi

[ $# -eq 2 ] || { echo "usage: verify-postgrest.sh <tarball> <empty-output-dir>" >&2; exit 2; }
TARBALL="$1"; OUT="$2"
[ -f "$TARBALL" ] || fail "no tarball at $TARBALL"
[ -d "$OUT" ] && [ -z "$(ls -A "$OUT")" ] || { echo "output dir must exist and be empty" >&2; exit 2; }
got="$(sha256sum "$TARBALL" | cut -c1-64)"
[ "$got" = "$PGRST_TARBALL_SHA256" ] || fail "tarball sha256 $got does not match the pinned value"
tar -xJf "$TARBALL" -C "$OUT" postgrest || fail "tarball has no 'postgrest' file"
got="$(sha256sum "$OUT/postgrest" | cut -c1-64)"
[ "$got" = "$PGRST_BINARY_SHA256" ] || fail "binary sha256 $got does not match the pinned value"
chmod 755 "$OUT/postgrest"
check_version "$OUT/postgrest"
echo "verified: $PGRST_VERSION, tarball and binary sha256 match the pinned values -> $OUT/postgrest"
