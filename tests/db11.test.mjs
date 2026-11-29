// Real-PostgreSQL tests for supabase/migrations/011_call_member_suspension.sql (suspended members, shared predicate).
// Disposable test database only - every query goes through the guard (tests/lib/db-guard.sh) via tests/lib/db.mjs.
// Every call function is called as the person would call it (role authenticated + their JWT claims).
import { test, before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { sqlSync } from './lib/db.mjs';

const U = Object.fromEntries([
  ...['c1', 'c2', 'c3', 'c4', 'c5'].map((k, i) => [k, `11d00000-0000-4000-8000-0000000000${String(i + 1).padStart(2, '0')}`]),
  ['s1', '11d00000-0000-4000-8000-0000000000a1'],
]);
const K = n => `21d00000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const run = script => sqlSync(script, { sep: '|' });
const root = q => run(q + ';');
const pre = who => `set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${U[who]}","role":"authenticated"}', true) \\gset\n`;
const as = (who, q) => run(`begin;\n${pre(who)}\n${q};\ncommit;`);
// set-up as the owner and the call as the person in ONE transaction, so both see the same now()
const atSameNow = (setup, who, q) => run(`begin;\n${setup};\n${pre(who)}\n${q};\ncommit;`);
const fails = (fn, re, msg) => assert.throws(fn, e => re.test(e.message) || (console.error('unexpected:', e.message), false), msg);
const book = (n, cli, { kind = 'video', start = '5 minutes', status = 'confirmed', mins = 30 } = {}) =>
  root(`insert into consultations(id,user_id,scholar_id,kind,price_paise,duration_min,starts_at,status) values ('${K(n)}','${U[cli]}','${U.s1}','${kind}',0,${mins},now()+interval '${start}','${status}')`);
const pid = (call, who) => root(`select id from call_participants where call_id='${call}' and user_id='${U[who]}'`);
const pstatus = (call, who) => root(`select coalesce((select status from call_participants where call_id='${call}' and user_id='${U[who]}'), 'none')`);
const allowed = id => root(`select public.call_participant_allowed('${id}')`);
const suspend = (who, v = true) => root(`update profiles set suspended = ${v} where id = '${U[who]}'`);
const WINDOW_AFTER = () => Number(root(`select public.setting_int('calls.window_after_min')`));

function session(n0, members, { start = true } = {}) {
  const S = as('s1', `select group_session_create('M011 ${n0}', now(), 60, ${members.length + 2})`);
  members.forEach((m, i) => {
    book(n0 + i, m, { start: '-2 days', status: 'completed' });
    assert.equal(as('s1', `select group_session_invite('${S}', '${K(n0 + i)}')`), 'invited');
    assert.equal(as(m, `select group_session_respond('${S}', true)`), 'accepted');
  });
  return { S, GC: start ? as('s1', `select group_call_start('${S}')`) : null };
}

before(() => {
  assert.equal(root(`select to_regprocedure('public.call_participant_allowed(uuid)') is not null`), 't', 'migration 011 is applied');
  root(`truncate auth.users cascade; truncate payments restart identity cascade`);
  for (const [k, id] of Object.entries(U)) root(`insert into auth.users(id,email,raw_user_meta_data) values('${id}','${k}@example.test','{"display_name":"${k.toUpperCase()}"}')`);
  root(`update profiles set role='scholar' where id='${U.s1}'; insert into scholars(id,verified,verified_at) values ('${U.s1}',true,now())`);
});
afterEach(() => root(`delete from calls; delete from group_session_members; delete from group_sessions; update profiles set suspended = false`));

// ---------------------------------------------------------------- suspended members ------------------------
test('M011-1: a suspended person cannot accept a session; declining stays possible', () => {
  const { S } = session(100, [], { start: false });
  book(110, 'c1', { start: '-2 days', status: 'completed' });
  assert.equal(as('s1', `select group_session_invite('${S}', '${K(110)}')`), 'invited');
  suspend('c1');
  assert.equal(as('c1', `select group_session_respond('${S}', true)`), 'gone', 'accept refused');
  assert.equal(root(`select status from group_session_members where session_id='${S}' and user_id='${U.c1}'`), 'invited');
  assert.equal(as('c1', `select group_session_respond('${S}', false)`), 'declined', 'decline still possible');
});

test('M011-2: a suspended accepted member is not rung when the host starts the call', () => {
  const { S } = session(200, ['c1', 'c2'], { start: false });
  suspend('c2');
  const GC = as('s1', `select group_call_start('${S}')`);
  assert.equal(pstatus(GC, 'c1'), 'ringing');
  assert.equal(pstatus(GC, 'c2'), 'none', 'no participant row for the suspended member');
  assert.equal(as('c2', `select count(*) from call_incoming()`), '0');
});

test('M011-3: a suspended member cannot answer, join, late-join or rejoin', () => {
  const { GC } = session(300, ['c1', 'c2', 'c3']);
  // answer
  suspend('c1');
  assert.equal(as('c1', `select call_answer('${GC}', true)`), 'gone');
  fails(() => as('c1', `select call_join('${GC}')`), /CALL_NOT_ALLOWED/, 'ringing member');
  // joined, then suspended: renewal refused
  assert.equal(JSON.parse(as('c2', `select call_join('${GC}')`)).group, true);
  suspend('c2');
  fails(() => as('c2', `select call_join('${GC}')`), /CALL_NOT_ALLOWED/, 'joined member');
  assert.equal(allowed(pid(GC, 'c2')), 'f');
  // reactivation path (left -> ringing) refused, and the reactivation is rolled back
  suspend('c2', false); as('c2', `select call_hangup('${GC}')`); assert.equal(pstatus(GC, 'c2'), 'left');
  suspend('c2');
  fails(() => as('c2', `select call_join('${GC}')`), /CALL_NOT_ALLOWED/, 'rejoin after leaving');
  assert.equal(pstatus(GC, 'c2'), 'left', 'reactivation undone');
  // late-join path (accepted, no row) refused, and the inserted row is rolled back
  root(`delete from call_participants where call_id='${GC}' and user_id='${U.c3}'`);
  suspend('c3');
  fails(() => as('c3', `select call_join('${GC}')`), /CALL_NOT_ALLOWED/, 'late join');
  assert.equal(pstatus(GC, 'c3'), 'none', 'late-join row undone');
});

test('M011-4: a suspended person sees no incoming calls', () => {
  const { GC } = session(400, ['c1']);
  assert.equal(as('c1', `select count(*) from call_incoming()`), '1');
  suspend('c1');
  assert.equal(as('c1', `select count(*) from call_incoming()`), '0');
  suspend('c1', false);
  assert.equal(as('c1', `select count(*) from call_incoming() where call_id = '${GC}'`), '1', 'visible again after the suspension ends');
});

// ---------------------------------------------------------------- unchanged behaviour ----------------------
test('M011-5: active, removed and reactivated members behave as before', () => {
  const { S, GC } = session(500, ['c1', 'c2']);
  assert.equal(JSON.parse(as('c1', `select call_join('${GC}')`)).camera_allowed, false, 'active member joins (voice only)');
  assert.equal(allowed(pid(GC, 'c1')), 't');
  // removed: refused
  assert.equal(as('s1', `select call_remove('${GC}', '${pid(GC, 'c1')}')`), pid(GC, 'c1'));
  fails(() => as('c1', `select call_join('${GC}')`), /CALL_NOT_ALLOWED/, 'removed member');
  assert.equal(allowed(pid(GC, 'c1')), 'f');
  // reactivated after leaving: allowed again
  as('c2', `select call_join('${GC}')`); as('c2', `select call_hangup('${GC}')`);
  assert.equal(JSON.parse(as('c2', `select call_join('${GC}')`)).group, true, 'rejoin after leaving');
  assert.equal(pstatus(GC, 'c2'), 'joined');
  assert.equal(as('s1', `select group_session_respond('${S}', true)`), 'gone', 'host still cannot respond to own session');
});

test('M011-6: one-to-one calls unchanged; a suspended client or scholar is refused', () => {
  book(600, 'c4');
  const c = as('c4', `select call_start('${K(600)}', false)`);
  assert.equal(as('s1', `select call_answer('${c}', true)`), 'joined');
  assert.equal(JSON.parse(as('c4', `select call_join('${c}')`)).camera_allowed, false, 'voice call');
  assert.equal(allowed(pid(c, 'c4')), 't');
  suspend('s1');
  fails(() => as('c4', `select call_join('${c}')`), /CALL_NOT_ALLOWED/, 'scholar suspended');
  assert.equal(allowed(pid(c, 'c4')), 'f');
});

// ---------------------------------------------------------------- strict deadline --------------------------
test('M011-7: strict deadline - at the exact deadline nobody is allowed; one second before they are', () => {
  // one-to-one: deadline = starts_at + duration + window_after
  book(700, 'c5', { start: '1 minute' });
  const c = as('c5', `select call_start('${K(700)}', false)`);
  assert.equal(as('s1', `select call_answer('${c}', true)`), 'joined');
  const p = pid(c, 'c5'), wa = WINDOW_AFTER();
  const at = off => `update consultations set starts_at = now() - make_interval(mins => duration_min + ${wa}) + interval '${off}' where id = '${K(700)}'`;
  assert.equal(run(`begin; ${at('1 second')}; select public.call_participant_allowed('${p}'); rollback;`), 't', '1 s before the deadline');
  assert.equal(run(`begin; ${at('0 seconds')}; select public.call_participant_allowed('${p}'); rollback;`), 'f', 'exactly at the deadline');
  fails(() => atSameNow(at('0 seconds'), 'c5', `select call_join('${c}')`), /CALL_NOT_ALLOWED/, 'call_join at the exact deadline');
  // group: deadline = session starts_at + duration + window_after
  const { S, GC } = session(710, ['c1']);
  as('c1', `select call_join('${GC}')`);
  const gp = pid(GC, 'c1');
  const gat = off => `update group_sessions set starts_at = now() - make_interval(mins => duration_min + ${wa}) + interval '${off}' where id = '${S}'`;
  assert.equal(run(`begin; ${gat('1 second')}; select public.call_participant_allowed('${gp}'); rollback;`), 't', 'group: 1 s before');
  assert.equal(run(`begin; ${gat('0 seconds')}; select public.call_participant_allowed('${gp}'); rollback;`), 'f', 'group: exactly at the deadline');
  fails(() => atSameNow(gat('0 seconds'), 'c1', `select call_join('${GC}')`), /CALL_NOT_ALLOWED/, 'group call_join at the exact deadline');
});

// ---------------------------------------------------------------- predicate vs call_join -------------------
test('M011-8: predicate and call_join agree for joined participants; capacity is a join rule, not authorisation', () => {
  const { S, GC } = session(800, ['c1', 'c2', 'c3']);
  as('c1', `select call_join('${GC}')`);
  root(`update group_sessions set capacity = 2 where id = '${S}'`);   // host + c1 = full
  fails(() => as('c2', `select call_join('${GC}')`), /SESSION_FULL/, 'capacity reached');
  assert.equal(allowed(pid(GC, 'c2')), 't', 'still authorised - capacity only limits joining');
  assert.equal(allowed(pid(GC, 'c1')), 't');
  assert.equal(allowed(pid(GC, 's1')), 't', 'host');
  assert.equal(allowed('00000000-0000-4000-8000-000000000000'), 'f', 'unknown participant');
  // no client can call the predicate
  fails(() => as('c1', `select public.call_participant_allowed('${pid(GC, 'c1')}')`), /permission denied/, 'authenticated cannot execute');
});
