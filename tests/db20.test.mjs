// Real-PostgreSQL tests for supabase/migrations/020_dashboards.sql: the read-only dashboard figures for a scholar
// (own figures and own earnings only) and the admin analytics (admins only, totals only).
// Disposable test database only - every query goes through the guard (tests/lib/db-guard.sh) via tests/lib/db.mjs.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { sqlSync } from './lib/db.mjs';

const U = { admin: '20e00000-0000-4000-8000-0000000000ad', s1: '20e00000-0000-4000-8000-0000000000a1', s2: '20e00000-0000-4000-8000-0000000000a2',
  u1: '20e00000-0000-4000-8000-000000000001', u2: '20e00000-0000-4000-8000-000000000002' };
const K = { k1: '20e00000-0000-4000-8000-00000000c001', k2: '20e00000-0000-4000-8000-00000000c002', k3: '20e00000-0000-4000-8000-00000000c003', k4: '20e00000-0000-4000-8000-00000000c004' };
const run = script => sqlSync(script, { sep: '|' });
const root = q => run(q + ';');
const pre = who => who === 'anon' ? 'set local role anon;'
  : `set local role authenticated; select set_config('request.jwt.claims', '${JSON.stringify({ sub: U[who], role: 'authenticated' })}', true) \\gset`;
const as = (who, q) => run(`begin;\n${pre(who)}\n${q};\ncommit;`);
const json = (who, q) => JSON.parse(as(who, q));
const fails = (fn, re) => assert.throws(fn, e => re.test(e.message) || (console.error('unexpected:', e.message), false));
const cat = () => root(`select id from categories where not is_group and active order by sort_order, id limit 1`);

before(() => {
  assert.equal(root(`select to_regprocedure('public.admin_analytics(integer)') is not null`), 't', 'migration 020 is applied');
  root(`truncate auth.users cascade; truncate audit_logs restart identity cascade; delete from payment_refunds; delete from payments`);
  for (const [k, id] of Object.entries(U)) root(`insert into auth.users(id,email,raw_user_meta_data) values('${id}','${k}@example.test','{"display_name":"${k.toUpperCase()}"}')`);
  root(`update profiles set role='admin' where id='${U.admin}'`);
  root(`update profiles set role='scholar' where id in ('${U.s1}','${U.s2}'); insert into scholars(id,verified,verified_at) values ('${U.s1}',true,now()), ('${U.s2}',true,now())`);
  // s1: two paid consultations (one refunded in full), a free one done, a free one still to come
  root(`insert into consultations(id,user_id,scholar_id,kind,price_paise,duration_min,starts_at,status) values
        ('${K.k1}','${U.u1}','${U.s1}','video',50000,30, now() - interval '2 days','completed'),
        ('${K.k2}','${U.u2}','${U.s1}','audio',30000,15, now() - interval '1 day','cancelled'),
        ('${K.k3}','${U.u1}','${U.s1}','video',0,15, now() + interval '1 day','confirmed'),
        ('${K.k4}','${U.u2}','${U.s1}','audio',0,15, now() - interval '3 days','completed')`);
  root(`insert into payments(user_id,amount_paise,provider,provider_payment_id,status,purpose,ref_id,refunded_paise) values
        ('${U.u1}',50000,'razorpay','pay_k1','paid','consultation','${K.k1}',0),
        ('${U.u2}',30000,'razorpay','pay_k2','refunded','consultation','${K.k2}',30000),
        ('${U.u1}',9900,'razorpay','pay_prem','paid','premium',null,0),
        ('${U.u2}',30000,'razorpay','pay_k2_fail','failed','consultation','${K.k2}',0)`);
  root(`insert into payment_refunds(payment_id,provider_refund_id,amount_paise) select id,'rfnd_k2',30000 from payments where provider_payment_id='pay_k2'`);
  // reviews: one shown, one hidden by an admin
  root(`insert into scholar_reviews(consultation_id,scholar_id,user_id,rating,comment,hidden) values
        ('${K.k1}','${U.s1}','${U.u1}',5,'Very helpful',false), ('${K.k4}','${U.s1}','${U.u2}',2,'rude words',true)`);
  root(`insert into scholar_followers(user_id,scholar_id) values ('${U.u1}','${U.s1}'), ('${U.u2}','${U.s1}'), ('${U.u1}','${U.s2}')`);
  root(`insert into questions(id,user_id,category_id,title,status) values ('20e00000-0000-4000-8000-00000000a001','${U.u1}',${cat()},'What is zakat on gold?','open'),
        ('20e00000-0000-4000-8000-00000000a002','${U.u2}',${cat()},'Is this allowed?','pending_review')`);
  root(`update questions set status='open' where id='20e00000-0000-4000-8000-00000000a001'`);   // as if approved
  root(`insert into answers(question_id,scholar_id,body,status) values ('20e00000-0000-4000-8000-00000000a001','${U.s1}','Zakat is due when the nisab is reached and a year has passed.','published')`);
  // calls: one answered 10-minute call, one missed
  root(`insert into calls(id,video,consultation_id,host_id,status,started_at,ended_at) values
        ('20e00000-0000-4000-8000-0000000ca111',true,'${K.k1}','${U.u1}','ended', now() - interval '2 days', now() - interval '2 days' + interval '10 minutes'),
        ('20e00000-0000-4000-8000-0000000ca222',false,'${K.k3}','${U.u1}','missed', null, null)`);
  root(`insert into call_participants(call_id,user_id,role,status) values
        ('20e00000-0000-4000-8000-0000000ca111','${U.u1}','host','left'), ('20e00000-0000-4000-8000-0000000ca111','${U.s1}','guest','left'),
        ('20e00000-0000-4000-8000-0000000ca222','${U.u1}','host','left'), ('20e00000-0000-4000-8000-0000000ca222','${U.s1}','guest','missed')`);
});

test('M020-1: only signed-in callers may run the functions; a member gets neither scholar nor admin figures', () => {
  for (const q of ['scholar_dashboard_stats(30)', 'scholar_earnings(50,0)', 'admin_analytics(30)']) fails(() => as('anon', `select ${q}`), /permission denied/);
  fails(() => as('u1', `select scholar_dashboard_stats(30)`), /FORBIDDEN/);
  fails(() => as('u1', `select * from scholar_earnings(50,0)`), /FORBIDDEN/);
  fails(() => as('u1', `select admin_analytics(30)`), /FORBIDDEN/);
  fails(() => as('s1', `select admin_analytics(30)`), /FORBIDDEN/, 'a scholar is not an admin');
  // read-only: all three are STABLE, executable by authenticated only
  assert.equal(root(`select string_agg(proname||':'||provolatile::text||':'||prosecdef, ',' order by proname) from pg_proc
                     where proname in ('scholar_dashboard_stats','scholar_earnings','admin_analytics') and pronamespace='public'::regnamespace`),
    'admin_analytics:s:true,scholar_dashboard_stats:s:true,scholar_earnings:s:true');
  assert.equal(root(`select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p
                     where proname in ('scholar_dashboard_stats','scholar_earnings','admin_analytics') and pronamespace='public'::regnamespace`), 'f');
});

test('M020-2: range limits', () => {
  for (const d of [6, 366, 'null']) {
    fails(() => as('s1', `select scholar_dashboard_stats(${d})`), /BAD_RANGE/);
    fails(() => as('admin', `select admin_analytics(${d})`), /BAD_RANGE/);
  }
  for (const [l, o] of [[0, 0], [101, 0], [10, -1], ['null', 0]]) fails(() => as('s1', `select * from scholar_earnings(${l},${o})`), /BAD_RANGE/);
  assert.equal(json('s1', `select scholar_dashboard_stats(7)`).days, 7);
  assert.equal(json('s1', `select scholar_dashboard_stats(365)`).days, 365);
});

test('M020-3: a scholar sees their own figures, with refunds taken off and hidden reviews counted apart', () => {
  const s = json('s1', `select scholar_dashboard_stats(30)`);
  assert.equal(s.reviews, 1, 'the hidden review is not in the public count');
  assert.equal(s.reviews_hidden, 1);
  assert.equal(Number(s.rating_avg), 5);
  assert.deepEqual(s.stars, { 1: 0, 2: 0, 3: 0, 4: 0, 5: 1 });
  assert.equal(s.reviews_new, 2);
  assert.equal(s.followers, 2);
  assert.equal(s.answers, 1); assert.equal(s.answers_new, 1);
  assert.deepEqual(s.consultations, { confirmed: 1, completed: 2, cancelled: 1, waiting_payment: 0 });
  assert.equal(s.upcoming, 1);
  assert.deepEqual(s.calls, { total: 2, answered: 1, missed: 1, minutes: 10 });
  assert.deepEqual(s.money, { received: 80000, refunded: 30000, net: 50000, paid_consultations: 2 }, 'failed payments and premium are not counted');
  // another scholar's figures stay apart
  const o = json('s2', `select scholar_dashboard_stats(30)`);
  assert.equal(o.followers, 1); assert.equal(o.reviews, 0); assert.equal(o.answers, 0); assert.equal(o.calls.total, 0);
  assert.deepEqual(o.money, { received: 0, refunded: 0, net: 0, paid_consultations: 0 });
  // the scholar's own review list (RLS): hidden ones are there and marked; the page never asks for the reviewer
  assert.equal(as('s1', `select string_agg(rating||':'||hidden, ',' order by rating) from scholar_reviews`), '2:true,5:false');
  assert.equal(as('s2', `select count(*) from scholar_reviews`), '0');
});

test('M020-4: earnings list: own paid consultations only, newest first, no client identity, paging', () => {
  assert.equal(as('s1', `select string_agg(amount_paise||':'||refunded_paise||':'||payment_status||':'||consultation_status||':'||kind, ',' order by amount_paise) from scholar_earnings(50,0)`),
    '30000:30000:refunded:cancelled:audio,50000:0:paid:completed:video');
  assert.equal(as('s1', `select count(*) from scholar_earnings(1,0)`), '1');
  assert.equal(as('s1', `select count(*) from scholar_earnings(50,2)`), '0');
  assert.equal(as('s2', `select count(*) from scholar_earnings(50,0)`), '0');
  const cols = root(`select string_agg(a, ',') from (select unnest(proargnames) a from pg_proc where proname='scholar_earnings') x`);
  assert.doesNotMatch(cols, /user|client|name|email|phone/, 'no column names the client');
});

test('M020-5: admin analytics: totals, a day per row, top lists; India time for the first day; suspended admin refused', () => {
  const a = json('admin', `select admin_analytics(30)`);
  assert.equal(a.days, 30); assert.equal(a.timezone, 'Asia/Kolkata');
  assert.equal(a.series.length, 30);
  assert.equal(a.series.at(-1).day, root(`select (now() at time zone 'Asia/Kolkata')::date`));
  const sum = k => a.series.reduce((n, d) => n + Number(d[k]), 0);
  assert.equal(sum('received'), 89900, 'paid and later refunded payments, consultations and premium');
  assert.equal(sum('refunded'), 30000);
  assert.equal(sum('users'), 5); assert.equal(sum('questions'), 2); assert.equal(sum('answers'), 1);
  assert.equal(sum('consultations'), 3, 'cancelled ones are left out');
  assert.equal(sum('calls'), 2); assert.equal(sum('call_minutes'), 10);
  const t = a.totals;
  assert.equal(t.users, 5); assert.equal(t.scholars, 2);
  assert.equal(t.received_consultations, 80000); assert.equal(t.received_premium, 9900); assert.equal(t.refunded, 30000);
  assert.equal(t.questions_asked, 2); assert.equal(t.questions_answered, 1); assert.equal(t.pending_questions, 1);
  assert.equal(a.top_scholars[0].id, U.s1); assert.equal(a.top_scholars[0].answers, 1); assert.equal(a.top_scholars[0].reviews, 1);
  assert.equal(a.top_categories[0].questions, 2);
  // nothing about any one member: no e-mail, no member ids other than scholar ids in the top list
  const text = JSON.stringify(a);
  assert.doesNotMatch(text, /example\.test/);
  for (const k of ['u1', 'u2']) assert.ok(!text.includes(U[k]));
  // the window starts at midnight in India: a payment one minute before is out, one minute after is in
  root(`insert into payments(user_id,amount_paise,provider,provider_payment_id,status,purpose,created_at) values
        ('${U.u1}',111,'razorpay','pay_edge_before','paid','premium', ((now() at time zone 'Asia/Kolkata')::date - 6)::timestamp at time zone 'Asia/Kolkata' - interval '1 minute'),
        ('${U.u1}',222,'razorpay','pay_edge_after','paid','premium', ((now() at time zone 'Asia/Kolkata')::date - 6)::timestamp at time zone 'Asia/Kolkata' + interval '1 minute')`);
  const w = json('admin', `select admin_analytics(7)`);
  assert.equal(w.series[0].received, 222);
  assert.equal(w.totals.received_premium, 9900 + 222);
  root(`delete from payments where provider_payment_id like 'pay_edge%'`);
  // a suspended admin gets nothing
  root(`update profiles set suspended = true where id='${U.admin}'`);
  fails(() => as('admin', `select admin_analytics(30)`), /FORBIDDEN/);
  root(`update profiles set suspended = false where id='${U.admin}'`);
});
