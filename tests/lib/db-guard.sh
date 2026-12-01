#!/usr/bin/env bash
# =====================================================================================================
# Alfrzo Ilm - MANDATORY DATABASE GUARD for every test / migration script.
# Nothing in this repository may run psql / createdb / dropdb / pg_dump directly (CI checks this);
# everything goes through this file, which refuses to touch anything but a disposable local / CI test database.
#
#   bash tests/lib/db-guard.sh check                 environment checks only (no connection)
#   bash tests/lib/db-guard.sh verify  <key>         + one read-only verification query on that database
#   bash tests/lib/db-guard.sh run     <key> [flags] run SQL from stdin on a verified database
#                                                     flags (only these): -q -t -A -X --csv -F <sep>
#   bash tests/lib/db-guard.sh dump    <key> [--schema-only]  pg_dump of a verified database to stdout
#   bash tests/lib/db-guard.sh create  <key>         create the allowlisted database + set its marker
#   bash tests/lib/db-guard.sh drop    <key>         drop the allowlisted database (marker verified first)
#   bash tests/lib/db-guard.sh reset   <key>         drop + create
#   bash tests/lib/db-guard.sh name    <key>         print the allowlisted database name
#   bash tests/lib/db-guard.sh postgrest <key> <port>  start PostgREST (browser tests, local mode only) on the verified
#                                                     database; JWT test secret on stdin; runs until stopped
#
# Modes (exactly one):
#   local: ALFRZO_TEST_DB=1      not in CI; PGHOST = Unix-socket directory or loopback
#   CI   : ALFRZO_CI_TEST_DB=1   GitHub Actions of faiz952002/Alfrzo-ilm; PGHOST = 127.0.0.1 or localhost only, no
#                                PGHOSTADDR (the guard pins hostaddr=127.0.0.1); the server may report its Docker
#                                container address (172.16.0.0/12) - accepted in CI mode only, never in local mode
# Exit codes: 70 mode/environment, 71 production/Render sign, 72 host, 73 database name/key, 74 port,
#             75 service file / hostaddr, 76 secret-like variable, 77 forbidden argument / meta-command,
#             78 verification failed (name, marker or server address), 79 destructive operation refused.
# =====================================================================================================
set -euo pipefail

G_SELF_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
G_SHIM_DIR="$G_SELF_DIR/shims"
die() { echo "GUARD REFUSED ($1): $2" >&2; exit "$1"; }

# ---------------------------------------------------------------- clean-up for every way out ----------------
# Installed FIRST, before the guard creates anything, so INT / TERM / HUP at any moment of the start-up (and every
# error or normal end) runs it. Idempotent: does its work at most once. It touches only what THIS guard created:
# its own child process ($G_CHILD, the PostgREST it started) and its own temporary folders. A child that has already
# stopped is fine; a folder that cannot be removed is reported and makes the exit code non-zero.
G_EMPTY_CONF=""; G_CDIR=""; G_CHILD=""; G_PW=""; G_CLEANED=0
g_cleanup() {
  local rc=$? n log d bad=0
  [ "$G_CLEANED" = 1 ] && return 0
  G_CLEANED=1
  set +e
  if [ -n "$G_CHILD" ] && kill -0 "$G_CHILD" 2>/dev/null; then
    kill -TERM "$G_CHILD" 2>/dev/null
    for ((n = 0; n < 20; n++)); do kill -0 "$G_CHILD" 2>/dev/null || break; sleep 0.1; done
    if kill -0 "$G_CHILD" 2>/dev/null; then kill -KILL "$G_CHILD" 2>/dev/null; fi
  fi
  # PostgREST's own log, with the password masked
  if [ -n "$G_CDIR" ] && [ -s "$G_CDIR/postgrest.log" ]; then
    log="$(<"$G_CDIR/postgrest.log")"
    if [ -n "$G_PW" ]; then log="${log//"$G_PW"/***}"; fi
    printf '%s\n' "$log" | sed 's/^/[postgrest] /' >&2
  fi
  for d in "$G_CDIR" "$G_EMPTY_CONF"; do
    [ -n "$d" ] && [ -e "$d" ] || continue
    rm -rf -- "$d" 2>/dev/null
    if [ -e "$d" ]; then echo "GUARD CLEAN-UP ERROR: could not remove $d" >&2; bad=1; fi
  done
  if [ "$bad" -ne 0 ] && [ "$rc" -eq 0 ]; then exit 70; fi
}
trap 'g_cleanup' EXIT
# a signal ends the guard through the EXIT clean-up above (128 + signal number)
trap 'exit 130' INT; trap 'exit 143' TERM; trap 'exit 129' HUP

# ---------------------------------------------------------------- allowlist (exact names, no patterns) ----
# key -> exact database name, per mode. Nothing else can ever be created, used or dropped.
g_name() {
  local key="$1"
  if [ "$G_MODE" = local ]; then
    case "$key" in
      main) echo alfrzo_disposable_test ;;
      probe) echo alfrzo_disposable_guardprobe ;;
      m_fresh_plain) echo alfrzo_disposable_m_fresh_plain ;;
      m_fresh_supabase) echo alfrzo_disposable_m_fresh_supabase ;;
      m_up_plain) echo alfrzo_disposable_m_up_plain ;;
      m_up_supabase) echo alfrzo_disposable_m_up_supabase ;;
      m_order_plain) echo alfrzo_disposable_m_order_plain ;;
      m_order_supabase) echo alfrzo_disposable_m_order_supabase ;;
      m_fail_plain) echo alfrzo_disposable_m_fail_plain ;;
      m_fail_supabase) echo alfrzo_disposable_m_fail_supabase ;;
      m_h8) echo alfrzo_disposable_m_h8 ;;
      m_b009) echo alfrzo_disposable_m_b009 ;;
      m_rb010) echo alfrzo_disposable_m_rb010 ;;
      *) return 1 ;;
    esac
  else
    case "$key" in
      main) echo alfrzo_ci_disposable_test ;;
      probe) echo alfrzo_ci_disposable_guardprobe ;;
      m_fresh_plain) echo alfrzo_ci_disposable_m_fresh_plain ;;
      m_fresh_supabase) echo alfrzo_ci_disposable_m_fresh_supabase ;;
      m_up_plain) echo alfrzo_ci_disposable_m_up_plain ;;
      m_up_supabase) echo alfrzo_ci_disposable_m_up_supabase ;;
      m_order_plain) echo alfrzo_ci_disposable_m_order_plain ;;
      m_order_supabase) echo alfrzo_ci_disposable_m_order_supabase ;;
      m_fail_plain) echo alfrzo_ci_disposable_m_fail_plain ;;
      m_fail_supabase) echo alfrzo_ci_disposable_m_fail_supabase ;;
      m_h8) echo alfrzo_ci_disposable_m_h8 ;;
      m_b009) echo alfrzo_ci_disposable_m_b009 ;;
      m_rb010) echo alfrzo_ci_disposable_m_rb010 ;;
      *) return 1 ;;
    esac
  fi
}
g_marker() { if [ "$G_MODE" = local ]; then echo 'ALFRZO_DISPOSABLE_TEST v1 (local)'; else echo 'ALFRZO_DISPOSABLE_TEST v1 (ci)'; fi; }

# ---------------------------------------------------------------- G1 + N1: environment (no connection) ----
is_loopback() { case "$1" in 127.0.0.1|localhost|::1) return 0 ;; *) return 1 ;; esac; }
# Docker's private bridge range 172.16.0.0/12 (172.16.0.0 - 172.31.255.255). Used ONLY for the server address the
# database reports in CI mode: GitHub Actions reaches the postgres service container through 127.0.0.1, but the server
# inside the container sees its own container IP (e.g. 172.18.0.2).
is_docker_private() {
  local a="$1" o1 o2 o3 o4
  [[ "$a" =~ ^([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})$ ]] || return 1
  o1=$((10#${BASH_REMATCH[1]})); o2=$((10#${BASH_REMATCH[2]})); o3=$((10#${BASH_REMATCH[3]})); o4=$((10#${BASH_REMATCH[4]}))
  [ "$o1" -eq 172 ] && [ "$o2" -ge 16 ] && [ "$o2" -le 31 ] && [ "$o3" -le 255 ] && [ "$o4" -le 255 ]
}
g_check_env() {
  # mode
  local l="${ALFRZO_TEST_DB:-}" c="${ALFRZO_CI_TEST_DB:-}"
  if [ "$l" = 1 ] && [ "$c" = 1 ]; then die 70 "both ALFRZO_TEST_DB and ALFRZO_CI_TEST_DB are set"; fi
  if [ "$l" = 1 ]; then
    G_MODE=local
    if [ -n "${CI:-}" ] || [ -n "${GITHUB_ACTIONS:-}" ]; then die 70 "local mode, but CI / GITHUB_ACTIONS is set"; fi
  elif [ "$c" = 1 ]; then
    G_MODE=ci
    [ "${GITHUB_ACTIONS:-}" = true ] && [ "${CI:-}" = true ] && [ -n "${GITHUB_WORKFLOW:-}" ] && [ -n "${RUNNER_TEMP:-}" ] \
      && [ "${GITHUB_REPOSITORY:-}" = faiz952002/Alfrzo-ilm ] || die 70 "CI mode outside the project's GitHub Actions"
  else
    die 70 "set ALFRZO_TEST_DB=1 (local) or ALFRZO_CI_TEST_DB=1 (CI)"
  fi
  # production / Render signs
  if [ -n "${RENDER:-}" ] || [ "${NODE_ENV:-}" = production ] || env | grep -qE '^RENDER_[A-Z_]*='; then die 71 "Render / production environment detected"; fi
  # secret-like variables (names and values); values are never printed
  local n
  for n in SUPABASE_SERVICE_ROLE_KEY RAZORPAY_KEY_SECRET RAZORPAY_WEBHOOK_SECRET LIVEKIT_API_SECRET; do
    if [ -n "${!n:-}" ]; then die 76 "secret variable $n is set"; fi
  done
  if env | grep -qiE 'sb_secret_|rzp_live_|c2VydmljZV9yb2xl|supabase\.co'; then die 76 "a variable contains a production key or Supabase host"; fi
  # PostgREST must never take its settings (database URI, secret ...) from the environment
  if env | grep -qE '^PGRST_[A-Z_]*='; then die 72 "PGRST_* variables are set (PostgREST settings come from the guard only)"; fi
  # service configuration and alternate connection settings
  if [ -n "${PGSERVICE:-}" ] || [ -n "${PGSERVICEFILE:-}" ]; then die 75 "PGSERVICE / PGSERVICEFILE must not be set"; fi
  if [ -n "${PGHOSTADDR:-}" ] && ! is_loopback "$PGHOSTADDR"; then die 75 "PGHOSTADDR is not loopback"; fi
  if [ "$G_MODE" = ci ] && [ -n "${PGHOSTADDR:-}" ]; then die 75 "PGHOSTADDR is not allowed in CI mode (the guard sets the address itself)"; fi
  for n in DATABASE_URL DIRECT_URL SUPABASE_URL POSTGRES_URL PGURI; do
    local v="${!n:-}"
    if [ -n "$v" ] && ! [[ "$v" =~ ^[a-z]+://([^@/]*@)?(localhost|127\.0\.0\.1|\[::1\])(:[0-9]+)?(/|$) ]]; then die 72 "$n points to a non-local host"; fi
  done
  # host
  local h="${PGHOST:-}"
  [ -n "$h" ] || die 72 "PGHOST must be set explicitly"
  case "$h" in *supabase*) die 72 "PGHOST looks like Supabase" ;; esac
  if [ "$G_MODE" = local ]; then
    if [[ "$h" == /* ]]; then [ -d "$h" ] || die 72 "PGHOST socket directory does not exist"
    elif ! is_loopback "$h"; then die 72 "PGHOST is not a local socket directory or loopback"; fi
  else
    case "$h" in 127.0.0.1|localhost) ;; *) die 72 "CI mode needs PGHOST=127.0.0.1 or localhost" ;; esac
  fi
  # port
  local p="${PGPORT:-}"
  [[ "$p" =~ ^[0-9]{4,5}$ ]] && [ "$p" -ge 1024 ] && [ "$p" -le 65535 ] || die 74 "PGPORT must be a number between 1024 and 65535"
  # database name from the environment: unset, or exactly the main test database
  if [ -n "${PGDATABASE:-}" ] && [ "$PGDATABASE" != "$(g_name main)" ]; then die 73 "PGDATABASE is not the approved disposable test database"; fi
  return 0
}

# ---------------------------------------------------------------- binaries (never the blocking shims) -----
g_bin() {
  local tool="$1" d
  if [ -n "${ALFRZO_PG_BIN_DIR:-}" ]; then
    [[ "$ALFRZO_PG_BIN_DIR" == /* ]] && [ -x "$ALFRZO_PG_BIN_DIR/$tool" ] || die 70 "ALFRZO_PG_BIN_DIR has no $tool"
    echo "$ALFRZO_PG_BIN_DIR/$tool"; return
  fi
  local IFS=:
  for d in $PATH; do
    [ -n "$d" ] && [ "$(cd "$d" 2>/dev/null && pwd -P || echo)" != "$(cd "$G_SHIM_DIR" && pwd -P)" ] && [ -x "$d/$tool" ] && { echo "$d/$tool"; return; }
  done
  die 70 "$tool not found"
}
# PostgREST binary: first on PATH (never the shim directory), else the local test install; empty if none (no exit)
g_find_postgrest() {
  local d; local IFS=:
  for d in $PATH; do
    if [ -n "$d" ] && [ -x "$d/postgrest" ] && [ "$(cd "$d" 2>/dev/null && pwd -P || echo)" != "$(cd "$G_SHIM_DIR" && pwd -P)" ]; then echo "$d/postgrest"; return 0; fi
  done
  if [ -x /tmp/pgrst/postgrest ]; then echo /tmp/pgrst/postgrest; fi
  return 0
}
G_TMP_PREFIX="${TMPDIR:-/tmp}/alfrzo-guard."
# Removes the guard's OWN stale folders only: prefix alfrzo-guard., and either an .owner file naming a process that no
# longer runs (a guard killed with SIGKILL cannot clean up), or no .owner file and older than 5 minutes. Running guards'
# folders are never touched; nothing outside this prefix is ever touched.
g_sweep() {
  local d pid
  for d in "${G_TMP_PREFIX}"*; do
    [ -d "$d" ] && [ ! -L "$d" ] || continue
    if [ -f "$d/.owner" ]; then
      pid="$(head -c 16 "$d/.owner" 2>/dev/null || true)"
      [[ "$pid" =~ ^[0-9]+$ ]] || continue
      kill -0 "$pid" 2>/dev/null && continue
    else
      [ -n "$(find "$d" -maxdepth 0 -mmin +5 2>/dev/null)" ] || continue
    fi
    rm -rf -- "$d"
  done
}
# A private folder of this guard. Its name (with this process id, so no other running process can have it) is stored
# in the variable BEFORE the folder exists: whenever a signal arrives, the clean-up knows the folder.
g_newdir() {   # $1 = name of the variable that holds the folder
  local d="${G_TMP_PREFIX}$$.${RANDOM}${RANDOM}${RANDOM}"
  printf -v "$1" '%s' "$d"
  mkdir -m 700 -- "$d" 2>/dev/null || { printf -v "$1" '%s' ""; die 70 "could not create a private temporary folder"; }
  echo "$$" > "$d/.owner"
}
g_sweep
g_newdir G_EMPTY_CONF
# a clean environment: only what the connection needs; no PGSERVICE, PGSERVICEFILE, PGHOSTADDR, PGDATABASE, PGOPTIONS ...
g_exec() {
  env -i PATH="/usr/bin:/bin" HOME="${HOME:-/tmp}" LANG=C.UTF-8 PGSYSCONFDIR="$G_EMPTY_CONF" \
      ${PGUSER:+PGUSER="$PGUSER"} ${PGPASSWORD:+PGPASSWORD="$PGPASSWORD"} ${PGPASSFILE:+PGPASSFILE="$PGPASSFILE"} \
      ${FAKE_PSQL_LOG:+FAKE_PSQL_LOG="$FAKE_PSQL_LOG"} ${FAKE_PSQL_OUT:+FAKE_PSQL_OUT="$FAKE_PSQL_OUT"} "$@"
}
# CI mode pins hostaddr=127.0.0.1, so no name resolution (e.g. a changed /etc/hosts) can send the connection elsewhere
g_conninfo() {
  local pin=""; [ "$G_MODE" = ci ] && pin=" hostaddr=127.0.0.1"
  echo "host=$PGHOST$pin port=$PGPORT dbname=$1 sslmode=disable connect_timeout=5 application_name=alfrzo_test_guard"
}

# ---------------------------------------------------------------- G5 + N2: one read-only verification query
# Reads the database name, its comment (marker) and the real server address; compares them exactly here.
# On any mismatch the psql process has already ended (connection closed) and nothing else is run.
g_verify_db() {   # $1 = exact database name, $2 = expected marker ('' = maintenance database: marker not required)
  local db="$1" want="$2" out name marker addr enc sep=$'\x1f'
  out="$(printf '%s\n' "begin transaction read only;" \
     "select current_database(), coalesce(shobj_description(d.oid, 'pg_database'), ''), coalesce(host(inet_server_addr()), ''), pg_encoding_to_char(d.encoding) from pg_database d where d.datname = current_database();" \
     "rollback;" | g_exec "$(g_bin psql)" -X -q -t -A -F "$sep" -v ON_ERROR_STOP=1 -d "$(g_conninfo "$db")" 2>/dev/null)" \
     || die 78 "verification query failed on $db"
  IFS="$sep" read -r name marker addr enc <<<"$out" || true
  [ "$name" = "$db" ] || die 78 "connected database is not $db"
  if [ -n "$want" ]; then
    [ "$marker" = "$want" ] || die 78 "database $db has no valid disposable-test marker for this mode"
    [ "$enc" = UTF8 ] || die 78 "database $db is not UTF8 (production is UTF8; results would differ)"
  fi
  if [ -z "$addr" ]; then
    { [ "$G_MODE" = local ] && [[ "$PGHOST" == /* ]]; } || die 78 "server address is not loopback"
  elif is_loopback "$addr"; then :
  elif [ "$G_MODE" = ci ] && is_docker_private "$addr"; then :    # CI only: the service container's own Docker address
  else
    die 78 "server address $addr is not allowed (loopback; in CI mode also Docker 172.16.0.0/12)"
  fi
}
g_exists() {   # read-only, on the maintenance database
  g_verify_db postgres ''
  printf "select 1 from pg_database where datname = '%s';\n" "$1" | g_exec "$(g_bin psql)" -X -q -t -A -v ON_ERROR_STOP=1 -d "$(g_conninfo postgres)"
}

# ---------------------------------------------------------------- stdin filter: no connection switching ----
g_check_sql() {   # reads stdin, writes it to stdout if it contains no psql meta-command that could leave the verified database
  # kept in memory, not in a temporary file, so an interrupted run leaves nothing behind (the "x" keeps final newlines)
  local sql; sql="$(cat; printf x)"; sql="${sql%x}"
  # here-string, not a pipe: with pipefail a pipe could fail (SIGPIPE) and let a forbidden command through
  if grep -qE '\\(c|connect|!|setenv|i|ir|include|include_relative|o|out|copy|cd|w|write|password|getenv)([[:space:]]|$)' <<<"$sql"; then
    die 77 "psql meta-commands that switch connection or touch files are not allowed"
  fi
  printf '%s' "$sql"
}

# PostgREST clean-up: done by g_cleanup (top of this file) - child stopped, log shown with the password masked, files removed

# ---------------------------------------------------------------- commands -----------------------------------
main() {
  local cmd="${1:-}"; shift || true
  g_check_env
  local key="${1:-}" db
  if [ "$cmd" != check ] && [ "$cmd" != sweep ]; then
    [ -n "$key" ] || die 73 "missing database key"
    db="$(g_name "$key")" || die 73 "unknown database key (not on the allowlist)"
    shift
  fi
  case "$cmd" in
    check) echo "guard ok ($G_MODE)" ;;
    sweep) g_sweep; echo "swept stale guard folders" ;;
    name) echo "$db" ;;
    verify) g_verify_db "$db" "$(g_marker)"; echo "verified $db ($G_MODE)" ;;
    run)
      local args=() a
      while [ $# -gt 0 ]; do
        a="$1"; shift
        case "$a" in
          -q|-t|-A|-X|--csv) args+=("$a") ;;
          -F) [ $# -gt 0 ] && [ "${#1}" -le 2 ] || die 77 "bad -F"; args+=(-F "$1"); shift ;;
          *) die 77 "argument '$a' is not allowed (connection settings come from the guard only)" ;;
        esac
      done
      local sql; sql="$(g_check_sql)"
      g_verify_db "$db" "$(g_marker)"
      printf '%s\n' "$sql" | g_exec "$(g_bin psql)" -X -v ON_ERROR_STOP=1 "${args[@]}" -d "$(g_conninfo "$db")" ;;
    dump)
      local only=()
      if [ $# -eq 1 ] && [ "$1" = --schema-only ]; then only=(--schema-only); elif [ $# -ne 0 ]; then die 77 "dump takes no extra arguments except --schema-only"; fi
      g_verify_db "$db" "$(g_marker)"
      g_exec "$(g_bin pg_dump)" --no-owner "${only[@]}" -d "$(g_conninfo "$db")" ;;
    create)
      [ $# -eq 0 ] || die 77 "create takes no extra arguments"
      g_verify_db postgres ''
      printf '%s\n' "create database \"$db\" with template template0 encoding 'UTF8';" "comment on database \"$db\" is '$(g_marker)';" \
        | g_exec "$(g_bin psql)" -X -q -v ON_ERROR_STOP=1 -d "$(g_conninfo postgres)"
      g_verify_db "$db" "$(g_marker)" ;;
    drop)
      [ $# -eq 0 ] || die 77 "drop takes no extra arguments"
      local ex; ex="$(g_exists "$db")"              # read-only; a failed check stops here (set -e)
      if [ -n "$ex" ]; then
        ( g_verify_db "$db" "$(g_marker)" ) || die 79 "refusing to drop $db: marker / name / address not verified"
        printf '%s\n' "drop database \"$db\" with (force);" | g_exec "$(g_bin psql)" -X -q -v ON_ERROR_STOP=1 -d "$(g_conninfo postgres)"
      fi ;;
    reset) "$0" drop "$key"; "$0" create "$key" ;;
    postgrest)
      [ $# -eq 1 ] && [[ "$1" =~ ^[0-9]{4,5}$ ]] && [ "$1" -ge 1024 ] && [ "$1" -le 65535 ] || die 77 "postgrest needs one port number (1024-65535)"
      local port="$1" secret bin runas="${ALFRZO_PGRST_RUNAS:-}" cdir uri pw="" setpriv i
      IFS= read -r secret || true
      [[ "$secret" =~ ^[A-Za-z0-9_-]{32,128}$ ]] || die 77 "the JWT test secret (stdin) must be 32-128 letters, digits, - or _"
      if [ -n "${ALFRZO_POSTGREST_BIN:-}" ]; then bin="$ALFRZO_POSTGREST_BIN"
      elif [ "$G_MODE" = local ]; then bin="$(g_find_postgrest)"
      else bin=""; fi      # CI mode: no search, no fallback - only the binary the workflow verified
      [[ "$bin" == /* ]] && [ -x "$bin" ] || die 70 "PostgREST binary not found"
      if [ -n "$runas" ]; then
        [ "$G_MODE" = local ] || die 77 "ALFRZO_PGRST_RUNAS is for local mode only"
        [[ "$runas" =~ ^[a-z_][a-z0-9_-]{0,31}$ ]] && [ "$runas" != root ] && id -u "$runas" >/dev/null 2>&1 || die 77 "ALFRZO_PGRST_RUNAS must be an existing non-root user"
        G_RUNUSER="$(command -v runuser || true)"; [[ "$G_RUNUSER" == /* ]] || die 70 "runuser not found"
      fi
      if [ "$G_MODE" = ci ]; then
        # the same pinned hash as tests/lib/verify-postgrest.sh (read from that file, so there is one source)
        local want got
        want="$(sed -n "s/^PGRST_BINARY_SHA256='\([0-9a-f]\{64\}\)'.*/\1/p" "$G_SELF_DIR/verify-postgrest.sh")"
        got="$(sha256sum "$bin" | cut -c1-64)"
        [ -n "$want" ] && [ "$got" = "$want" ] || die 70 "PostgREST binary is not the verified release (sha256 mismatch)"
      fi
      setpriv="$(command -v setpriv || true)"; [[ "$setpriv" == /* ]] || die 70 "setpriv not found (needed so PostgREST stops when the guard stops)"
      g_verify_db "$db" "$(g_marker)"
      g_newdir G_CDIR; cdir="$G_CDIR"
      # every way out (end, error, INT, TERM, HUP) runs g_cleanup: PostgREST stopped, files removed. A signal while
      # PostgREST serves is the normal way to stop it, so from here on it ends with exit code 0 (as before).
      trap 'exit 0' TERM INT HUP
      if [ "$G_MODE" = ci ]; then
        # CI: the service container needs a password for TCP logins. A new one per run, from /dev/urandom; it reaches
        # PostgreSQL only through stdin (bash builtins only - never a process argument), in a session whose statement
        # logging is switched off first, so it cannot appear in the container log printed by GitHub.
        pw="$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
        [ "${#pw}" -eq 64 ] || die 70 "could not create a password"
        G_PW="$pw"
        printf '%s\n' "set log_statement = 'none';" "set log_min_error_statement = 'panic';" "set log_min_duration_statement = -1;" \
          "do \$\$ begin if not exists (select 1 from pg_roles where rolname = 'authenticator') then create role authenticator noinherit login; end if; end \$\$;" \
          "alter role authenticator with login password '$pw';" "grant anon, authenticated, service_role to authenticator;" \
          | g_exec "$(g_bin psql)" -X -q -v ON_ERROR_STOP=1 -d "$(g_conninfo "$db")" >/dev/null 2>&1 || die 70 "could not prepare the PostgREST login role"
        uri="postgres://authenticator:$pw@127.0.0.1:$PGPORT/$db"
      elif [[ "$PGHOST" == /* ]]; then uri="postgres://authenticator@/$db?host=$PGHOST&port=$PGPORT"
      else uri="postgres://authenticator@$PGHOST:$PGPORT/$db"; fi
      ( umask 077; printf '%s\n' "db-uri = \"$uri\"" 'db-schemas = "public"' 'db-anon-role = "anon"' "jwt-secret = \"$secret\"" \
          "server-port = $port" 'server-host = "127.0.0.1"' 'log-level = "error"' > "$cdir/postgrest.conf" )
      chmod 600 "$cdir/postgrest.conf"; : > "$cdir/postgrest.log"; chmod 600 "$cdir/postgrest.log"
      if [ -n "$runas" ]; then chown -R "$runas" "$cdir"; fi
      # empty environment (no PG*, PGRST_*, DATABASE_URL, secrets); setpriv: PostgREST gets TERM if the guard dies
      if [ -n "$runas" ]; then
        env -i PATH="/usr/bin:/bin" HOME=/tmp LANG=C.UTF-8 PGSYSCONFDIR="$G_EMPTY_CONF" "$setpriv" --pdeathsig TERM -- "$G_RUNUSER" -u "$runas" -- "$bin" "$cdir/postgrest.conf" </dev/null >>"$cdir/postgrest.log" 2>&1 &
      else
        env -i PATH="/usr/bin:/bin" HOME=/tmp LANG=C.UTF-8 PGSYSCONFDIR="$G_EMPTY_CONF" "$setpriv" --pdeathsig TERM -- "$bin" "$cdir/postgrest.conf" </dev/null >>"$cdir/postgrest.log" 2>&1 &
      fi
      G_CHILD=$!
      # ready = the port answers; then the configuration file (database URI, secrets) is deleted at once
      for ((i = 0; i < 200; i++)); do
        kill -0 "$G_CHILD" 2>/dev/null || die 70 "PostgREST stopped while starting"
        if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then break; fi
        sleep 0.1
      done
      [ "$i" -lt 200 ] || die 70 "PostgREST did not open port $port"
      rm -f "$cdir/postgrest.conf"
      echo "postgrest ready on 127.0.0.1:$port (configuration file removed)" >&2
      wait "$G_CHILD" || true ;;
    *) die 77 "unknown command '$cmd'" ;;
  esac
}
main "$@"
