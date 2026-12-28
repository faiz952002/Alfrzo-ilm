// Real-PostgreSQL tests for supabase/migrations/029_call_now_busy.sql: a scholar is "in another consultation" only while
// that is really so. (Before 029 a "call now" of one minute blocked the scholar for the whole 60 minutes of the service.)
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { sqlSync } from './lib/db.mjs';

const U = { s1: '29e00000-0000-4000-8000-0000000000a1', u1: '29e00000-0000-4000-8000-000000000001', u2: '29e00000-0000-4000-8000-000000000002' };
const run = script => sqlSync(script, { sep: '|' }), root = q => run(q + ';');
const as = (who, q) => run(`begin;\nset local role authenticated; select set_config('request.jwt.claims', '${JSON.stringify({ sub: U[who], role: 'authenticated' })}', true) \\gset\n${q};\ncommit;`);
const fails = (fn, re) => assert.throws(fn, e => re.test(e.message) || (console.error('unexpected:', e.message), false));
const ask = (who, kind = 'video') => as(who, `select call_request_create('${U.s1}', '${kind}', '')`);
const accept = id => JSON.parse(as('s1', `select call_request_respond('${id}', true)`)).consultation_id;
const start = (who, k) => as(who, `select call_start('${k}', true)`), answer = c => as('s1', `select call_answer('${c}', true)`), hangup = (who, c) => as(who, `select call_hangup('${c}')`);
const reset = () => root('delete from call_requests; delete from calls; delete from consultations; delete from notifications');
const back = (min, call = null) => root(`update consultations set starts_at = starts_at - interval '${min} minutes', created_at = created_at - interval '${min} minutes'; update call_requests set responded_at = responded_at - interval '${min} minutes', created_at = created_at - interval '${min} minutes'`
  + (call ? `; update calls set created_at = created_at - interval '${min} minutes', started_at = started_at - interval '${min} minutes'; update call_participants set invited_at = invited_at - interval '${min} minutes', joined_at = joined_at - interval '${min} minutes', seen_at = seen_at - interval '${min} minutes'` : ''));

before(() => {
  assert.equal(root(`select exists (select 1 from pg_attribute where attrelid='public.call_participants'::regclass and attname='seen_at')`), 't', 'migration 029 is applied');
  root('truncate auth.users cascade');
  for (const [k, id] of Object.entries(U)) root(`insert into auth.users(id,email,raw_user_meta_data) values('${id}','${k}@example.test','{"display_name":"${k}"}')`);
  root(`update profiles set role='scholar' where id='${U.s1}'; insert into scholars(id,verified,verified_at) values ('${U.s1}',true,now()); insert into scholar_services(scholar_id,kind,price_paise,duration_min,active) values ('${U.s1}','video',0,60,true), ('${U.s1}','audio',0,30,true)`);
  as('s1', `update scholars set available_now = true where id = '${U.s1}'`);
});

test('CB1: the call is over -> the scholar can be asked again at once, by the same person and by others', () => {
  reset();
  const c = start('u1', accept(ask('u1'))); answer(c);
  fails(() => ask('u2'), /BUSY/); fails(() => ask('u1'), /BUSY/, 'while they talk');
  hangup('u1', c);
  const id = ask('u2'); assert.match(id, /^[0-9a-f-]{36}$/);
  const c2 = start('u2', accept(id)); answer(c2); fails(() => ask('u1'), /BUSY/, 'now with somebody else'); fails(() => start('u1', root(`select consultation_id from call_requests where user_id='${U.u1}'`)), /BUSY/);
  hangup('s1', c2); assert.match(ask('u1'), /^[0-9a-f-]{36}$/);
});

test('CB2: accepted, but no call came (declined, missed or never started): free again after the call, or after 2 minutes', () => {
  reset(); accept(ask('u1')); fails(() => ask('u2'), /BUSY/, 'the call is about to start');
  back(1); fails(() => ask('u2'), /BUSY/); back(2); assert.match(ask('u2'), /^[0-9a-f-]{36}$/);
  reset(); const c = start('u1', accept(ask('u1'))); fails(() => ask('u2'), /BUSY/, 'it rings');
  as('s1', `select call_answer('${c}', false)`); assert.match(ask('u2'), /^[0-9a-f-]{36}$/, 'declined');
  reset(); start('u1', accept(ask('u1'))); back(1, true); assert.match(ask('u2'), /^[0-9a-f-]{36}$/, 'nobody picked up for a minute');
});

test('CB3: booked times and paid consultations still count for their whole length; an unpaid one for 15 minutes', () => {
  const book = (price, status, more = '') => root(`insert into consultations(user_id,scholar_id,kind,price_paise,duration_min,starts_at,status) values ('${U.u2}','${U.s1}','video',${price},60,now()-interval '20 minutes','${status}') returning id${more}`);
  reset(); book(0, 'confirmed'); fails(() => ask('u1'), /BUSY/, 'a booked time');
  reset(); const k = book(50000, 'confirmed'); root(`insert into call_requests(user_id,scholar_id,kind,status,consultation_id,responded_at) values ('${U.u2}','${U.s1}','video','accepted','${k}',now()-interval '20 minutes')`); fails(() => ask('u1'), /BUSY/, 'a paid "call now"');
  reset(); book(50000, 'pending_payment'); fails(() => ask('u1'), /BUSY/, 'being paid'); root(`update consultations set created_at = now() - interval '16 minutes'`); assert.match(ask('u1'), /^[0-9a-f-]{36}$/, 'never paid');
  reset(); root(`insert into consultations(user_id,scholar_id,kind,price_paise,duration_min,starts_at,status) values ('${U.u2}','${U.s1}','video',0,30,now()+interval '20 minutes','confirmed')`); fails(() => ask('u1'), /BUSY/, 'the next booking begins before a new hour would end');
  assert.equal(root(`select count(*) from consultations`), '1', 'nothing was changed');
});

test('CB4: a call whose apps are gone ends after 3 minutes; one that is still open does not', () => {
  reset(); const c = start('u1', accept(ask('u1'))); answer(c);
  as('u1', `select call_state('${c}')`); assert.equal(root(`select count(*) from call_participants where seen_at is not null`), '1');
  const t = root(`select seen_at from call_participants where seen_at is not null`); as('u1', `select call_state('${c}')`); assert.equal(root(`select seen_at from call_participants where seen_at is not null`), t, 'written at most every 20 seconds');
  back(10, true); as('s1', `select call_state('${c}')`); root('select call_housekeeping()'); assert.equal(root(`select status from calls where id='${c}'`), 'active', 'the scholar is still there'); fails(() => ask('u2'), /BUSY/);
  back(4, true); assert.match(ask('u2'), /^[0-9a-f-]{36}$/, 'nobody was seen for 4 minutes');
  root('select call_housekeeping()'); assert.equal(root(`select status from calls where id='${c}'`), 'ended'); assert.equal(root(`select count(*) from call_participants where status='left'`), '2');
  const k = root(`select consultation_id from calls where id='${c}'`); assert.match(start('u1', k), /^[0-9a-f-]{36}$/, 'and both can call each other again in the same consultation');
  // a stranger is not told anything and leaves no trace
  assert.equal(as('u2', `select call_state('${c}')`), '');
});

test('CB5: the helpers stay closed for everybody; call_state for signed-in people only', () => {
  for (const f of ['call_request_busy(uuid,int)', 'call_housekeeping()']) for (const r of ['anon', 'authenticated']) assert.equal(root(`select has_function_privilege('${r}', 'public.${f}', 'execute')`), 'f', f + r);
  assert.equal(root(`select has_function_privilege('authenticated', 'public.call_state(uuid)', 'execute')`), 't'); assert.equal(root(`select has_function_privilege('anon', 'public.call_state(uuid)', 'execute')`), 'f');
});
