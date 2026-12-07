// Real-PostgreSQL tests for supabase/migrations/022_push.sql: phone / desktop alerts (Web Push).
// A member sees and removes only their own devices, can add one only through push_subscribe (browser push services
// only), never sees the queue; a shared device follows the last sign-in; at most 10 devices; a new notification is
// queued only for members with a device; only the server (service role) takes alerts and drops dead devices.
// Disposable test database only - every query goes through the guard (tests/lib/db-guard.sh) via tests/lib/db.mjs.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { sqlSync } from './lib/db.mjs';

const U = { u1: '22e00000-0000-4000-8000-000000000001', u2: '22e00000-0000-4000-8000-000000000002' };
const run = script => sqlSync(script, { sep: '|' });
const root = q => run(q + ';');
const pre = who => who === 'anon' ? 'set local role anon;' : who === 'service' ? 'set local role service_role;'
  : `set local role authenticated; select set_config('request.jwt.claims', '${JSON.stringify({ sub: U[who], role: 'authenticated' })}', true) \\gset`;
const as = (who, q) => run(`begin;\n${pre(who)}\n${q};\ncommit;`);
const fails = (fn, re) => assert.throws(fn, e => re.test(e.message) || (console.error('unexpected:', e.message), false));
const P256 = 'B' + 'A'.repeat(86), AUTH = 'A'.repeat(22);
const EP = n => `https://fcm.googleapis.com/fcm/send/dev-${n}:APA91b_x-y`;
const sub = (who, ep, p = P256, a = AUTH) => as(who, `select push_subscribe('${ep}', '${p}', '${a}')`);
const count = (q) => root(`select count(*) from ${q}`);

before(() => {
  assert.equal(root(`select to_regprocedure('public.push_claim(integer)') is not null`), 't', 'migration 022 is applied');
  root(`truncate auth.users cascade; truncate audit_logs restart identity cascade`);
  for (const [k, id] of Object.entries(U)) root(`insert into auth.users(id,email,raw_user_meta_data) values('${id}','${k}@example.test','{"display_name":"${k.toUpperCase()}"}')`);
  root(`update profiles set language='en' where id='${U.u2}'`);
});

test('P1: a member adds this device; reads and removes only their own devices', () => {
  sub('u1', EP(1));
  assert.equal(as('u1', `select count(*) from push_subscriptions`), '1');
  assert.equal(as('u2', `select count(*) from push_subscriptions`), '0', 'another member sees nothing');
  as('u2', `delete from push_subscriptions`);
  assert.equal(count(`push_subscriptions where user_id='${U.u1}'`), '1', 'another member cannot remove it');
  as('u1', `delete from push_subscriptions where endpoint='${EP(1)}'`);
  assert.equal(count('push_subscriptions'), '0', 'the owner can');
});

test('P2: visitors get nothing; members cannot write the table directly or read the queue', () => {
  fails(() => as('anon', `select * from push_subscriptions`), /permission denied/);
  fails(() => as('anon', `select push_subscribe('${EP(2)}', '${P256}', '${AUTH}')`), /permission denied/);
  fails(() => as('u1', `insert into push_subscriptions(user_id,endpoint,p256dh,auth) values ('${U.u1}','${EP(2)}','${P256}','${AUTH}')`), /permission denied/);
  sub('u1', EP(2));
  fails(() => as('u1', `update push_subscriptions set user_id='${U.u2}'`), /permission denied/);
  fails(() => as('u1', `select * from push_outbox`), /permission denied/);
  fails(() => as('u1', `select * from push_claim(10)`), /permission denied/);
  fails(() => as('u1', `select push_drop(array[gen_random_uuid()])`), /permission denied/);
  fails(() => as('anon', `select * from push_claim(10)`), /permission denied/);
});

test('P3: only the browsers\' push services are accepted; keys must look like real keys', () => {
  for (const bad of ['https://example.com/push', 'http://fcm.googleapis.com/fcm/send/x', 'https://fcm.googleapis.com.evil.example/x',
    'https://evil.example/fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com/a b', 'https://fcm.googleapis.com/' + 'a'.repeat(1001)]) {
    fails(() => sub('u1', bad), /BAD_PUSH_ENDPOINT/);
  }
  for (const good of ['https://updates.push.services.mozilla.com/wpush/v2/gAAAA', 'https://web.push.apple.com/QGx-ab_c',
    'https://wns2-pn1p.notify.windows.com/w/?token=BQYAAA%3d']) sub('u1', good);
  fails(() => sub('u1', EP(3), 'short'), /check constraint/);
  fails(() => sub('u1', EP(3), P256, 'x'), /check constraint/);
  fails(() => sub('u1', EP(3), P256 + '"; drop', AUTH), /check constraint/);
});

test('P4: a shared device follows the last sign-in; at most 10 devices per member (oldest go)', () => {
  root(`delete from push_subscriptions`);
  sub('u1', EP(4));
  sub('u2', EP(4));
  assert.equal(count(`push_subscriptions where user_id='${U.u1}'`), '0', 'the first member no longer gets this device\'s alerts');
  assert.equal(count(`push_subscriptions where user_id='${U.u2}'`), '1');
  for (let i = 10; i < 22; i++) { sub('u1', EP(i)); root(`select pg_sleep(0.002)`); }
  assert.equal(count(`push_subscriptions where user_id='${U.u1}'`), '10');
  assert.equal(count(`push_subscriptions where endpoint in ('${EP(10)}','${EP(11)}')`), '0', 'the two oldest were removed');
  sub('u1', EP(21));   // the same device again: still one row
  assert.equal(count(`push_subscriptions where endpoint='${EP(21)}'`), '1');
});

test('P5: new notifications are queued only for members with a device; the server takes them with language and devices', () => {
  root(`delete from push_subscriptions where user_id='${U.u1}'; delete from push_outbox`);
  root(`insert into notifications(user_id,type,data,link) values ('${U.u1}','system','{}','/notifications')`);
  assert.equal(count('push_outbox'), '0', 'u1 has no device: nothing queued');
  root(`insert into notifications(user_id,type,data,link) values ('${U.u2}','answer','{"scholar":"Mufti Z"}','#/q/abc')`);
  assert.equal(count('push_outbox'), '1');
  const r = as('service', `select type, link, language, jsonb_array_length(devices), devices->0->>'endpoint', data->>'scholar' from push_claim(50)`);
  assert.equal(r, `answer|#/q/abc|en|1|${EP(4)}|Mufti Z`);
  assert.equal(count('push_outbox'), '0', 'taken alerts leave the queue');
  assert.equal(as('service', `select count(*) from push_claim(50)`), '0', 'nothing is sent twice');
});

test('P6: already-read and stale (> 15 min) alerts are dropped, not sent', () => {
  root(`insert into notifications(user_id,type,data) values ('${U.u2}','system','{}')`);
  root(`update notifications set read = true where user_id='${U.u2}'`);
  root(`insert into notifications(user_id,type,data) values ('${U.u2}','message','{}')`);
  root(`update push_outbox set created_at = now() - interval '20 minutes' where notification_id = (select id from notifications where type='message' and user_id='${U.u2}')`);
  assert.equal(count('push_outbox'), '2');
  assert.equal(as('service', `select count(*) from push_claim(50)`), '0');
  assert.equal(count('push_outbox'), '0');
});

test('P7: the server drops devices the push service reported gone; deleting an account removes its devices', () => {
  const id = root(`select id from push_subscriptions where user_id='${U.u2}' limit 1`);
  assert.equal(as('service', `select push_drop(array['${id}'::uuid])`), '1');
  assert.equal(count(`push_subscriptions where user_id='${U.u2}'`), '0');
  sub('u2', EP(5));
  root(`insert into notifications(user_id,type,data) values ('${U.u2}','system','{}')`);
  root(`delete from auth.users where id='${U.u2}'`);
  assert.equal(count(`push_subscriptions where user_id='${U.u2}'`), '0');
  assert.equal(count('push_outbox'), '0', 'queued alerts go with the notification');
});
