// Real-PostgreSQL tests for supabase/migrations/026_bookmarks_sync.sql: Quran, hadith and dua bookmarks kept with the account.
// A member's device sends its bookmarks and removals through bookmarks_sync (checked); the newest change per bookmark
// is kept, so sending again or from a second device is safe and a removal is not undone by an older copy. Members read /
// remove only their own rows; visitors get nothing; nobody writes the table directly.
// Disposable test database only - every query goes through the guard (tests/lib/db-guard.sh) via tests/lib/db.mjs.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { sqlSync } from './lib/db.mjs';

const U = { u1: '26e00000-0000-4000-8000-000000000001', u2: '26e00000-0000-4000-8000-000000000002' };
const run = script => sqlSync(script, { sep: '|' });
const root = q => run(q + ';');
const pre = who => who === 'anon' ? 'set local role anon;'
  : `set local role authenticated; select set_config('request.jwt.claims', '${JSON.stringify({ sub: U[who], role: 'authenticated' })}', true) \\gset`;
const as = (who, q) => run(`begin;\n${pre(who)}\n${q};\ncommit;`);
const fails = (fn, re) => assert.throws(fn, e => re.test(e.message) || (console.error('unexpected:', e.message), false));
const sync = (who, items) => JSON.parse(as(who, `select bookmarks_sync('${JSON.stringify(items).replace(/'/g, "''")}'::jsonb)::text`));
const saved = rows => rows.filter(x => x.on).map(x => `${x.k}|${x.r}`).sort().join(',');
const mine = who => as(who, `select coalesce(string_agg(kind||'|'||ref||'|'||saved, ',' order by kind, ref), '') from bookmarks`);
const T = Date.now();

before(() => {
  assert.equal(root(`select to_regclass('public.bookmarks') is not null`), 't', 'migration 026 is applied');
  root(`truncate auth.users cascade; truncate audit_logs restart identity cascade`);
  for (const [k, id] of Object.entries(U)) root(`insert into auth.users(id,email,raw_user_meta_data) values('${id}','${k}@example.test','{"display_name":"${k.toUpperCase()}"}')`);
});

test('BM1: bookmarks are saved and returned; the newest change wins; sending again changes nothing', () => {
  const back = sync('u1', [
    { k: 'quran', r: '2:255', on: true, t: T - 5000 }, { k: 'hadith', r: 'tirmidhi:33:2158', on: true, t: T - 4000 },
    { k: 'dua', r: 'daily-dua:5', on: true, t: 0 },
  ]);
  assert.equal(saved(back), 'dua|daily-dua:5,hadith|tirmidhi:33:2158,quran|2:255');
  assert.equal(back[0].r, 'tirmidhi:33:2158', 'newest first');
  assert.equal(back.find(x => x.r === '2:255').t, T - 5000, 'the time of the change is kept (ms)');
  assert.equal(saved(sync('u1', [{ k: 'quran', r: '2:255', on: true, t: T - 5000 }])), saved(back), 'the same again: no change');
  // another device removes 2:255 later; an older copy that still has it does not bring it back
  sync('u1', [{ k: 'quran', r: '2:255', on: false, t: T - 1000 }]);
  const after = sync('u1', [{ k: 'quran', r: '2:255', on: true, t: 0 }, { k: 'quran', r: '2:255', on: true, t: T - 2000 }]);
  assert.equal(after.find(x => x.r === '2:255').on, false, 'a removal is not undone by an older change');
  assert.equal(sync('u1', [{ k: 'quran', r: '2:255', on: true, t: T }]).find(x => x.r === '2:255').on, true, 'a newer add wins');
  assert.equal(saved(sync('u1', null)), saved(sync('u1', [])), 'an empty call just reads');
});

test('BM2: a time in the future counts as now; old removals are cleared', () => {
  const far = Date.now() + 365 * 864e5;
  const r = sync('u1', [{ k: 'dua', r: 'morning-dhikr:1', on: true, t: far }]).find(x => x.r === 'morning-dhikr:1');
  assert.ok(r.t <= Date.now() + 60e3, 'a device clock ahead of the server does not block later changes');
  assert.equal(sync('u1', [{ k: 'dua', r: 'morning-dhikr:1', on: false, t: Date.now() + 1000 }]).find(x => x.r === 'morning-dhikr:1').on, false);
  root(`update bookmarks set changed_at = now() - interval '401 days' where ref = 'morning-dhikr:1'`);
  assert.equal(sync('u1', []).some(x => x.r === 'morning-dhikr:1'), false, 'a removal older than 400 days is cleared');
});

test('BM3: each member sees and removes only their own bookmarks', () => {
  assert.deepEqual(sync('u2', []), []);
  assert.equal(mine('u2'), '');
  as('u2', `delete from bookmarks`);
  assert.notEqual(root(`select count(*) from bookmarks where user_id='${U.u1}'`), '0', 'another member cannot remove them');
  sync('u2', [{ k: 'quran', r: '1:1', on: true, t: T }]);
  assert.doesNotMatch(mine('u1'), /quran\|1:1\|/);
  assert.equal(mine('u2'), 'quran|1:1|true');
  as('u2', `delete from bookmarks`);
  assert.equal(mine('u2'), '', 'the owner can clear their own');
});

test('BM4: bad data is refused and changes nothing', () => {
  const before = mine('u1');
  fails(() => sync('u1', { k: 'quran' }), /BAD_DATA/);
  fails(() => sync('u1', [5]), /BAD_ITEM/);
  fails(() => sync('u1', [{ k: 'quran', r: '1:1', on: 'yes', t: 1 }]), /BAD_ITEM/);
  fails(() => sync('u1', [{ k: 'quran', r: '1:1', on: true }]), /BAD_ITEM/);
  fails(() => sync('u1', [{ k: 'quran', r: '1:1', on: true, t: '1' }]), /BAD_ITEM/);
  fails(() => sync('u1', [{ k: 'quran', r: '1:1', t: 1 }]), /BAD_ITEM/);
  fails(() => sync('u1', [{ r: '1:1', on: true, t: 1 }]), /BAD_ITEM/);
  fails(() => sync('u1', [{ k: 'quran', on: true, t: 1 }]), /BAD_ITEM/);
  fails(() => sync('u1', [{ k: 'quran', r: '1:1', on: null, t: 1 }]), /BAD_ITEM/);
  fails(() => sync('u1', [{ k: 'quran', r: '0:1', on: true, t: 1 }]), /BAD_REF/);
  fails(() => sync('u1', [{ k: 'quran', r: '1:1;drop table x', on: true, t: 1 }]), /BAD_REF/);
  fails(() => sync('u1', [{ k: 'hadith', r: 'unknown:1:1', on: true, t: 1 }]), /BAD_REF/);
  fails(() => sync('u1', [{ k: 'dua', r: 'other:1', on: true, t: 1 }]), /BAD_REF/);
  fails(() => sync('u1', [{ k: 'notes', r: '1:1', on: true, t: 1 }]), /BAD_REF/);
  fails(() => sync('u1', [{ k: 'quran', r: '1:2', on: true, t: 1 }, { k: 'quran', r: '1:3', on: true, t: -1 }]), /BAD_TIME/);
  fails(() => sync('u1', Array.from({ length: 1201 }, () => ({ k: 'quran', r: '1:1', on: true, t: 1 }))), /TOO_MUCH/);
  const many = []; for (let s = 1; s <= 11; s++) for (let v = 1; v <= 100; v++) many.push({ k: 'quran', r: `${s}:${v}`, on: true, t: T });
  fails(() => sync('u1', many), /TOO_MANY_BOOKMARKS/);
  assert.equal(mine('u1'), before, 'a refused call changes nothing (not even the valid part)');
});

test('BM5: visitors get nothing; members cannot write the table directly; deleting the account removes the bookmarks', () => {
  fails(() => as('anon', `select * from bookmarks`), /permission denied/);
  fails(() => sync('anon', []), /permission denied/);
  fails(() => as('u1', `insert into bookmarks(user_id,kind,ref,saved) values ('${U.u1}','quran','3:3',true)`), /permission denied/);
  fails(() => as('u1', `update bookmarks set saved=true`), /permission denied/);
  fails(() => as('u1', `select bookmark_ref_ok('quran','1:1')`), /permission denied/);
  root(`delete from auth.users where id='${U.u1}'`);
  assert.equal(root(`select count(*) from bookmarks`), '0');
});
