// Real-PostgreSQL tests for supabase/migrations/025_tasbeeh_sync.sql: tasbeeh counts kept with the account.
// A member's device sends its counts through tasbeeh_sync (checked); the higher count per day and phrase is kept, so
// sending again or from a second device never adds twice and never lowers a count. Members read / remove only their own
// counts; visitors get nothing; nobody writes the table directly.
// Disposable test database only - every query goes through the guard (tests/lib/db-guard.sh) via tests/lib/db.mjs.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { sqlSync } from './lib/db.mjs';

const U = { u1: '25e00000-0000-4000-8000-000000000001', u2: '25e00000-0000-4000-8000-000000000002' };
const run = script => sqlSync(script, { sep: '|' });
const root = q => run(q + ';');
const pre = who => who === 'anon' ? 'set local role anon;'
  : `set local role authenticated; select set_config('request.jwt.claims', '${JSON.stringify({ sub: U[who], role: 'authenticated' })}', true) \\gset`;
const as = (who, q) => run(`begin;\n${pre(who)}\n${q};\ncommit;`);
const fails = (fn, re) => assert.throws(fn, e => re.test(e.message) || (console.error('unexpected:', e.message), false));
const day = n => root(`select to_char(current_date + ${n}, 'YYYY-MM-DD')`);
const sync = (who, obj) => as(who, `select tasbeeh_sync('${JSON.stringify(obj).replace(/'/g, "''")}'::jsonb)::text`);
const mine = who => as(who, `select coalesce(string_agg(to_char(day,'MM-DD')||':'||phrase||'='||count, ',' order by day, phrase), '') from tasbeeh_counts`);

let D0, D1, Dold;
before(() => {
  assert.equal(root(`select to_regclass('public.tasbeeh_counts') is not null`), 't', 'migration 025 is applied');
  root(`truncate auth.users cascade; truncate audit_logs restart identity cascade`);
  for (const [k, id] of Object.entries(U)) root(`insert into auth.users(id,email,raw_user_meta_data) values('${id}','${k}@example.test','{"display_name":"${k.toUpperCase()}"}')`);
  D0 = day(0); D1 = day(-1); Dold = day(-61);
});

test('TS1: counts are saved and returned; the higher count wins; the same counts again add nothing', () => {
  const back = JSON.parse(sync('u1', { [D0]: { subhan: 33, hamd: 10 }, [D1]: { akbar: 34 } }));
  assert.deepEqual(back, { [D0]: { subhan: 33, hamd: 10 }, [D1]: { akbar: 34 } });
  sync('u1', { [D0]: { subhan: 33, hamd: 10 } });
  assert.equal(JSON.parse(sync('u1', {}))[D0].subhan, 33, 'sending again does not add twice');
  sync('u1', { [D0]: { subhan: 5 } });
  assert.equal(JSON.parse(sync('u1', {}))[D0].subhan, 33, 'a lower count (another device) never lowers it');
  const b2 = JSON.parse(sync('u1', { [D0]: { subhan: 66, tahlil: 0 } }));
  assert.deepEqual(b2[D0], { subhan: 66, hamd: 10 }, 'a higher count is kept; zero is not stored');
  assert.equal(JSON.parse(sync('u1', null)) [D1].akbar, 34, 'an empty call just reads');
});

test('TS2: each member sees and removes only their own counts', () => {
  assert.equal(sync('u2', {}), '{}');
  assert.equal(mine('u2'), '');
  as('u2', `delete from tasbeeh_counts`);
  assert.equal(root(`select count(*) from tasbeeh_counts where user_id='${U.u1}'`), '3', 'another member cannot remove them');
  sync('u2', { [D0]: { salawat: 7 } });
  assert.match(mine('u1'), /subhan=66/); assert.doesNotMatch(mine('u1'), /salawat/);
  as('u2', `delete from tasbeeh_counts`);
  assert.equal(mine('u2'), '', 'the owner can clear their own');
  assert.equal(root(`select count(*) from tasbeeh_counts where user_id='${U.u1}'`), '3');
});

test('TS3: bad data is refused and changes nothing; days older than 60 are ignored', () => {
  const before = mine('u1');
  fails(() => sync('u1', [1, 2]), /BAD_DATA/);
  fails(() => sync('u1', { 'not-a-day': { subhan: 1 } }), /BAD_DAY/);
  fails(() => sync('u1', { '2026-02-30': { subhan: 1 } }), /BAD_DAY/);
  fails(() => sync('u1', { [day(3)]: { subhan: 1 } }), /BAD_DAY/);
  fails(() => sync('u1', { [D0]: 5 }), /BAD_DAY/);
  fails(() => sync('u1', { [D0]: { music: 1 } }), /BAD_PHRASE/);
  fails(() => sync('u1', { [D0]: { subhan: -1 } }), /BAD_COUNT/);
  fails(() => sync('u1', { [D0]: { subhan: 1.5 } }), /BAD_COUNT/);
  fails(() => sync('u1', { [D0]: { subhan: 100001 } }), /BAD_COUNT/);
  fails(() => sync('u1', { [D0]: { subhan: '9' } }), /BAD_COUNT/);
  fails(() => sync('u1', { [D0]: { subhan: 99 }, 'x': {} }), /BAD_DAY/);
  const many = {}; for (let i = 0; i < 70; i++) many[day(-i)] = { subhan: 1, hamd: 1, akbar: 1, tahlil: 1, istighfar: 1, salawat: 1 };
  fails(() => sync('u1', many), /TOO_MUCH/);
  assert.equal(mine('u1'), before, 'a refused call changes nothing (not even the valid part)');
  sync('u1', { [Dold]: { subhan: 500 } });
  assert.equal(mine('u1'), before, 'a day older than 60 days is ignored');
});

test('TS4: visitors get nothing; members cannot write the table directly; deleting the account removes the counts', () => {
  fails(() => as('anon', `select * from tasbeeh_counts`), /permission denied/);
  fails(() => sync('anon', {}), /permission denied/);
  fails(() => as('u1', `insert into tasbeeh_counts(user_id,day,phrase,count) values ('${U.u1}',current_date,'akbar',1)`), /permission denied/);
  fails(() => as('u1', `update tasbeeh_counts set count=100000`), /permission denied/);
  root(`delete from auth.users where id='${U.u1}'`);
  assert.equal(root(`select count(*) from tasbeeh_counts`), '0');
});
