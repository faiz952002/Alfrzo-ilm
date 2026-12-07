// Real-PostgreSQL tests for supabase/migrations/023_scholar_onboarding.sql: scholar onboarding.
// The applicant can send languages, experience, education, city and state (cleaned, limited, no contact details);
// every active admin except the applicant is told about a new application; approval copies the fields to the new
// scholar profile (keeping existing values when the application left them empty); rejection works as before;
// clients cannot run the trigger functions.
// Disposable test database only - every query goes through the guard (tests/lib/db-guard.sh) via tests/lib/db.mjs.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { sqlSync } from './lib/db.mjs';

const U = {
  a1: '23e00000-0000-4000-8000-000000000001', a2: '23e00000-0000-4000-8000-000000000002',
  a3: '23e00000-0000-4000-8000-000000000003', a4: '23e00000-0000-4000-8000-000000000004',
  admin: '23e00000-0000-4000-8000-0000000000a1', admin2: '23e00000-0000-4000-8000-0000000000a2',
  gone: '23e00000-0000-4000-8000-0000000000a3',
};
const run = script => sqlSync(script, { sep: '|' });
const root = q => run(q + ';');
const pre = who => who === 'anon' ? 'set local role anon;'
  : `set local role authenticated; select set_config('request.jwt.claims', '${JSON.stringify({ sub: U[who], role: 'authenticated' })}', true) \\gset`;
const as = (who, q) => run(`begin;\n${pre(who)}\n${q};\ncommit;`);
const fails = (fn, re) => assert.throws(fn, e => re.test(e.message) || (console.error('unexpected:', e.message), false));
const apply = (who, cols = '', vals = '') =>
  as(who, `insert into scholar_applications(user_id, qualifications, bio${cols}) values ('${U[who]}', 'Alim, Darul Uloom', 'Teacher of fiqh'${vals}) returning id`);
const appOf = who => root(`select id from scholar_applications where user_id='${U[who]}' order by created_at desc limit 1`);
const review = (id, ok, note = null) => as('admin', `select admin_review_application('${id}', ${ok}, ${note === null ? 'null' : `'${note}'`})`);

before(() => {
  assert.equal(root(`select count(*) from pg_attribute where attrelid='public.scholar_applications'::regclass and attname='education' and not attisdropped`), '1', 'migration 023 is applied');
  root(`truncate auth.users cascade; truncate audit_logs restart identity cascade`);
  for (const [k, id] of Object.entries(U)) root(`insert into auth.users(id,email,raw_user_meta_data) values('${id}','${k}@example.test','{"display_name":"${k.toUpperCase()}"}')`);
  root(`update profiles set role='admin' where id in ('${U.admin}','${U.admin2}','${U.gone}')`);
  root(`update profiles set suspended=true where id='${U.gone}'`);
});

test('O1: the applicant sends the new fields; they are cleaned on the way in', () => {
  apply('a1', ', languages, experience_years, education, city, state', `, array[' Urdu ','urdu','','Hindi','  '], 12, '  Darul Uloom Deoband, Alimiyat 2015  ', '  Lucknow ', ' Uttar Pradesh'`);
  assert.equal(root(`select array_to_string(languages, ',') || '|' || experience_years || '|' || education || '|' || city || '|' || state from scholar_applications where user_id='${U.a1}'`),
    'Urdu,Hindi|12|Darul Uloom Deoband, Alimiyat 2015|Lucknow|Uttar Pradesh');
  apply('a2', ', city, state', `, '   ', ''`);
  assert.equal(root(`select coalesce(city,'NULL') || coalesce(state,'NULL') || cardinality(languages) || education || coalesce(experience_years::text,'-') from scholar_applications where user_id='${U.a2}'`), 'NULLNULL0-', 'empty values are fine');
  assert.equal(as('a1', `select count(*) from scholar_applications`), '1', 'an applicant sees only their own application');
});

test('O2: limits - languages, experience, education, place', () => {
  fails(() => apply('a3', ', languages', `, array['${'x'.repeat(31)}']`), /BAD_LANGUAGE/);
  fails(() => apply('a3', ', languages', `, array['a','b','c','d','e','f','g','h','i']`), /check constraint/);
  fails(() => apply('a3', ', experience_years', `, 81`), /check constraint/);
  fails(() => apply('a3', ', experience_years', `, -1`), /check constraint/);
  fails(() => apply('a3', ', education', `, '${'e'.repeat(301)}'`), /check constraint/);
  fails(() => apply('a3', ', city', `, 'Delhi 110001'`), /check constraint/);
  fails(() => apply('a3', ', state', `, 'x'`), /check constraint/);
  assert.equal(root(`select count(*) from scholar_applications where user_id='${U.a3}'`), '0', 'nothing was saved');
});

test('O3: no phone numbers, e-mails or links in the public fields', () => {
  for (const [c, v] of [['education', `'Call me 9876543210'`], ['education', `'mail a@b.co'`], ['education', `'see https://x.example'`],
    ['languages', `array['Urdu','www.x.com']`], ['city', `'wa.me'`]]) {
    fails(() => apply('a3', ', ' + c, ', ' + v), /CONTACT_INFO|check constraint/);
  }
  assert.equal(root(`select count(*) from scholar_applications where user_id='${U.a3}'`), '0');
});

test('O4: every active admin is told - not a suspended admin, not the applicant, not other members', () => {
  const before = root(`select count(*) from notifications where data->>'msg'='scholar_application'`);
  apply('a3', ', languages', `, array['English']`);
  const got = root(`select string_agg(user_id::text || '>' || type || '>' || link, ',' order by user_id) from notifications where data->>'msg'='scholar_application' and created_at >= (select created_at from scholar_applications where user_id='${U.a3}')`);
  assert.equal(got, `${U.admin}>system>/admin?tab=scholars,${U.admin2}>system>/admin?tab=scholars`);
  assert.equal(Number(root(`select count(*) from notifications where data->>'msg'='scholar_application'`)) - Number(before), 2);
  assert.equal(root(`select count(*) from notifications where data->>'msg'='scholar_application' and user_id in ('${U.gone}','${U.a1}','${U.a2}','${U.a3}','${U.a4}')`), '0');
  // an admin applying is not told about their own application
  root(`update profiles set role='admin' where id='${U.a4}'`);
  apply('a4');
  assert.equal(root(`select count(*) from notifications where data->>'msg'='scholar_application' and user_id='${U.a4}'`), '0');
  root(`delete from scholar_applications where user_id='${U.a4}'; update profiles set role='user' where id='${U.a4}'`);
});

test('O5: approval copies the fields to the new scholar profile', () => {
  review(appOf('a1'), true);
  assert.equal(root(`select verified || '|' || array_to_string(languages, ',') || '|' || experience_years || '|' || education || '|' || city || '|' || state from scholars where id='${U.a1}'`),
    'true|Urdu,Hindi|12|Darul Uloom Deoband, Alimiyat 2015|Lucknow|Uttar Pradesh');
  assert.equal(root(`select role from profiles where id='${U.a1}'`), 'scholar');
  assert.equal(root(`select status from scholar_applications where user_id='${U.a1}'`), 'approved');
  assert.equal(root(`select count(*) from notifications where user_id='${U.a1}' and data->>'msg'='scholar_approved'`), '1');
});

test('O6: empty application fields keep what an existing scholar profile already has', () => {
  root(`insert into scholars(id, verified, languages, experience_years, education, city, state) values ('${U.a2}', false, '{Arabic}', 5, 'Nadwa', 'Patna', 'Bihar')`);
  review(appOf('a2'), true);
  assert.equal(root(`select verified || '|' || array_to_string(languages, ',') || '|' || experience_years || '|' || education || '|' || city || '|' || state from scholars where id='${U.a2}'`),
    'true|Arabic|5|Nadwa|Patna|Bihar');
});

test('O7: rejection works as before - note kept, nothing copied, applicant told', () => {
  review(appOf('a3'), false, 'Please add your certificate');
  assert.equal(root(`select status || '|' || admin_note from scholar_applications where user_id='${U.a3}'`), 'rejected|Please add your certificate');
  assert.equal(root(`select count(*) from scholars where id='${U.a3}'`), '0');
  assert.equal(root(`select role from profiles where id='${U.a3}'`), 'user');
  assert.equal(root(`select count(*) from notifications where user_id='${U.a3}' and data->>'msg'='scholar_rejected'`), '1');
  fails(() => review(appOf('a3'), true), /NOT_PENDING/);
  // a rejected applicant can apply again
  apply('a3', ', education', `, 'Ifta 2020'`);
  assert.equal(root(`select count(*) from scholar_applications where user_id='${U.a3}' and status='pending'`), '1');
});

test('O8: only admins review; clients cannot run the trigger functions or change applications', () => {
  const id = appOf('a3');
  fails(() => as('a3', `select admin_review_application('${id}', true, null)`), /FORBIDDEN/);
  fails(() => as('anon', `select admin_review_application('${id}', true, null)`), /permission denied/);
  for (const who of ['a3', 'anon']) {
    fails(() => as(who, `select scholar_applications_profile_check()`), /permission denied|trigger functions can only be called as triggers/);
    fails(() => as(who, `select scholar_application_notify_admins()`), /permission denied|trigger functions can only be called as triggers/);
  }
  assert.equal(root(`select bool_or(has_function_privilege(r, 'public.scholar_applications_profile_check()', 'execute') or has_function_privilege(r, 'public.scholar_application_notify_admins()', 'execute')) from unnest(array['anon','authenticated']) r`), 'f');
  fails(() => as('a3', `update scholar_applications set education='x', status='approved'`), /permission denied/);
  fails(() => as('a4', `insert into scholar_applications(user_id, qualifications) values ('${U.a3}', 'Someone else')`), /row-level security/);
  assert.equal(root(`select status from scholar_applications where id='${id}'`), 'pending');
});
