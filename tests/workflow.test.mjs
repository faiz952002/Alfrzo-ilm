// Static safety rules for .github/workflows/tests.yml - the LiveKit TEST secrets (docs/CALLING_DEVICE_TESTS.md Part 2).
// No YAML library (zero dependencies): the file is split into jobs by their two-space indented keys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const wf = fs.readFileSync(new URL('../.github/workflows/tests.yml', import.meta.url), 'utf8');
const lines = wf.split('\n');
const jobs = {};
{
  let cur = null, inJobs = false;
  for (const l of lines) {
    if (/^jobs:\s*$/.test(l)) { inJobs = true; continue; }
    if (!inJobs) continue;
    const m = /^ {2}([a-z0-9-]+):\s*$/.exec(l);
    if (m) { cur = m[1]; jobs[cur] = []; continue; }
    if (cur) jobs[cur].push(l);
  }
}
const SECRET_LINE = /^ {10}(LIVEKIT_TEST_URL|LIVEKIT_TEST_API_KEY|LIVEKIT_TEST_API_SECRET): \$\{\{ secrets\.\1 \}\}\s*$/;

test('W1: the LiveKit TEST job exists and runs ONLY when started by hand (workflow_dispatch)', () => {
  const j = jobs['livekit-test'];
  assert.ok(j, 'job livekit-test');
  assert.ok(j.some(l => l === "    if: github.event_name == 'workflow_dispatch' && !inputs.backup"), 'manual start only (and never with the backup switch)');
  assert.ok(/\n {2}workflow_dispatch:\s*\n/.test(wf), 'the workflow can be started by hand');
});

test('W2: secrets appear only in the LiveKit TEST job, only as step env lines, only the three TEST names', () => {
  for (const l of jobs['livekit-test']) if (/secrets\./.test(l)) assert.match(l, SECRET_LINE, `a LiveKit secret may only be passed as "NAME: \${{ secrets.NAME }}" in a step env: ${l.trim()}`);
  for (const [name, body] of Object.entries(jobs)) {
    if (name === 'livekit-test' || name === 'db-backup') continue;
    assert.ok(!body.some(l => /secrets\.|LIVEKIT_TEST_|PROD_DB_URL|BACKUP_PASSPHRASE/.test(l)), `job ${name} must not use any secret`);
  }
  assert.ok(!jobs['db-backup'].some(l => /LIVEKIT_TEST_/.test(l)), 'the backup job never sees the LiveKit TEST secrets');
  const body = jobs['livekit-test'];
  const jobEnv = body.slice(0, body.findIndex(l => /^ {4}steps:/.test(l)));
  assert.ok(!jobEnv.some(l => /secrets\./.test(l)), 'never at job level (install steps must not see them)');
  assert.equal(body.filter(l => SECRET_LINE.test(l)).length, 9, 'three steps x three secrets');
});

test('W3: nothing in the LiveKit TEST job can print a secret; no production secret names in the workflow', () => {
  const body = jobs['livekit-test'].join('\n');
  assert.ok(!/set -x|\bprintenv\b|^\s*env\s*$|\benv \|/m.test(body), 'no tracing or environment dumps');
  assert.ok(!/echo[^\n]*\$\{?LIVEKIT_TEST_(API_SECRET|API_KEY|URL)/.test(body), 'never echo a secret value');
  assert.ok(!/secrets\.(LIVEKIT_API_SECRET|LIVEKIT_API_KEY|LIVEKIT_URL|SUPABASE_SERVICE_ROLE_KEY|RAZORPAY_[A-Z_]+)/.test(wf), 'no production secret is ever used by CI');
});

test('W4: the LiveKit TEST job demands the full result: R0 alone first, then 15 passed / 0 failed / 0 skipped', () => {
  const body = jobs['livekit-test'].join('\n');
  assert.match(body, /run-db-tests\.sh livekit-r0/);
  assert.match(body, /grep -qx '# pass 15'/); assert.match(body, /grep -qx '# fail 0'/); assert.match(body, /grep -qx '# skipped 0'/);
  assert.match(body, /cleanup-audit\.sh/);
});

// ---------------- the manual, encrypted production backup (job db-backup in tests.yml) ----------------
const bkLines = jobs['db-backup'] || [];
const bk = bkLines.join('\n') + '\n';
const BK_SECRET = /^ {10}(PROD_DB_URL|BACKUP_PASSPHRASE): \$\{\{ secrets\.\1 \}\}\s*$/;

test('B1: the backup runs ONLY when started by hand with backup = true; then every other job is skipped', () => {
  assert.ok(bkLines.length, 'job db-backup exists');
  assert.ok(bkLines.some(l => l === "    if: github.event_name == 'workflow_dispatch' && inputs.backup"), 'manual + backup switch only');
  assert.match(wf, /\n {2}workflow_dispatch:\n {4}inputs:\n {6}backup:\n(?: {8}.*\n)*? {8}type: boolean\n {8}default: false\n/, 'backup switch: boolean, default false');
  for (const name of ['server', 'database', 'browser']) assert.ok(jobs[name].includes('    if: ${{ !inputs.backup }}'), `${name} skipped when backup = true`);
  assert.match(wf, /\npermissions:\n {2}contents: read\n/, 'read-only repository permissions');
});

test('B2: only PROD_DB_URL and BACKUP_PASSPHRASE, only as step env lines; nothing prints them', () => {
  bkLines.forEach((l, i) => { if (/secrets\./.test(l)) assert.match(l, BK_SECRET, `line ${i + 1}: a secret only as "NAME: \${{ secrets.NAME }}" in a step env`); });
  assert.equal(bkLines.filter(l => BK_SECRET.test(l)).length, 4, 'two steps x two secrets');
  assert.ok(!/set -x|\bprintenv\b|^\s*env\s*$|\benv \|/m.test(bk), 'no tracing or environment dumps');
  assert.ok(!/echo[^\n]*\$\{?(PROD_DB_URL|BACKUP_PASSPHRASE)\b/.test(bk), 'never echo a secret value');
  assert.ok(/-pass env:BACKUP_PASSPHRASE/.test(bk) && !/-pass (pass|stdin|file):/.test(bk), 'the passphrase reaches openssl only through its environment');
});

test('B3: read-only - no tool that writes to a database; pg_dump / pg_restore --list only', () => {
  const code = bkLines.filter(l => !/^\s*#/.test(l)).join('\n');
  assert.ok(!/\b(psql|createdb|dropdb|pg_dumpall)\b/.test(code), 'no psql / createdb / dropdb / pg_dumpall');
  assert.ok(!/pg_restore(?! --list)/.test(code), 'pg_restore only with --list (reads the file, never a database)');
  assert.equal((code.match(/bin\/pg_dump /g) || []).length, 1, 'exactly one pg_dump');
});

test('B4: only the ENCRYPTED file is uploaded; the plain dump is deleted and the runner cleaned', () => {
  assert.match(bk, /openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt/);
  assert.match(bk, /rm -f "\$D\/alfrzo\.dump"/, 'plain dump deleted after the encryption check');
  assert.match(bk, /path: \$\{\{ runner\.temp \}\}\/backup\/\*\.dump\.enc/, 'artifact path matches only .enc files');
  assert.match(bk, /if-no-files-found: error/); assert.match(bk, /retention-days: 7/);
  assert.match(bk, /if: always\(\)\n\s+run: rm -rf "\$RUNNER_TEMP\/backup"/);
  assert.ok(!/upload-artifact[\s\S]*alfrzo\.dump(?!\.enc|")/.test(bk.slice(bk.indexOf('upload-artifact'))), 'no plain dump path in the upload');
});
