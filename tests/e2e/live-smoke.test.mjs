// tools/live-smoke.mjs (read-only production smoke test) run against the local test stack: it passes on a healthy
// site, finds every migration, reports a reel without a video file, and never changes anything in the database.
// Real Chromium -> our server -> real PostgREST -> real PostgreSQL (disposable test database only; see harness.mjs).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { startStack, sql } from './harness.mjs';

let stack;
before(async () => {
  stack = await startStack();
  const SC = '91e00000-0000-4000-8000-0000000000c1';
  sql(`insert into auth.users(id,email,raw_user_meta_data) values ('${SC}','smoke@example.com','{"display_name":"Sheikh Smoke"}')`);
  sql(`update profiles set role='scholar' where id='${SC}'; insert into scholars(id,verified,verified_at) values ('${SC}',true,now()) on conflict (id) do update set verified=true`);
  sql(`update scholars set city='Lucknow' where id='${SC}'`);
  const id = sql(`insert into reels(scholar_id,video_path,caption) values ('${SC}','${SC}/91e00000-0000-4000-8000-0000000000f1.mp4','No file') returning id`);
  sql(`update reels set status='published' where id='${id}'`);
});
after(async () => { await stack?.stop(); });

const fingerprint = () => sql(`select (select count(*) from profiles)||'|'||(select count(*) from questions)||'|'||(select count(*) from reels where status='published')||'|'||(select count(*) from audit_logs)||'|'||(select count(*) from scholars where city is not null)`);

test('LS1: passes on the healthy test site, sees 017/018/019/021, the members-only functions of 022 - 027 and the reel without a file; changes nothing', async () => {
  const before = fingerprint();
  // spawn (not execFileSync): the test site runs in THIS process and must keep answering while the tool runs
  const { out, code } = await new Promise(res => {
    const c = spawn('node', ['tools/live-smoke.mjs', stack.url]); let o = '';
    c.stdout.on('data', d => { o += d; }); c.stderr.on('data', d => { o += d; });
    const k = setTimeout(() => c.kill(), 400000); c.on('exit', code => { clearTimeout(k); res({ out: o, code }); });
  });
  assert.equal(code, 0, out);
  for (const re of [/ok\s+health/, /ok\s+browser key is public/, /ok\s+no secret in public config/, /ok\s+migration 017 articles\s+-\s+present/,
    /ok\s+migration 019 call now\s+-\s+present/, /ok\s+migration 018 profile\/reviews\s+-\s+present/, /ok\s+migration 021 search\s+-\s+present/, /ok\s+migration 014 scholar photo\s+-\s+present/, /ok\s+migration 016 category groups\s+-\s+present/, /WARN\s+reels\s+-\s+1 published reel/, /0 failed/]) assert.match(out, re);
  for (const m of ['022 phone alerts', '024 prayer reminders', '025 tasbeeh sync', '026 bookmarks sync', '027 Quran progress sync'])
    assert.match(out, new RegExp(`ok\\s+migration ${m}\\s+-\\s+present \\(visitors are refused: function and table\\)`), m);
  assert.doesNotMatch(out, /migration 015 trust & safety/, 'reels are signed after 015');
  assert.equal(fingerprint(), before, 'read-only: no row added or changed');
});

test('LS3: a members-only function that is missing is a warning; one that visitors may run is a failure', async () => {
  const run = () => new Promise(res => {
    const c = spawn('node', ['tools/live-smoke.mjs', stack.url]); let o = '';
    c.stdout.on('data', d => { o += d; }); c.stderr.on('data', d => { o += d; });
    const k = setTimeout(() => c.kill(), 400000); c.on('exit', code => { clearTimeout(k); res({ out: o, code }); });
  });
  sql(`alter function quran_progress_sync(jsonb) rename to quran_progress_sync_off; grant execute on function tasbeeh_sync(jsonb) to anon; notify pgrst, 'reload schema'`);
  try {
    await new Promise(r => setTimeout(r, 1500));
    const { out, code } = await run();
    assert.equal(code, 1, 'a failure ends with exit code 1');
    assert.match(out, /WARN\s+migration 027 Quran progress sync\s+-\s+NOT present on the database/);
    assert.match(out, /FAIL\s+migration 025 tasbeeh sync\s+-\s+visitors are not refused/);
    assert.match(out, /ok\s+migration 026 bookmarks sync\s+-\s+present/);
  } finally {
    sql(`revoke execute on function tasbeeh_sync(jsonb) from anon; alter function quran_progress_sync_off(jsonb) rename to quran_progress_sync; notify pgrst, 'reload schema'`);
  }
});

test('LS2: refuses a plain-http site that is not localhost', () => {
  let code = 0; try { execFileSync('node', ['tools/live-smoke.mjs', 'http://example.com'], { encoding: 'utf8', stdio: 'pipe' }); } catch (e) { code = e.status; }
  assert.equal(code, 2);
});
