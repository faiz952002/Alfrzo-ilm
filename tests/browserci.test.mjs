// Browser-CI safeguards: PostgREST verification (C2, C3), Playwright pinning (L1, L2) and clean-up after a FAILING
// browser test (K3). Run through tests/run-db-tests.sh (database guard). C1 (the real release) is checked by the
// workflow with tests/lib/verify-postgrest.sh on the downloaded file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERIFY = path.join(ROOT, 'tests/lib/verify-postgrest.sh');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bci-'));

test('C2: a tarball with the wrong checksum is refused and no PostgREST file is left', () => {
  const d = tmp(), out = tmp();
  try {
    const fake = path.join(d, 'postgrest-v12.2.3-linux-static-x64.tar.xz');
    fs.writeFileSync(path.join(d, 'postgrest'), '#!/bin/sh\necho "PostgREST 12.2.3"\n', { mode: 0o755 });
    spawnSync('tar', ['-cJf', fake, '-C', d, 'postgrest']);
    const r = spawnSync('bash', [VERIFY, fake, out], { encoding: 'utf8' });
    assert.notEqual(r.status, 0); assert.match(r.stderr, /tarball sha256 .* does not match/);
    assert.deepEqual(fs.readdirSync(out), [], 'nothing extracted');
  } finally { fs.rmSync(d, { recursive: true, force: true }); fs.rmSync(out, { recursive: true, force: true }); }
});

test('C3: a binary reporting another version is refused', () => {
  const d = tmp();
  try {
    for (const v of ['PostgREST 12.2.4', 'PostgREST 12.2.3-dev', 'postgrest 12.2.3', '']) {
      const b = path.join(d, 'postgrest'); fs.writeFileSync(b, `#!/bin/sh\necho "${v}"\n`, { mode: 0o755 });
      const r = spawnSync('bash', [VERIFY, '--check-version-only', b], { encoding: 'utf8' });
      assert.notEqual(r.status, 0, `version '${v}' must be refused`); assert.match(r.stderr, /version is/);
    }
    const ok = path.join(d, 'postgrest'); fs.writeFileSync(ok, '#!/bin/sh\necho "PostgREST 12.2.3"\n', { mode: 0o755 });
    assert.equal(spawnSync('bash', [VERIFY, '--check-version-only', ok]).status, 0);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('L1: Playwright is pinned to exactly 1.63.0 in package.json and package-lock.json, with integrity hashes', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
  assert.deepEqual(pkg.dependencies ?? {}, {}, 'the server still has no runtime npm dependencies (Render build unaffected)');
  assert.equal(pkg.devDependencies.playwright, '1.63.0', 'exact version, no ^ or ~');
  assert.equal(lock.packages[''].devDependencies.playwright, '1.63.0');
  for (const k of ['node_modules/playwright', 'node_modules/playwright-core']) {
    assert.equal(lock.packages[k].version, '1.63.0', k);
    assert.match(lock.packages[k].integrity, /^sha512-[A-Za-z0-9+/]{80,}={0,2}$/, `${k} integrity`);
    assert.match(lock.packages[k].resolved, /^https:\/\/registry\.npmjs\.org\//, `${k} from the official registry`);
  }
});

test('L2: npm ci installs exactly the locked version, and refuses a lock file whose integrity was changed', () => {
  const d = tmp();
  try {
    for (const f of ['package.json', 'package-lock.json']) fs.copyFileSync(path.join(ROOT, f), path.join(d, f));
    const ci = () => spawnSync('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: d, encoding: 'utf8', env: { ...process.env, npm_config_cache: path.join(d, '.npm-cache') } });
    let r = ci(); assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(fs.readFileSync(path.join(d, 'node_modules/playwright/package.json'), 'utf8')).version, '1.63.0');
    const lock = JSON.parse(fs.readFileSync(path.join(d, 'package-lock.json'), 'utf8'));
    const k = lock.packages['node_modules/playwright-core'];
    k.integrity = 'sha512-' + Buffer.alloc(64, 7).toString('base64');
    fs.writeFileSync(path.join(d, 'package-lock.json'), JSON.stringify(lock, null, 2));
    fs.rmSync(path.join(d, 'node_modules'), { recursive: true, force: true }); fs.rmSync(path.join(d, '.npm-cache'), { recursive: true, force: true });
    r = ci(); assert.notEqual(r.status, 0, 'a changed integrity hash must fail'); assert.match(r.stderr + r.stdout, /EINTEGRITY|integrity/i);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('K3: when a browser test FAILS, PostgREST, Chromium and the guard\'s temporary files are still cleaned up', () => {
  // a nested 'node --test' must not inherit NODE_TEST_CONTEXT, or it reports to this runner and exits 0
  const { NODE_TEST_CONTEXT, ...env } = process.env;
  const r = spawnSync(process.execPath, ['--test', path.join(ROOT, 'tests/e2e/cleanup-probe.mjs')], { encoding: 'utf8', env, timeout: 120000 });
  assert.notEqual(r.status, 0, 'the probe test fails on purpose');
  assert.match(r.stdout, /intentional failure/);
  const audit = spawnSync('bash', [path.join(ROOT, 'tests/lib/cleanup-audit.sh')], { encoding: 'utf8', env: process.env });
  assert.equal(audit.status, 0, audit.stdout + audit.stderr);
});

test('S5: no production URL, key or secret anywhere in the repository (tracked and new files)', () => {
  const files = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).stdout.split('\0').filter(Boolean);
  const patterns = {
    'Supabase project host (20-character project ref)': /https?:\/\/[a-z0-9]{20}\.supabase\.(co|com)/,
    'Supabase secret key': /sb_secret_[A-Za-z0-9_-]{20,}/,
    'Razorpay live key': /rzp_live_[A-Za-z0-9]{10,}/,
    'service_role JWT': /eyJ[\w-]{10,}\.eyJ[\w-]*c2VydmljZV9yb2xl[\w-]*\.[\w-]{30,}/,
    'LiveKit secret value': /LIVEKIT_API_SECRET\s*[:=]\s*['"]?[A-Za-z0-9]{20,}/,
    'Razorpay secret value': /RAZORPAY_(KEY|WEBHOOK)_SECRET\s*[:=]\s*['"]?[A-Za-z0-9]{12,}/,
    'Postgres URL with a password to a non-local host': /postgres(ql)?:\/\/[^:\s/]+:[^@\s]+@(?!127\.0\.0\.1|localhost)[a-z0-9.-]+\.[a-z]{2,}/i,
  };
  const hits = [];
  for (const f of files) {
    const p = path.join(ROOT, f);
    if (!fs.existsSync(p) || fs.statSync(p).size > 5e6 || /\.(png|jpe?g|webp|gif|ico|woff2?)$/i.test(f)) continue;
    // the one documented placeholder (docs/ENVIRONMENT_VARIABLES.md) is not a real project
    const text = fs.readFileSync(p, 'utf8').replaceAll('https://abcdefghijklmnopqrst.supabase.co', '<placeholder>');
    for (const [name, re] of Object.entries(patterns)) if (re.test(text)) hits.push(`${f}: ${name}`);
  }
  assert.deepEqual(hits, []);
  assert.ok(files.length > 100, 'the scan really covered the repository');
});
