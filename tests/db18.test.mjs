// Real-PostgreSQL tests for supabase/migrations/018_scholar_profile_reviews.sql: scholar profile fields,
// the "available now" switch, and reviews after a finished consultation.
// Disposable test database only - every query goes through the guard (tests/lib/db-guard.sh) via tests/lib/db.mjs.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { sqlSync } from './lib/db.mjs';

const U = { admin: '18e00000-0000-4000-8000-0000000000ad', s1: '18e00000-0000-4000-8000-0000000000a1', s2: '18e00000-0000-4000-8000-0000000000a2',
  u1: '18e00000-0000-4000-8000-000000000001', u2: '18e00000-0000-4000-8000-000000000002' };
const run = script => sqlSync(script, { sep: '|' });
const root = q => run(q + ';');
const pre = who => who === 'anon' ? 'set local role anon;'
  : `set local role authenticated; select set_config('request.jwt.claims', '${JSON.stringify({ sub: U[who], role: 'authenticated' })}', true) \\gset`;
const as = (who, q) => run(`begin;\n${pre(who)}\n${q};\ncommit;`);
const fails = (fn, re) => assert.throws(fn, e => re.test(e.message) || (console.error('unexpected:', e.message), false));
const book = (user, scholar, status) => root(`insert into consultations(user_id,scholar_id,kind,price_paise,duration_min,starts_at,status) values ('${U[user]}','${U[scholar]}','video',0,30,now()-interval '2 hours','${status}') returning id`);
const dir = (who, col, s = 's1') => as(who, `select ${col} from scholar_directory where id='${U[s]}'`);

before(() => {
  assert.equal(root(`select to_regclass('public.scholar_reviews') is not null`), 't', 'migration 018 is applied');
  root(`truncate auth.users cascade; truncate audit_logs restart identity cascade`);
  for (const [k, id] of Object.entries(U)) root(`insert into auth.users(id,email,raw_user_meta_data) values('${id}','${k}@example.test','{"display_name":"${k.toUpperCase()}"}')`);
  root(`update profiles set role='admin' where id='${U.admin}'`);
  root(`update profiles set role='scholar' where id in ('${U.s1}','${U.s2}'); insert into scholars(id,verified,verified_at) values ('${U.s1}',true,now()), ('${U.s2}',false,null)`);
});

test('M018-1: a scholar fills languages, experience and education; others cannot; no contact info', () => {
  as('s1', `update scholars set languages='{Urdu, Hindi ,urdu,English}', experience_years=12, education='Darul Uloom Deoband' where id='${U.s1}'`);
  assert.equal(dir('anon', `(select string_agg(x, ',' order by x) from unnest(languages) x)||'|'||experience_years||'|'||education`), 'English,Hindi,Urdu|12|Darul Uloom Deoband');
  assert.equal(root(`select cardinality(languages) from scholars where id='${U.s1}'`), '3', 'blanks trimmed, duplicates removed');
  assert.equal(root(`select array_to_string(languages, ',') from scholars where id='${U.s1}'`), 'Urdu,Hindi,English', 'typed order kept');
  assert.equal(as('u1', `update scholars set experience_years=1 where id='${U.s1}' returning id`), '', 'RLS: only the scholar themselves');
  fails(() => as('s1', `update scholars set education='Call 9876543210' where id='${U.s1}'`), /CONTACT_INFO/);
  fails(() => as('s1', `update scholars set experience_years=200 where id='${U.s1}'`), /check constraint/);
  fails(() => as('s1', `update scholars set verified=true where id='${U.s2}'`), /permission denied/);
  fails(() => as('s1', `update scholars set available_since=now() where id='${U.s1}'`), /permission denied/);
});

test('M018-2: "available now": only verified and not suspended; expires after 12 hours; hidden while suspended', () => {
  fails(() => as('s2', `update scholars set available_now=true where id='${U.s2}'`), /NOT_ALLOWED/);   // not verified
  as('s1', `update scholars set available_now=true where id='${U.s1}'`);
  assert.equal(dir('anon', 'available_now'), 't');
  root(`update scholars set available_since=now()-interval '13 hours' where id='${U.s1}'`);
  assert.equal(dir('anon', 'available_now'), 'f', 'switched on 13 hours ago: no longer shown as available');
  as('s1', `update scholars set available_now=false where id='${U.s1}'`); as('s1', `update scholars set available_now=true where id='${U.s1}'`);
  assert.equal(dir('anon', 'available_now'), 't', 'switching it on again starts a new 12 hours');
  root(`update profiles set suspended=true where id='${U.s1}'`);
  assert.equal(dir('anon', 'available_now'), 'f');
  root(`update scholars set available_now=false where id='${U.s1}'`);
  fails(() => as('s1', `update scholars set available_now=true where id='${U.s1}'`), /NOT_ALLOWED/);
  root(`update profiles set suspended=false where id='${U.s1}'; update scholars set available_now=false, available_since=null where id='${U.s1}'`);
  assert.equal(root(`select available_since is null from scholars where id='${U.s1}'`), 't', 'switching off clears the time');
});

let k1, r1;
test('M018-3: only the person who booked reviews, only a completed consultation, once', () => {
  const kc = book('u1', 's1', 'confirmed');
  fails(() => as('u1', `insert into scholar_reviews(consultation_id,rating) values ('${kc}',5)`), /NOT_COMPLETED/);
  k1 = book('u1', 's1', 'completed');
  fails(() => as('u2', `insert into scholar_reviews(consultation_id,rating) values ('${k1}',5)`), /NOT_ALLOWED|row-level security/);
  fails(() => as('s1', `insert into scholar_reviews(consultation_id,rating) values ('${k1}',5)`), /NOT_ALLOWED|row-level security/);
  fails(() => as('anon', `insert into scholar_reviews(consultation_id,rating) values ('${k1}',5)`), /permission denied/);
  fails(() => as('u1', `insert into scholar_reviews(consultation_id,rating) values ('${k1}',6)`), /check constraint/);
  fails(() => as('u1', `insert into scholar_reviews(consultation_id,rating,comment) values ('${k1}',5,'mail me at a@b.com')`), /CONTACT_INFO/);
  fails(() => as('u1', `insert into scholar_reviews(consultation_id,rating,scholar_id) values ('${k1}',5,'${U.s2}')`), /permission denied/);
  r1 = as('u1', `insert into scholar_reviews(consultation_id,rating,comment) values ('${k1}',4,'  Clear and kind answers  ') returning id`);
  assert.equal(root(`select scholar_id||'|'||user_id||'|'||comment from scholar_reviews where id='${r1}'`), `${U.s1}|${U.u1}|Clear and kind answers`);
  fails(() => as('u1', `insert into scholar_reviews(consultation_id,rating) values ('${k1}',5)`), /duplicate key|23505/);
});

test('M018-4: public sees rating and comment but never who wrote it; average in the directory', () => {
  assert.equal(as('anon', `select rating||'|'||comment from scholar_review_feed where id='${r1}'`), '4|Clear and kind answers');
  fails(() => as('anon', `select user_id from scholar_review_feed`), /column .*user_id.* does not exist/);
  fails(() => as('anon', `select * from scholar_reviews`), /permission denied/);
  assert.equal(as('u2', `select count(*) from scholar_reviews`), '0', 'other users cannot read the rows');
  assert.equal(as('s1', `select count(*) from scholar_reviews`), '1', 'the scholar sees reviews of themselves');
  const k2 = book('u2', 's1', 'completed'); as('u2', `insert into scholar_reviews(consultation_id,rating) values ('${k2}',5)`);
  assert.equal(dir('anon', `rating_avg||'|'||reviews_count`), '4.5|2');
});

test('M018-5: the reviewer edits or deletes; the scholar cannot change it; an admin hides it (audited)', () => {
  as('u1', `update scholar_reviews set rating=5, comment='Excellent' where id='${r1}'`);
  assert.equal(root(`select rating from scholar_reviews where id='${r1}'`), '5');
  assert.equal(as('s1', `update scholar_reviews set rating=1 where id='${r1}' returning id`), '', 'the scholar cannot change a review');
  fails(() => as('u1', `update scholar_reviews set hidden=true where id='${r1}'`), /only an admin/);
  as('admin', `update scholar_reviews set hidden=true where id='${r1}'`);
  assert.equal(as('anon', `select count(*) from scholar_review_feed where id='${r1}'`), '0');
  assert.equal(dir('anon', 'reviews_count'), '1');
  assert.equal(root(`select count(*) from audit_logs where action='review_hidden' and target='${r1}'`), '1');
  fails(() => as('u1', `update scholar_reviews set comment='Changed after hiding' where id='${r1}'`), /hidden by an admin/);
  as('u1', `delete from scholar_reviews where id='${r1}'`);
  assert.equal(root(`select count(*) from scholar_reviews where id='${r1}'`), '0');
});

test('M018-6: a suspended reviewer: their reviews leave the feed and they cannot write new ones', () => {
  root(`update profiles set suspended=true where id='${U.u2}'`);
  assert.equal(dir('anon', 'reviews_count'), '0');
  const k3 = book('u2', 's1', 'completed');
  fails(() => as('u2', `insert into scholar_reviews(consultation_id,rating) values ('${k3}',5)`), /SUSPENDED/);
  root(`update profiles set suspended=false where id='${U.u2}'`);
  assert.equal(dir('anon', 'reviews_count'), '1');
});
