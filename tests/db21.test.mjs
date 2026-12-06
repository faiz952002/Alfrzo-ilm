// Real-PostgreSQL tests for supabase/migrations/021_search.sql: global search. Only public content is ever found
// (private / pending / rejected questions, hidden answers, drafts and suspended scholars never), anonymous askers stay
// anonymous, Hindi / Urdu / Arabic / English spellings match, scholar city discovery, limits, and speed on 50 000 questions.
// Disposable test database only - every query goes through the guard (tests/lib/db-guard.sh) via tests/lib/db.mjs.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { sqlSync } from './lib/db.mjs';

const U = { admin: '21e00000-0000-4000-8000-0000000000ad', s1: '21e00000-0000-4000-8000-0000000000a1', s2: '21e00000-0000-4000-8000-0000000000a2',
  s3: '21e00000-0000-4000-8000-0000000000a3', s4: '21e00000-0000-4000-8000-0000000000a4',
  u1: '21e00000-0000-4000-8000-000000000001', u2: '21e00000-0000-4000-8000-000000000002' };
const Q = n => `21e00000-0000-4000-8000-00000000f${String(n).padStart(3, '0')}`;
const run = script => sqlSync(script, { sep: '|' });
const root = q => run(q + ';');
const pre = who => who === 'anon' ? 'set local role anon;'
  : `set local role authenticated; select set_config('request.jwt.claims', '${JSON.stringify({ sub: U[who], role: 'authenticated' })}', true) \\gset`;
const as = (who, q) => run(`begin;\n${pre(who)}\n${q};\ncommit;`);
const fails = (fn, re) => assert.throws(fn, e => re.test(e.message) || (console.error('unexpected:', e.message), false));
const lit = s => `'${s.replace(/'/g, "''")}'`;
const ids = (who, q) => { const r = as(who, q); return r ? r.split('\n').sort() : []; };
const qs = (who, term, extra = '') => ids(who, `select id from search_questions(${lit(term)}${extra})`);
let CAT, CAT2, GROUP;

before(() => {
  assert.equal(root(`select to_regprocedure('public.search_norm(text)') is not null`), 't', 'migration 021 is applied');
  root(`truncate auth.users cascade; truncate audit_logs restart identity cascade`);
  for (const [k, id] of Object.entries(U)) root(`insert into auth.users(id,email,raw_user_meta_data) values('${id}','${k}@example.test','{"display_name":"${k.toUpperCase()}"}')`);
  root(`update profiles set role='admin' where id='${U.admin}'`);
  root(`update profiles set display_name='Maulana Abdullah Qasmi' where id='${U.s1}'; update profiles set display_name='Mufti Zubair' where id='${U.s2}';
        update profiles set display_name='Suspended Scholar Lucknow' where id='${U.s3}'; update profiles set display_name='Unverified Scholar Lucknow' where id='${U.s4}'`);
  root(`update profiles set default_anonymous = false where id in ('${U.u1}')`);
  root(`update profiles set role='scholar' where id in ('${U.s1}','${U.s2}','${U.s3}','${U.s4}');
        insert into scholars(id,verified,verified_at,specialties,bio,languages) values
        ('${U.s1}',true,now(),'{Fiqh,Zakat}','Teaches fiqh of zakat and inheritance','{Urdu,Hindi}'),
        ('${U.s2}',true,now(),'{Hadith}','Hadith studies','{Arabic,English}'),
        ('${U.s3}',true,now(),'{Fiqh}','','{Urdu}'),
        ('${U.s4}',false,null,'{Fiqh}','','{Urdu}')`);
  root(`update scholars set city='Lucknow', state='Uttar Pradesh' where id in ('${U.s1}','${U.s3}','${U.s4}'); update scholars set city='Hyderabad', state='Telangana' where id='${U.s2}'`);
  root(`update profiles set suspended = true where id='${U.s3}'`);
  GROUP = root(`select id from categories where is_group order by sort_order, id limit 1`);
  CAT = root(`select id from categories where parent_id=${GROUP} and active order by sort_order, id limit 1`);
  CAT2 = root(`select id from categories where not is_group and active and coalesce(parent_id,0)<>${GROUP} order by sort_order, id limit 1`);
  const ins = (n, who, title, body, extra = {}) => root(`insert into questions(id,user_id,category_id,title,body,is_anonymous,visibility) values
    ('${Q(n)}','${U[who]}',${extra.cat || CAT},${lit(title)},${lit(body)},${extra.anon ? 'true' : 'false'},'${extra.vis || 'public'}')`);
  ins(1, 'u1', 'Zakat on gold jewellery', 'How is zakat counted on gold kept at home?');
  ins(2, 'u2', 'Question about prayer times', 'Is it fine to pray late?', { anon: true });
  ins(3, 'u1', 'Private zakat question', 'zakat private details', { vis: 'private' });
  ins(4, 'u1', 'Pending zakat question', 'zakat waiting for review');
  ins(5, 'u2', 'Rejected zakat question', 'zakat rejected one');
  ins(6, 'u1', 'ज़कात का हिसाब कैसे करें', 'सोने पर ज़कात कितनी है?', { cat: CAT2 });
  ins(7, 'u2', 'نماز کی قضا', 'الصَّلَاة کے بارے میں سوال', { cat: CAT2 });
  ins(8, 'u1', 'Ayat al-Kursi meaning', 'What does it say?');
  ins(9, 'u2', '50% discount 100_percent', 'a title with LIKE characters');
  root(`update questions set status='open' where id in ('${Q(1)}','${Q(2)}','${Q(3)}','${Q(6)}','${Q(7)}','${Q(8)}','${Q(9)}'); update questions set status='rejected' where id='${Q(5)}'`);
  root(`insert into answers(question_id,scholar_id,body,quran_refs,hadith_refs,status) values
        ('${Q(2)}','${U.s1}','Pray on time; delay without reason is disliked. Zakat is a separate duty.','Surah An-Nisa 4:103','Sahih Bukhari 527','published'),
        ('${Q(8)}','${U.s2}','It describes the greatness of Allah.','Surah Al-Baqarah ٢:٢٥٥','','published'),
        ('${Q(1)}','${U.s2}','Hidden answer about secretword','','Hidden hadith ref','published'),
        ('${Q(3)}','${U.s1}','Answer on the private question with privword','Surah At-Tawbah 9:60','','published')`);
  root(`update answers set status='hidden' where body like 'Hidden answer%'`);
  root(`insert into articles(author_id,category_id,title,summary,body,lang,status) values
        ('${U.s1}',${CAT},'Zakat guide for families','Short guide','Zakat basics: the nisab, the lunar year and who may receive it, explained simply.','en','published'),
        ('${U.s1}',${CAT},'Draft zakat notes','draft','zakat draft body text here, not finished yet and not for anyone to read.','en','draft')`);
});

test('M021-1: only public content is found; private / pending / rejected / hidden / draft never - not even for their owner or an admin', () => {
  for (const who of ['anon', 'u1', 'u2', 'admin']) {
    assert.deepEqual(qs(who, 'zakat'), [Q(1), Q(2)].sort(), `questions for ${who}`);
    assert.equal(as(who, `select count(*) from search_articles('zakat')`), '1', `articles for ${who}`);
    assert.equal(as(who, `select count(*) from search_questions('secretword')`), '0', 'a hidden answer is not searched');
    assert.equal(as(who, `select count(*) from search_refs('Hidden hadith')`), '0');
    assert.equal(as(who, `select count(*) from search_questions('privword')`), '0', 'an answer on a private question is not searched');
    assert.equal(as(who, `select count(*) from search_refs('Tawbah')`), '0');
  }
  // a match only in the answer is found, with the answer's words; the anonymous asker stays anonymous
  assert.equal(as('anon', `select coalesce(asker_name,'(anon)')||'|'||coalesce(answer_excerpt like 'Pray on time%', false) from search_questions('prayer')`), '(anon)|false');
  assert.equal(as('anon', `select coalesce(asker_name,'(anon)')||'|'||coalesce(answer_excerpt like 'Pray on time%', false) from search_questions('disliked')`), '(anon)|true');
  assert.equal(as('anon', `select asker_name from search_questions('gold jewellery')`), 'U1');
  // scholars: unverified and suspended never; the directory itself is unchanged for them
  assert.deepEqual(ids('anon', `select display_name from search_scholars(null, 'Lucknow')`), ['Maulana Abdullah Qasmi']);
  assert.equal(as('anon', `select count(*) from search_scholars('Scholar Lucknow')`), '0');
});

test('M021-2: Hindi, Urdu, Arabic and English spellings match (nukta, harakat, letter forms, digits, case)', () => {
  assert.deepEqual(qs('anon', 'जकात'), [Q(6)], 'without nukta');
  assert.deepEqual(qs('anon', 'ज़कात'), [Q(6)], 'with nukta');
  assert.deepEqual(qs('anon', 'سونے'), [], 'a word that is not there');
  assert.deepEqual(qs('anon', 'الصلاة'), [Q(7)], 'Arabic without harakat finds text with harakat');
  assert.deepEqual(qs('anon', 'نماز كي'), [Q(7)], 'Arabic kaf / ye typed, Urdu letters stored');
  assert.deepEqual(qs('anon', 'ZAKAT ON GOLD'), [Q(1)]);
  assert.equal(as('anon', `select count(*) from search_refs('2:255')`), '1', 'Arabic-Indic digits stored, Latin digits typed');
  assert.equal(as('anon', `select count(*) from search_refs('٤:١٠٣')`), '1', 'and the other way round');
  // words in any order, all required
  assert.deepEqual(qs('anon', 'gold zakat'), [Q(1)]);
  assert.deepEqual(qs('anon', 'gold prayer'), []);
});

test('M021-3: Quran / Hadith references (from published answers on public questions only), by kind', () => {
  assert.equal(as('anon', `select question_id||'|'||quran_refs||'|'||coalesce(hadith_refs,'-')||'|'||scholar_name from search_refs('Nisa')`), `${Q(2)}|Surah An-Nisa 4:103|Sahih Bukhari 527|MAULANA ABDULLAH QASMI`.replace('MAULANA ABDULLAH QASMI', 'Maulana Abdullah Qasmi'));
  assert.equal(as('anon', `select count(*) from search_refs('Bukhari', 'quran')`), '0');
  assert.equal(as('anon', `select count(*) from search_refs('Bukhari', 'hadith')`), '1');
  assert.equal(as('anon', `select coalesce(hadith_refs,'-') from search_refs('Nisa', 'quran')`), '-', 'only the asked kind is returned');
  assert.equal(as('anon', `select count(*) from search_refs('Surah')`), '2');
  fails(() => as('anon', `select * from search_refs('Surah', 'tafsir')`), /BAD_KIND/);
});

test('M021-4: scholar discovery by city, state, language, availability, rating; a near spelling of a name; city rules', () => {
  assert.deepEqual(ids('anon', `select display_name from search_scholars(null, 'lucknow')`), ['Maulana Abdullah Qasmi'], 'city in any case');
  assert.deepEqual(ids('anon', `select display_name from search_scholars(null, null, 'telangana')`), ['Mufti Zubair']);
  assert.deepEqual(ids('anon', `select display_name from search_scholars('zakat')`), ['Maulana Abdullah Qasmi'], 'specialty');
  assert.deepEqual(ids('anon', `select display_name from search_scholars('Hyderabad')`), ['Mufti Zubair'], 'a city typed as words');
  assert.deepEqual(ids('anon', `select display_name from search_scholars(null, p_lang => 'arabic')`), ['Mufti Zubair']);
  assert.deepEqual(ids('anon', `select display_name from search_scholars('Abdulah')`), ['Maulana Abdullah Qasmi'], 'near spelling');
  assert.equal(as('anon', `select count(*) from search_scholars(null, p_available => true)`), '0');
  assert.equal(as('anon', `select count(*) from search_scholars(null, p_min_rating => 4)`), '0');
  assert.equal(as('anon', `select count(*) from search_scholars()`), '2', 'no filter: every listed scholar');
  assert.equal(as('anon', `select string_agg(city||'/'||state||'/'||scholars, ',' order by city) from scholar_cities()`), 'Hyderabad/Telangana/1,Lucknow/Uttar Pradesh/1',
    'the suspended and the unverified scholar are not counted');
  assert.equal(as('anon', `select city from scholar_directory where id='${U.s1}'`), 'Lucknow');
  // a scholar edits their own city only; no digits, links or e-mails; visitors cannot write
  as('s2', `update scholars set city='Secunderabad' where id='${U.s2}'`);
  assert.equal(root(`select city from scholars where id='${U.s2}'`), 'Secunderabad');
  as('s2', `update scholars set city='Hacked' where id='${U.s1}'`);
  assert.equal(root(`select city from scholars where id='${U.s1}'`), 'Lucknow', 'another scholar is not changed');
  fails(() => as('s2', `update scholars set city='Call 9876543210' where id='${U.s2}'`), /check constraint/);
  fails(() => as('s2', `update scholars set city='x.com/me' where id='${U.s2}'`), /check constraint/);
  fails(() => as('s2', `update scholars set verified=false where id='${U.s2}'`), /permission denied/);
  fails(() => as('anon', `update scholars set city='X' where id='${U.s2}'`), /permission denied/);
  as('s2', `update scholars set city='Hyderabad' where id='${U.s2}'`);
});

test('M021-5: categories, articles, search_all counts, sorting, paging, LIKE characters, limits', () => {
  const all = JSON.parse(as('anon', `select search_all('zakat', 3)`));
  assert.equal(all.questions_n, 2); assert.equal(all.articles_n, 1); assert.equal(all.scholars_n, 1);
  assert.equal(all.questions.length, 2); assert.ok(!('bio' in all.scholars[0]));
  assert.ok(all.categories_n >= 1, 'the Zakat category');
  assert.ok(JSON.parse(as('anon', `select search_all('Zakaat', 3)`)).categories_n >= 1, 'a near spelling of a category');
  // the title match ranks first; newest; paging keeps the total
  assert.equal(as('anon', `select id from search_questions('zakat') limit 1`), Q(1));
  assert.equal(as('anon', `select string_agg(total::text, ',') from search_questions('zakat', p_limit => 1, p_offset => 1)`), '2');
  assert.equal(as('anon', `select count(*) from search_questions('zakat', p_category => ${GROUP})`), '2', 'a group includes its subcategories');
  assert.equal(as('anon', `select count(*) from search_questions('zakat', p_status => 'answered')`), root(`select count(*) from questions where id in ('${Q(1)}','${Q(2)}') and status='answered'`));
  assert.equal(as('anon', `select count(*) from search_questions('zakat', p_status => 'rejected')`), '0');
  // % and _ are plain characters
  assert.deepEqual(qs('anon', '50%'), [Q(9)]);
  assert.deepEqual(qs('anon', '%%'), []);
  assert.deepEqual(qs('anon', '100_p'), [Q(9)]);
  assert.deepEqual(qs('anon', `o'brien`), []);
  for (const bad of [`'z'`, `''`, `repeat('a', 101)`, 'null']) fails(() => as('anon', `select * from search_questions(${bad})`), /BAD_QUERY/);
  fails(() => as('anon', `select * from search_questions('zakat', p_limit => 51)`), /BAD_RANGE/);
  fails(() => as('anon', `select * from search_questions('zakat', p_offset => 1001)`), /BAD_RANGE/);
  fails(() => as('anon', `select search_all('zakat', 11)`), /BAD_RANGE/);
  fails(() => as('anon', `select * from search_scholars('x')`), /BAD_QUERY/);
});

test('M021-6: read-only, caller\'s rights, nothing recorded; health of the functions', () => {
  assert.equal(root(`select string_agg(proname||':'||provolatile::text||':'||prosecdef, ',' order by proname) from pg_proc
                     where pronamespace='public'::regnamespace and (proname like 'search\\_%' or proname='scholar_cities')`),
    'scholar_cities:s:false,search_all:s:false,search_articles:s:false,search_categories:s:false,search_norm:i:false,search_questions:s:false,search_refs:s:false,search_scholars:s:false,search_terms:i:false');
  const before = root(`select (select count(*) from audit_logs)||'|'||(select count(*) from pg_stat_user_tables where schemaname='public')`);
  as('u1', `select search_all('zakat', 3)`); as('anon', `select search_all('gold', 3)`);
  assert.equal(root(`select (select count(*) from audit_logs)||'|'||(select count(*) from pg_stat_user_tables where schemaname='public')`), before, 'no row written, no table added');
});

test('M021-7: speed - 50 000 public questions: the trigram index is used and a search takes well under a second', () => {
  // bulk rows straight into the table (the per-person question limit and other row triggers are skipped for this load only)
  run(`begin; set local session_replication_role = replica;
        insert into questions(user_id,category_id,title,body,visibility,status)
        select '${U.u2}', ${CAT}, 'Question number ' || i || ' about ' || (array['salah','sawm','hajj','nikah','talaq','wudu'])[1 + i % 6],
               md5(i::text) || ' ' || md5((i * 7)::text), 'public', 'open' from generate_series(1, 50000) i;
        insert into questions(id,user_id,category_id,title,body,visibility,status) values ('${Q(99)}','${U.u2}',${CAT},'Needle question','findmeuniqueword here','public','open');
        commit;`);
  root(`update questions set status='open' where status='pending_review'; analyze questions; analyze answers`);
  const plan = as('anon', `explain select * from question_feed f where public.search_norm(coalesce(f.title, '') || ' ' || coalesce(f.body, '')) like '%findmeuniqueword%'`);
  assert.match(plan, /questions_search_idx/);
  const t0 = Date.now();
  assert.deepEqual(qs('anon', 'findmeuniqueword'), [Q(99)]);
  const ms = Date.now() - t0;
  // database time as PostgreSQL measures it (EXPLAIN ANALYZE "Execution Time")
  const exec = q => Number(JSON.parse(as('anon', `explain (analyze, format json) ${q}`))[0]['Execution Time']);
  const db = exec(`select * from search_questions('findmeuniqueword')`);
  console.log(`# search in 50 000 questions: ${ms} ms round trip (incl. psql start), ${db.toFixed(1)} ms in the database`);
  assert.ok(db < 300, `database time ${db} ms`);
  assert.equal(as('anon', `select total from search_questions('hajj') limit 1`), '8334', 'every question with the word (i % 6 = 3)');
  // a common word (8 334 matches, ranked and counted): still fast enough for typing
  const common = exec(`select * from search_questions('hajj')`);
  const all = exec(`select search_all('hajj', 4)`);
  const sugg = exec(`select search_all('findmeuniqueword', 4)`);
  console.log(`# suggestions for a rare word: search_all ${sugg.toFixed(1)} ms in the database`);
  console.log(`# common word: search_questions ${common.toFixed(1)} ms, search_all ${all.toFixed(1)} ms in the database`);
  assert.ok(common < 1500 && all < 2500, `common word ${common} / ${all} ms`);
  root(`delete from questions where user_id='${U.u2}' and title like 'Question number %'`);
});
