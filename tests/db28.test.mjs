// Real-PostgreSQL tests for supabase/migrations/028_library.sql: how often the articles of the library are read.
// Only a number per article and month is kept (nobody's name); the table is closed, visitors reach it through two functions:
// library_read (counts the name of a real article) and library_stats (the totals).
// Disposable test database only - every query goes through the guard (tests/lib/db-guard.sh) via tests/lib/db.mjs.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { sqlSync } from './lib/db.mjs';

const run = script => sqlSync(script, { sep: '|' });
const root = q => run(q + ';');
const as = (role, q) => run(`begin;\nset local role ${role};\n${q};\ncommit;`);
const fails = (fn, re) => assert.throws(fn, e => re.test(e.message) || (console.error('unexpected:', e.message), false));
const stats = role => as(role, `select coalesce(string_agg(slug||':'||reads||':'||recent, ','), '') from library_stats()`);

before(() => { assert.equal(root(`select to_regclass('public.library_reads') is not null`), 't', 'migration 028 is applied'); root('truncate library_reads'); });

test('LB1: visitors and members count an article; everybody sees the totals, most read first', () => {
  assert.equal(stats('anon'), '', 'nothing before anybody has read');
  as('anon', `select library_read('namaz')`); as('anon', `select library_read('namaz')`); as('authenticated', `select library_read('diet')`); as('authenticated', `select library_read('wuzu')`);
  assert.equal(stats('anon'), 'namaz:2:2,diet:1:1,wuzu:1:1'); assert.equal(stats('authenticated'), stats('anon'));
});

test('LB2: a name that is no article is ignored (a group, a wrong name, rubbish)', () => {
  const was = stats('anon');
  for (const x of [`'health-wellness'`, `'no-such-article'`, `''`, `'NAMAZ'`, `'namaz; drop table x'`, `repeat('a', 100000)`, 'null']) as('anon', `select library_read(${x})`);
  assert.equal(stats('anon'), was);
});

test('LB3: "recent" is this month and the last one', () => {
  root(`insert into library_reads(slug, month, reads) values ('diet', date_trunc('month', now() at time zone 'utc')::date - interval '1 month', 4), ('diet', date_trunc('month', now() at time zone 'utc')::date - interval '5 months', 10)`);
  assert.equal(stats('anon'), 'diet:15:5,namaz:2:2,wuzu:1:1');
});

test('LB4: nobody reads or changes the table itself; no column could hold a person', () => {
  for (const r of ['anon', 'authenticated']) for (const q of ['select * from library_reads', `insert into library_reads values ('namaz', '2026-01-01', 5)`, 'update library_reads set reads = 9', 'delete from library_reads']) fails(() => as(r, q), /permission denied/);
  assert.equal(root(`select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_schema = 'public' and table_name = 'library_reads'`), 'slug,month,reads');
});

test('LB5: every article of the library can be counted', () => {
  const all = JSON.parse(gunzipSync(readFileSync(new URL('../public/data/articles/index.json.gz', import.meta.url)))).map(a => a.s);
  root('truncate library_reads');
  as('anon', all.map(s => `select library_read('${s}')`).join(';\n'));
  assert.equal(root('select count(*) from library_reads'), String(all.length), 'a new article needs a topic of the same name, or a place in library_read (028)');
});
