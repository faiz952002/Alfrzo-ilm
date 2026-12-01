// Real-PostgreSQL tests for supabase/migrations/013_group_live_call.sql (late acceptance of a group session).
// Disposable test database only - every query goes through the guard (tests/lib/db-guard.sh) via tests/lib/db.mjs.
// Every call function and view is used as the person would use it (role authenticated + their JWT claims).
import { test, before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { sqlSync } from './lib/db.mjs';

const U = Object.fromEntries([
  ...['c1', 'c2', 'c3', 'c4', 'c5', 'x1'].map((k, i) => [k, `11e00000-0000-4000-8000-0000000000${String(i + 1).padStart(2, '0')}`]),
  ['s1', '11e00000-0000-4000-8000-0000000000a1'],
]);
const K = n => `21e00000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const run = script => sqlSync(script, { sep: '|' });
const root = q => run(q + ';');
const pre = who => `set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${U[who]}","role":"authenticated"}', true) \\gset\n`;
const as = (who, q) => run(`begin;\n${pre(who)}\n${q};\ncommit;`);
const fails = (fn, re, msg) => assert.throws(fn, e => re.test(e.message) || (console.error('unexpected:', e.message), false), msg);
const book = (n, cli) =>
  root(`insert into consultations(id,user_id,scholar_id,kind,price_paise,duration_min,starts_at,status) values ('${K(n)}','${U[cli]}','${U.s1}','audio',0,30,now()-interval '2 days','completed')`);
const live = (who, S) => as(who, `select coalesce((select live_call_id::text from group_session_list where id = '${S}'), 'none')`);
const rows = (who, S) => as(who, `select count(*) from group_session_list where id = '${S}'`);
const parts = (call, who) => root(`select count(*) from call_participants where call_id='${call}' and user_id='${U[who]}'`);
const suspend = (who, v = true) => root(`update profiles set suspended = ${v} where id = '${U[who]}'`);

// host s1 creates a session for `capacity` people and invites every member through a past booking; `accept` lists
// the members who accept BEFORE the call starts. Returns the session id.
function session(n0, members, { accept = members, capacity = 10 } = {}) {
  const S = as('s1', `select group_session_create('M013 ${n0}', now(), 60, ${capacity})`);
  members.forEach((m, i) => {
    book(n0 + i, m);
    assert.equal(as('s1', `select group_session_invite('${S}', '${K(n0 + i)}')`), 'invited');
    if (accept.includes(m)) assert.equal(as(m, `select group_session_respond('${S}', true)`), 'accepted');
  });
  return S;
}
const start = S => as('s1', `select group_call_start('${S}')`);

before(() => {
  assert.equal(root(`select count(*) from pg_attribute where attrelid = 'public.group_session_list'::regclass and attname = 'live_call_id'`), '1', 'migration 013 is applied');
  root(`truncate auth.users cascade; truncate payments restart identity cascade`);
  for (const [k, id] of Object.entries(U)) root(`insert into auth.users(id,email,raw_user_meta_data) values('${id}','${k}@example.test','{"display_name":"${k.toUpperCase()}"}')`);
  root(`update profiles set role='scholar' where id='${U.s1}'; insert into scholars(id,verified,verified_at) values ('${U.s1}',true,now())`);
});
afterEach(() => root(`delete from calls; delete from group_session_members; delete from group_sessions; update profiles set suspended = false`));

test('M013-1: late acceptance - the member finds the running call, joins once; a second join creates no duplicate', () => {
  const S = session(100, ['c1', 'c2'], { accept: ['c1'] });
  const GC = start(S);
  assert.equal(live('c2', S), 'none', 'still only invited: no call id');
  assert.equal(as('c2', `select group_session_respond('${S}', true)`), 'accepted');
  // the cause of the gap: the late acceptor has no participant row, so call_history does not list the call
  assert.equal(as('c2', `select count(*) from call_history where id = '${GC}'`), '0');
  assert.equal(live('c2', S), GC, 'the view shows the running call (013)');
  const j = JSON.parse(as('c2', `select call_join('${GC}')`));
  assert.equal(j.group, true); assert.equal(j.camera_allowed, false, 'group: never a camera');
  assert.equal(parts(GC, 'c2'), '1');
  assert.equal(root(`select status from call_participants where call_id='${GC}' and user_id='${U.c2}'`), 'joined');
  const j2 = JSON.parse(as('c2', `select call_join('${GC}')`));
  assert.equal(j2.participant, j.participant, 'token renewal: same participant');
  assert.equal(parts(GC, 'c2'), '1', 'no duplicate participant row');
});

test('M013-2: early acceptance - the same call id, for the host and an accepted member', () => {
  const S = session(200, ['c1']);
  assert.equal(live('c1', S), 'none', 'no call before the host starts');
  assert.equal(live('s1', S), 'none');
  const GC = start(S);
  assert.equal(live('c1', S), GC); assert.equal(live('s1', S), GC);
  assert.equal(as('c1', `select count(*) from call_history where id = '${GC}'`), '1', 'call_history agrees');
  assert.equal(JSON.parse(as('c1', `select call_join('${GC}')`)).group, true);
});

test('M013-3: invited, declined and removed members see no call id and cannot join', () => {
  const S = session(300, ['c1', 'c2', 'c3', 'c4'], { accept: ['c1', 'c3', 'c4'] });
  assert.equal(as('c3', `select group_session_respond('${S}', false)`), 'declined');
  assert.equal(as('s1', `select group_session_remove('${S}', '${K(303)}')`), 'removed');
  const GC = start(S);
  for (const m of ['c2', 'c3', 'c4']) {
    assert.equal(live(m, S), 'none', m + ': no call id');
    fails(() => as(m, `select call_join('${GC}')`), /CALL_NOT_ALLOWED/, m + ': join refused');
    assert.equal(parts(GC, m), '0', m + ': no participant row');
  }
  assert.equal(live('c1', S), GC, 'the accepted member still sees it');
});

test('M013-4: a stranger sees no session row at all and cannot join with a guessed call id', () => {
  const S = session(400, ['c1']);
  const GC = start(S);
  assert.equal(rows('x1', S), '0');
  assert.equal(as('x1', `select count(*) from group_session_list where live_call_id is not null`), '0');
  fails(() => as('x1', `select call_join('${GC}')`), /CALL_NOT_ALLOWED/);
  assert.equal(parts(GC, 'x1'), '0');
});

test('M013-5: suspended member or suspended host - no call id, join refused', () => {
  const S = session(500, ['c1', 'c2'], { accept: ['c1'] });
  const GC = start(S);
  assert.equal(as('c2', `select group_session_respond('${S}', true)`), 'accepted');
  suspend('c2');
  assert.equal(live('c2', S), 'none', 'suspended late acceptor');
  fails(() => as('c2', `select call_join('${GC}')`), /CALL_NOT_ALLOWED/);
  assert.equal(parts(GC, 'c2'), '0', 'the late-join insert was rolled back');
  suspend('c2', false); suspend('s1');
  assert.equal(live('c1', S), 'none', 'suspended host: members see no call id');
  fails(() => as('c1', `select call_join('${GC}')`), /CALL_NOT_ALLOWED/);
});

test('M013-6: no call id once the call ended, and none for a cancelled session', () => {
  const S = session(600, ['c1', 'c2'], { accept: ['c1'] });
  const GC = start(S);
  assert.match(as('s1', `select call_end_all('${GC}')`), /^c_[0-9a-f]{32}$/, 'ended (returns the room name to the server)');
  assert.equal(as('c2', `select group_session_respond('${S}', true)`), 'accepted');
  assert.equal(live('c2', S), 'none'); assert.equal(live('c1', S), 'none'); assert.equal(live('s1', S), 'none');
  fails(() => as('c2', `select call_join('${GC}')`), /CALL_NOT_ALLOWED/);
  // a new call after the end is a new id (one live call per session)
  const GC2 = start(S);
  assert.notEqual(GC2, GC); assert.equal(live('c2', S), GC2);
  root(`update group_sessions set status = 'cancelled' where id = '${S}'`);
  assert.equal(live('c2', S), 'none', 'cancelled session');
});

test('M013-7: capacity - a late acceptor of a full call gets SESSION_FULL and is not joined', () => {
  const S = session(700, ['c1', 'c2'], { accept: ['c1'], capacity: 3 });
  root(`update group_sessions set capacity = 2 where id = '${S}'`);   // test set-up: invitations count against the same limit
  const GC = start(S);
  assert.equal(JSON.parse(as('c1', `select call_join('${GC}')`)).group, true);   // host + c1 = 2 = capacity
  assert.equal(as('c2', `select group_session_respond('${S}', true)`), 'accepted');
  assert.equal(live('c2', S), GC, 'the call id is shown (discovery is not admission)');
  fails(() => as('c2', `select call_join('${GC}')`), /SESSION_FULL/);
  assert.equal(root(`select count(*) from call_participants where call_id='${GC}' and status='joined'`), '2');
  assert.equal(parts(GC, 'c2'), '0', 'the late-join insert was rolled back');
});

test('M013-8: the view shows the call id only - no room name, no other person\'s data - and anon cannot read it', () => {
  const cols = root(`select string_agg(attname::text, ',' order by attnum) from pg_attribute where attrelid = 'public.group_session_list'::regclass and attnum > 0 and not attisdropped`);
  assert.equal(cols, 'id,title,starts_at,duration_min,capacity,status,i_am_host,host_name,my_status,accepted_count,live_call_id');
  assert.equal(root(`select has_table_privilege('anon', 'public.group_session_list', 'select')`), 'f');
  assert.equal(root(`select has_table_privilege('authenticated', 'public.group_session_list', 'insert') or has_table_privilege('authenticated', 'public.group_session_list', 'update')`), 'f');
  fails(() => run(`begin; set local role anon; select * from group_session_list; commit;`), /permission denied/);
  assert.equal(root(`select count(*) from pg_attribute where attrelid = 'public.group_session_list'::regclass and attname = 'room_name'`), '0');
});
