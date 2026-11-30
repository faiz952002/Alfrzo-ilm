// E1c - behaviour of the call functions (migration 009, later 011 / 012) under CONCURRENT sessions and commits.
// Design: docs/CALLING_PLAN.md section 11.4. Disposable test database only - every query goes through the guard
// (tests/lib/db-guard.sh) via tests/lib/db.mjs. Part of `npm run test:db` and of the CI database job (PostgreSQL 16 and 17).
//   ALFRZO_TEST_DB=1 PGHOST=... PGPORT=... PGUSER=postgres bash tests/reset-db.sh main && node --test tests/e1c.test.mjs
//
// How an interleaving is forced (the guard reads a whole script before psql starts, so sessions cannot be driven
// step by step): every session gets a complete script.
//   * the HOLDER takes a row lock, then an advisory lock as "I am ready" signal, waits (polling pg_stat_activity)
//     until the ACTORS are blocked on that row lock, optionally makes a change, and commits;
//   * each ACTOR waits until the holder is ready, then calls the function under test and blocks on the row lock.
// Interleavings can only be forced at lock wait points; points inside a running function cannot be targeted.
// Every wait loop gives up after MAX_WAIT (test-only safety net), so a broken scenario fails instead of hanging.
import { test, before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { sqlSync, sqlAsync } from './lib/db.mjs';

const MAX_WAIT = '20 seconds';                      // test-only: longest wait for the other session
const SESSION = "set lock_timeout = '30s';\nset statement_timeout = '60s';\n";   // test-only, longer than MAX_WAIT

const U = Object.fromEntries([
  ...['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8'].map((k, i) => [k, `11c00000-0000-4000-8000-0000000000${String(i + 1).padStart(2, '0')}`]),
  ['s1', '11c00000-0000-4000-8000-0000000000a1'], ['s2', '11c00000-0000-4000-8000-0000000000a2'],
]);
const K = n => `21c00000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const run = script => sqlSync(script, { sep: '|' });
const root = q => run(q + ';');
const pre = who => `set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${U[who]}","role":"authenticated"}', true) \\gset\n`;
const as = (who, q) => run(`begin;\n${pre(who)}\n${q};\ncommit;`);
const has = sig => root(`select to_regprocedure('${sig}') is not null`) === 't';
const book = (n, cli, sch, { kind = 'video', price = 0, start = '5 minutes', status = 'confirmed' } = {}) =>
  root(`insert into consultations(id,user_id,scholar_id,kind,price_paise,duration_min,starts_at,status) values ('${K(n)}','${U[cli]}','${U[sch]}','${kind}',${price},30,now()+interval '${start}','${status}')`);
const pay = (n, cli, amount) =>
  root(`insert into payments(user_id,amount_paise,currency,provider,provider_order_id,status,purpose,ref_id,refunded_paise) values ('${U[cli]}',${amount},'INR','razorpay','order_e1c_${n}','paid','consultation','${K(n)}',0)`);
const pid = (call, who) => root(`select id from call_participants where call_id='${call}' and user_id='${U[who]}'`);
const pstatus = (call, who) => root(`select status from call_participants where call_id='${call}' and user_id='${U[who]}'`);
const joined = call => Number(root(`select count(*) from call_participants where call_id='${call}' and status='joined'`));
const missedNotifs = who => Number(root(`select count(*) from notifications where user_id='${U[who]}' and type='call' and data->>'msg'='missed'`));

// a one-to-one call: booking n, started by the client, answered by the scholar unless answer = false
function oneToOne(n, cli, sch, { price = 0, answer = true } = {}) {
  book(n, cli, sch, { price });
  if (price) pay(n, cli, price);
  const c = as(cli, `select call_start('${K(n)}', false)`);
  if (answer) assert.equal(as(sch, `select call_answer('${c}', true)`), 'joined');
  return c;
}
// a group session of host s1 whose members accepted; optional live call (members are 'ringing' until they join)
function groupSession(n0, members, { capacity = members.length + 1, start = true } = {}) {
  const S = as('s1', `select group_session_create('E1c ${n0}', now(), 60, ${Math.max(capacity, members.length + 1)})`);
  members.forEach((m, i) => {
    book(n0 + i, m, 's1', { start: '-2 days', status: 'completed' });
    assert.equal(as('s1', `select group_session_invite('${S}', '${K(n0 + i)}')`), 'invited');
    assert.equal(as(m, `select group_session_respond('${S}', true)`), 'accepted');
  });
  // test set-up only: lower the capacity after the invitations (invitations count against the same limit)
  if (capacity < members.length + 1) root(`update group_sessions set capacity = ${capacity} where id = '${S}'`);
  const GC = start ? as('s1', `select group_call_start('${S}')`) : null;
  return { S, GC };
}

// ---------------------------------------------------------------- the interleaving harness ------------------
// pg_stat_activity is a snapshot taken at first access within a transaction; pg_stat_clear_snapshot() discards it
// so that every iteration sees the current state of the other sessions.
const waitUntil = (cond, label) => `do $w$ declare t0 timestamptz := clock_timestamp(); begin
  loop
    perform pg_stat_clear_snapshot();
    exit when ${cond};
    if clock_timestamp() - t0 > interval '${MAX_WAIT}' then raise exception 'E1C_TIMEOUT: ${label}'; end if;
    perform pg_sleep(0.02);
  end loop; end $w$;\n`;
const blocked = app => `exists (select 1 from pg_stat_activity where application_name = '${app}' and wait_event_type = 'Lock')`;
const holderReady = key => `exists (select 1 from pg_locks where locktype = 'advisory' and classid = 0 and objid = ${key} and granted)`;
const lockRow = (table, id) => `do $l$ begin perform 1 from public.${table} where id = '${id}' for update; end $l$;\n`;
// the holder may also lock by running a function as a person (the lock stays until its commit); it then resets role
const lockAs = (who, q) => `${pre(who)}${q} \\gset\nreset role;\n`;

function holderScript({ app, key, lock, waitFor = [], change = '' }) {
  return `set application_name = '${app}';\n${SESSION}begin;\n${lock}` +
    `do $a$ begin perform pg_advisory_lock(${key}); end $a$;\n` +
    waitFor.map(([cond, label]) => waitUntil(cond, label)).join('') +
    `${change}\ncommit;\ndo $a$ begin perform pg_advisory_unlock(${key}); end $a$;\n`;
}
function actorScript({ app, key, who = null, sql, waitCond = null }) {
  return `set application_name = '${app}';\n${SESSION}` + waitUntil(waitCond || holderReady(key), `${app}: holder not ready`) +
    `begin;\n${who ? pre(who) : ''}${sql};\ncommit;\n`;
}
const settle = p => p.then(out => ({ ok: true, out: out.trim() }), e => ({ ok: false, err: e.message }));

// runs the holder and the actors at the same time; the holder waits until every actor in `blockedApps` is blocked
async function race({ key, lock, change = '', blockedApps = null, extraWait = [] }, actors) {
  const waitFor = [...(blockedApps || actors.map(a => a.app)).map(a => [blocked(a), `${a} not blocked`]), ...extraWait];
  const h = settle(sqlAsync(holderScript({ app: `e1c_h_${key}`, key, lock, waitFor, change }), { sep: '|' }));
  const results = await Promise.all(actors.map(a => settle(sqlAsync(actorScript({ key, ...a }), { sep: '|' }))));
  const hr = await h;
  assert.ok(hr.ok, `lock holder failed: ${hr.err}`);
  for (const r of results) assert.ok(r.ok || !/E1C_TIMEOUT|deadlock detected|lock timeout|statement timeout/i.test(r.err), `actor failed for a harness reason: ${r.err}`);
  return results;
}

// invariants that must hold after every scenario (checked after a housekeeping pass)
function invariants() {
  root(`select public.call_housekeeping()`);
  const n = q => Number(root(q));
  assert.equal(n(`select count(*) from (select consultation_id from calls where status in ('ringing','active') and consultation_id is not null group by 1 having count(*) > 1) x`), 0, 'at most one live call per booking');
  assert.equal(n(`select count(*) from (select group_session_id from calls where status in ('ringing','active') and group_session_id is not null group by 1 having count(*) > 1) x`), 0, 'at most one live call per session');
  assert.equal(n(`select count(*) from call_participants p join calls c on c.id = p.call_id where p.status = 'joined' and c.status not in ('ringing','active')`), 0, 'nobody joined in a call that is not live');
  assert.equal(n(`select count(*) from calls c join group_sessions g on g.id = c.group_session_id
     where (select count(*) from call_participants p where p.call_id = c.id and p.status = 'joined') > least(g.capacity, public.setting_int('groups.max_capacity'))`), 0, 'joined count never above capacity');
}

before(() => {
  root(`truncate auth.users cascade; truncate payments restart identity cascade`);
  for (const [k, id] of Object.entries(U)) root(`insert into auth.users(id,email,raw_user_meta_data) values('${id}','${k}@example.test','{"display_name":"${k.toUpperCase()}"}')`);
  root(`update profiles set role='scholar' where id in ('${U.s1}','${U.s2}')`);
  root(`insert into scholars(id,verified,verified_at) values ('${U.s1}',true,now()),('${U.s2}',true,now())`);
});
afterEach(() => {
  // bookings are not deleted (like db7): every scenario uses its own booking numbers
  root(`delete from calls; delete from group_session_members; delete from group_sessions; delete from notifications where type = 'call';
        delete from payments; update profiles set suspended = false`);
});

// ---------------------------------------------------------------- E1c-1 ------------------------------------
test('E1c-1: capacity race - two members, one free slot, both blocked on the call lock: exactly one joins', async () => {
  const { GC } = groupSession(100, ['c1', 'c2', 'c3'], { capacity: 3 });
  assert.equal(JSON.parse(as('c1', `select call_join('${GC}')`)).group, true);   // host + c1 joined: one slot left
  const r = await race({ key: 1001, lock: lockRow('calls', GC) }, [
    { app: 'e1c_1_c2', who: 'c2', sql: `select call_join('${GC}')` },
    { app: 'e1c_1_c3', who: 'c3', sql: `select call_join('${GC}')` },
  ]);
  assert.equal(r.filter(x => x.ok).length, 1, `exactly one success: ${JSON.stringify(r)}`);
  assert.match(r.find(x => !x.ok).err, /SESSION_FULL/);
  assert.equal(joined(GC), 3);
  invariants();
});

// ---------------------------------------------------------------- E1c-2 ------------------------------------
test('E1c-2a: refund committed while call_join waits on the call lock: refused', async () => {
  const c = oneToOne(200, 'c4', 's1', { price: 5000 });
  const [r] = await race({ key: 1002, lock: lockRow('calls', c), change: `update payments set status = 'refunded', refunded_paise = amount_paise where ref_id = '${K(200)}';` },
    [{ app: 'e1c_2a_c4', who: 'c4', sql: `select call_join('${c}')` }]);
  assert.ok(!r.ok && /CALL_NOT_ALLOWED/.test(r.err), `refused after the refund: ${JSON.stringify(r)}`);
  invariants();
});

test('E1c-2b: refund committed after call_join: the next authorisation check refuses', () => {
  const c = oneToOne(201, 'c4', 's1', { price: 5000 });
  assert.equal(JSON.parse(as('c4', `select call_join('${c}')`)).room.startsWith('c_'), true);
  root(`update payments set status = 'refunded', refunded_paise = amount_paise where ref_id = '${K(201)}'`);
  assert.throws(() => as('c4', `select call_join('${c}')`), /CALL_NOT_ALLOWED/, 'renewal refused');
  if (has('public.call_participant_allowed(uuid)')) assert.equal(root(`select public.call_participant_allowed('${pid(c, 'c4')}')`), 'f', 'predicate (011) refuses');
  invariants();
});

// ---------------------------------------------------------------- E1c-3 ------------------------------------
for (const [label, setup, suspend, actor] of [
  ['client (1:1)', () => ({ c: oneToOne(300, 'c5', 's2') }), 'c5', 'c5'],
  ['scholar (1:1)', () => ({ c: oneToOne(301, 'c5', 's2') }), 's2', 'c5'],
  ['group host', () => { const { GC } = groupSession(310, ['c6']); as('c6', `select call_join('${GC}')`); return { c: GC }; }, 's1', 'c6'],
]) {
  test(`E1c-3: suspension of the ${label} committed while call_join waits: refused`, async () => {
    const { c } = setup();
    const [r] = await race({ key: 1003, lock: lockRow('calls', c), change: `update profiles set suspended = true where id = '${U[suspend]}';` },
      [{ app: 'e1c_3_actor', who: actor, sql: `select call_join('${c}')` }]);
    assert.ok(!r.ok && /CALL_NOT_ALLOWED/.test(r.err), `refused: ${JSON.stringify(r)}`);
    invariants();
  });
}
// the suspended-member defect of 009 (CALLING_PLAN 11.1): expected to fail until migration 011 exists
test('E1c-3: suspension of a group MEMBER committed while call_join waits: refused (needs migration 011)',
  { todo: has('public.call_participant_allowed(uuid)') ? false : 'migration 011 not present: 009 admits a suspended member (CALLING_PLAN 11.1)' },
  async () => {
    const { GC } = groupSession(320, ['c7']);
    const [r] = await race({ key: 1004, lock: lockRow('calls', GC), change: `update profiles set suspended = true where id = '${U.c7}';` },
      [{ app: 'e1c_3m_c7', who: 'c7', sql: `select call_join('${GC}')` }]);
    assert.ok(!r.ok && /CALL_NOT_ALLOWED/.test(r.err), `suspended member refused: ${JSON.stringify(r)}`);
    invariants();
  });

// ---------------------------------------------------------------- E1c-4 ------------------------------------
test('E1c-4a: call_remove holds the call lock, the member\'s call_join waits: refused', async () => {
  const { GC } = groupSession(400, ['c1']);
  as('c1', `select call_join('${GC}')`);
  const p = pid(GC, 'c1');
  const [r] = await race({ key: 1005, lock: lockAs('s1', `select public.call_remove('${GC}', '${p}')`) },
    [{ app: 'e1c_4a_c1', who: 'c1', sql: `select call_join('${GC}')` }]);
  assert.ok(!r.ok && /CALL_NOT_ALLOWED/.test(r.err), `removed member refused: ${JSON.stringify(r)}`);
  assert.equal(pstatus(GC, 'c1'), 'removed');
  invariants();
});

test('E1c-4b: the member\'s call_join holds the call lock, call_remove waits: member removed afterwards', async () => {
  const { GC } = groupSession(410, ['c1']);
  const p = pid(GC, 'c1');
  const [r] = await race({ key: 1006, lock: lockAs('c1', `select public.call_join('${GC}')`) },
    [{ app: 'e1c_4b_s1', who: 's1', sql: `select call_remove('${GC}', '${p}')` }]);
  assert.ok(r.ok && r.out === p, `remove succeeded after the join: ${JSON.stringify(r)}`);
  assert.equal(pstatus(GC, 'c1'), 'removed');
  assert.throws(() => as('c1', `select call_join('${GC}')`), /CALL_NOT_ALLOWED/, 'no rejoin');
  invariants();
});

// ---------------------------------------------------------------- E1c-5 ------------------------------------
test('E1c-5a: group_session_remove (no call lock) commits while the member\'s call_join waits: refused', async () => {
  const { S, GC } = groupSession(500, ['c2']);
  const viaBooking = K(500);
  const r = await race({ key: 1007, lock: lockRow('calls', GC), blockedApps: ['e1c_5a_c2'],
    extraWait: [[`exists (select 1 from group_session_members where session_id = '${S}' and user_id = '${U.c2}' and status = 'removed')`, 'removal not committed']] }, [
    { app: 'e1c_5a_c2', who: 'c2', sql: `select call_join('${GC}')` },
    { app: 'e1c_5a_s1', who: 's1', sql: `select group_session_remove('${S}', '${viaBooking}')`, waitCond: blocked('e1c_5a_c2') },
  ]);
  assert.ok(r[1].ok && r[1].out === 'removed', `removal done: ${JSON.stringify(r[1])}`);
  assert.ok(!r[0].ok && /CALL_NOT_ALLOWED/.test(r[0].err), `join refused: ${JSON.stringify(r[0])}`);
  invariants();
});

test('E1c-5b: group_session_remove after the join leaves the participant row joined (documented limit); renewal refused', () => {
  const { S, GC } = groupSession(510, ['c2']);
  as('c2', `select call_join('${GC}')`);
  assert.equal(as('s1', `select group_session_remove('${S}', '${K(510)}')`), 'removed');
  assert.equal(pstatus(GC, 'c2'), 'joined', 'documented limit: the call row is not changed - the media session must be ended elsewhere');
  assert.throws(() => as('c2', `select call_join('${GC}')`), /CALL_NOT_ALLOWED/, 'renewal refused');
  if (has('public.call_participant_allowed(uuid)')) assert.equal(root(`select public.call_participant_allowed('${pid(GC, 'c2')}')`), 'f');
  invariants();
});

// ---------------------------------------------------------------- E1c-6 ------------------------------------
test('E1c-6: two sessions run housekeeping on the same timed-out call: exactly one missed-call notification', async () => {
  const c = oneToOne(600, 'c3', 's1', { answer: false });            // s1 is ringing
  root(`update calls set created_at = now() - interval '10 minutes' where id = '${c}'`);
  const guestRow = pid(c, 's1');
  const r = await race({ key: 1008, lock: lockRow('call_participants', guestRow) }, [
    { app: 'e1c_6_a', sql: `select public.call_housekeeping()` },
    { app: 'e1c_6_b', sql: `select public.call_housekeeping()` },
  ]);
  assert.ok(r.every(x => x.ok), `both housekeeping runs finished: ${JSON.stringify(r)}`);
  assert.equal(missedNotifs('s1'), 1, 'exactly one notification');
  assert.equal(pstatus(c, 's1'), 'missed');
  assert.equal(root(`select status from calls where id = '${c}'`), 'missed');
  invariants();
});

// ---------------------------------------------------------------- E1c-7 ------------------------------------
test('E1c-7: call_start twice for the same booking: one call, the second BUSY', async () => {
  book(700, 'c4', 's1');
  const r = await race({ key: 1009, lock: lockRow('consultations', K(700)) }, [
    { app: 'e1c_7_a', who: 'c4', sql: `select call_start('${K(700)}', false)` },
    { app: 'e1c_7_b', who: 'c4', sql: `select call_start('${K(700)}', false)` },
  ]);
  assert.equal(r.filter(x => x.ok).length, 1, `exactly one call: ${JSON.stringify(r)}`);
  assert.match(r.find(x => !x.ok).err, /BUSY/);
  assert.equal(root(`select count(*) from calls where consultation_id = '${K(700)}'`), '1');
  invariants();
});

// ---------------------------------------------------------------- E1c-8 ------------------------------------
test('E1c-8: group_call_start twice for the same session: one live call, both get its id', async () => {
  const { S } = groupSession(800, ['c5'], { start: false });
  const r = await race({ key: 1010, lock: lockRow('group_sessions', S) }, [
    { app: 'e1c_8_a', who: 's1', sql: `select group_call_start('${S}')` },
    { app: 'e1c_8_b', who: 's1', sql: `select group_call_start('${S}')` },
  ]);
  assert.ok(r.every(x => x.ok), `both returned: ${JSON.stringify(r)}`);
  assert.equal(r[0].out, r[1].out, 'the same call id');
  assert.equal(root(`select count(*) from calls where group_session_id = '${S}'`), '1');
  invariants();
});

// ---------------------------------------------------------------- E1c-9 ------------------------------------
test('E1c-9: call_answer vs ring timeout (housekeeping) on the same participant: missed, never mixed', async () => {
  const c = oneToOne(900, 'c6', 's1', { answer: false });
  root(`update calls set created_at = now() - interval '10 minutes' where id = '${c}'`);
  const r = await race({ key: 1011, lock: lockRow('call_participants', pid(c, 's1')) }, [
    { app: 'e1c_9_answer', who: 's1', sql: `select call_answer('${c}', true)` },
    { app: 'e1c_9_hk', sql: `select public.call_housekeeping()` },
  ]);
  assert.ok(r.every(x => x.ok), `both finished: ${JSON.stringify(r)}`);
  assert.equal(r[0].out, 'gone', 'the answer came after the timeout');
  assert.equal(pstatus(c, 's1'), 'missed');
  assert.equal(root(`select status from calls where id = '${c}'`), 'missed');
  assert.equal(missedNotifs('s1'), 1);
  invariants();
});

// ---------------------------------------------------------------- E1c-10 -----------------------------------
// Probe of the deadlock risk recorded in CALLING_PLAN 11.4. Reading the code more closely, a cycle seems to need a
// session window that ends exactly between two statements of call_join - that point cannot be forced here. This
// probe covers the forceable part: a member's call_join and another session's housekeeping both wait on the same
// timed-out participant row, then run.
test('E1c-10: deadlock probe (forceable part): call_join and housekeeping on the same timed-out participant', async () => {
  const { GC } = groupSession(1000, ['c8']);                         // c8 ringing
  root(`update calls set created_at = now() - interval '10 minutes' where id = '${GC}'`);
  const r = await race({ key: 1012, lock: lockRow('call_participants', pid(GC, 'c8')) }, [
    { app: 'e1c_10_join', who: 'c8', sql: `select call_join('${GC}')` },
    { app: 'e1c_10_hk', sql: `select public.call_housekeeping()` },
  ]);
  for (const x of r) assert.ok(x.ok || !/deadlock/i.test(x.err), `no deadlock: ${JSON.stringify(x)}`);
  assert.ok(r[1].ok, `housekeeping finished: ${JSON.stringify(r[1])}`);
  assert.ok(r[0].ok, `the accepted member may rejoin after the ring timeout: ${JSON.stringify(r[0])}`);
  invariants();
});

// ---------------------------------------------------------------- E1c-11 -----------------------------------
test('E1c-11: a member accepts while group_call_start waits on the session lock: included in the call', async () => {
  const S = as('s1', `select group_session_create('E1c 1100', now(), 60, 5)`);
  book(1100, 'c1', 's1', { start: '-2 days', status: 'completed' });
  assert.equal(as('s1', `select group_session_invite('${S}', '${K(1100)}')`), 'invited');
  const r = await race({ key: 1013, lock: lockRow('group_sessions', S), blockedApps: ['e1c_11_start'],
    extraWait: [[`exists (select 1 from group_session_members where session_id = '${S}' and user_id = '${U.c1}' and status = 'accepted')`, 'acceptance not committed']] }, [
    { app: 'e1c_11_start', who: 's1', sql: `select group_call_start('${S}')` },
    { app: 'e1c_11_accept', who: 'c1', sql: `select group_session_respond('${S}', true)`, waitCond: blocked('e1c_11_start') },
  ]);
  assert.ok(r.every(x => x.ok), `both finished: ${JSON.stringify(r)}`);
  assert.equal(r[1].out, 'accepted');
  assert.equal(pstatus(r[0].out, 'c1'), 'ringing', 'the member is part of the new call');
  assert.equal(JSON.parse(as('c1', `select call_join('${r[0].out}')`)).group, true);
  invariants();
});

// ---------------------------------------------------------------- E1c-12 -----------------------------------
test('E1c-12: call_room_status sees only committed changes (needs migration 012)',
  { todo: has('public.call_room_status(text[])') ? false : 'migration 012 not present' },
  async () => {
    const c = oneToOne(1200, 'c7', 's1', { price: 5000 });
    const room = root(`select room_name from calls where id = '${c}'`);
    const p = pid(c, 'c7');
    const status = () => root(`select row_to_json(x)::text from public.call_room_status(array['${room}']) x`);
    assert.ok(status().includes(p), 'participant allowed before the refund');
    const [r] = await race({ key: 1014, lock: lockRow('calls', c), blockedApps: ['e1c_12_read'],
      change: `update payments set status = 'refunded', refunded_paise = amount_paise where ref_id = '${K(1200)}';` }, [
      { app: 'e1c_12_read', who: 'c7', sql: `select call_join('${c}')` },
    ]);
    assert.ok(!r.ok && /CALL_NOT_ALLOWED/.test(r.err));
    assert.ok(!status().includes(p), 'participant no longer allowed after the committed refund');
    invariants();
  });

// ---------------------------------------------------------------- E1c-13 / E1c-14 (migration 013) ----------
// a member who accepted AFTER the call started (no participant row yet) - the late-join path of call_join
function lateAcceptor(n0) {
  const S = as('s1', `select group_session_create('E1c ${n0}', now(), 60, 5)`);
  book(n0, 'c8', 's1', { start: '-2 days', status: 'completed' });
  assert.equal(as('s1', `select group_session_invite('${S}', '${K(n0)}')`), 'invited');
  const GC = as('s1', `select group_call_start('${S}')`);
  assert.equal(as('c8', `select group_session_respond('${S}', true)`), 'accepted');
  assert.equal(root(`select count(*) from call_participants where call_id = '${GC}' and user_id = '${U.c8}'`), '0');
  return { S, GC };
}

test('E1c-13: the same late acceptor calls call_join twice at once (two tabs): one participant row, both succeed', async () => {
  const { GC } = lateAcceptor(1300);
  const r = await race({ key: 1015, lock: lockRow('calls', GC) }, [
    { app: 'e1c_13_a', who: 'c8', sql: `select call_join('${GC}')` },
    { app: 'e1c_13_b', who: 'c8', sql: `select call_join('${GC}')` },
  ]);
  assert.ok(r.every(x => x.ok), `both succeed: ${JSON.stringify(r)}`);
  assert.equal(JSON.parse(r[0].out).participant, JSON.parse(r[1].out).participant, 'the same participant');
  assert.equal(root(`select count(*) from call_participants where call_id = '${GC}' and user_id = '${U.c8}'`), '1');
  assert.equal(pstatus(GC, 'c8'), 'joined');
  invariants();
});

test('E1c-14: the host ends the call for everyone while a late acceptor\'s call_join waits: refused, no row left', async () => {
  const { GC } = lateAcceptor(1400);
  const [r] = await race({ key: 1016, lock: lockAs('s1', `select call_end_all('${GC}')`) }, [
    { app: 'e1c_14_join', who: 'c8', sql: `select call_join('${GC}')` },
  ]);
  assert.ok(!r.ok && /CALL_NOT_ALLOWED/.test(r.err), `refused: ${JSON.stringify(r)}`);
  assert.equal(root(`select count(*) from call_participants where call_id = '${GC}' and user_id = '${U.c8}'`), '0');
  assert.equal(root(`select status from calls where id = '${GC}'`), 'ended');
  invariants();
});
