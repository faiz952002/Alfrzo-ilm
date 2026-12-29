// Real-PostgreSQL tests for supabase/migrations/030_notes_alerts_worship.sql: the scholar's note after a consultation,
// "tell me when the scholar is free", and the member's own record of prayers and fasts.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { sqlSync } from './lib/db.mjs';

const U = { s1: '30e00000-0000-4000-8000-0000000000a1', s2: '30e00000-0000-4000-8000-0000000000a2', u1: '30e00000-0000-4000-8000-000000000001', u2: '30e00000-0000-4000-8000-000000000002' };
const run = script => sqlSync(script, { sep: '|' }), root = q => run(q + ';');
const as = (who, q, role = 'authenticated') => run(`begin;\nset local role ${role}; select set_config('request.jwt.claims', '${JSON.stringify(who ? { sub: U[who], role } : { role })}', true) \\gset\n${q};\ncommit;`);
const fails = (fn, re) => assert.throws(fn, e => re.test(e.message) || (console.error('unexpected:', e.message), false));
const note = (who, k, b) => as(who, `select consultation_note_save('${k}', '${b}')`);
const book = (status, more = '') => root(`insert into consultations(user_id,scholar_id,kind,price_paise,duration_min,starts_at,status) values ('${U.u1}','${U.s1}','audio',0,30,now()${more},'${status}') returning id`);
const reset = () => root('delete from call_requests; delete from calls; delete from consultations; delete from notifications; delete from scholar_free_alerts; delete from worship_days; delete from worship_owed');
const sync = (who, p) => JSON.parse(as(who, `select worship_sync('${JSON.stringify(p)}'::jsonb)`));

before(() => {
  assert.equal(root(`select to_regclass('public.consultation_notes') is not null`), 't', 'migration 030 is applied');
  root('truncate auth.users cascade');
  for (const [k, id] of Object.entries(U)) root(`insert into auth.users(id,email,raw_user_meta_data) values('${id}','${k}@example.test','{"display_name":"${k}"}')`);
  for (const s of ['s1', 's2']) root(`update profiles set role='scholar' where id='${U[s]}'; insert into scholars(id,verified,verified_at) values ('${U[s]}',true,now()); insert into scholar_services(scholar_id,kind,price_paise,duration_min,active) values ('${U[s]}','audio',0,30,true)`);
  as('s1', `update scholars set available_now = true where id = '${U.s1}'`);
});

test('N1: the scholar writes a note; only the two people of the consultation read it; one notification', () => {
  reset(); const k = book('completed', ` - interval '1 hour'`);
  assert.equal(note('s1', k, 'Pray the missed prayer first.'), 'saved'); assert.equal(note('s1', k, 'Pray the missed prayer first, then the present one.'), 'saved');
  for (const w of ['u1', 's1']) assert.equal(as(w, 'select body from consultation_notes'), 'Pray the missed prayer first, then the present one.', w);
  for (const w of ['u2', 's2']) assert.equal(as(w, 'select count(*) from consultation_notes'), '0', w);
  fails(() => as(null, 'select body from consultation_notes', 'anon'), /permission denied/);
  assert.equal(root(`select user_id||'|'||type||'|'||(data->>'msg')||'|'||link from notifications`), `${U.u1}|consult|note|/consultations`);
  assert.equal(note('s1', k, '  '), 'removed'); assert.equal(root('select count(*) from consultation_notes'), '0');
  note('s1', k, 'Again.'); assert.equal(root('select count(*) from notifications'), '1', 'not told twice');
});

test('N2: nobody else writes a note; not before the start, not for a cancelled one, no contact details, no direct writing', () => {
  reset(); const k = book('completed', ` - interval '1 hour'`);
  for (const w of ['u1', 'u2', 's2']) fails(() => note(w, k, 'x'), /NOT_ALLOWED/);
  fails(() => as(null, `select consultation_note_save('${k}', 'x')`, 'anon'), /permission denied/);
  fails(() => note('s1', k, 'call me on 9876543210'), /CONTACT_INFO/); fails(() => note('s1', k, 'x'.repeat(2001)), /TOO_LONG/);
  fails(() => note('s1', book('confirmed', ` + interval '1 hour'`), 'x'), /NOT_STARTED/); fails(() => note('s1', book('cancelled', ` - interval '1 hour'`), 'x'), /NOT_STARTED/);
  fails(() => as('s1', `insert into consultation_notes(consultation_id,scholar_id,user_id,body) values ('${k}','${U.s1}','${U.u1}','x')`), /permission denied/);
  root(`update profiles set suspended = true where id = '${U.s1}'`); fails(() => note('s1', k, 'x'), /NOT_ALLOWED/); root(`update profiles set suspended = false where id = '${U.s1}'`);
});

test('F1: told once when the scholar is free, not while a call runs, and only the one who asked', () => {
  reset(); const k = book('confirmed'), c = as('u1', `select call_start('${k}', false)`); as('s1', `select call_answer('${c}', true)`);
  assert.equal(as('u2', `select free_alert_set('${U.s1}', true)`), 't'); assert.equal(as('u2', 'select scholar_id from scholar_free_alerts'), U.s1); assert.equal(as('u1', 'select count(*) from scholar_free_alerts'), '0', 'nobody sees the wishes of others');
  root('select call_housekeeping()'); assert.equal(root(`select count(*) from notifications where data->>'msg'='scholar_free'`), '0', 'still talking');
  as('u1', `select call_hangup('${c}')`); root(`update consultations set status = 'completed'`); as('s1', 'select count(*) from call_incoming()');   // the scholar's own app asks for calls every few seconds
  assert.equal(root(`select user_id||'|'||type||'|'||(data->>'name')||'|'||link from notifications where data->>'msg'='scholar_free'`), `${U.u2}|call|s1|/scholar/${U.s1}`);
  root('select call_housekeeping()'); assert.equal(root(`select count(*) from notifications where data->>'msg'='scholar_free'`), '1'); assert.equal(root('select count(*) from scholar_free_alerts'), '0');
});

test('F2: waits until the scholar switches "available now" on; can be taken back; old wishes go; limits', () => {
  reset(); as('u2', `select free_alert_set('${U.s2}', true)`); root('select call_housekeeping()'); assert.equal(root('select count(*) from notifications'), '0', 'not available');
  assert.equal(as('u2', `select free_alert_set('${U.s2}', false)`), 'f'); assert.equal(root('select count(*) from scholar_free_alerts'), '0');
  as('u2', `select free_alert_set('${U.s2}', true)`); root(`update scholar_free_alerts set created_at = now() - interval '25 hours'`); as('s2', `update scholars set available_now = true where id = '${U.s2}'`); root('select call_housekeeping()'); assert.equal(root(`select (select count(*) from notifications)||'|'||(select count(*) from scholar_free_alerts)`), '0|0', 'too old');
  as('u2', `select free_alert_set('${U.s2}', true)`); root('select call_housekeeping()'); assert.equal(root('select count(*) from notifications'), '1');
  fails(() => as('s1', `select free_alert_set('${U.s1}', true)`), /CANNOT_BOOK_SELF/); fails(() => as('u1', `select free_alert_set('${U.u2}', true)`), /SCHOLAR_UNAVAILABLE/); fails(() => as(null, `select free_alert_set('${U.s1}', true)`, 'anon'), /permission denied/);
  fails(() => as('u1', 'select free_alerts_run()'), /permission denied/); fails(() => as('u1', `insert into scholar_free_alerts values ('${U.u1}','${U.s1}')`), /permission denied/);
  as('s2', `update scholars set available_now = false where id = '${U.s2}'`);
});

test('F3: "not now" counts: after a declined request nobody is told for 10 minutes, or until the scholar switches on again', () => {
  reset(); const ask = () => as('u1', `select call_request_create('${U.s1}', 'audio', '')`), told = () => { root('select call_housekeeping()'); return root(`select count(*) from notifications where data->>'msg'='scholar_free'`); };
  as('s1', `select call_request_respond('${ask()}', false)`); as('u1', `select free_alert_set('${U.s1}', true)`); assert.equal(told(), '0', 'declined a moment ago');
  root(`update call_requests set created_at = created_at - interval '11 minutes', responded_at = responded_at - interval '11 minutes', expires_at = expires_at - interval '11 minutes'`); assert.equal(told(), '1');
  reset(); as('s1', `select call_request_respond('${ask()}', false)`); as('u1', `select free_alert_set('${U.s1}', true)`); assert.equal(told(), '0');
  as('s1', `update scholars set available_now = false where id = '${U.s1}'`); as('s1', `update scholars set available_now = true where id = '${U.s1}'`); assert.equal(told(), '1', 'switched on again');
});

test('W1: prayers and fasts: the newest change of a day wins, two devices end up with the same, nobody else reads it', () => {
  reset(); const day = n => root(`select to_char(current_date - ${n}, 'YYYY-MM-DD')`), a = day(0), b = day(1), t = Date.now() - 60000;
  assert.deepEqual(sync('u1', {}), { days: {}, owed: null });
  const first = { days: { [a]: ['pp----', t], [b]: ['pppmpf', t] }, owed: { c: [1, 0, 0, 2, 0, 0, 3], t } }; assert.deepEqual(sync('u1', first), first);
  let r = sync('u1', { days: { [a]: ['m-----', t - 5000], [b]: ['pppppf', t + 5000] }, owed: { c: [9, 9, 9, 9, 9, 9, 9], t: t - 1 } });
  assert.deepEqual([r.days[a][0], r.days[b][0], r.owed.c], ['pp----', 'pppppf', [1, 0, 0, 2, 0, 0, 3]]);
  r = sync('u1', { days: { [a]: ['xxxxxx', Date.now() + 9e9] } }); assert.ok(r.days[a][1] <= Date.now() + 5000, 'a time in the future counts as now');
  assert.deepEqual(sync('u2', {}), { days: {}, owed: null }); assert.equal(as('u2', 'select count(*) from worship_days'), '0');
  fails(() => as(null, `select worship_sync('{}')`, 'anon'), /permission denied/); fails(() => as('u1', `update worship_days set marks = 'pppppf'`), /permission denied/);
  as('u1', 'delete from worship_days'); assert.equal(root('select count(*) from worship_days'), '0', 'a member can remove their record');
});

test('W2: bad data is refused as a whole', () => {
  reset(); const d = root(`select to_char(current_date, 'YYYY-MM-DD')`), t = 1;
  for (const p of [{ x: 1 }, { days: [] }, { days: { [d]: ['ppppp', t] } }, { days: { [d]: ['ppppp?', t] } }, { days: { [d]: 'pppppf' } }, { days: { today: ['pppppf', t] } }, { days: { [d]: ['pppppf', '1'] } }, { days: { [d]: ['pppppf', -1] } },
    { owed: { c: [1, 2], t } }, { owed: { c: [0, 0, 0, 0, 0, 0, -1], t } }, { owed: { c: [0, 0, 0, 0, 0, 0, 50001], t } }, { owed: { c: [0, 0, 0, 0, 0, 0, 1.5], t } }, { owed: { c: [0, 0, 0, 0, 0, 0, 0] } }]) fails(() => sync('u1', p), /BAD_/);
  assert.deepEqual(sync('u1', { days: { '2020-01-01': ['pppppf', t] } }).days, {}, 'long ago: not kept'); assert.equal(root('select count(*) from worship_days'), '0');
});

test('C1: call_state tells the two people the consultation, and nobody else anything', () => {
  reset(); const k = book('confirmed'), c = as('u1', `select call_start('${k}', false)`);
  assert.equal(JSON.parse(as('s1', `select call_state('${c}')`)).consultation_id, k); assert.equal(as('u2', `select call_state('${c}')`), '');
});
