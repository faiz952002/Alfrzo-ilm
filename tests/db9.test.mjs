// Real-PostgreSQL tests for supabase/migrations/010_contact_info_digits.sql (database side).
//   main   = disposable database built 001-010 (by tests/run-db-tests.sh)
//   m_b009 = disposable database built 001-009: the REAL migration-001 behaviour (baseline)
// Everything goes through the database guard. Browser-side equality is in tests/contact.test.mjs.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sqlSync } from './lib/db.mjs';
import { fuzzStrings } from './lib/fuzz.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const spec = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/contact_info_cases.json'), 'utf8'));
const scripts = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/digit_scripts.json'), 'utf8')).scripts;
const ZEROS = scripts.map(s => parseInt(s.zero.slice(2), 16));
const ALL_DIGITS = ZEROS.flatMap(z => Array.from({ length: 10 }, (_, i) => String.fromCodePoint(z + i))).join('');
const lit = t => { assert.ok(!t.includes('$c$')); return `$c$${t}$c$`; };
const q = (key, sql) => sqlSync(sql, { key, sep: '|' });
const check = (key, texts) => {   // contains_contact_info for many texts in one guarded call
  const out = q(key, texts.map((t, i) => `select ${i}, public.contains_contact_info(${lit(t)});`).join('\n')).split('\n');
  const r = new Array(texts.length); for (const l of out) { const [i, v] = l.split('|'); r[+i] = v === 't'; } return r;
};
const PROPS = `select l.lanname, p.provolatile, p.proisstrict, p.prosecdef, p.proparallel, coalesce(array_to_string(p.proconfig, ','), '(none)'),
                      coalesce(p.proacl::text, '(default)'), pg_get_function_identity_arguments(p.oid), format_type(p.prorettype, null), md5(p.prosrc)
                 from pg_proc p join pg_language l on l.oid = p.prolang where p.oid = 'public.contains_contact_info(text)'::regprocedure;`;

before(() => {
  const r = spawnSync('bash', [path.join(ROOT, 'tests/reset-db.sh'), 'm_b009', '009'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});

test('B0: every case\'s "baseline" is the real answer of migration 001 (database built up to 009)', () => {
  assert.equal(q('m_b009', "select to_regprocedure('public.normalize_digits(text)') is null;"), 't', 'baseline database has no 010');
  const got = check('m_b009', spec.cases.map(c => c.text));
  const wrong = spec.cases.filter((c, i) => got[i] !== c.baseline).map(c => `${JSON.stringify(c.text)} baseline ${c.baseline}, 001 says ${!c.baseline}`);
  assert.deepEqual(wrong, [], 'fixture baseline does not match the real 001 function');
  assert.equal(spec.cases.length, 112);
});

test('N3-N6 (database): after 010 every case gives its "contact" answer', () => {
  const got = check('main', spec.cases.map(c => c.text));
  const wrong = spec.cases.filter((c, i) => got[i] !== c.contact).map(c => `${c.group}: ${JSON.stringify(c.text)} expected ${c.contact}`);
  assert.deepEqual(wrong, []);
  const changed = spec.cases.filter(c => c.baseline !== c.contact);
  assert.ok(changed.every(c => c.baseline === false && c.contact === true), '010 only ADDS detections, it never removes one');
  for (const g of ['false_positive', 'script_nine_digits']) assert.ok(spec.cases.filter(c => c.group === g).every(c => !c.contact), `${g} stays false`);
});

test('B1: wherever none of the 120 digits occurs, 010 answers exactly like 001 (cases + 1,000 fuzz strings)', () => {
  const plain = [...spec.cases.map(c => c.text), ...fuzzStrings(1000, 20261129, { withScriptDigits: false })].filter(t => ![...t].some(ch => ALL_DIGITS.includes(ch)));
  assert.ok(plain.length > 1000);
  assert.deepEqual(check('main', plain), check('m_b009', plain));
});

test('N1 / N2 (database): normalize_digits maps all 120 digits; its translate string is exactly the fixture\'s list', () => {
  const rows = q('main', ZEROS.flatMap((z, s) => Array.from({ length: 10 }, (_, i) => `select ${s * 10 + i}, public.normalize_digits(${lit(String.fromCodePoint(z + i))});`)).join('\n')).split('\n');
  assert.equal(rows.length, 120);
  for (const r of rows) { const [n, v] = r.split('|'); assert.equal(v, String(Number(n) % 10), `digit ${n}`); }
  const src = q('main', "select prosrc from pg_proc where oid = 'public.normalize_digits(text)'::regprocedure;");
  const m = /translate\(t, '([^']*)', '([^']*)'\)/.exec(src);
  assert.ok(m, 'translate(...) found'); assert.equal(m[1], ALL_DIGITS); assert.equal(m[2], '0123456789'.repeat(12));
  assert.equal(q('main', `select public.normalize_digits(${lit('abc ٫ ,/ ＡＢＣ ａｌｉ x')});`), 'abc ٫ ,/ ＡＢＣ ａｌｉ x', 'letters and other symbols untouched');
});

test('N9 / N10: contains_contact_info keeps every property and its ACL; normalize_digits is internal and pinned', () => {
  const before = q('m_b009', PROPS).split('|'), after = q('main', PROPS).split('|');
  assert.equal(before[9], '2a14311f7a4aaf2acd4bbe73af2cd404', 'baseline is the 001 body');
  assert.notEqual(after[9], before[9], 'only the body changed');
  assert.deepEqual(after.slice(0, 9), before.slice(0, 9), 'language, volatility, strict, security, parallel, config, ACL, arguments, return type');
  assert.equal(q('main', `select l.lanname, p.provolatile::text, p.proisstrict, p.proparallel::text, p.prosecdef, array_to_string(p.proconfig, ','), p.proacl::text
                          from pg_proc p join pg_language l on l.oid = p.prolang where p.oid = 'public.normalize_digits(text)'::regprocedure;`),
    'sql|i|t|s|f|search_path=pg_catalog, pg_temp|{postgres=X/postgres,service_role=X/postgres}');
  for (const r of ['anon', 'authenticated'])
    for (const f of ['normalize_digits(text)', 'contains_contact_info(text)'])
      assert.equal(q('main', `select has_function_privilege('${r}', 'public.${f}', 'execute');`), 'f', `${r} ${f}`);
  assert.equal(q('main', 'select public.normalize_digits(null) is null and public.contains_contact_info(null) is null;'), 't');
  // the 10 functions that call contains_contact_info were not changed by 010 (same source as in the 009 database)
  const deps = "select string_agg(p.proname || ':' || md5(p.prosrc), ',' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f' and p.proname <> 'contains_contact_info' and p.prosrc like '%contains_contact_info%';";
  // 015 deliberately rewrote reels_before_insert (new reels start 'pending'); its contact check is still proven by N8 below
  // 017 / 018 / 019 / 023 / 030 added new callers (not in the 009 database); their contact checks are proven by db17 / db18 / db19 / db23 / db30
  const newer = ['articles_before_write:', 'scholar_reviews_before_write:', 'scholars_profile_check:', 'call_request_create:', 'scholar_applications_profile_check:', 'consultation_note_save:'];
  const isNew = x => newer.some(n => x.startsWith(n));
  const skip015 = s => s.split(',').filter(x => !x.startsWith('reels_before_insert:') && !isNew(x)).join(',');
  const d0 = q('m_b009', deps), d1 = q('main', deps);
  assert.equal(skip015(d1), skip015(d0)); assert.equal(d1.split(',').filter(x => !isNew(x)).length, 10);
});

// ---------------------------------------------------------------- N8: the 10 real input paths
const U = { cli: 'e9000000-0000-4000-8000-000000000001', sch: 'e9000000-0000-4000-8000-0000000000a1', app: 'e9000000-0000-4000-8000-000000000002' };
const pre = who => `set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${U[who]}","role":"authenticated"}', true) \\gset\n`;
const as = (who, sql) => q('main', `begin;\n${pre(who)}\n${sql};\ncommit;`);
const refused = (fn, what) => assert.throws(fn, e => /CONTACT_INFO/.test(e.message) || (console.error('unexpected:', e.message), false), what);
const PHONE = 'मेरा नंबर ९८७६५४३२१० है', ARABIC = 'رقمي ٩٨٧٦٥٤٣٢١٠', TAMIL = '௯௮௭௬௫ ௪௩௨௧௦';

test('N8: all 10 functions that use contains_contact_info refuse script-digit phone numbers on their real input paths', () => {
  q('main', `truncate auth.users cascade;`);
  q('main', `insert into auth.users(id,email,raw_user_meta_data) values ('${U.cli}','cli@example.test','{"display_name":"CLI"}'),('${U.sch}','sch@example.test','{"display_name":"SCH"}'),('${U.app}','app@example.test','{"display_name":"APP"}');
             update profiles set role='scholar' where id='${U.sch}'; insert into scholars(id,verified,verified_at) values ('${U.sch}',true,now());`);
  const cat = q('main', "select id from categories where slug='zakat';");
  // 1 questions_before_insert
  refused(() => as('cli', `insert into questions(user_id,category_id,title,body) values ('${U.cli}',${cat},'Is zakat due on gold jewellery?',${lit(PHONE)})`), 'questions');
  const qid = q('main', `insert into questions(user_id,category_id,title,body) values ('${U.cli}',${cat},'Is zakat due on gold jewellery?','details') returning id;`);
  q('main', `update questions set status = 'open' where id = '${qid}';`);   // as a moderator would (the insert trigger sets pending_review)
  // 2 answers_before_insert, 3 answers_before_update
  refused(() => as('sch', `insert into answers(question_id,scholar_id,body,quran_refs,hadith_refs) values ('${qid}','${U.sch}',${lit('Answer. ' + ARABIC)},'','')`), 'answers insert');
  const aid = as('sch', `insert into answers(question_id,scholar_id,body,quran_refs,hadith_refs) values ('${qid}','${U.sch}','A proper answer text.','Surah 2:255','') returning id`);
  refused(() => as('sch', `update answers set body = ${lit('Updated ' + TAMIL)} where id='${aid}'`), 'answers update');
  // 4 profiles_before_update (display name)
  refused(() => as('cli', `update profiles set display_name = ${lit('Ali ९८७६५४३२१०')} where id = auth.uid()`), 'profile name');
  // 5 scholars_before_update
  refused(() => as('sch', `update scholars set bio = ${lit('Call ' + ARABIC)} where id = auth.uid()`), 'scholar bio');
  // 6 scholar_applications_before_insert
  refused(() => as('app', `insert into scholar_applications(user_id,qualifications,specialties,bio,credentials_note) values ('${U.app}','Alim course',array['zakat'],${lit(PHONE)},'')`), 'scholar application');
  // 7 book_consultation, 8 messages_before_insert
  as('sch', `insert into scholar_services(scholar_id,kind,price_paise,duration_min) values ('${U.sch}','chat',0,30)`);
  const slot = as('sch', `insert into scholar_slots(scholar_id,starts_at) values ('${U.sch}', now() + interval '2 days') returning id`);
  refused(() => as('cli', `select book_consultation('${slot}','chat',${lit(PHONE)})`), 'booking topic');
  const k = as('cli', `select book_consultation('${slot}','chat','Question about inheritance')`);
  const conv = q('main', `select id from conversations where consultation_id='${k}';`);
  refused(() => as('cli', `insert into messages(conversation_id,sender_id,body) values ('${conv}','${U.cli}',${lit(TAMIL)})`), 'chat message');
  // 9 reels_before_insert
  refused(() => as('sch', `insert into reels(scholar_id,video_path,caption,category_id) values ('${U.sch}','${U.sch}/${U.cli}.mp4',${lit('Watch ' + PHONE)},${cat})`), 'reel caption');
  // 10 group_session_create
  refused(() => as('sch', `select group_session_create(${lit('Circle ' + ARABIC)}, now(), 60, 5)`), 'group session title');
  // and ordinary text with dates / amounts / references passes everywhere
  assert.match(as('cli', `insert into questions(user_id,category_id,title,body) values ('${U.cli}',${cat},'Zakat on ₹ ८५,००० savings in सन् २०२४?','सूरह २:२५५, हिजरी १४४५, १५/०८/२०२४') returning id`), /^[0-9a-f-]{36}$/);
});
