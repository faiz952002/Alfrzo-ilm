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
  assert.ok(j.some(l => l === "    if: github.event_name == 'workflow_dispatch'"), 'manual start only');
  assert.ok(/\n {2}workflow_dispatch:\s*\n/.test(wf), 'the workflow can be started by hand');
});

test('W2: secrets appear only in the LiveKit TEST job, only as step env lines, only the three TEST names', () => {
  lines.forEach((l, i) => {
    if (!/secrets\./.test(l)) return;
    assert.match(l, SECRET_LINE, `line ${i + 1}: a secret may only be passed as "NAME: \${{ secrets.NAME }}" in a step env`);
  });
  for (const [name, body] of Object.entries(jobs)) {
    if (name === 'livekit-test') continue;
    assert.ok(!body.some(l => /secrets\.|LIVEKIT_TEST_/.test(l)), `job ${name} must not use LiveKit TEST secrets`);
  }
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
