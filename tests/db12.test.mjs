// Real-PostgreSQL tests for supabase/migrations/012_call_room_status.sql (read-only room status for the server).
// Disposable test database only - every query goes through the guard (tests/lib/db-guard.sh) via tests/lib/db.mjs.
// call_room_status is called as the server would call it: role service_role. People act as authenticated + claims.
import { test, before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { sqlSync } from './lib/db.mjs';

const U = Object.fromEntries([
  ...['c1', 'c2', 'c3', 'c4'].map((k, i) => [k, `11e00000-0000-4000-8000-0000000000${String(i + 1).padStart(2, '0')}`]),
  ['s1', '11e00000-0000-4000-8000-0000000000a1'],
]);
const K = n => `21e00000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const run = script => sqlSync(script, { sep: '|' });
const root = q => run(q + ';');
const pre = who => `set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${U[who]}","role":"authenticated"}', true) \\gset\n`;
const as = (who, q) => run(`begin;\n${pre(who)}\n${q};\ncommit;`);
const fails = (fn, re, msg) => assert.throws(fn, e => re.test(e.message) || (console.error('unexpected:', e.message), false), msg);
// the server's call: service_role; returns parsed rows
const status = (rooms, setup = '') => {
  const out = run(`begin;\n${setup}${setup ? ';\n' : ''}set local role service_role;\nselect coalesce(json_agg(row_to_json(s)), '[]') from public.call_room_status(array[${rooms.map(r => `'${r}'`).join(',')}]::text[]) s;\nrollback;`);
  return JSON.parse(out);
};
const room = call => root(`select room_name from calls where id='${call}'`);
const pid = (call, who) => root(`select id from call_participants where call_id='${call}' and user_id='${U[who]}'`);
const book = (n, cli, { start = '5 minutes', status = 'confirmed', price = 0 } = {}) =>
  root(`insert into consultations(id,user_id,scholar_id,kind,price_paise,duration_min,starts_at,status) values ('${K(n)}','${U[cli]}','${U.s1}','video',${price},30,now()+interval '${start}','${status}')`);
function oneToOne(n, cli, opts = {}) {
  book(n, cli, opts);
  if (opts.price) root(`insert into payments(user_id,amount_paise,currency,provider,provider_order_id,status,purpose,ref_id,refunded_paise) values ('${U[cli]}',${opts.price},'INR','razorpay','order_m012_${n}','paid','consultation','${K(n)}',0)`);
  const c = as(cli, `select call_start('${K(n)}', false)`);
  assert.equal(as('s1', `select call_answer('${c}', true)`), 'joined');
  return c;
}

before(() => {
  assert.equal(root(`select to_regprocedure('public.call_room_status(text[])') is not null`), 't', 'migration 012 is applied');
  root(`truncate auth.users cascade; truncate payments restart identity cascade`);
  for (const [k, id] of Object.entries(U)) root(`insert into auth.users(id,email,raw_user_meta_data) values('${id}','${k}@example.test','{"display_name":"${k.toUpperCase()}"}')`);
  root(`update profiles set role='scholar' where id='${U.s1}'; insert into scholars(id,verified,verified_at) values ('${U.s1}',true,now())`);
});
afterEach(() => root(`delete from calls; delete from group_session_members; delete from group_sessions; delete from payments; update profiles set suspended = false`));

test('M012-1: only service_role may execute; people and visitors may not', () => {
  const r = 'c_00000000000000000000000000000000';
  assert.equal(status([r]).length, 1);
  fails(() => as('c1', `select * from public.call_room_status(array['${r}'])`), /permission denied/, 'authenticated');
  fails(() => run(`begin; set local role anon; select * from public.call_room_status(array['${r}']); rollback;`), /permission denied/, 'anon');
});

test('M012-2: unknown rooms are known=false; invalid names, empty or too long lists are refused', () => {
  const r = 'c_0123456789abcdef0123456789abcdef';
  assert.deepEqual(status([r]), [{ room: r, known: false, live: false, seconds_remaining: null, allowed_participants: [] }]);
  assert.equal(status([r, r]).length, 1, 'duplicates collapsed');
  for (const bad of ['c_123', 'C_0123456789ABCDEF0123456789ABCDEF', 'x_0123456789abcdef0123456789abcdef', "c_0123456789abcdef0123456789abcdef' or '1'='1"]) {
    fails(() => run(`begin; set local role service_role; select * from public.call_room_status(array[$q$${bad}$q$]); rollback;`), /BAD_REQUEST/, `refused: ${bad}`);
  }
  fails(() => run(`begin; set local role service_role; select * from public.call_room_status(array[]::text[]); rollback;`), /BAD_REQUEST/, 'empty');
  fails(() => run(`begin; set local role service_role; select * from public.call_room_status(array[null]::text[]); rollback;`), /BAD_REQUEST/, 'null name');
  const many = Array.from({ length: 201 }, (_, i) => `'c_${i.toString(16).padStart(32, '0')}'`).join(',');
  fails(() => run(`begin; set local role service_role; select * from public.call_room_status(array[${many}]); rollback;`), /BAD_REQUEST/, '201 names');
  const max = Array.from({ length: 200 }, (_, i) => `'c_${i.toString(16).padStart(32, '0')}'`).join(',');
  assert.equal(run(`begin; set local role service_role; select count(*) from public.call_room_status(array[${max}]); rollback;`), '200', '200 names allowed');
});

test('M012-3: a live one-to-one call lists exactly its allowed joined participants and nothing else', () => {
  const c = oneToOne(300, 'c1');
  const [s] = status([room(c)]);
  assert.deepEqual(Object.keys(s).sort(), ['allowed_participants', 'known', 'live', 'room', 'seconds_remaining'], 'only the five fields');
  assert.equal(s.known, true); assert.equal(s.live, true);
  assert.ok(s.seconds_remaining > 0);
  assert.deepEqual(s.allowed_participants.sort(), [pid(c, 'c1'), pid(c, 's1')].sort());
  assert.ok(!JSON.stringify(s).includes(U.c1) && !JSON.stringify(s).includes('example.test') && !/C1|S1/.test(JSON.stringify(s)), 'no user ids, emails or names');
});

test('M012-4: refund and suspension remove people from the allowed list; ended calls are not live', () => {
  const c = oneToOne(400, 'c2', { price: 5000 });
  root(`update payments set status = 'refunded', refunded_paise = amount_paise where ref_id = '${K(400)}'`);
  const [s] = status([room(c)]);
  assert.equal(s.live, true, 'the call row is still live (the reconciler removes the people)');
  assert.deepEqual(s.allowed_participants, [], 'nobody is allowed after the refund');
  // group: suspended member not allowed, host still allowed, ringing members not listed
  const G = as('s1', `select group_session_create('M012', now(), 60, 5)`);
  for (const [i, m] of ['c3', 'c4'].entries()) {
    book(410 + i, m, { start: '-2 days', status: 'completed' });
    as('s1', `select group_session_invite('${G}', '${K(410 + i)}')`); as(m, `select group_session_respond('${G}', true)`);
  }
  const GC = as('s1', `select group_call_start('${G}')`);
  as('c3', `select call_join('${GC}')`);
  let [g] = status([room(GC)]);
  assert.deepEqual(g.allowed_participants.sort(), [pid(GC, 's1'), pid(GC, 'c3')].sort(), 'joined only (c4 is ringing)');
  root(`update profiles set suspended = true where id = '${U.c3}'`);
  [g] = status([room(GC)]);
  assert.deepEqual(g.allowed_participants, [pid(GC, 's1')], 'suspended member no longer allowed');
  // ended
  as('s1', `select call_end_all('${GC}')`);
  [g] = status([room(GC)]);
  assert.deepEqual([g.known, g.live, g.seconds_remaining, g.allowed_participants], [true, false, 0, []]);
});

test('M012-5: strict deadline - at the exact deadline the room is no longer live', () => {
  const c = oneToOne(500, 'c1', { start: '1 minute' });
  const wa = Number(root(`select public.setting_int('calls.window_after_min')`));
  const at = off => `update consultations set starts_at = now() - make_interval(mins => duration_min + ${wa}) + interval '${off}' where id = '${K(500)}'`;
  const [before1] = status([room(c)], at('1 second'));
  assert.equal(before1.live, true, '1 s before'); assert.ok(before1.seconds_remaining <= 1);
  const [exact] = status([room(c)], at('0 seconds'));
  assert.deepEqual([exact.live, exact.seconds_remaining, exact.allowed_participants], [false, 0, []], 'exactly at the deadline');
});

test('M012-6: read-only - it never runs housekeeping or changes any row', () => {
  book(600, 'c4');
  const c = as('c4', `select call_start('${K(600)}', false)`);        // s1 ringing
  root(`update calls set created_at = now() - interval '10 minutes' where id = '${c}'`);   // ring timed out
  const snap = () => root(`select md5(string_agg(t::text, '|' order by t::text)) from (select c::text t from calls c union all select p::text from call_participants p union all select n::text from notifications n) x`);
  const before = snap();
  status([room(c)]);
  assert.equal(snap(), before, 'no change at all (the timed-out ring is left for housekeeping)');
  assert.equal(root(`select status from calls where id = '${c}'`), 'ringing');
});

test('M012-7 (S4): account deletion cascade - the live call row disappears, its room is reported known=false (the reconciler\'s orphan case)', () => {
  const c = oneToOne(700, 'c4', { start: '-1 minute' });
  const r = room(c);
  assert.equal(status([r])[0].known, true, 'live call: known');
  // the client deletes the account (cascade profiles -> consultations -> calls), inside the same transaction as the read
  const after = status([r], `delete from auth.users where id = '${U.c4}'`);
  assert.deepEqual(after, [{ room: r, known: false, live: false, seconds_remaining: null, allowed_participants: [] }]);
  assert.equal(status([r])[0].known, true, 'the test rolled the deletion back');
});
