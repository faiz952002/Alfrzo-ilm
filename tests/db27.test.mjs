// Real-PostgreSQL tests for supabase/migrations/027_quran_progress_sync.sql: Quran reading progress kept with the account.
// A member's device sends its last verse and khatam progress through quran_progress_sync (checked); for each of the two
// the newest change is kept, so sending again or from a second device is safe. Members read / remove only their own
// row; visitors get nothing; nobody writes the table directly.
// Disposable test database only - every query goes through the guard (tests/lib/db-guard.sh) via tests/lib/db.mjs.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { sqlSync } from './lib/db.mjs';

const U = { u1: '27e00000-0000-4000-8000-000000000001', u2: '27e00000-0000-4000-8000-000000000002' };
const run = script => sqlSync(script, { sep: '|' });
const root = q => run(q + ';');
const pre = who => who === 'anon' ? 'set local role anon;'
  : `set local role authenticated; select set_config('request.jwt.claims', '${JSON.stringify({ sub: U[who], role: 'authenticated' })}', true) \\gset`;
const as = (who, q) => run(`begin;\n${pre(who)}\n${q};\ncommit;`);
const fails = (fn, re) => assert.throws(fn, e => re.test(e.message) || (console.error('unexpected:', e.message), false));
const sync = (who, p) => JSON.parse(as(who, `select quran_progress_sync('${JSON.stringify(p).replace(/'/g, "''")}'::jsonb)::text`));
const mine = who => as(who, `select coalesce(string_agg(last_s||':'||last_v||'|'||juz_read::text||'|'||khatam_done, ','), '') from quran_progress`);
const T = Date.now();

before(() => {
  assert.equal(root(`select to_regclass('public.quran_progress') is not null`), 't', 'migration 027 is applied');
  root(`truncate auth.users cascade; truncate audit_logs restart identity cascade`);
  for (const [k, id] of Object.entries(U)) root(`insert into auth.users(id,email,raw_user_meta_data) values('${id}','${k}@example.test','{"display_name":"${k.toUpperCase()}"}')`);
});

test('QP1: progress is saved and returned; the newest change wins for each part; an empty call just reads', () => {
  assert.deepEqual(sync('u1', {}), { last: null, khatam: null }, 'nothing yet');
  assert.equal(root(`select count(*) from quran_progress`), '0', 'a call that only reads adds no row');
  const a = sync('u1', { last: { s: 2, v: 255, t: T - 5000 }, khatam: { read: [3, 1, 2, 2], done: 1, t: T - 5000 } });
  assert.deepEqual(a, { last: { s: 2, v: 255, t: T - 5000 }, khatam: { read: [1, 2, 3], done: 1, t: T - 5000 } }, 'juz sorted, no repeats');
  const b = sync('u1', { last: { s: 1, v: 1, t: T - 9000 }, khatam: { read: [], done: 1, t: T - 1000 } });
  assert.deepEqual(b.last, a.last, 'an older verse does not replace a newer one');
  assert.deepEqual(b.khatam.read, [], 'a newer khatam state (restarted) wins');
  const c = sync('u1', { last: { s: 18, v: 10, t: T } });
  assert.deepEqual(c.last, { s: 18, v: 10, t: T }); assert.deepEqual(c.khatam, b.khatam, 'the part not sent is unchanged');
  assert.deepEqual(sync('u1', null), c, 'null just reads');
  assert.equal(mine('u1'), '18:10|{}|1');
});

test('QP2: a time in the future counts as now', () => {
  const far = Date.now() + 365 * 864e5;
  const r = sync('u1', { last: { s: 36, v: 1, t: far } });
  assert.ok(r.last.t <= Date.now() + 60e3, 'a device clock ahead of the server does not block later changes');
  assert.equal(sync('u1', { last: { s: 67, v: 1, t: Date.now() + 1000 } }).last.s, 67);
});

test('QP3: each member sees and removes only their own progress', () => {
  assert.deepEqual(sync('u2', {}), { last: null, khatam: null });
  as('u2', `delete from quran_progress`);
  assert.equal(root(`select count(*) from quran_progress where user_id='${U.u1}'`), '1', 'another member cannot remove it');
  assert.equal(as('u2', `select count(*) from quran_progress where user_id='${U.u1}'`), '0', 'nor read it');
  as('u1', `delete from quran_progress`);
  assert.equal(mine('u1'), '', 'the owner can clear their own');
});

test('QP4: bad data is refused and changes nothing', () => {
  sync('u1', { last: { s: 2, v: 1, t: T }, khatam: { read: [5], done: 0, t: T } });
  const before = mine('u1');
  fails(() => sync('u1', [1]), /BAD_DATA/);
  fails(() => sync('u1', { last: { s: 2, v: 1, t: T + 1 }, other: 1 }), /BAD_DATA/);
  fails(() => sync('u1', { last: { s: 115, v: 1, t: T + 1 } }), /BAD_LAST/);
  fails(() => sync('u1', { last: { s: 0, v: 1, t: T + 1 } }), /BAD_LAST/);
  fails(() => sync('u1', { last: { s: 2, v: 287, t: T + 1 } }), /BAD_LAST/);
  fails(() => sync('u1', { last: { s: 2.5, v: 1, t: T + 1 } }), /BAD_LAST/);
  fails(() => sync('u1', { last: { s: '2', v: 1, t: T + 1 } }), /BAD_LAST/);
  fails(() => sync('u1', { last: { s: 2, v: 1 } }), /BAD_LAST/);
  fails(() => sync('u1', { last: { s: 2, v: 1, t: -1 } }), /BAD_TIME/);
  fails(() => sync('u1', { khatam: { read: [31], done: 0, t: T + 1 } }), /BAD_KHATAM/);
  fails(() => sync('u1', { khatam: { read: ['1'], done: 0, t: T + 1 } }), /BAD_KHATAM/);
  fails(() => sync('u1', { khatam: { read: [1], done: -1, t: T + 1 } }), /BAD_KHATAM/);
  fails(() => sync('u1', { khatam: { read: [1], t: T + 1 } }), /BAD_KHATAM/);
  fails(() => sync('u1', { khatam: { read: 1, done: 0, t: T + 1 } }), /BAD_KHATAM/);
  fails(() => sync('u1', { khatam: { read: Array.from({ length: 31 }, () => 1), done: 0, t: T + 1 } }), /BAD_KHATAM/);
  fails(() => sync('u1', { last: { s: 3, v: 1, t: T + 1 }, khatam: { read: [0], done: 0, t: T + 1 } }), /BAD_KHATAM/);
  assert.equal(mine('u1'), before, 'a refused call changes nothing (not even the valid part)');
});

test('QP5: visitors get nothing; members cannot write the table directly; deleting the account removes the progress', () => {
  fails(() => as('anon', `select * from quran_progress`), /permission denied/);
  fails(() => sync('anon', {}), /permission denied/);
  fails(() => as('u2', `insert into quran_progress(user_id) values ('${U.u2}')`), /permission denied/);
  fails(() => as('u1', `update quran_progress set khatam_done=99`), /permission denied/);
  root(`delete from auth.users where id='${U.u1}'`);
  assert.equal(root(`select count(*) from quran_progress`), '0');
});
