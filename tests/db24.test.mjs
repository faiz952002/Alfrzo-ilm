// Real-PostgreSQL tests for supabase/migrations/024_prayer_reminders.sql: prayer reminders.
// A member saves their own setting only through prayer_reminder_set (checked: place, real time zone, method, Asr,
// prayers, minutes), reads and removes only their own; visitors get nothing; only the server (service role) lists
// the members with reminders AND an alert device (not suspended), with their devices and language.
// Disposable test database only - every query goes through the guard (tests/lib/db-guard.sh) via tests/lib/db.mjs.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { sqlSync } from './lib/db.mjs';

const U = { u1: '24e00000-0000-4000-8000-000000000001', u2: '24e00000-0000-4000-8000-000000000002', u3: '24e00000-0000-4000-8000-000000000003' };
const run = script => sqlSync(script, { sep: '|' });
const root = q => run(q + ';');
const pre = who => who === 'anon' ? 'set local role anon;' : who === 'service' ? 'set local role service_role;'
  : `set local role authenticated; select set_config('request.jwt.claims', '${JSON.stringify({ sub: U[who], role: 'authenticated' })}', true) \\gset`;
const as = (who, q) => run(`begin;\n${pre(who)}\n${q};\ncommit;`);
const fails = (fn, re) => assert.throws(fn, e => re.test(e.message) || (console.error('unexpected:', e.message), false));
const set = (who, { lat = 23.7957, lng = 86.4304, tz = 'Asia/Kolkata', method = 'karachi', asr = 'hanafi', prayers = "array['fajr','isha']", min = 10 } = {}) =>
  as(who, `select prayer_reminder_set(${lat}, ${lng}, '${tz}', '${method}', '${asr}', ${prayers}, ${min})`);
const device = (who, n) => root(`insert into push_subscriptions(user_id,endpoint,p256dh,auth) values ('${U[who]}','https://fcm.googleapis.com/fcm/send/pr-${n}','B${'A'.repeat(86)}','${'A'.repeat(22)}')`);

before(() => {
  assert.equal(root(`select to_regclass('public.prayer_reminders') is not null`), 't', 'migration 024 is applied');
  root(`truncate auth.users cascade; truncate audit_logs restart identity cascade`);
  for (const [k, id] of Object.entries(U)) root(`insert into auth.users(id,email,raw_user_meta_data) values('${id}','${k}@example.test','{"display_name":"${k.toUpperCase()}"}')`);
  root(`update profiles set language='en' where id='${U.u2}'`);
});

test('PR1: a member saves, replaces and removes only their own setting; the place is kept to 2 decimals', () => {
  set('u1');
  assert.equal(as('u1', `select lat||'|'||lng||'|'||tz||'|'||array_to_string(prayers, ',')||'|'||minutes_before from prayer_reminders`), '23.80|86.43|Asia/Kolkata|fajr,isha|10');
  set('u1', { prayers: "array['isha','fajr','isha','dhuhr']", min: 0, asr: 'shafi' });
  assert.equal(as('u1', `select count(*)||'|'||array_to_string(prayers, ',')||'|'||minutes_before||'|'||asr from prayer_reminders group by prayers, minutes_before, asr`), '1|dhuhr,fajr,isha|0|shafi', 'replaced, repeats removed');
  assert.equal(as('u2', `select count(*) from prayer_reminders`), '0', 'another member sees nothing');
  as('u2', `delete from prayer_reminders`);
  assert.equal(root(`select count(*) from prayer_reminders where user_id='${U.u1}'`), '1', 'another member cannot remove it');
  as('u1', `delete from prayer_reminders`);
  assert.equal(root(`select count(*) from prayer_reminders`), '0', 'the owner can');
});

test('PR2: bad values are refused', () => {
  fails(() => set('u1', { lat: 70 }), /BAD_PLACE/);
  fails(() => set('u1', { lng: 181 }), /BAD_PLACE/);
  fails(() => set('u1', { lat: 'null' }), /BAD_PLACE/);
  fails(() => set('u1', { tz: 'Mars/Olympus' }), /BAD_TIME_ZONE/);
  fails(() => set('u1', { tz: "Asia/Kolkata'' or ''1" }), /BAD_TIME_ZONE/);
  fails(() => set('u1', { prayers: "array['sunrise']" }), /BAD_PRAYERS/);
  fails(() => set('u1', { prayers: "array[]::text[]" }), /BAD_PRAYERS/);
  fails(() => set('u1', { method: 'unknown' }), /BAD_SETTING/);
  fails(() => set('u1', { asr: 'x' }), /BAD_SETTING/);
  fails(() => set('u1', { min: 7 }), /BAD_SETTING/);
  assert.equal(root(`select count(*) from prayer_reminders`), '0');
});

test('PR3: visitors get nothing; members cannot write the table directly or read the server list', () => {
  fails(() => as('anon', `select * from prayer_reminders`), /permission denied/);
  fails(() => set('anon'), /permission denied/);
  fails(() => as('u1', `insert into prayer_reminders(user_id,lat,lng,tz,method,asr,prayers) values ('${U.u1}',1,1,'UTC','mwl','shafi','{fajr}')`), /permission denied/);
  set('u1');
  fails(() => as('u1', `update prayer_reminders set lat=0`), /permission denied/);
  fails(() => as('u1', `select * from prayer_reminder_targets()`), /permission denied/);
  fails(() => as('anon', `select * from prayer_reminder_targets()`), /permission denied/);
});

test('PR4: the server lists only members with reminders and an alert device, not suspended, with devices and language', () => {
  root(`delete from prayer_reminders`);
  set('u1'); set('u2', { tz: 'Asia/Dubai', lat: 25.2, lng: 55.27, method: 'mwl', asr: 'shafi' }); set('u3');
  assert.equal(as('service', `select count(*) from prayer_reminder_targets()`), '0', 'nobody has an alert device yet');
  device('u1', 1); device('u1', 2); device('u2', 3);
  assert.equal(as('service', `select string_agg(user_id||':'||jsonb_array_length(devices)||':'||language||':'||tz, ',' order by user_id) from prayer_reminder_targets()`),
    `${U.u1}:2:hi:Asia/Kolkata,${U.u2}:1:en:Asia/Dubai`);
  root(`update profiles set suspended=true where id='${U.u2}'`);
  assert.equal(as('service', `select string_agg(user_id::text, ',') from prayer_reminder_targets()`), U.u1, 'a suspended member gets none');
  assert.equal(as('service', `select count(*) from prayer_reminder_targets(1)`), '1');
  root(`delete from auth.users where id='${U.u1}'`);
  assert.equal(root(`select count(*) from prayer_reminders where user_id='${U.u1}'`), '0', 'deleting the account removes the setting');
});
