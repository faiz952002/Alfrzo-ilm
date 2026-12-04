// Real-PostgreSQL tests for supabase/migrations/015_trust_safety.sql:
//   A) reels of new scholars wait for an admin; the reels bucket is private (signed links only for published reels)
//   B) scholar documents in a private bucket, attached to an application
//   C) admin two-step verification (aal2) once the owner switches it on
// Disposable test database only - every query goes through the guard (tests/lib/db-guard.sh) via tests/lib/db.mjs.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { sqlSync } from './lib/db.mjs';

const U = { admin: '15e00000-0000-4000-8000-0000000000ad', s1: '15e00000-0000-4000-8000-0000000000a1', s2: '15e00000-0000-4000-8000-0000000000a2',
  u1: '15e00000-0000-4000-8000-000000000001', u2: '15e00000-0000-4000-8000-000000000002' };
const run = script => sqlSync(script, { sep: '|' });
const root = q => run(q + ';');
const claims = (who, aal) => JSON.stringify({ sub: U[who], role: 'authenticated', ...(aal ? { aal } : {}) });
const pre = (who, aal) => who === 'anon' ? 'set local role anon;'
  : `set local role authenticated; select set_config('request.jwt.claims', '${claims(who, aal)}', true) \\gset`;
const as = (who, q, aal) => run(`begin;\n${pre(who, aal)}\n${q};\ncommit;`);
const fails = (fn, re) => assert.throws(fn, e => re.test(e.message) || (console.error('unexpected:', e.message), false));
const uuid = n => `dddddddd-0000-4000-8000-${String(n).padStart(12, '0')}`;
const reelPath = (who, n) => `${U[who]}/${uuid(n)}.mp4`;
const upload = (who, bucket, name) => as(who, `insert into storage.objects(bucket_id,name,owner) values ('${bucket}','${name}','${U[who]}')`);
const post = (who, n, cap = 'A short reminder about prayer') => {
  upload(who, 'reels', reelPath(who, n));
  return as(who, `insert into reels(scholar_id,video_path,caption) values ('${U[who]}','${reelPath(who, n)}','${cap}') returning id`);
};
const fileVisible = (who, name, bucket = 'reels', aal) => as(who, `select count(*) from storage.objects where bucket_id='${bucket}' and name='${name}'`, aal) === '1';
const status = id => root(`select status from reels where id='${id}'`);

before(() => {
  assert.equal(root(`select count(*) from pg_attribute where attrelid='public.scholar_applications'::regclass and attname='documents' and not attisdropped`), '1', 'migration 015 is applied');
  root(`truncate auth.users cascade; truncate audit_logs, payments restart identity cascade; delete from storage.objects where bucket_id in ('reels','scholar-docs')`);
  for (const [k, id] of Object.entries(U)) root(`insert into auth.users(id,email,raw_user_meta_data) values('${id}','${k}@example.test','{"display_name":"${k.toUpperCase()}"}')`);
  root(`update profiles set role='admin' where id='${U.admin}'`);
  root(`update profiles set role='scholar' where id in ('${U.s1}','${U.s2}'); insert into scholars(id,verified,verified_at) values ('${U.s1}',true,now()), ('${U.s2}',true,now())`);
});

// ============================== A) reels review ==============================
let r1, r2, r3;
test('M015-A1: a new scholar\'s reel starts pending; only the scholar and admins see it or its file', () => {
  assert.equal(root(`select setting_int('reels.review_first')`), '3', 'default: the first 3 reels are reviewed');
  r1 = post('s1', 1);
  assert.equal(status(r1), 'pending');
  for (const who of ['anon', 'u1', 's2']) {
    assert.equal(as(who, `select count(*) from reel_feed where id='${r1}'`), '0', `feed ${who}`);
    assert.equal(as(who, `select count(*) from reels where id='${r1}'`), '0', `row ${who}`);
    assert.ok(!fileVisible(who, reelPath('s1', 1)), `file ${who}`);
  }
  assert.equal(as('s1', `select status from reels where id='${r1}'`), 'pending', 'the scholar sees their own reel');
  assert.ok(fileVisible('s1', reelPath('s1', 1)), 'the scholar can still play their own file');
  assert.ok(fileVisible('admin', reelPath('s1', 1)), 'an admin can watch it to review it');
  assert.equal(root(`select public from storage.buckets where id='reels'`), 'f', 'the bucket is private');
});

test('M015-A2: the scholar cannot publish it themselves or forge the status on insert', () => {
  fails(() => as('s1', `update reels set status='published' where id='${r1}'`), /permission denied/);
  upload('s1', 'reels', reelPath('s1', 2));
  fails(() => as('s1', `insert into reels(scholar_id,video_path,caption,status) values ('${U.s1}','${reelPath('s1', 2)}','Second reminder here','published')`), /permission denied/);
  fails(() => as('s1', `insert into reels(scholar_id,video_path,caption,review_note) values ('${U.s1}','${reelPath('s1', 2)}','Second reminder here','ok')`), /permission denied/);
  r2 = as('s1', `insert into reels(scholar_id,video_path,caption) values ('${U.s1}','${reelPath('s1', 2)}','Second reminder here') returning id`);
  assert.equal(status(r2), 'pending');
  root(`update reels set review_note='old note' where id='${r2}'`);   // even the trigger clears a note on insert (checked on a direct insert below)
  assert.equal(root(`with x as (insert into reels(scholar_id,video_path,caption,status,review_note) values ('${U.s1}','${U.s1}/${uuid(77)}.mp4','Owner insert','published','x') returning status, coalesce(review_note,'null') n) select status||'|'||n from x`), 'pending|null');
  root(`delete from reels where video_path='${U.s1}/${uuid(77)}.mp4'; update reels set review_note=null where id='${r2}'`);
  fails(() => as('s1', `select admin_review_reel('${r2}', true, null)`), /FORBIDDEN/);
  fails(() => as('u1', `select admin_review_reel('${r2}', true, null)`), /FORBIDDEN/);
  fails(() => as('anon', `select admin_review_reel('${r2}', true, null)`), /permission denied/);
});

test('M015-A3: an admin approves (published, public file, audited) or rejects with a note (only the scholar sees it)', () => {
  assert.equal(as('admin', `select admin_review_reel('${r1}', true, null)`), 'published');
  assert.equal(as('anon', `select count(*) from reel_feed where id='${r1}'`), '1');
  for (const who of ['anon', 'u1', 's2']) assert.ok(fileVisible(who, reelPath('s1', 1)), `file ${who}`);
  assert.equal(root(`select count(*) from audit_logs where action='reel_approved' and target='${r1}' and actor_id='${U.admin}'`), '1');
  fails(() => as('admin', `select admin_review_reel('${r1}', false, null)`), /NOT_PENDING/);
  fails(() => as('admin', `select admin_review_reel('${r2}', false, '${'x'.repeat(301)}')`), /NOTE_TOO_LONG/);
  fails(() => as('admin', `select admin_review_reel('${uuid(99)}', true, null)`), /NOT_FOUND/);
  fails(() => as('admin', `select admin_review_reel('${r2}', null, null)`), /BAD_REQUEST/);
  assert.equal(as('admin', `select admin_review_reel('${r2}', false, '  Please record in a quieter place  ')`), 'rejected');
  assert.equal(as('s1', `select status || '|' || review_note from reels where id='${r2}'`), 'rejected|Please record in a quieter place');
  assert.equal(as('anon', `select count(*) from reel_feed where id='${r2}'`), '0');
  assert.ok(!fileVisible('anon', reelPath('s1', 2)));
  assert.equal(root(`select count(*) from audit_logs where action='reel_rejected' and target='${r2}'`), '1');
  // a suspended admin cannot review
  r3 = post('s1', 3);
  root(`update profiles set suspended=true where id='${U.admin}'`);
  fails(() => as('admin', `select admin_review_reel('${r3}', true, null)`), /FORBIDDEN/);
  root(`update profiles set suspended=false where id='${U.admin}'`);
});

test('M015-A4: after N approved reels the scholar publishes directly; 0 switches review off', () => {
  as('admin', `select admin_review_reel('${r3}', true, null)`);
  const r4 = post('s1', 4); assert.equal(status(r4), 'pending', '2 published < 3');
  as('admin', `select admin_review_reel('${r4}', true, null)`);
  const r5 = post('s1', 5); assert.equal(status(r5), 'published', '3 published: no more review');
  assert.ok(fileVisible('anon', reelPath('s1', 5)));
  assert.equal(status(post('s2', 1)), 'pending', 'another new scholar is still reviewed');
  as('admin', `select admin_set_setting('reels.review_first', '0'::jsonb)`);
  assert.equal(status(post('s2', 2)), 'published');
  as('admin', `select admin_set_setting('reels.review_first', '3'::jsonb)`);
  fails(() => as('admin', `select admin_set_setting('reels.review_first', '51'::jsonb)`), /BAD_SETTING/);
  fails(() => as('admin', `select admin_set_setting('reels.review_first', '-1'::jsonb)`), /BAD_SETTING/);
});

test('M015-A5: files of hidden reels, unverified or suspended scholars are not public', () => {
  const r5 = root(`select id from reels where video_path='${reelPath('s1', 5)}'`);
  as('admin', `select admin_hide_content('reel','${r5}')`);
  assert.ok(!fileVisible('anon', reelPath('s1', 5)), 'hidden reel');
  assert.ok(fileVisible('anon', reelPath('s1', 1)));
  root(`update profiles set suspended=true where id='${U.s1}'`);
  assert.ok(!fileVisible('anon', reelPath('s1', 1)), 'suspended scholar');
  root(`update profiles set suspended=false where id='${U.s1}'; update scholars set verified=false where id='${U.s1}'`);
  assert.ok(!fileVisible('u1', reelPath('s1', 1)), 'scholar no longer verified');
  root(`update scholars set verified=true where id='${U.s1}'`);
  assert.ok(fileVisible('anon', reelPath('s1', 1)));
  // the policy only covers the reels bucket: the same name in another bucket is not opened by it
  assert.equal(root(`select public.reel_file_visible(null)::text`), 'false');
});

// ============================== B) scholar documents ==============================
const doc = (who, n, ext = 'pdf') => `${U[who]}/${uuid(n)}.${ext}`;
test('M015-B1: documents go only into the uploader\'s own folder of a private bucket; 10 files at most', () => {
  assert.equal(root(`select public::text || '|' || file_size_limit || '|' || array_to_string(allowed_mime_types, ',') from storage.buckets where id='scholar-docs'`),
    'false|5242880|application/pdf,image/jpeg,image/png,image/webp');
  upload('u1', 'scholar-docs', doc('u1', 1));
  fails(() => upload('u1', 'scholar-docs', doc('u2', 1)), /row-level security/);
  fails(() => run(`begin; set local role anon; insert into storage.objects(bucket_id,name) values ('scholar-docs','${doc('u1', 2)}'); commit;`), /row-level security|permission denied/);
  for (let i = 2; i <= 10; i++) upload('u1', 'scholar-docs', doc('u1', i));
  fails(() => upload('u1', 'scholar-docs', doc('u1', 11)), /row-level security/);
  root(`update profiles set suspended=true where id='${U.u2}'`);
  fails(() => upload('u2', 'scholar-docs', doc('u2', 1)), /row-level security/);
  root(`update profiles set suspended=false where id='${U.u2}'`);
});

test('M015-B2: only the owner and admins can read or delete a document', () => {
  for (const who of ['anon', 'u2', 's1']) assert.ok(!fileVisible(who, doc('u1', 1), 'scholar-docs'), who);
  assert.ok(fileVisible('u1', doc('u1', 1), 'scholar-docs'));
  assert.ok(fileVisible('admin', doc('u1', 1), 'scholar-docs'));
  assert.equal(as('u2', `with d as (delete from storage.objects where bucket_id='scholar-docs' and name='${doc('u1', 10)}' returning 1) select count(*) from d`), '0');
  assert.equal(as('u1', `with d as (delete from storage.objects where bucket_id='scholar-docs' and name='${doc('u1', 10)}' returning 1) select count(*) from d`), '1');
  assert.equal(as('admin', `with d as (delete from storage.objects where bucket_id='scholar-docs' and name='${doc('u1', 9)}' returning 1) select count(*) from d`), '1');
});

test('M015-B3: an application lists only real uploaded files of the applicant (max 5, no repeats)', () => {
  const app = (who, docs) => as(who, `insert into scholar_applications(user_id,qualifications,specialties,bio,credentials_note,documents)
    values ('${U[who]}','Alim course 2015',array['Zakat'],'','Darul Uloom, certificate 2015',array[${docs.map(d => `'${d}'`).join(',')}]::text[]) returning id`);
  fails(() => app('u1', [doc('u1', 50)]), /BAD_DOCUMENT/);                                 // never uploaded
  upload('u2', 'scholar-docs', doc('u2', 1));
  fails(() => app('u1', [doc('u2', 1)]), /BAD_DOCUMENT/);                                  // someone else's file
  fails(() => app('u1', [doc('u1', 1), doc('u1', 1)]), /BAD_DOCUMENT/);                    // repeated
  fails(() => app('u1', [`${U.u1}/../${uuid(1)}.pdf`]), /BAD_DOCUMENT/);
  fails(() => app('u1', [1, 2, 3, 4, 5, 6].map(i => doc('u1', i))), /check constraint|documents_check/);
  const id = app('u1', [doc('u1', 1), doc('u1', 2)]);
  assert.equal(as('admin', `select array_length(documents,1) from scholar_applications where id='${id}'`), '2');
  assert.equal(as('u2', `select count(*) from scholar_applications where id='${id}'`), '0', 'other users never see an application');
  fails(() => as('u1', `update scholar_applications set documents = '{}' where id='${id}'`), /permission denied/);
  assert.match(as('u2', `insert into scholar_applications(user_id,qualifications,specialties,bio,credentials_note)
    values ('${U.u2}','Mufti course 2010',array['Fiqh'],'','Institute name, year 2010') returning id`), /^[0-9a-f-]{36}$/, 'documents are optional (old app version)');
  assert.equal(root(`select documents::text from scholar_applications where user_id='${U.u2}'`), '{}');
});

// ============================== C) admin two-step verification ==============================
test('M015-C1: switched off (default) an admin works without a second step', () => {
  assert.equal(as('admin', `select my_admin_status()::text`), '{"aal": "aal1", "admin": true, "admin_role": true, "mfa_required": false}');
  assert.equal(as('admin', `select count(*) from admin_get_settings()`), '8');
  assert.equal(as('u1', `select (my_admin_status()->>'admin')`), 'false');
  fails(() => as('anon', `select my_admin_status()`), /permission denied/);
});

test('M015-C2: it can only be switched on from a session that used the authenticator (aal2)', () => {
  fails(() => as('admin', `select admin_set_setting('admin.mfa_required', 'true'::jsonb)`), /MFA_FIRST/);
  assert.equal(root(`select setting_bool('admin.mfa_required')::text`), 'false');
  as('admin', `select admin_set_setting('admin.mfa_required', 'true'::jsonb)`, 'aal2');
  assert.equal(root(`select setting_bool('admin.mfa_required')::text`), 'true');
});

test('M015-C3: once on, an admin session without the second step has NO admin rights anywhere', () => {
  assert.equal(as('admin', `select my_admin_status()::text`), '{"aal": "aal1", "admin": false, "admin_role": true, "mfa_required": true}');
  fails(() => as('admin', `select admin_get_settings()`), /FORBIDDEN/);
  fails(() => as('admin', `select admin_set_setting('admin.mfa_required', 'false'::jsonb)`), /FORBIDDEN/);
  const pending = post('s2', 3);
  fails(() => as('admin', `select admin_review_reel('${pending}', true, null)`), /FORBIDDEN/);
  assert.equal(as('admin', `select count(*) from reels where id='${pending}'`), '0', 'RLS: no admin read either');
  assert.ok(!fileVisible('admin', doc('u1', 1), 'scholar-docs'), 'no admin access to documents');
  // with the second step everything works again
  assert.equal(as('admin', `select (my_admin_status()->>'admin')`, 'aal2'), 'true');
  assert.equal(as('admin', `select admin_review_reel('${pending}', true, null)`, 'aal2'), 'published');
  assert.ok(fileVisible('admin', doc('u1', 1), 'scholar-docs', 'aal2'));
  // a regular user with aal2 is still not an admin
  assert.equal(as('u1', `select (my_admin_status()->>'admin')`, 'aal2'), 'false');
  // switching it off works with aal2 (the owner's way back)
  as('admin', `select admin_set_setting('admin.mfa_required', 'false'::jsonb)`, 'aal2');
  assert.equal(as('admin', `select (my_admin_status()->>'admin')`), 'true');
  assert.equal(root(`select count(*) from audit_logs where action='setting_changed' and target='admin.mfa_required'`), '2');
});

// ============================== permissions ==============================
test('M015-P: function privileges are exactly as intended', () => {
  const ex = (r, f) => root(`select has_function_privilege('${r}', 'public.${f}', 'execute')`);
  for (const f of ['admin_review_reel(uuid,boolean,text)', 'my_admin_status()', 'scholar_doc_upload_ok()', 'scholar_applications_docs_check()']) assert.equal(ex('anon', f), 'f', f);
  for (const f of ['admin_review_reel(uuid,boolean,text)', 'my_admin_status()', 'scholar_doc_upload_ok()']) assert.equal(ex('authenticated', f), 't', f);
  assert.equal(ex('authenticated', 'scholar_applications_docs_check()'), 'f');
  for (const r of ['anon', 'authenticated']) assert.equal(ex(r, 'reel_file_visible(text)'), 't', r);
  for (const f of ['reel_file_visible(text)', 'admin_review_reel(uuid,boolean,text)', 'my_admin_status()', 'scholar_doc_upload_ok()', 'is_admin()'])
    assert.equal(root(`select prosecdef from pg_proc where oid='public.${f}'::regprocedure`), 't', f);
  for (const r of ['anon', 'authenticated']) assert.equal(root(`select has_column_privilege('${r}', 'public.reels', 'review_note', 'update')`), 'f', r);
});
