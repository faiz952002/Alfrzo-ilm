// Real-PostgreSQL tests for supabase/migrations/017_articles.sql: who may write, review, read and save articles.
// Disposable test database only - every query goes through the guard (tests/lib/db-guard.sh) via tests/lib/db.mjs.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { sqlSync } from './lib/db.mjs';

const U = { admin: '17e00000-0000-4000-8000-0000000000ad', s1: '17e00000-0000-4000-8000-0000000000a1', s2: '17e00000-0000-4000-8000-0000000000a2',
  u1: '17e00000-0000-4000-8000-000000000001', u2: '17e00000-0000-4000-8000-000000000002' };
const run = script => sqlSync(script, { sep: '|' });
const root = q => run(q + ';');
const pre = who => who === 'anon' ? 'set local role anon;'
  : `set local role authenticated; select set_config('request.jwt.claims', '${JSON.stringify({ sub: U[who], role: 'authenticated' })}', true) \\gset`;
const as = (who, q) => run(`begin;\n${pre(who)}\n${q};\ncommit;`);
const fails = (fn, re) => assert.throws(fn, e => re.test(e.message) || (console.error('unexpected:', e.message), false));
const BODY = 'Zakat is due once a year on savings above the nisab. This article explains how to work it out step by step.';
let quran, zakat, group;
const write = (who, title = 'How to calculate zakat', extra = '') =>
  as(who, `insert into articles(category_id,title,summary,body${extra ? ',status' : ''}) values (${zakat},'${title}','Short summary','${BODY}'${extra ? `,'${extra}'` : ''}) returning id`);
const st = id => root(`select status from articles where id='${id}'`);
const feed = (who, id) => as(who, `select count(*) from article_feed where id='${id}'`);

before(() => {
  assert.equal(root(`select to_regclass('public.articles') is not null`), 't', 'migration 017 is applied');
  root(`truncate auth.users cascade; truncate audit_logs restart identity cascade`);
  for (const [k, id] of Object.entries(U)) root(`insert into auth.users(id,email,raw_user_meta_data) values('${id}','${k}@example.test','{"display_name":"${k.toUpperCase()}"}')`);
  root(`update profiles set role='admin' where id='${U.admin}'`);
  root(`update profiles set role='scholar' where id in ('${U.s1}','${U.s2}'); insert into scholars(id,verified,verified_at) values ('${U.s1}',true,now()), ('${U.s2}',false,null)`);
  zakat = root(`select id from categories where slug='zakat'`); quran = root(`select id from categories where slug='quran'`);
  group = root(`select id from categories where slug='islamic-spirituality'`);
});

let a1;
test('M017-1: only verified scholars and admins write; never under a group; no contact info', () => {
  fails(() => write('anon'), /permission denied/);
  fails(() => write('u1'), /row-level security|NOT_ALLOWED/);
  fails(() => write('s2'), /row-level security|NOT_ALLOWED/);   // not verified
  fails(() => as('s1', `insert into articles(category_id,title,body) values (${group},'Under a group','${BODY}')`), /CATEGORY_IS_GROUP/);
  fails(() => as('s1', `insert into articles(category_id,title,body) values (${zakat},'Call me','${BODY} call 9876543210')`), /CONTACT_INFO/);
  fails(() => as('s1', `insert into articles(category_id,title,body) values (${zakat},'Short','too short')`), /check constraint/);
  a1 = write('s1');
  assert.equal(st(a1), 'draft');
  assert.equal(root(`select author_id from articles where id='${a1}'`), U.s1);
});

test('M017-2: a scholar cannot publish, forge the author, publish date or review note', () => {
  fails(() => write('s1', 'Published straight away', 'published'), /NOT_ALLOWED/);
  fails(() => as('s1', `update articles set status='published' where id='${a1}'`), /NOT_ALLOWED/);
  fails(() => as('s1', `update articles set author_id='${U.s2}' where id='${a1}'`), /permission denied/);
  fails(() => as('s1', `update articles set published_at=now() where id='${a1}'`), /permission denied/);
  as('s1', `update articles set review_note='self approved' where id='${a1}'`);
  assert.equal(root(`select coalesce(review_note,'-') from articles where id='${a1}'`), '-');
  fails(() => as('s1', `insert into articles(category_id,title,body,author_id) values (${zakat},'Somebody else','${BODY}','${U.s2}')`), /permission denied/);
});

test('M017-3: drafts and pending articles are private; published ones are public through article_feed only', () => {
  for (const who of ['anon', 'u1', 's2']) assert.equal(feed(who, a1), '0', who);
  for (const who of ['u1', 's2']) assert.equal(as(who, `select count(*) from articles where id='${a1}'`), '0', who);
  fails(() => as('anon', `select count(*) from articles`), /permission denied/);
  as('s1', `update articles set status='pending' where id='${a1}'`);
  assert.equal(st(a1), 'pending');
  assert.equal(as('admin', `select count(*) from articles where status='pending'`), '1', 'admin sees the queue');
  as('admin', `update articles set status='published', review_note='Good' where id='${a1}'`);
  assert.equal(st(a1), 'published');
  assert.equal(root(`select published_at is not null from articles where id='${a1}'`), 't');
  for (const who of ['anon', 'u1', 's2']) assert.equal(feed(who, a1), '1', who);
  assert.equal(as('anon', `select author_name||'|'||by_admin from article_feed where id='${a1}'`), 'S1|false');
  assert.equal(root(`select action||'|'||(meta->>'to') from audit_logs where action='article_review' order by id desc limit 1`), 'article_review|published');
  fails(() => as('anon', `select review_note from article_feed`), /column .*review_note.* does not exist/);
});

test('M017-4: editing a published article sends it back for review; a hidden one is locked', () => {
  as('s1', `update articles set body='${BODY} Updated with one more example.' where id='${a1}'`);
  assert.equal(st(a1), 'pending'); assert.equal(feed('anon', a1), '0');
  as('admin', `update articles set status='published' where id='${a1}'`);
  as('admin', `update articles set status='hidden', review_note='Needs sources' where id='${a1}'`);
  assert.equal(feed('anon', a1), '0');
  fails(() => as('s1', `update articles set title='Trying again later' where id='${a1}'`), /hidden by an admin/);
  as('admin', `update articles set status='published' where id='${a1}'`);
});

test('M017-5: an admin may publish their own article directly; other users cannot change or delete it', () => {
  const a2 = as('admin', `insert into articles(category_id,title,body,status) values (${quran},'Reading the Quran daily','${BODY}','published') returning id`);
  assert.equal(st(a2), 'published'); assert.equal(as('anon', `select by_admin from article_feed where id='${a2}'`), 't');
  assert.equal(as('s1', `update articles set title='Taken over by s1' where id='${a2}' returning id`), '', 'RLS hides it from other authors');
  assert.equal(as('u1', `delete from articles where id='${a2}' returning id`), '');
  assert.equal(st(a2), 'published');
});

test('M017-6: saves - signed-in users, published only, private to each user, counted in the feed', () => {
  fails(() => as('anon', `insert into article_saves(article_id) values ('${a1}')`), /permission denied/);
  as('u1', `insert into article_saves(article_id) values ('${a1}')`);
  as('u2', `insert into article_saves(article_id) values ('${a1}')`);
  assert.equal(as('u1', `select count(*) from article_saves`), '1', 'each user sees only their own');
  assert.equal(as('anon', `select saves_count from article_feed where id='${a1}'`), '2');
  fails(() => as('u1', `insert into article_saves(user_id,article_id) values ('${U.u2}','${a1}')`), /permission denied/);
  const draft = write('s1', 'A draft nobody can save');
  fails(() => as('u1', `insert into article_saves(article_id) values ('${draft}')`), /NOT_FOUND/);
  as('u1', `delete from article_saves where article_id='${a1}'`);
  assert.equal(as('anon', `select saves_count from article_feed where id='${a1}'`), '1');
});

test('M017-7: a suspended author: articles leave the feed, no new writing', () => {
  root(`update profiles set suspended=true where id='${U.s1}'`);
  assert.equal(feed('anon', a1), '0');
  fails(() => write('s1', 'Writing while suspended'), /SUSPENDED|row-level security|NOT_ALLOWED/);
  root(`update profiles set suspended=false where id='${U.s1}'`);
  assert.equal(feed('anon', a1), '1');
});

test('M017-8: the author deletes their own article; saves go with it', () => {
  const a3 = write('s1', 'An article to delete');
  as('s1', `delete from articles where id='${a3}'`);
  assert.equal(root(`select count(*) from articles where id='${a3}'`), '0');
  assert.equal(root(`select count(*) from article_saves where article_id='${a3}'`), '0');
});
