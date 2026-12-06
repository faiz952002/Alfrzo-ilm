// Real-PostgreSQL tests for supabase/migrations/019_call_requests.sql: "call now" requests to an available scholar,
// the consultation made when the scholar accepts, expiry, limits, and the missed-call notification.
// Disposable test database only - every query goes through the guard (tests/lib/db-guard.sh) via tests/lib/db.mjs.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { sqlSync } from './lib/db.mjs';

const U = { admin: '19e00000-0000-4000-8000-0000000000ad', s1: '19e00000-0000-4000-8000-0000000000a1', s2: '19e00000-0000-4000-8000-0000000000a2',
  u1: '19e00000-0000-4000-8000-000000000001', u2: '19e00000-0000-4000-8000-000000000002', u3: '19e00000-0000-4000-8000-000000000003' };
const run = script => sqlSync(script, { sep: '|' });
const root = q => run(q + ';');
const pre = who => who === 'anon' ? 'set local role anon;'
  : `set local role authenticated; select set_config('request.jwt.claims', '${JSON.stringify({ sub: U[who], role: 'authenticated' })}', true) \\gset`;
const as = (who, q) => run(`begin;\n${pre(who)}\n${q};\ncommit;`);
const fails = (fn, re) => assert.throws(fn, e => re.test(e.message) || (console.error('unexpected:', e.message), false));
const ask = (who, s = 's1', kind = 'video', topic = '') => as(who, `select call_request_create('${U[s]}', '${kind}', '${topic}')`);
const respond = (s, id, yes) => as(s, `select call_request_respond('${id}', ${yes})`);
const notes = (who, msg) => root(`select count(*) from notifications where user_id='${U[who]}' and type='call' and data->>'msg'='${msg}'`);
const reset = () => root(`delete from call_requests; delete from calls; delete from consultations; delete from notifications; delete from audit_logs where action like 'call_request%'`);

before(() => {
  assert.equal(root(`select to_regclass('public.call_requests') is not null`), 't', 'migration 019 is applied');
  root(`truncate auth.users cascade; truncate audit_logs restart identity cascade`);
  for (const [k, id] of Object.entries(U)) root(`insert into auth.users(id,email,raw_user_meta_data) values('${id}','${k}@example.test','{"display_name":"${k.toUpperCase()}"}')`);
  root(`update profiles set role='admin' where id='${U.admin}'`);
  root(`update profiles set default_anonymous = false where id in ('${U.u1}','${U.u2}')`);   // shown by name (the default is anonymous)
  root(`update profiles set role='scholar' where id in ('${U.s1}','${U.s2}'); insert into scholars(id,verified,verified_at) values ('${U.s1}',true,now()), ('${U.s2}',true,now())`);
  root(`insert into scholar_services(scholar_id,kind,price_paise,duration_min,active) values ('${U.s1}','video',0,15,true), ('${U.s1}','audio',0,15,true), ('${U.s2}','video',50000,30,true)`);
  as('s1', `update scholars set available_now = true where id = '${U.s1}'`);
  as('s2', `update scholars set available_now = true where id = '${U.s2}'`);
});

test('M019-1: who may ask: signed in, not yourself, only an available scholar with that service, no contact info', () => {
  reset();
  fails(() => ask('anon'), /permission denied/);
  fails(() => ask('s1'), /CANNOT_BOOK_SELF/);
  fails(() => ask('u1', 's1', 'chat'), /BAD_KIND/);
  fails(() => ask('u1', 's2', 'audio'), /SERVICE_UNAVAILABLE/);
  fails(() => ask('u1', 's1', 'video', 'call me 98765 43210'), /CONTACT_INFO/);
  as('s1', `update scholars set available_now = false where id = '${U.s1}'`);
  fails(() => ask('u1'), /SCHOLAR_UNAVAILABLE/);
  as('s1', `update scholars set available_now = true where id = '${U.s1}'`);
  root(`update scholars set available_since = now() - interval '13 hours' where id = '${U.s1}'`);
  fails(() => ask('u1'), /SCHOLAR_UNAVAILABLE/, 'switched on more than 12 hours ago');
  as('s1', `update scholars set available_now = false where id = '${U.s1}'; update scholars set available_now = true where id = '${U.s1}'`);
  root(`update profiles set suspended = true where id='${U.u3}'`);
  fails(() => ask('u3'), /SUSPENDED/);
  root(`update profiles set suspended = false where id='${U.u3}'`);
  const id = ask('u1', 's1', 'video', 'Question about zakat');
  assert.match(id, /^[0-9a-f-]{36}$/);
  fails(() => ask('u1', 's2'), /ALREADY_WAITING/);
  // nobody writes the table directly; each side reads only their own
  fails(() => as('u1', `insert into call_requests(user_id,scholar_id,kind) values ('${U.u1}','${U.s1}','video')`), /permission denied/);
  fails(() => as('u1', `update call_requests set status='accepted' where id='${id}'`), /permission denied/);
  fails(() => as('anon', `select * from call_requests`), /permission denied/);
  assert.equal(as('u1', `select count(*) from call_requests`), '1');
  assert.equal(as('s1', `select count(*) from call_requests`), '1');
  assert.equal(as('u2', `select count(*) from call_requests`), '0');
  assert.equal(as('s2', `select count(*) from call_requests`), '0');
  // the scholar's list: the asker by the chat name rule, the topic, price and length of the service
  assert.equal(as('s1', `select caller_name||'|'||kind||'|'||topic||'|'||price_paise||'|'||duration_min from call_requests_incoming()`), 'U1|video|Question about zakat|0|15');
  assert.equal(as('s2', `select count(*) from call_requests_incoming()`), '0');
  root(`update profiles set default_anonymous = true where id='${U.u1}'`);
  assert.equal(as('s1', `select coalesce(caller_name, '(anonymous)') from call_requests_incoming()`), '(anonymous)');
  root(`update profiles set default_anonymous = false where id='${U.u1}'`);
});

test('M019-2: free service: accept makes a confirmed consultation for now; the call can start; others cannot answer', () => {
  reset();
  const id = ask('u1', 's1', 'video');
  assert.equal(as('s2', `select call_request_respond('${id}', true)->>'status'`), 'gone', 'another scholar cannot answer it');
  assert.equal(as('u1', `select call_request_respond('${id}', true)->>'status'`), 'gone', 'the asker cannot answer it');
  const r = JSON.parse(respond('s1', id, true));
  assert.equal(r.status, 'accepted'); assert.equal(r.price_paise, 0);
  assert.equal(root(`select status||'|'||kind||'|'||price_paise||'|'||duration_min||'|'||(slot_id is null)||'|'||(abs(extract(epoch from starts_at - now())) < 60)||'|'||(meeting_room is not null)
                     from consultations where id='${r.consultation_id}'`), 'confirmed|video|0|15|true|true|true');
  assert.equal(root(`select count(*) from conversations where consultation_id='${r.consultation_id}'`), '1', 'the chat is opened as for any booking');
  assert.equal(as('u1', `select call_request_state('${id}')->>'status' || '|' || (call_request_state('${id}')->>'consultation_status')`), 'accepted|confirmed');
  assert.equal(as('u2', `select call_request_state('${id}') is null`), 't', 'nobody else reads the state');
  assert.equal(notes('u1', 'request_accepted'), '1');
  assert.equal(root(`select count(*) from audit_logs where action='call_request_accepted' and target='${id}'`), '1');
  assert.equal(respond('s1', id, true), '{"status": "gone"}', 'answered once only');
  // the call itself: the existing rules of 009 (window, kind) allow it right away
  const call = as('u1', `select call_start('${r.consultation_id}', true)`);
  assert.match(call, /^[0-9a-f-]{36}$/);
  assert.equal(as('s1', `select count(*) from call_incoming()`), '1');
});

test('M019-3: paid service: accept makes a booking that waits for the existing payment; no call before payment', () => {
  reset();
  const id = ask('u2', 's2', 'video');
  const r = JSON.parse(respond('s2', id, true));
  assert.equal(r.price_paise, 50000);
  assert.equal(root(`select status||'|'||price_paise||'|'||duration_min from consultations where id='${r.consultation_id}'`), 'pending_payment|50000|30');
  fails(() => as('u2', `select call_start('${r.consultation_id}', true)`), /CALL_NOT_ALLOWED/);
  assert.equal(root(`select data->>'paid' from notifications where user_id='${U.u2}' and data->>'msg'='request_accepted'`), 'true');
  assert.equal(as('u2', `select call_request_state('${id}')->>'consultation_status'`), 'pending_payment');
  // the server-only payment step (unchanged) is what confirms it
  assert.equal(root(`select has_function_privilege('authenticated', 'public.record_consultation_order(uuid,uuid,text,int,text,text)', 'execute')`), 'f');
});

test('M019-4: decline, cancel and expiry: the right people are told; nothing is left waiting', () => {
  reset();
  let id = ask('u1');
  assert.equal(respond('s1', id, false), '{"status": "declined"}');
  assert.equal(notes('u1', 'request_declined'), '1');
  id = ask('u1');
  assert.equal(as('u2', `select call_request_cancel('${id}')`), 'gone', 'only the asker cancels');
  assert.equal(as('u1', `select call_request_cancel('${id}')`), 'cancelled');
  assert.equal(as('s1', `select count(*) from call_requests_incoming()`), '0');
  id = ask('u1');
  root(`update call_requests set expires_at = now() - interval '1 second' where id='${id}'`);
  assert.equal(as('s1', `select count(*) from call_requests_incoming()`), '0', 'an old request is not shown');
  assert.equal(root(`select status from call_requests where id='${id}'`), 'expired');
  assert.equal(notes('s1', 'request_missed'), '1', 'the scholar sees a missed request');
  assert.equal(notes('u1', 'request_expired'), '1');
  assert.equal(respond('s1', id, true), '{"status": "gone"}');
  assert.equal(root(`select count(*) from consultations`), '0', 'no booking from expired / declined / cancelled requests');
});

test('M019-5: busy scholar, 6 requests an hour, suspended asker at answer time', () => {
  reset();
  root(`insert into consultations(user_id,scholar_id,kind,price_paise,duration_min,starts_at,status) values ('${U.u3}','${U.s1}','video',0,30,now()-interval '5 minutes','confirmed')`);
  fails(() => ask('u1'), /BUSY/);
  reset();
  const id0 = ask('u1');
  // between ask and answer the scholar gets another booking for now -> BUSY on accept, nothing made
  root(`insert into consultations(user_id,scholar_id,kind,price_paise,duration_min,starts_at,status) values ('${U.u3}','${U.s1}','video',0,30,now(),'pending_payment')`);
  fails(() => respond('s1', id0, true), /BUSY/);
  reset();
  for (let i = 0; i < 6; i++) { const id = ask('u2'); as('u2', `select call_request_cancel('${id}')`); }
  fails(() => ask('u2'), /RATE_LIMIT/);
  reset();
  const id = ask('u3');
  root(`update profiles set suspended = true where id='${U.u3}'`);
  assert.equal(respond('s1', id, true), '{"status": "gone"}');
  assert.equal(root(`select count(*) from consultations`), '0');
  root(`update profiles set suspended = false where id='${U.u3}'`);
  // a scholar who lost verification cannot accept
  const id2 = ask('u1');
  root(`update scholars set verified = false where id='${U.s1}'`);
  fails(() => respond('s1', id2, true), /NOT_ALLOWED/);
  root(`update scholars set verified = true where id='${U.s1}'`);
});

test('M019-6: missed-call notification: caller cancels while ringing -> one notice; a ring that times out -> still one notice', () => {
  reset();
  const k = root(`insert into consultations(user_id,scholar_id,kind,price_paise,duration_min,starts_at,status) values ('${U.u1}','${U.s1}','video',0,30,now(),'confirmed') returning id`);
  let call = as('u1', `select call_start('${k}', true)`);
  as('u1', `select call_hangup('${call}')`);
  assert.equal(notes('s1', 'missed'), '1');
  assert.equal(root(`select data->>'name' from notifications where user_id='${U.s1}' and data->>'msg'='missed'`), 'U1');
  assert.equal(notes('u1', 'missed'), '0', 'the caller is not told');
  // timed-out ring: 009's housekeeping tells once, the new trigger does not add a second notice
  call = as('u1', `select call_start('${k}', false)`);
  root(`update calls set created_at = now() - interval '10 minutes' where id='${call}'`);
  as('s1', `select count(*) from call_incoming()`);
  assert.equal(notes('s1', 'missed'), '2');
  // an answered call that ends normally: no missed notice
  call = as('u1', `select call_start('${k}', true)`);
  as('s1', `select call_answer('${call}', true)`); as('s1', `select call_hangup('${call}')`);
  assert.equal(notes('s1', 'missed'), '2'); assert.equal(notes('u1', 'missed'), '0');
});

test('M019-7: functions: 5 app actions for signed-in users only; helpers not callable', () => {
  for (const f of ['call_request_create(uuid,text,text)', 'call_request_cancel(uuid)', 'call_request_state(uuid)', 'call_requests_incoming()', 'call_request_respond(uuid,boolean)']) {
    assert.equal(root(`select has_function_privilege('authenticated', 'public.${f}', 'execute')`), 't', f);
    assert.equal(root(`select has_function_privilege('anon', 'public.${f}', 'execute')`), 'f', f);
  }
  for (const f of ['call_request_housekeeping()', 'call_request_busy(uuid,int)', 'call_participant_missed_notify()'])
    assert.equal(root(`select has_function_privilege('authenticated', 'public.${f}', 'execute') or has_function_privilege('anon', 'public.${f}', 'execute')`), 'f', f);
});
