// Tests of the mandatory database guard (tests/lib/db-guard.sh): G-1 ... G-21.
// Refused configurations are run against a LOGGING FAKE psql / pg_dump, so the test can count exactly how many
// database commands were attempted (0 before a connection is allowed; exactly 1 read-only verification query when
// the database itself does not verify). G-14, G-16, G-17 and G-21 use the real local disposable test server.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GUARD = path.join(ROOT, 'tests/lib/db-guard.sh');
const SHIMS = path.join(ROOT, 'tests/lib/shims');
const SEP = '\x1f';
let FAKE, LOG, PGRST_LOG, GUARD_T;

before(() => {
  FAKE = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-fake-'));
  LOG = path.join(FAKE, 'calls.log');
  // logging fake: records the tool, its arguments and its stdin; prints FAKE_PSQL_OUT (the "verification row")
  const fake = `#!/usr/bin/env bash\n{ echo "CALL $(basename "$0") $*"; cat; echo; echo "END"; } >> "$FAKE_PSQL_LOG"\nprintf '%s\\n' "\${FAKE_PSQL_OUT:-}"\n`;
  for (const t of ['psql', 'pg_dump']) { fs.writeFileSync(path.join(FAKE, t), fake); fs.chmodSync(path.join(FAKE, t), 0o755); }
  // slow psql: marks that a query is running, waits 1 s, then behaves like the logging fake (a slow verification query)
  fs.mkdirSync(path.join(FAKE, 'slow'));
  fs.writeFileSync(path.join(FAKE, 'slow', 'psql'), `#!/usr/bin/env bash\n: > "$FAKE_PSQL_LOG.inquery"\nsleep 1\nexec ${JSON.stringify(path.join(FAKE, 'psql'))} "$@"\n`);
  fs.chmodSync(path.join(FAKE, 'slow', 'psql'), 0o755);
  // fake PostgREST: records its arguments, its whole environment and the configuration it was given, then exits.
  // (its log path is written into the script, because the guard gives PostgREST an empty environment)
  PGRST_LOG = path.join(FAKE, 'pgrst.log');
  // fake PostgREST (Python, absolute interpreter path because the guard gives it an empty environment): records its
  // arguments, environment and configuration, opens the configured port like PostgREST, logs TERMINATED on SIGTERM.
  // 'postgrest' stops by itself after 1.5 s; 'postgrest-stay' runs until it is stopped; 'postgrest-slow' waits 30 s
  // before it opens its port (a PostgREST that is still starting).
  for (const name of ['postgrest', 'postgrest-stay', 'postgrest-slow']) {   // identical content (same sha256); behaviour by file name
    fs.writeFileSync(path.join(FAKE, name), `#!/usr/bin/python3
import os, re, signal, socket, sys, time
LOG = ${JSON.stringify(PGRST_LOG)}
conf = sys.argv[-1]; text = open(conf).read()
with open(LOG, 'a') as f:
    f.write('START ' + ' '.join(sys.argv[1:]) + '\\nPID ' + str(os.getpid()) + '\\n--- ENV\\n' + '\\n'.join(sorted(os.environ)) + '\\n--- CONF\\n' + text + '--- END\\n')
def term(*_):
    open(LOG, 'a').write('TERMINATED\\n'); sys.exit(0)
signal.signal(signal.SIGTERM, term)
if os.path.basename(sys.argv[0]) == 'postgrest-slow':
    time.sleep(30)
s = socket.socket(); s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
s.bind(('127.0.0.1', int(re.search(r'server-port = (\\d+)', text).group(1)))); s.listen(5); s.settimeout(0.2)
end = time.time() + (3600 if os.path.basename(sys.argv[0]) == 'postgrest-stay' else 1.5)
while time.time() < end:
    try:
        c, _ = s.accept(); c.close()
    except socket.timeout:
        pass
open(LOG, 'a').write('EXITED\\n')
`);
    fs.chmodSync(path.join(FAKE, name), 0o755);
  }
  // copy of the guard for the CI-mode fake tests: identical script, but its verify-postgrest.sh pins the FAKE's hash
  GUARD_T = path.join(FAKE, 'guardcopy', 'db-guard.sh');
  fs.mkdirSync(path.join(FAKE, 'guardcopy', 'shims'), { recursive: true });
  fs.copyFileSync(GUARD, GUARD_T);
  for (const f of fs.readdirSync(SHIMS)) fs.copyFileSync(path.join(SHIMS, f), path.join(FAKE, 'guardcopy', 'shims', f));
  const fakeSha = crypto.createHash('sha256').update(fs.readFileSync(path.join(FAKE, 'postgrest'))).digest('hex');
  fs.writeFileSync(path.join(FAKE, 'guardcopy', 'verify-postgrest.sh'), `PGRST_BINARY_SHA256='${fakeSha}'   # test copy only\n`);
});
after(() => fs.rmSync(FAKE, { recursive: true, force: true }));

// a clean environment built from scratch (never the real CI environment), in local or CI mode
const SYS_PATH = `${SHIMS}:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin`;
const SOCK = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-sock-'));
const baseLocal = () => ({ PATH: SYS_PATH, HOME: os.tmpdir(), TMPDIR: os.tmpdir(), ALFRZO_TEST_DB: '1', PGHOST: SOCK, PGPORT: '54329', PGUSER: 'postgres' });
const baseCI = () => ({ PATH: SYS_PATH, HOME: os.tmpdir(), TMPDIR: os.tmpdir(), ALFRZO_CI_TEST_DB: '1', CI: 'true', GITHUB_ACTIONS: 'true', GITHUB_WORKFLOW: 'Tests',
  RUNNER_TEMP: os.tmpdir(), GITHUB_REPOSITORY: 'faiz952002/Alfrzo-ilm', PGHOST: '127.0.0.1', PGPORT: '5432', PGUSER: 'postgres', PGPASSWORD: 'postgres' });
const fakeEnv = (env, out = '') => ({ ...env, ALFRZO_PG_BIN_DIR: FAKE, FAKE_PSQL_LOG: LOG, FAKE_PSQL_OUT: out });
const g = (env, args, input = '', guard = GUARD) => { fs.rmSync(LOG, { force: true }); return spawnSync('bash', [guard, ...args], { env, input, encoding: 'utf8' }); };
const calls = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n').filter(l => l.startsWith('CALL ')) : []);
const refused = (r, code, what) => {
  assert.equal(r.status, code, `${what}: exit ${r.status}, stderr: ${r.stderr}`);
  assert.match(r.stderr, /GUARD REFUSED/, what);
};
const zeroCalls = (env, args, code, what, input = 'select 1;') => { const r = g(fakeEnv(env), args, input); refused(r, code, what); assert.deepEqual(calls(), [], `${what}: no database command may run`); };

// ---------------------------------------------------------------- G-1 ... G-10: refused before any connection
test('G-1: mode flags: none, both, local with CI variables, CI outside the project\'s GitHub Actions -> 70, 0 calls', () => {
  const { ALFRZO_TEST_DB, ...none } = baseLocal();
  zeroCalls(none, ['verify', 'main'], 70, 'no flag');
  zeroCalls({ ...baseLocal(), ALFRZO_CI_TEST_DB: '1' }, ['verify', 'main'], 70, 'both flags');
  zeroCalls({ ...baseLocal(), CI: 'true' }, ['verify', 'main'], 70, 'local flag + CI');
  zeroCalls({ ...baseLocal(), GITHUB_ACTIONS: 'true' }, ['verify', 'main'], 70, 'local flag + GITHUB_ACTIONS');
  for (const k of ['GITHUB_ACTIONS', 'CI', 'GITHUB_WORKFLOW', 'RUNNER_TEMP']) { const e = baseCI(); delete e[k]; zeroCalls(e, ['verify', 'main'], 70, `CI without ${k}`); }
  zeroCalls({ ...baseCI(), GITHUB_REPOSITORY: 'someone/fork' }, ['verify', 'main'], 70, 'CI of another repository');
});

test('G-2: Render / production signs stop both modes -> 71, 0 calls', () => {
  for (const base of [baseLocal, baseCI]) {
    zeroCalls({ ...base(), RENDER: 'true' }, ['verify', 'main'], 71, 'RENDER');
    zeroCalls({ ...base(), RENDER_SERVICE_ID: 'srv-x' }, ['verify', 'main'], 71, 'RENDER_SERVICE_ID');
    zeroCalls({ ...base(), RENDER_EXTERNAL_URL: 'https://x.onrender.com' }, ['verify', 'main'], 71, 'RENDER_EXTERNAL_URL');
    zeroCalls({ ...base(), NODE_ENV: 'production' }, ['verify', 'main'], 71, 'NODE_ENV=production');
  }
});

test('G-3 / G-4: PGSERVICE, PGSERVICEFILE, non-loopback PGHOSTADDR -> 75, 0 calls', () => {
  zeroCalls({ ...baseLocal(), PGSERVICE: 'prod' }, ['run', 'main'], 75, 'PGSERVICE');
  zeroCalls({ ...baseLocal(), PGSERVICEFILE: '/tmp/x.conf' }, ['run', 'main'], 75, 'PGSERVICEFILE');
  zeroCalls({ ...baseLocal(), PGHOSTADDR: '10.0.0.5' }, ['run', 'main'], 75, 'PGHOSTADDR remote');
  zeroCalls({ ...baseCI(), PGHOSTADDR: '52.1.2.3' }, ['run', 'main'], 75, 'PGHOSTADDR remote (CI)');
});

test('G-5: remote or Supabase hosts -> 72, 0 calls', () => {
  // a Supabase host is already caught by the production-host scan (76); any other remote host by the host check (72)
  for (const h of ['db.abcdefgh.supabase.co', 'aws-0-ap-south-1.pooler.supabase.com'])
    zeroCalls({ ...baseLocal(), PGHOST: h }, ['run', 'main'], 76, `PGHOST=${h}`);
  for (const h of ['10.1.2.3', 'example.com', 'my-supabase-mirror.internal', '/does/not/exist'])
    zeroCalls({ ...baseLocal(), PGHOST: h }, ['run', 'main'], 72, `PGHOST=${h}`);
  zeroCalls({ ...baseCI(), PGHOST: SOCK }, ['run', 'main'], 72, 'CI with a socket directory');
  const { PGHOST, ...noHost } = baseLocal(); zeroCalls(noHost, ['run', 'main'], 72, 'PGHOST unset');
});

test('G-6: wrong / wildcard database names and keys -> 73, 0 calls', () => {
  for (const d of ['askdeen', 'postgres', '%', '*', 'alfrzo_disposable_%', 'alfrzo_ci_disposable_test'])
    zeroCalls({ ...baseLocal(), PGDATABASE: d }, ['run', 'main'], 73, `PGDATABASE=${d}`);
  for (const k of ['askdeen', 'alfrzo_disposable_test', '%', '*', 'm_%', 'main;drop', ''])
    zeroCalls(baseLocal(), ['run', k], 73, `key ${JSON.stringify(k)}`);
});

test('G-7: bad PGPORT -> 74, 0 calls', () => {
  for (const p of ['abc', '80', '70000', '', '5432;x']) zeroCalls({ ...baseLocal(), PGPORT: p }, ['run', 'main'], 74, `PGPORT=${JSON.stringify(p)}`);
});

test('G-8: remote DATABASE_URL / DIRECT_URL / SUPABASE_URL -> 72 or 76, 0 calls', () => {
  zeroCalls({ ...baseLocal(), DATABASE_URL: 'postgres://u@db.example.org:5432/postgres' }, ['run', 'main'], 72, 'DATABASE_URL');
  zeroCalls({ ...baseLocal(), DIRECT_URL: 'postgresql://u@10.0.0.1/db' }, ['run', 'main'], 72, 'DIRECT_URL');
  zeroCalls({ ...baseLocal(), SUPABASE_URL: 'https://abcdefgh.supabase.co' }, ['run', 'main'], 76, 'SUPABASE_URL (Supabase host)');
  zeroCalls({ ...baseCI(), SUPABASE_URL: 'https://api.example.org' }, ['run', 'main'], 72, 'SUPABASE_URL remote (CI)');
});

test('G-9: secret-like variables -> 76, 0 calls', () => {
  zeroCalls({ ...baseLocal(), SUPABASE_SERVICE_ROLE_KEY: 'x' }, ['run', 'main'], 76, 'service role key');
  zeroCalls({ ...baseLocal(), RAZORPAY_KEY_SECRET: 'x' }, ['run', 'main'], 76, 'razorpay secret');
  zeroCalls({ ...baseLocal(), LIVEKIT_API_SECRET: 'x' }, ['run', 'main'], 76, 'livekit secret');
  zeroCalls({ ...baseCI(), SOMETHING: 'sb_secret_abc123' }, ['run', 'main'], 76, 'sb_secret_ value');
  zeroCalls({ ...baseLocal(), OTHER: 'rzp_live_abc' }, ['run', 'main'], 76, 'rzp_live_ value');
  zeroCalls({ ...baseLocal(), JWT: 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.x' }, ['run', 'main'], 76, 'service_role JWT');
});

test('G-10: connection settings or connection-switching meta-commands from the caller -> 77, 0 calls', () => {
  for (const a of [['-d', 'postgres://u@db.x.supabase.co/postgres'], ['-h', '10.0.0.1'], ['-p', '5432'], ['-U', 'admin'], ['service=prod'], ['host=db.example.org'], ['-c', 'select 1'], ['-f', '/etc/passwd']])
    zeroCalls(baseLocal(), ['run', 'main', ...a], 77, `argument ${a.join(' ')}`);
  for (const s of ['\\c postgres', 'select 1;\n\\connect other', '\\! rm -rf /tmp/x', '\\setenv PGHOST x', '\\i other.sql', '\\o /tmp/out', '\\copy t to /tmp/x'])
    zeroCalls(baseLocal(), ['run', 'main'], 77, `meta-command ${JSON.stringify(s)}`, s);
  zeroCalls(baseLocal(), ['dump', 'main', '--host=x'], 77, 'dump with extra args');
  zeroCalls(baseLocal(), ['drop', 'main', 'other'], 77, 'drop with extra args');
});

// ---------------------------------------------------------------- G-11 ... G-13: exactly one read-only query
const verifyRefused = (env, out, what) => {
  const r = g(fakeEnv(env, out), ['run', 'main'], 'create table should_never_run(i int);');
  refused(r, 78, what);
  const c = calls();
  assert.equal(c.length, 1, `${what}: exactly one database command`);
  const log = fs.readFileSync(LOG, 'utf8');
  assert.match(log, /begin transaction read only;/, `${what}: the one query is read-only`);
  assert.doesNotMatch(log, /should_never_run/, `${what}: the caller's SQL was never sent`);
};
test('G-11 / G-12 / G-13: missing or wrong marker, wrong database name, non-local server address -> 78, one read-only query', () => {
  const L = 'ALFRZO_DISPOSABLE_TEST v1 (local)', C = 'ALFRZO_DISPOSABLE_TEST v1 (ci)';
  verifyRefused(baseLocal(), ['alfrzo_disposable_test', '', '', 'UTF8'].join(SEP), 'no marker');
  verifyRefused(baseLocal(), ['alfrzo_disposable_test', C, '', 'UTF8'].join(SEP), 'CI marker in local mode');
  verifyRefused(baseCI(), ['alfrzo_ci_disposable_test', L, '127.0.0.1', 'UTF8'].join(SEP), 'local marker in CI mode');
  verifyRefused(baseLocal(), ['production', L, '', 'UTF8'].join(SEP), 'different database name');
  verifyRefused(baseLocal(), ['alfrzo_disposable_test', L, '10.0.0.9', 'UTF8'].join(SEP), 'remote server address');
  verifyRefused(baseCI(), ['alfrzo_ci_disposable_test', C, '', 'UTF8'].join(SEP), 'socket address in CI mode');
  verifyRefused(baseLocal(), '', 'empty answer');
  verifyRefused(baseLocal(), ['alfrzo_disposable_test', L, '', 'SQL_ASCII'].join(SEP), 'database not UTF8');
  // and the accepted case with the fake: verification + the caller's SQL = 2 commands
  const ok = g(fakeEnv(baseLocal(), ['alfrzo_disposable_test', L, '', 'UTF8'].join(SEP)), ['run', 'main'], 'select 42;');
  assert.equal(ok.status, 0, ok.stderr); assert.equal(calls().length, 2);
  const okCI = g(fakeEnv(baseCI(), ['alfrzo_ci_disposable_test', C, '127.0.0.1', 'UTF8'].join(SEP)), ['run', 'main'], 'select 42;');
  assert.equal(okCI.status, 0, okCI.stderr);
});

// ---------------------------------------------------------------- real local server: G-14, G-16, G-17, G-21
const REAL = process.env.ALFRZO_TEST_DB === '1' || process.env.ALFRZO_CI_TEST_DB === '1';
const realEnv = () => ({ ...process.env, PATH: `${SHIMS}:${process.env.PATH}` });
const real = (args, input = '') => spawnSync('bash', [GUARD, ...args], { env: realEnv(), input, encoding: 'utf8' });
const MARKER = process.env.ALFRZO_CI_TEST_DB === '1' ? 'ALFRZO_DISPOSABLE_TEST v1 (ci)' : 'ALFRZO_DISPOSABLE_TEST v1 (local)';

test('G-21 / G-17: the approved configuration works; create sets the marker; drop removes exactly that database', () => {
  assert.ok(REAL, 'run through tests/run-db-tests.sh with the approved configuration');
  let r = real(['reset', 'probe']); assert.equal(r.status, 0, r.stderr);
  r = real(['verify', 'probe']); assert.equal(r.status, 0, r.stderr);
  r = real(['run', 'probe', '-q', '-t', '-A'], "select shobj_description(oid, 'pg_database') from pg_database where datname = current_database();");
  assert.equal(r.stdout.trim(), MARKER);
  r = real(['drop', 'probe']); assert.equal(r.status, 0, r.stderr);
  r = real(['verify', 'probe']); assert.equal(r.status, 78, 'probe is gone');
});

test('G-14 / G-16: a real database without the marker: the caller\'s SQL never runs and it cannot be dropped', () => {
  assert.equal(real(['reset', 'main']).status, 0, 'the verified main test database is needed to change the probe\'s marker');   // CI runs this first, before any other test created main
  assert.equal(real(['reset', 'probe']).status, 0);
  const name = real(['name', 'probe']).stdout.trim();
  assert.equal(real(['run', 'main', '-q'], `comment on database ${name} is null;`).status, 0);   // remove the marker (from the verified main database)
  let r = real(['run', 'probe', '-q'], 'create table guard_should_not_exist(i int);');
  assert.equal(r.status, 78, r.stderr);
  r = real(['drop', 'probe']); assert.equal(r.status, 79, `drop must be refused: ${r.stderr}`);
  assert.equal(real(['run', 'main', '-q', '-t', '-A'], `select count(*) from pg_database where datname = '${name}';`).stdout.trim(), '1', 'still exists');
  // put the marker back, then prove the table was never created
  assert.equal(real(['run', 'main', '-q'], `comment on database ${name} is '${MARKER}';`).status, 0);
  assert.equal(real(['run', 'probe', '-q', '-t', '-A'], "select coalesce(to_regclass('public.guard_should_not_exist')::text, 'absent');").stdout.trim(), 'absent');
  assert.equal(real(['drop', 'probe']).status, 0);
});

test('G-15: drop / create / reset only for allowlisted keys -> 73, 0 calls', () => {
  for (const cmd of ['drop', 'create', 'reset'])
    for (const k of ['askdeen', 'postgres', 'alfrzo_disposable_test', '%', '*', 'm_*', 'template1'])
      zeroCalls(baseLocal(), [cmd, k], 73, `${cmd} ${k}`);
});

// ---------------------------------------------------------------- G-18 / G-19: no way around the guard
test('G-18: during test runs psql / createdb / dropdb / pg_dump cannot be called directly', () => {
  for (const t of ['psql', 'createdb', 'dropdb', 'pg_dump', 'pg_restore', 'pg_dumpall']) {
    const r = spawnSync(t, ['-c', 'select 1'], { env: { ...process.env, PATH: `${SHIMS}:${process.env.PATH}` }, encoding: 'utf8' });
    assert.equal(r.status, 97, `${t} must be blocked`); assert.match(r.stderr, /BLOCKED/);
  }
});

test('G-19: no test, tool, server or workflow file runs a database tool or PostgREST except through the guard', () => {
  const files = [];
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (!['node_modules', '.git'].includes(e.name)) walk(p); } else files.push(p); } };
  for (const d of ['tests', 'tools', 'server', '.github']) if (fs.existsSync(path.join(ROOT, d))) walk(path.join(ROOT, d));
  files.push(path.join(ROOT, 'package.json'));
  // allowed by name: the guard itself, this test file, and the PostgREST verifier (it only hashes the file and runs
  // 'postgrest --version' with an empty environment - no server, no database connection)
  const allowed = new Set([GUARD, path.join(ROOT, 'tests/guard.test.mjs'), path.join(ROOT, 'tests/lib/verify-postgrest.sh')].map(p => path.resolve(p)));
  const allowedLine = l => /^\s*echo "ALFRZO_POSTGREST_BIN=\$RUNNER_TEMP\/pgrst\/postgrest" >> "\$GITHUB_ENV"$/.test(l);   // workflow: path only
  // the owner-approved manual production backup (.github/workflows/db-backup.yml): exactly these two read-only lines -
  // pg_dump reads the database, pg_restore --list only reads the dump file. Nothing else in that file may match.
  const BACKUP_FILE = path.resolve(path.join(ROOT, '.github/workflows/db-backup.yml'));
  const BACKUP_LINES = new Set([
    '/usr/lib/postgresql/17/bin/pg_dump "$PROD_DB_URL" --no-security-labels --format=custom --file "$D/alfrzo.dump"',
    `TABLES="$(/usr/lib/postgresql/17/bin/pg_restore --list "$D/alfrzo.dump" | grep -c ' TABLE ')"`,
  ]);
  const TOOL = '(psql|createdb|dropdb|pg_dump|pg_restore|pg_dumpall)';
  const jsRe = new RegExp(`(spawn|spawnSync|exec|execSync|execFile|execFileSync|fork)\\s*\\(\\s*['"\`][^'"\`]*\\b${TOOL}\\b`);
  const shRe = new RegExp(`(^|[\\s;|&(\`$])(\\/[\\w./-]*\\/)?${TOOL}(\\s|$)`);
  const pgrstRe = /((spawn|spawnSync|exec|execSync|execFile|execFileSync)\s*\(\s*['"`][^'"`]*postgrest)|(['"`][^'"`\s]*\/postgrest['"`])|(runuser[^\n]*postgrest)/;
  const hits = [];
  for (const f of files) {
    if (allowed.has(path.resolve(f)) || f.startsWith(SHIMS) || /\.(md|sql|png|jpg|webp|json)$/.test(f) && !f.endsWith('package.json')) continue;
    const lines = fs.readFileSync(f, 'utf8').split('\n');
    lines.forEach((l, i) => {
      const code = l.replace(/^\s*(#|\/\/).*$/, '');
      if (path.resolve(f) === BACKUP_FILE && BACKUP_LINES.has(l.trim())) return;
      if (!allowedLine(l) && (jsRe.test(code) || pgrstRe.test(code) || (/\.(sh|ya?ml|json)$/.test(f) && shRe.test(code)))) hits.push(`${path.relative(ROOT, f)}:${i + 1}: ${l.trim()}`);
    });
  }
  assert.deepEqual(hits, [], 'direct database tool calls found');
});

test('G-20: every refusal is a non-zero exit (what CI relies on)', () => {
  const r = g(fakeEnv({ ...baseLocal(), RENDER: 'true' }), ['check']);
  assert.notEqual(r.status, 0);
  const runner = spawnSync('bash', [path.join(ROOT, 'tests/run-db-tests.sh'), 'db'], { env: { ...baseLocal(), PGHOST: 'db.x.supabase.co' }, encoding: 'utf8' });
  assert.notEqual(runner.status, 0, 'the whole runner stops with a non-zero exit');
  assert.match(runner.stderr, /GUARD REFUSED/);
});

// ---------------------------------------------------------------- G-22 ... G-24: PostgREST only through the guard
const SECRET = 'test-secret-test-secret-test-secret-123456';
const VERIFIED = ['alfrzo_disposable_test', 'ALFRZO_DISPOSABLE_TEST v1 (local)', '', 'UTF8'].join(SEP);
const pgrstEnv = (env, out = VERIFIED) => ({ ...fakeEnv(env, out), ALFRZO_POSTGREST_BIN: path.join(FAKE, 'postgrest') });
let PORT_N = 4300 + Math.floor(Math.random() * 300);
const nextPort = () => String(PORT_N++);
const startPgrst = (env, args = ['postgrest', 'main', nextPort()], secret = SECRET, guard = GUARD) => { fs.rmSync(PGRST_LOG, { force: true }); return g(env, args, secret + '\n', guard); };
const starts = () => (fs.existsSync(PGRST_LOG) ? fs.readFileSync(PGRST_LOG, 'utf8').split('\n').filter(l => l.startsWith('START ')).length : 0);
const noStart = (env, code, what, args, secret) => { const r = startPgrst(env, args, secret); refused(r, code, what); assert.equal(starts(), 0, `${what}: PostgREST must not start`); };

test('G-22: PostgREST gets exactly the verified database URI, a clean environment, and its config is removed afterwards', () => {
  const r = startPgrst(pgrstEnv({ ...baseLocal(), PGOPTIONS: '-c search_path=evil', PGDATABASE: 'alfrzo_disposable_test', EXTRA_TOKEN: 'x' }));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(starts(), 1);
  const log = fs.readFileSync(PGRST_LOG, 'utf8');
  const confPath = log.match(/^START (\S+)/m)[1];
  const env = log.split('--- ENV\n')[1].split('--- CONF')[0].trim().split('\n');
  const conf = log.split('--- CONF\n')[1].split('--- END')[0];
  assert.match(conf, new RegExp(`^db-uri = "postgres://authenticator@/alfrzo_disposable_test\\?host=${SOCK.replace(/[/.]/g, '\\$&')}&port=54329"$`, 'm'));
  assert.match(conf, /^server-host = "127\.0\.0\.1"$/m); assert.match(conf, /^server-port = \d{4}$/m); assert.match(conf, /^db-anon-role = "anon"$/m);
  assert.equal((conf.match(/db-uri/g) || []).length, 1);
  const leaked = env.filter(k => /^(PG(?!SYSCONFDIR$)|PGRST_|DATABASE_URL|DIRECT_URL|SUPABASE|EXTRA_TOKEN|ALFRZO_|FAKE_|GITHUB|RENDER)/.test(k));
  assert.deepEqual(leaked, [], 'nothing from the caller\'s environment reaches PostgREST');
  assert.ok(!fs.existsSync(confPath), 'config file removed after PostgREST stopped');
});

test('G-23: PostgREST does not start on any unsafe configuration', () => {
  noStart(pgrstEnv({ ...baseLocal(), PGRST_DB_URI: 'postgres://u@db.abcdefgh.supabase.co:5432/postgres' }), 76, 'inherited production PGRST_DB_URI');
  noStart(pgrstEnv({ ...baseLocal(), PGRST_DB_URI: 'postgres://authenticator@/alfrzo_disposable_test' }), 72, 'any inherited PGRST_DB_URI');
  noStart(pgrstEnv({ ...baseLocal(), PGRST_JWT_SECRET: 'x'.repeat(40) }), 72, 'inherited PGRST_JWT_SECRET');
  noStart(pgrstEnv({ ...baseLocal(), DATABASE_URL: 'postgres://u@prod.example.org/db' }), 72, 'production DATABASE_URL');
  noStart(pgrstEnv({ ...baseLocal(), SUPABASE_URL: 'https://abcdefgh.supabase.co' }), 76, 'production SUPABASE_URL');
  noStart(pgrstEnv({ ...baseLocal(), PGHOST: '10.0.0.7' }), 72, 'remote PGHOST');
  noStart(pgrstEnv({ ...baseLocal(), RENDER: 'true' }), 71, 'Render');
  noStart({ ...pgrstEnv(baseCI(), ['alfrzo_ci_disposable_test', 'ALFRZO_DISPOSABLE_TEST v1 (ci)', '172.18.0.2', 'UTF8'].join(SEP)), ALFRZO_PGRST_RUNAS: 'nobody' }, 77, 'run-as user in CI mode');
  noStart(pgrstEnv(baseLocal()), 73, 'key not on the allowlist', ['postgrest', 'askdeen', '3456']);
  for (const p of ['80', 'abc', '70000']) noStart(pgrstEnv(baseLocal()), 77, `port ${p}`, ['postgrest', 'main', p]);
  noStart(pgrstEnv(baseLocal()), 77, 'no port', ['postgrest', 'main']);
  noStart(pgrstEnv(baseLocal()), 77, 'extra argument', ['postgrest', 'main', '3456', '--db-uri=x']);
  noStart(pgrstEnv(baseLocal()), 77, 'short secret', undefined, 'short');
  noStart(pgrstEnv(baseLocal()), 77, 'secret with quotes', undefined, 'a"b'.padEnd(40, 'x'));
  noStart(pgrstEnv({ ...baseLocal(), ALFRZO_PGRST_RUNAS: 'root' }), 77, 'run as root');
  noStart(pgrstEnv(baseLocal(), ['alfrzo_disposable_test', '', '', 'UTF8'].join(SEP)), 78, 'database without marker');
  noStart(pgrstEnv(baseLocal(), ['production', 'ALFRZO_DISPOSABLE_TEST v1 (local)', '', 'UTF8'].join(SEP)), 78, 'wrong database');
});

test('G-24: real PostgREST started through the guard serves the disposable database (local) / is refused in CI mode', async () => {
  if (process.env.ALFRZO_CI_TEST_DB === '1' && !process.env.ALFRZO_POSTGREST_BIN) {   // CI database job: no PostgREST there
    const r = spawnSync('bash', [GUARD, 'postgrest', 'main', '3456'], { env: realEnv(), input: SECRET + '\n', encoding: 'utf8' });
    assert.equal(r.status, 70); assert.match(r.stderr, /PostgREST binary not found/); return;
  }
  // a full test schema on the main disposable database (an earlier test may have left it empty) - through the guard
  const rebuilt = spawnSync('bash', [path.join(ROOT, 'tests/reset-db.sh'), 'main'], { env: realEnv(), encoding: 'utf8' });
  assert.equal(rebuilt.status, 0, rebuilt.stderr);
  assert.equal(real(['run', 'main', '-q'], "do $$ begin if not exists (select 1 from pg_roles where rolname='authenticator') then create role authenticator noinherit login; end if; end $$; grant anon, authenticated, service_role to authenticator;").status, 0);
  const port = 4100 + Math.floor(Math.random() * 400);
  const runas = process.getuid?.() === 0 ? 'claude' : '';
  const p = (await import('node:child_process')).spawn('bash', [GUARD, 'postgrest', 'main', String(port)], { detached: true, stdio: ['pipe', 'ignore', 'pipe'], env: { ...realEnv(), ALFRZO_PGRST_RUNAS: runas } });
  p.stdin.end(SECRET + '\n');
  let status = 0;
  for (let i = 0; i < 50 && status !== 200; i++) { try { status = (await fetch(`http://127.0.0.1:${port}/categories?select=id&limit=1`)).status; } catch {} if (status !== 200) await new Promise(r => setTimeout(r, 200)); }
  process.kill(-p.pid, 'SIGTERM');
  assert.equal(status, 200, 'PostgREST answered from the verified disposable database');
});

// ---------------------------------------------------------------- G-25: GitHub CI Docker network (fix a)
// GitHub reaches the postgres service container through 127.0.0.1, but the server reports its container address
// (e.g. 172.18.0.2). Only in CI mode, and only 172.16.0.0/12, is that server address accepted.
const CI_M = 'ALFRZO_DISPOSABLE_TEST v1 (ci)', LOC_M = 'ALFRZO_DISPOSABLE_TEST v1 (local)';
const row = (name, marker, addr) => [name, marker, addr, 'UTF8'].join(SEP);
test('G-25a: CI + Docker private server address + exact CI database and marker -> allowed; the connection is pinned to 127.0.0.1', () => {
  for (const addr of ['172.18.0.2', '172.16.0.1', '172.31.255.254', '172.17.0.3']) {
    const r = g(fakeEnv(baseCI(), row('alfrzo_ci_disposable_test', CI_M, addr)), ['run', 'main'], 'select 42;');
    assert.equal(r.status, 0, `${addr}: ${r.stderr}`);
    const log = fs.readFileSync(LOG, 'utf8');
    assert.equal(calls().length, 2, `${addr}: verification + the caller's SQL`);
    assert.ok(calls().every(c => c.includes('host=127.0.0.1 hostaddr=127.0.0.1 port=5432 dbname=alfrzo_ci_disposable_test')), `${addr}: pinned to 127.0.0.1: ${log}`);
  }
  const lh = g(fakeEnv({ ...baseCI(), PGHOST: 'localhost' }, row('alfrzo_ci_disposable_test', CI_M, '172.18.0.2')), ['run', 'main'], 'select 1;');
  assert.equal(lh.status, 0, lh.stderr);
  assert.ok(calls().every(c => c.includes('host=localhost hostaddr=127.0.0.1')), 'localhost is never resolved by name in CI mode');
});

test('G-25b: CI + server address outside 172.16.0.0/12 -> refused after one read-only query', () => {
  for (const addr of ['172.15.255.255', '172.32.0.1', '10.0.0.5', '192.168.1.10', '8.8.8.8', '172.18.0', '172.18.0.256', '0172.18.0.2x'])
    verifyRefused(baseCI(), row('alfrzo_ci_disposable_test', CI_M, addr), `CI server address ${addr}`);
});

test('G-25c: local mode + Docker private server address -> refused (local rules unchanged)', () => {
  for (const addr of ['172.18.0.2', '172.16.0.1', '172.31.0.9'])
    verifyRefused(baseLocal(), row('alfrzo_disposable_test', LOC_M, addr), `local mode, server address ${addr}`);
  // local mode still accepts the approved Unix socket and loopback, exactly as before
  assert.equal(g(fakeEnv(baseLocal(), row('alfrzo_disposable_test', LOC_M, '')), ['run', 'main'], 'select 1;').status, 0);
  assert.equal(g(fakeEnv({ ...baseLocal(), PGHOST: '127.0.0.1' }, row('alfrzo_disposable_test', LOC_M, '127.0.0.1')), ['run', 'main'], 'select 1;').status, 0);
  assert.equal(g(fakeEnv({ ...baseLocal(), PGHOST: '127.0.0.1' }, row('alfrzo_disposable_test', LOC_M, '')), ['run', 'main'], 'select 1;').status, 78, 'socket answer on a TCP host');
});

test('G-25d: CI + Docker private address but wrong marker or wrong database -> refused', () => {
  verifyRefused(baseCI(), row('alfrzo_ci_disposable_test', LOC_M, '172.18.0.2'), 'local marker');
  verifyRefused(baseCI(), row('alfrzo_ci_disposable_test', '', '172.18.0.2'), 'no marker');
  verifyRefused(baseCI(), row('alfrzo_ci_disposable_test', 'ALFRZO_DISPOSABLE_TEST v1 (ci) ', '172.18.0.2'), 'marker with extra space');
  verifyRefused(baseCI(), row('alfrzo_disposable_test', CI_M, '172.18.0.2'), 'local database name');
  verifyRefused(baseCI(), row('postgres', CI_M, '172.18.0.2'), 'maintenance database instead of the test database');
  verifyRefused(baseCI(), [ 'alfrzo_ci_disposable_test', CI_M, '172.18.0.2', 'SQL_ASCII'].join(SEP), 'not UTF8');
});

test('G-25e: CI + remote / private / IPv6 / overridden configured host -> refused with zero SQL calls', () => {
  for (const h of ['172.18.0.2', '10.0.0.1', '192.168.0.5', 'db.example.org', 'postgres', '::1', '127.0.0.2', '/var/run/postgresql'])
    zeroCalls({ ...baseCI(), PGHOST: h }, ['run', 'main'], 72, `CI PGHOST=${h}`);
  for (const a of ['127.0.0.1', '::1', '172.18.0.2', '10.0.0.1'])
    zeroCalls({ ...baseCI(), PGHOSTADDR: a }, ['run', 'main'], 75, `CI PGHOSTADDR=${a}`);
  zeroCalls({ ...baseCI(), PGSERVICE: 'ci' }, ['run', 'main'], 75, 'CI PGSERVICE');
  zeroCalls({ ...baseCI(), PGSERVICEFILE: '/tmp/s.conf' }, ['run', 'main'], 75, 'CI PGSERVICEFILE');
  zeroCalls(baseCI(), ['run', 'main', 'host=172.18.0.2'], 77, 'CI connection string argument');
  zeroCalls({ ...baseCI(), DATABASE_URL: 'postgres://u@172.18.0.2/db' }, ['run', 'main'], 72, 'CI DATABASE_URL to a private IP');
});

// ---------------------------------------------------------------- G-26: PostgREST in CI mode, secrets, clean-up
const CI_ROW = ['alfrzo_ci_disposable_test', 'ALFRZO_DISPOSABLE_TEST v1 (ci)', '172.18.0.2', 'UTF8'].join(SEP);
const pgLog = () => fs.readFileSync(LOG, 'utf8');
const confOf = log => log.split('--- CONF\n')[1].split('--- END')[0];
const pwOf = conf => (/postgres:\/\/authenticator:([0-9a-f]{64})@127\.0\.0\.1:5432\/alfrzo_ci_disposable_test"/.exec(conf) || [])[1];

test('G-26a / S1: CI mode - a password exists only in the PostgREST config and in psql stdin; never in arguments, environment or output', () => {
  const r = startPgrst(pgrstEnv(baseCI(), CI_ROW), undefined, SECRET, GUARD_T);
  assert.equal(r.status, 0, r.stderr);
  const log = fs.readFileSync(PGRST_LOG, 'utf8'), conf = confOf(log), pw = pwOf(conf);
  assert.ok(pw, 'CI db-uri with a 64-hex password, 127.0.0.1, exact CI database: ' + conf);
  const args = log.match(/^START (.*)$/m)[1], env = log.split('--- ENV\n')[1].split('--- CONF')[0];
  for (const [where, text] of [['PostgREST arguments', args], ['PostgREST environment', env], ['guard stdout', r.stdout], ['guard stderr', r.stderr]])
    assert.ok(!text.includes(pw), `password found in ${where}`);
  const psqlCalls = pgLog().split('\nEND\n');
  const roleCall = psqlCalls.find(c => c.includes('alter role authenticator'));
  assert.ok(roleCall && roleCall.includes(pw), 'the password went to psql through stdin');
  assert.ok(psqlCalls.every(c => !(c.split('\n')[0] || '').includes(pw)), 'never on the psql command line');
  assert.match(roleCall, /set log_statement = 'none';[\s\S]*set log_min_error_statement = 'panic';[\s\S]*alter role authenticator/, 'logging is off before the password statement');
});

test('G-26b / S3: every CI run gets a new password', () => {
  assert.equal(startPgrst(pgrstEnv(baseCI(), CI_ROW), undefined, SECRET, GUARD_T).status, 0);
  const a = pwOf(confOf(fs.readFileSync(PGRST_LOG, 'utf8')));
  assert.equal(startPgrst(pgrstEnv(baseCI(), CI_ROW), undefined, SECRET, GUARD_T).status, 0);
  const b = pwOf(confOf(fs.readFileSync(PGRST_LOG, 'utf8')));
  assert.ok(a && b && a !== b);
});

// folders of one guard process: alfrzo-guard.* whose .owner file holds that process id
const ownedBy = pid => fs.readdirSync(os.tmpdir()).filter(n => n.startsWith('alfrzo-guard.')).map(n => path.join(os.tmpdir(), n))
  .filter(d => { try { return fs.readFileSync(path.join(d, '.owner'), 'utf8').trim() === String(pid); } catch { return false; } });
const waitFor = async (fn, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await new Promise(r => setTimeout(r, 50)); } return false; };
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const STARTED = new Set();
// stop every guard started by a test: TERM first and wait for its own clean-up; KILL only if it does not end
const stopAll = async () => {
  for (const r of STARTED) {
    if (r.p.exitCode === null && r.p.signalCode === null) {
      try { r.p.kill('SIGTERM'); } catch {}
      if (!(await waitFor(() => r.p.exitCode !== null || r.p.signalCode !== null, 5000))) { try { r.p.kill('SIGKILL'); } catch {} }
    }
    if (alive(r.pid)) { try { process.kill(r.pid, 'SIGKILL'); } catch {} }
  }
  STARTED.clear();
};
async function startStaying(env, guard = GUARD) {
  fs.rmSync(PGRST_LOG, { force: true });
  const { spawn } = await import('node:child_process');
  const p = spawn('bash', [guard, 'postgrest', 'main', nextPort()], { env: { ...env, ALFRZO_POSTGREST_BIN: path.join(FAKE, 'postgrest-stay') }, stdio: ['pipe', 'pipe', 'pipe'] });
  let err = ''; p.stderr.on('data', d => (err += d)); p.stdin.end(SECRET + '\n');
  assert.ok(await waitFor(() => /postgrest ready/.test(err)), 'guard reported ready: ' + err);
  const log = fs.readFileSync(PGRST_LOG, 'utf8');
  const run = { p, err: () => err, confPath: log.match(/^START (\S+)/m)[1], pid: Number(log.match(/^PID (\d+)/m)[1]) };
  STARTED.add(run); return run;
}

test('G-26c / S4: the config file (database URI, secrets) is deleted as soon as PostgREST listens, while it keeps running', async () => {
  try {
    for (const [env, guard] of [[pgrstEnv(baseCI(), CI_ROW), GUARD_T], [pgrstEnv(baseLocal()), GUARD]]) {
      const run = await startStaying(env, guard);
      assert.ok(alive(run.pid), 'PostgREST still running');
      assert.ok(!fs.existsSync(run.confPath), 'config file already removed');
      assert.equal((fs.statSync(path.dirname(run.confPath)).mode & 0o777).toString(8), '700', 'private folder');
      run.p.kill('SIGTERM'); await waitFor(() => !alive(run.pid));
    }
  } finally { await stopAll(); }
});

test('G-26d / K1: INT, TERM and HUP to the guard stop PostgREST and remove every temporary file', async () => {
  try {
    for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
      // the guard's OWN folders (by .owner pid): a global count would change when the sweep removes stale folders
      const run = await startStaying(pgrstEnv(baseCI(), CI_ROW), GUARD_T);
      const own = ownedBy(run.p.pid);
      assert.ok(own.length >= 2, `${sig}: the running guard has its own folders (${own.length})`);
      run.p.kill(sig);
      assert.ok(await waitFor(() => !alive(run.pid)), `${sig}: PostgREST stopped`);
      assert.ok(await waitFor(() => run.p.exitCode !== null || run.p.signalCode !== null), `${sig}: guard ended`);
      assert.ok(await waitFor(() => own.every(d => !fs.existsSync(d))), `${sig}: all of the guard's folders removed`);
      assert.match(fs.readFileSync(PGRST_LOG, 'utf8'), /TERMINATED/, `${sig}: PostgREST got TERM`);
      assert.ok(!run.err().includes(pwOf(confOf(fs.readFileSync(PGRST_LOG, 'utf8')))), `${sig}: no password in the guard output`);
    }
  } finally { await stopAll(); }
});

test('G-26e / K2: even SIGKILL of the guard stops PostgREST (parent-death signal); no secret file is left', async () => {
  try {
    const run = await startStaying(pgrstEnv(baseCI(), CI_ROW), GUARD_T);
    run.p.kill('SIGKILL');
    assert.ok(await waitFor(() => !alive(run.pid)), 'PostgREST stopped after the guard was killed');
    assert.match(fs.readFileSync(PGRST_LOG, 'utf8'), /TERMINATED/, 'it received TERM from the kernel');
    assert.ok(!fs.existsSync(run.confPath), 'the configuration file had already been removed at start');
  assert.ok(fs.existsSync(path.dirname(run.confPath)), 'a SIGKILLed guard cannot clean its own folder ...');
  assert.equal(g(baseLocal(), ['sweep']).status, 0);
  assert.ok(!fs.existsSync(path.dirname(run.confPath)), '... the next guard run removes it (owner process is gone)');
  } finally { await stopAll(); }
});

test('G-26f / S6: CI mode refuses PGRST_* and production settings before anything starts', () => {
  noStart(pgrstEnv({ ...baseCI(), PGRST_DB_URI: 'postgres://x@db.abcdefgh.supabase.co/postgres' }, CI_ROW), 76, 'CI + production PGRST_DB_URI');
  noStart(pgrstEnv({ ...baseCI(), PGRST_DB_ANON_ROLE: 'postgres' }, CI_ROW), 72, 'CI + PGRST_DB_ANON_ROLE');
  noStart(pgrstEnv({ ...baseCI(), DATABASE_URL: 'postgres://u@prod.example.org/db' }, CI_ROW), 72, 'CI + production DATABASE_URL');
  noStart(pgrstEnv({ ...baseCI(), RENDER: 'true' }, CI_ROW), 71, 'CI + Render');
});

// ---------------------------------------------------------------- K4: signals during the guard's START-UP
// The guard's clean-up is installed before it creates anything. INT / TERM / HUP at every start-up stage must leave
// no folder of that guard (its folders are named alfrzo-guard.<pid>.*, so even one without .owner file is found),
// no PostgREST and no helper process - and must not touch another guard that is running at the same time.
const foldersOf = pid => fs.readdirSync(os.tmpdir()).filter(n => n.startsWith(`alfrzo-guard.${pid}.`));
const allGuardFolders = () => fs.readdirSync(os.tmpdir()).filter(n => n.startsWith('alfrzo-guard.'));
const procsMatching = pat => { const r = spawnSync('pgrep', ['-f', pat], { encoding: 'utf8' }); return r.stdout.split('\n').filter(Boolean).filter(x => Number(x) !== process.pid); };
test('K4: INT, TERM and HUP at every start-up stage leave no PostgREST, no guard process and no temporary folder', async () => {
  const { spawn } = await import('node:child_process');
  const other = await startStaying(pgrstEnv(baseLocal()));           // an unrelated guard that must survive
  const otherFolders = ownedBy(other.p.pid);
  const SIG_EXIT = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 };
  const launch = (env, bin) => {
    const before = new Set(allGuardFolders());
    fs.rmSync(PGRST_LOG, { force: true }); fs.rmSync(LOG + '.inquery', { force: true });
    const p = spawn('bash', [GUARD, 'postgrest', 'main', nextPort()], { env: { ...env, ALFRZO_POSTGREST_BIN: path.join(FAKE, bin) }, stdio: ['pipe', 'ignore', 'pipe'] });
    let err = ''; p.stderr.on('data', d => (err += d)); p.stdin.end(SECRET + '\n');
    return { p, err: () => err, before };
  };
  const ended = p => waitFor(() => p.exitCode !== null || p.signalCode !== null, 15000);
  const checkClean = async (p, what, before) => {
    assert.ok(await ended(p), `${what}: guard ended`);
    assert.ok(await waitFor(() => foldersOf(p.pid).length === 0, 5000), `${what}: no folder of this guard left (${foldersOf(p.pid)})`);
    // independent of folder names: no alfrzo-guard.* folder or file that was not there before this guard started
    const added = () => allGuardFolders().filter(n => !before.has(n));
    assert.ok(await waitFor(() => added().length === 0, 5000), `${what}: nothing new left in the temporary directory (${added()})`);
    assert.ok(await waitFor(() => procsMatching(path.join(FAKE, 'postgrest-slow')).length === 0, 5000), `${what}: no PostgREST left`);
    assert.ok(await waitFor(() => procsMatching(path.join(FAKE, 'slow', 'psql')).length === 0, 5000), `${what}: no helper process left`);
  };
  const slowPsql = { ...pgrstEnv(baseLocal()), ALFRZO_PG_BIN_DIR: path.join(FAKE, 'slow') };
  try {
    for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
      // stage A: right after the start, at different moments (before / while the first folder is created)
      for (const ms of [0, 3, 8, 15, 30, 60, 120]) {
        const r = launch(slowPsql, 'postgrest-slow');
        await new Promise(res => setTimeout(res, ms)); r.p.kill(sig);
        await checkClean(r.p, `${sig} after ${ms} ms`, r.before);
        // bash 5.2 itself (reproduced with a minimal script, nothing from this project): about 1 time in 200, a signal
        // that arrives while bash is parsing a $(...) makes bash fail to parse the trap; it then exits with code 2 after
        // the EXIT clean-up. Accepted ONLY with bash's own message - the clean-up checks above still apply in full.
        const bashTrapParse = r.p.exitCode === 2 && /trap: line \d+: unexpected EOF/.test(r.err());
        assert.ok(r.p.signalCode === sig || r.p.exitCode === SIG_EXIT[sig] || bashTrapParse, `${sig} after ${ms} ms: ended by the signal (${r.p.exitCode}/${r.p.signalCode}) stderr: ${r.err()}`);
      }
      // stage B: during the read-only verification query
      {
        const r = launch(slowPsql, 'postgrest-slow');
        assert.ok(await waitFor(() => fs.existsSync(LOG + '.inquery')), `${sig}: verification query running`);
        assert.ok(allGuardFolders().some(n => !r.before.has(n)), `${sig}: the guard already has its folder`);
        r.p.kill(sig);
        await checkClean(r.p, `${sig} during the verification query`, r.before);
        assert.equal(r.p.exitCode, SIG_EXIT[sig], `${sig} during the verification query: exit code`);
      }
      // stage C: configuration written, PostgREST started but not ready yet (port not open)
      for (const [env, mode] of [[pgrstEnv(baseLocal()), 'local'], [pgrstEnv(baseCI(), CI_ROW), 'CI']]) {
        const r = mode === 'CI'
          ? (() => { const before = new Set(allGuardFolders()); fs.rmSync(PGRST_LOG, { force: true }); const p = spawn('bash', [GUARD_T, 'postgrest', 'main', nextPort()], { env: { ...env, ALFRZO_POSTGREST_BIN: path.join(FAKE, 'postgrest-slow') }, stdio: ['pipe', 'ignore', 'pipe'] }); let e = ''; p.stderr.on('data', d => (e += d)); p.stdin.end(SECRET + '\n'); return { p, err: () => e, before }; })()
          : launch(env, 'postgrest-slow');
        assert.ok(await waitFor(() => fs.existsSync(PGRST_LOG) && /^PID \d+/m.test(fs.readFileSync(PGRST_LOG, 'utf8'))), `${sig} ${mode}: PostgREST started`);
        const log = fs.readFileSync(PGRST_LOG, 'utf8'), pid = Number(log.match(/^PID (\d+)/m)[1]), conf = log.match(/^START (\S+)/m)[1];
        assert.ok(!/postgrest ready/.test(r.err()), `${sig} ${mode}: not ready yet`);
        r.p.kill(sig);
        await checkClean(r.p, `${sig} ${mode} before PostgREST was ready`, r.before);
        assert.ok(await waitFor(() => !alive(pid)), `${sig} ${mode}: PostgREST stopped`);
        assert.match(fs.readFileSync(PGRST_LOG, 'utf8'), /TERMINATED/, `${sig} ${mode}: PostgREST got TERM from the guard`);
        assert.ok(!fs.existsSync(conf), `${sig} ${mode}: configuration file (URI, secrets) removed`);
        if (mode === 'CI') { const pw = pwOf(confOf(log)); assert.ok(pw && !r.err().includes(pw), `${sig} CI: no password in the guard output`); }
      }
    }
    // the unrelated guard was never touched
    assert.ok(alive(other.pid), 'the other guard\'s PostgREST is still running');
    assert.ok(other.p.exitCode === null && other.p.signalCode === null, 'the other guard is still running');
    for (const d of otherFolders) assert.ok(fs.existsSync(d), `the other guard's folder ${d} was kept`);
  } finally { await stopAll(); }
});

test('T1: guard temporary files - none are left after the tests above; the sweep never touches a running guard\'s folder', async () => {
  assert.equal(g(baseLocal(), ['sweep']).status, 0);
  assert.equal(fs.readdirSync(os.tmpdir()).filter(n => n.startsWith('alfrzo-guard.')).length, 0, 'no alfrzo-guard.* left');
  const run = await startStaying(pgrstEnv(baseLocal()));
  try {
    const mine = fs.readdirSync(os.tmpdir()).filter(n => n.startsWith('alfrzo-guard.'));
    assert.ok(mine.length >= 2);
    assert.equal(g(baseLocal(), ['sweep']).status, 0);
    for (const n of mine) assert.ok(fs.existsSync(path.join(os.tmpdir(), n)), `running guard's ${n} kept`);
    assert.ok(alive(run.pid));
  } finally { await stopAll(); }
  assert.ok(await waitFor(() => fs.readdirSync(os.tmpdir()).filter(n => n.startsWith('alfrzo-guard.')).length === 0), 'all removed after a normal stop');
});

test('G-27: CI mode never searches for PostgREST - only the verified binary (pinned sha256) may start', () => {
  // no ALFRZO_POSTGREST_BIN: refused, even though a 'postgrest' file is on PATH
  const onPath = { ...pgrstEnv(baseCI(), CI_ROW), PATH: `${FAKE}:${SYS_PATH}` }; delete onPath.ALFRZO_POSTGREST_BIN;
  noStart(onPath, 70, 'CI mode, postgrest only on PATH');
  // a binary that is not the pinned release: refused (the fake is not the real PostgREST)
  noStart(pgrstEnv(baseCI(), CI_ROW), 70, 'CI mode, binary with another sha256');
  // local mode keeps its behaviour (the fake is accepted there; covered by G-22)
});
