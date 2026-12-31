// Real-PostgreSQL tests for supabase/migrations/031_wallpapers.sql and 032_wallpapers_privacy.sql: the photo wallpaper gallery.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { sqlSync } from './lib/db.mjs';

const U = { a1: '31e00000-0000-4000-8000-0000000000a1', u1: '31e00000-0000-4000-8000-000000000001', u2: '31e00000-0000-4000-8000-000000000002' };
const run = script => sqlSync(script, { sep: '|' }), root = q => run(q + ';');
const as = (who, q, role = 'authenticated') => run(`begin;\nset local role ${role}; select set_config('request.jwt.claims', '${JSON.stringify(who ? { sub: U[who], role, aal: 'aal2' } : { role })}', true) \\gset\n${q};\ncommit;`);
const fails = (fn, re) => assert.throws(fn, e => re.test(e.message) || (console.error('unexpected:', e.message), false));
const SHIP = JSON.parse(fs.readFileSync(new URL('../public/data/wallpapers.json', import.meta.url), 'utf8'));
const D = '31d00000-0000-4000-8000-000000000001';   // a draft made by the tests
const P = SHIP.wallpapers[0].id;                   // a shipped, published photo
const draft = (more = '') => root(`delete from wallpapers where id = '${D}'; insert into wallpapers (id, category, title, full_url, thumb_url, width, height${more ? ', ' + more.split('=')[0] : ''}) values ('${D}', 'kaaba', 'Test draft', '/wallpapers/kaaba/test.webp', '/wallpapers/kaaba/test-t.webp', 1440, 2560${more ? ', ' + more.split('=').slice(1).join('=') : ''})`);
const RIGHTS = `source_url = 'https://commons.wikimedia.org/wiki/File:X.jpg', photographer = 'A. Person', license = 'CC BY-SA 4.0', license_url = 'https://creativecommons.org/licenses/by-sa/4.0/', attribution = 'A. Person / CC BY-SA 4.0', rights_verified = true`;

before(() => {
  assert.equal(root(`select to_regclass('public.wallpapers') is not null`), 't', 'migration 031 is applied');
  root('truncate auth.users cascade');
  for (const [k, id] of Object.entries(U)) root(`insert into auth.users(id,email,raw_user_meta_data) values('${id}','${k}@example.test','{"display_name":"${k}"}')`);
  root(`update profiles set role = 'admin' where id = '${U.a1}'`);
});

test('W1: the shipped photos are rows: 20 categories, every photo published with source, photographer and licence', () => {
  assert.equal(root('select count(*) from wallpaper_categories'), '20');
  assert.equal(root('select count(*) from wallpapers where published'), String(SHIP.wallpapers.length));
  assert.equal(root(`select count(*) from wallpapers where not (rights_verified and source_url like 'https://commons.wikimedia.org/%' and photographer <> '' and license is not null and attribution <> '')`), '0');
  assert.equal(root('select count(distinct full_url) = count(*) from wallpapers'), 't', 'no photo twice');
  assert.equal(as(null, 'select count(*) from wallpaper_categories', 'anon'), '20');
});

test('W2: everybody reads published photos; a draft only the admin; only the admin writes', () => {
  draft();
  assert.equal(as(null, `select count(*) from wallpapers where id = '${D}'`, 'anon'), '0');
  assert.equal(as('u1', `select count(*) from wallpapers where id = '${D}'`), '0');
  assert.equal(as('a1', `select count(*) from wallpapers where id = '${D}'`), '1');
  assert.equal(as(null, `select count(*) from wallpapers where id = '${P}'`, 'anon'), '1');
  fails(() => as(null, `update wallpapers set title = 'x' where id = '${P}'`, 'anon'), /permission denied/);
  assert.equal(as('u1', `with x as (update wallpapers set title = 'Hacked' where id = '${P}' returning 1) select count(*) from x`), '0');
  fails(() => as('u1', `insert into wallpapers (category, title, full_url, thumb_url, width, height) values ('kaaba', 'x', '/wallpapers/a.webp', '/wallpapers/a.webp', 1440, 2560)`), /row-level security/);
  assert.equal(as('u1', `with x as (delete from wallpapers where id = '${P}' returning 1) select count(*) from x`), '0');
  assert.equal(as('u1', `with x as (update wallpaper_categories set sort_order = 1 returning 1) select count(*) from x`), '0');
  assert.equal(as('a1', `with x as (update wallpaper_categories set sort_order = sort_order returning 1) select count(*) from x`), '20');
});

test('W3: nothing is published without recorded rights - not even by the admin', () => {
  draft();
  fails(() => as('a1', `update wallpapers set published = true where id = '${D}'`), /wallpapers_rights/);
  fails(() => as('a1', `update wallpapers set ${RIGHTS.replace(", attribution = 'A. Person / CC BY-SA 4.0'", '')}, published = true where id = '${D}'`), /wallpapers_rights/);   // CC BY-SA needs the attribution
  fails(() => as('a1', `update wallpapers set ${RIGHTS.replace("'CC BY-SA 4.0', license_url", "'CC BY-NC 4.0', license_url")}, published = true where id = '${D}'`), /wallpapers_rights/);   // not an allowed licence
  fails(() => as('a1', `update wallpapers set ${RIGHTS.replace('rights_verified = true', 'rights_verified = false')}, published = true where id = '${D}'`), /wallpapers_rights/);
  fails(() => as('a1', `update wallpapers set ${RIGHTS.replace("'CC BY-SA 4.0', license_url", "'Own photo', license_url")}, published = true where id = '${D}'`), /wallpapers_rights/);   // own photo needs the permission note
  as('a1', `update wallpapers set ${RIGHTS}, published = true where id = '${D}'`);
  assert.equal(root(`select published and published_at is not null from wallpapers where id = '${D}'`), 't');
  fails(() => as('a1', `update wallpapers set full_url = 'https://evil.example/x.jpg' where id = '${D}'`), /check/);
  fails(() => as('a1', `update wallpapers set photographer = '' where id = '${D}'`), /wallpapers_rights/);
});

test('W4: favourites are private, only of published photos, and go with the account', () => {
  draft(); root('delete from wallpaper_favorites');
  as('u1', `insert into wallpaper_favorites (wallpaper_id) values ('${P}')`);
  assert.equal(as('u1', 'select count(*) from wallpaper_favorites'), '1');
  assert.equal(as('u2', 'select count(*) from wallpaper_favorites'), '0');
  assert.equal(as('a1', 'select count(*) from wallpaper_favorites'), '0', 'not even admins');
  fails(() => as('u1', `insert into wallpaper_favorites (wallpaper_id) values ('${D}')`), /row-level security/);
  fails(() => as('u2', `insert into wallpaper_favorites (user_id, wallpaper_id) values ('${U.u1}', '${SHIP.wallpapers[1].id}')`), /row-level security/);
  fails(() => as(null, `select count(*) from wallpaper_favorites`, 'anon'), /permission denied/);
  as('u1', `delete from wallpaper_favorites where wallpaper_id = '${P}'`);
  assert.equal(root('select count(*) from wallpaper_favorites'), '0');
});

test('W5: views and downloads are counted only by the two functions, only for published photos', () => {
  draft(); root('delete from wallpaper_downloads');
  const n = () => root(`select views || '|' || downloads from wallpapers where id = '${P}'`);
  const [v0, d0] = n().split('|').map(Number);
  as(null, `select wallpaper_seen('${P}')`, 'anon'); as('u1', `select wallpaper_seen('${P}')`);
  as(null, `select wallpaper_downloaded('${P}')`, 'anon'); as('u1', `select wallpaper_downloaded('${P}')`);
  assert.equal(n(), `${v0 + 2}|${d0 + 2}`);
  as('a1', `update wallpapers set views = 999999, downloads = 999999 where id = '${P}'`);
  assert.equal(n(), `${v0 + 2}|${d0 + 2}`, 'counts cannot be set by hand');
  as('u1', `select wallpaper_seen('${D}')`); as('u1', `select wallpaper_downloaded('${D}')`);
  assert.equal(root(`select views || '|' || downloads from wallpapers where id = '${D}'`), '0|0', 'a draft is not counted');
  assert.equal(root('select count(*) from wallpaper_downloads'), '1', 'a guest is counted, but leaves no row (032)');
  assert.equal(as('u1', 'select count(*) from wallpaper_downloads'), '1', 'a member sees only their own downloads');
  fails(() => as('u1', `insert into wallpaper_downloads (wallpaper_id) values ('${P}')`), /permission denied/);
  fails(() => as(null, 'select count(*) from wallpaper_downloads', 'anon'), /permission denied/);
});

test('W6: storage: only admins may upload to the wallpapers bucket', () => {
  assert.equal(root(`select public from storage.buckets where id = 'wallpapers'`), 't');
  fails(() => as('u1', `insert into storage.objects (bucket_id, name, owner) values ('wallpapers', 'x/full.webp', '${U.u1}')`), /row-level security/);
  as('a1', `insert into storage.objects (bucket_id, name, owner) values ('wallpapers', 'y/full.webp', '${U.a1}')`);
  // 032: only the admin can delete a picture (Storage needs the read rule for it) or list the bucket
  assert.equal(as('u1', `with x as (delete from storage.objects where bucket_id = 'wallpapers' returning 1) select count(*) from x`), '0');
  assert.equal(as('u1', `select count(*) from storage.objects where bucket_id = 'wallpapers'`), '0');
  assert.equal(as(null, `select count(*) from storage.objects where bucket_id = 'wallpapers'`, 'anon'), '0');
  assert.equal(as('a1', `with x as (delete from storage.objects where bucket_id = 'wallpapers' and name = 'y/full.webp' returning 1) select count(*) from x`), '1');
  root(`delete from storage.objects where bucket_id = 'wallpapers'`);
  root(`delete from wallpapers where id = '${D}'`);
});

test('W7 (032): who allowed a photo and which admin added it is not public; only admins read the note', () => {
  root(`update wallpapers set permission_note = 'Asked by phone', created_by = '${U.a1}' where id = '${P}'`);
  for (const col of ['permission_note', 'created_by', '*']) {
    fails(() => as(null, `select ${col} from wallpapers where id = '${P}'`, 'anon'), /permission denied/);
    fails(() => as('u1', `select ${col} from wallpapers where id = '${P}'`), /permission denied/);
  }
  assert.equal(as(null, `select title from wallpapers where id = '${P}'`, 'anon'), SHIP.wallpapers[0].title);
  assert.equal(as('a1', `select permission_note from wallpaper_admin_notes() where id = '${P}'`), 'Asked by phone');
  assert.equal(as('u1', 'select count(*) from wallpaper_admin_notes()'), '0');
  fails(() => as(null, 'select count(*) from wallpaper_admin_notes()', 'anon'), /permission denied/);
  as('a1', `update wallpapers set permission_note = 'Letter of 1 May' where id = '${P}'`);   // the admin page writes it as before
  assert.equal(as('a1', `select permission_note from wallpaper_admin_notes() where id = '${P}'`), 'Letter of 1 May');
  root(`update wallpapers set permission_note = null, created_by = null where id = '${P}'`);
});

test('W8 (032): downloads cannot fill the database: nothing stored for guests, one row per photo and day and at most 200 a day for a member', () => {
  root('delete from wallpaper_downloads'); const d0 = Number(root(`select downloads from wallpapers where id = '${P}'`));
  as(null, `select count(wallpaper_downloaded('${P}')) from generate_series(1, 300)`, 'anon');
  assert.equal(root('select count(*) from wallpaper_downloads'), '0');
  as('u1', `select count(wallpaper_downloaded('${P}')) from generate_series(1, 5)`);
  assert.equal(root('select count(*) from wallpaper_downloads'), '1');
  assert.equal(root(`select downloads from wallpapers where id = '${P}'`), String(d0 + 305), 'every download is counted');
  root(`insert into wallpaper_downloads (wallpaper_id, user_id) select '${P}', '${U.u1}' from generate_series(1, 199)`);
  as('u1', `select wallpaper_downloaded('${SHIP.wallpapers[1].id}')`);
  assert.equal(root('select count(*) from wallpaper_downloads'), '200');
  root('delete from wallpaper_downloads');
});
