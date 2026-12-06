// Real-PostgreSQL tests for supabase/migrations/014_scholar_public_photo.sql (verified scholars' photos are public).
// Disposable test database only - every query goes through the guard (tests/lib/db-guard.sh) via tests/lib/db.mjs.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { sqlSync } from './lib/db.mjs';

const U = { s1: '14e00000-0000-4000-8000-0000000000a1', s2: '14e00000-0000-4000-8000-0000000000a2', u1: '14e00000-0000-4000-8000-000000000001', u2: '14e00000-0000-4000-8000-000000000002' };
const run = script => sqlSync(script, { sep: '|' });
const root = q => run(q + ';');
const as = (who, q) => run(`begin;\n${who === 'anon' ? 'set local role anon;' : `set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${U[who]}","role":"authenticated"}', true) \\gset`}\n${q};\ncommit;`);
const photo = (who, n = 1700000000001) => `${U[who]}/avatar-${n}.jpg`;
const canRead = (who, name) => as(who, `select count(*) from storage.objects where bucket_id = 'avatars' and name = '${name}'`) === '1';
const dirPhoto = (who, id) => as(who, `select coalesce((select coalesce(avatar_path, 'null') from scholar_directory where id = '${id}'), 'none')`);

before(() => {
  assert.equal(root(`select count(*) from pg_attribute where attrelid = 'public.scholar_directory'::regclass and attname = 'avatar_path'`), '1', 'migration 014 is applied');
  root(`truncate auth.users cascade; truncate payments restart identity cascade; delete from storage.objects where bucket_id = 'avatars'`);
  for (const [k, id] of Object.entries(U)) root(`insert into auth.users(id,email,raw_user_meta_data) values('${id}','${k}@example.test','{"display_name":"${k.toUpperCase()}"}')`);
  root(`update profiles set role='scholar' where id in ('${U.s1}','${U.s2}'); insert into scholars(id,verified,verified_at) values ('${U.s1}',true,now()), ('${U.s2}',false,null)`);
  for (const k of ['s1', 's2', 'u1']) {
    root(`insert into storage.objects(bucket_id,name,owner) values ('avatars','${photo(k)}','${U[k]}'), ('avatars','${photo(k, 1600000000001)}','${U[k]}')`);
    as(k, `update profiles set avatar_path = '${photo(k)}' where id = '${U[k]}'`);
  }
});

test('M014-1: a verified scholar\'s CURRENT photo is readable by anyone (signed out, other users)', () => {
  for (const who of ['anon', 'u1', 'u2', 's2']) assert.ok(canRead(who, photo('s1')), who);
  assert.equal(dirPhoto('anon', U.s1), photo('s1'), 'the directory shows the path to everyone');
  assert.equal(dirPhoto('u2', U.s1), photo('s1'));
});

test('M014-2: an older photo of the same scholar stays private', () => {
  for (const who of ['anon', 'u1']) assert.ok(!canRead(who, photo('s1', 1600000000001)), who);
  assert.ok(canRead('s1', photo('s1', 1600000000001)), 'the owner still reads it (008)');
});

test('M014-3: photos of regular users and NOT verified scholars stay private', () => {
  for (const k of ['u1', 's2']) for (const who of ['anon', 'u2', 's1']) assert.ok(!canRead(who, photo(k)), `${k} by ${who}`);
  assert.ok(canRead('u1', photo('u1')), 'the owner still reads their own');
  assert.equal(dirPhoto('anon', U.s2), 'none', 'a not verified scholar is not in the directory');
});

test('M014-4: a suspended scholar\'s photo is hidden again; visible after the suspension ends', () => {
  root(`update profiles set suspended = true where id = '${U.s1}'`);
  assert.ok(!canRead('anon', photo('s1'))); assert.ok(!canRead('u1', photo('s1')));
  assert.equal(dirPhoto('anon', U.s1), 'null');
  root(`update profiles set suspended = false where id = '${U.s1}'`);
  assert.ok(canRead('anon', photo('s1')));
});

test('M014-5: losing verification or changing / removing the photo hides it at once', () => {
  root(`update scholars set verified = false where id = '${U.s1}'`);
  assert.ok(!canRead('anon', photo('s1')));
  root(`update scholars set verified = true where id = '${U.s1}'`);
  as('s1', `update profiles set avatar_path = '${photo('s1', 1600000000001)}' where id = '${U.s1}'`);
  assert.ok(canRead('anon', photo('s1', 1600000000001)), 'the new current photo'); assert.ok(!canRead('anon', photo('s1')), 'the replaced one');
  as('s1', `update profiles set avatar_path = null where id = '${U.s1}'`);
  assert.ok(!canRead('anon', photo('s1', 1600000000001))); assert.equal(dirPhoto('anon', U.s1), 'null');
  as('s1', `update profiles set avatar_path = '${photo('s1')}' where id = '${U.s1}'`);
});

test('M014-6: nobody else can upload, delete or list other people\'s files; bucket stays private', () => {
  assert.throws(() => as('anon', `insert into storage.objects(bucket_id,name) values ('avatars','${U.s1}/avatar-1700000000099.jpg')`), /permission denied|row-level security/);
  assert.throws(() => as('u1', `insert into storage.objects(bucket_id,name) values ('avatars','${U.s1}/avatar-1700000000099.jpg')`), /row-level security/);
  as('u1', `delete from storage.objects where name = '${photo('s1')}'`);
  assert.ok(canRead('anon', photo('s1')), 'the delete by another user removed nothing');
  assert.equal(as('anon', `select count(*) from storage.objects`), '1', 'anon sees exactly one file: the public scholar photo');
  assert.equal(root(`select public from storage.buckets where id = 'avatars'`), 'f');
});

test('M014-7: the directory keeps its old columns and permissions; the helper is STABLE SECURITY DEFINER', () => {
  // the 014 columns come first, in this order (018 adds more columns after them; db18 checks those)
  assert.equal(root(`select string_agg(attname::text, ',' order by attnum) from pg_attribute where attrelid = 'public.scholar_directory'::regclass and attnum between 1 and 9 and not attisdropped`),
    'id,display_name,qualifications,specialties,bio,verified,answers_count,followers_count,avatar_path');
  assert.equal(root(`select has_table_privilege('anon','public.scholar_directory','select') and not has_table_privilege('anon','public.scholar_directory','insert')`), 't');
  assert.equal(root(`select provolatile::text || prosecdef::text || array_to_string(proconfig, ';') from pg_proc where oid = 'public.scholar_photo_visible(text)'::regprocedure`), 'struesearch_path=public, pg_temp');
});
