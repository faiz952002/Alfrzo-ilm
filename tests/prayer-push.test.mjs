// Prayer reminders on the server (server/push/prayer.js, migration 024): the right prayers at the right time,
// in the member's language and time zone, never twice, to every device; dead devices dropped; quiet without 024.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prayerWorker, dueReminders, reminderText } from '../server/push/prayer.js';

// Dhanbad 2026-12-09, Karachi / Hanafi (tests/daily.test.mjs D1): Fajr 23:25Z (8 Dec), Dhuhr 06:07Z, Asr 09:52Z, Maghrib 11:28Z, Isha 12:48Z
const DH = { user_id: 'u1', lat: '23.80', lng: '86.43', tz: 'Asia/Kolkata', method: 'karachi', asr: 'hanafi', prayers: ['dhuhr', 'isha'], minutes_before: 10, language: 'hi',
  devices: [{ id: 'd1', endpoint: 'https://fcm.googleapis.com/fcm/send/1', p256dh: 'x', auth: 'y' }, { id: 'd2', endpoint: 'https://fcm.googleapis.com/fcm/send/2', p256dh: 'x', auth: 'y' }] };
const at = s => Date.parse(s);

test('R1: due reminders fall in the window (minutes before), only the chosen prayers; texts in Hindi and English', () => {
  const d = dueReminders(DH, at('2026-12-09T05:50:00Z'), at('2026-12-09T05:59:00Z'));
  assert.deepEqual(d.map(x => [x.prayer, new Date(x.due).toISOString().slice(11, 16)]), [['dhuhr', '05:57']]);
  assert.deepEqual(dueReminders(DH, at('2026-12-09T06:00:00Z'), at('2026-12-09T09:50:00Z')), [], 'Asr is not chosen');
  assert.equal(dueReminders({ ...DH, minutes_before: 0 }, at('2026-12-09T12:47:00Z'), at('2026-12-09T12:48:00Z'))[0].prayer, 'isha');
  // Fajr of 9 Dec (India) is 23:25Z on 8 Dec: a 30-minute reminder falls at 22:55Z, found from the evening before
  const f = dueReminders({ ...DH, prayers: ['fajr'], minutes_before: 30 }, at('2026-12-08T22:50:00Z'), at('2026-12-08T23:00:00Z'));
  assert.deepEqual(f.map(x => new Date(x.at).toISOString().slice(0, 16)), ['2026-12-08T23:25']);
  assert.equal(reminderText('dhuhr', new Date('2026-12-09T06:07:00Z'), 'Asia/Kolkata', 10, 'hi'), 'ज़ुहर का वक़्त 10 मिनट में (11:37 am)');
  assert.equal(reminderText('isha', new Date('2026-12-09T12:48:00Z'), 'Asia/Kolkata', 0, 'en'), 'It is time for Isha (6:18 pm)');
  assert.equal(reminderText('fajr', new Date('2026-12-08T23:25:00Z'), 'Asia/Kolkata', 5, 'en'), 'Fajr in 5 minutes (4:55 am)');
  assert.match(reminderText('fajr', new Date('2026-12-08T23:25:00Z'), 'Asia/Kolkata', 5, 'ur'), /^فجر کا وقت 5 منٹ میں \(4:55/);
  assert.match(reminderText('isha', new Date('2026-12-09T12:48:00Z'), 'Asia/Kolkata', 0, 'ar'), /^حان وقت صلاة العشاء \(6:18/);
});

test('R2: the worker sends each reminder once to every device, drops dead devices, reloads the list', async () => {
  let clock = at('2026-12-09T05:56:40Z'), loads = 0; const sent = [], dropped = [];
  const sb = { rpc: async (fn, args) => {
    if (fn === 'prayer_reminder_targets') { loads++; assert.deepEqual(args, { p_limit: 5000 }); return { ok: true, status: 200, data: [DH] }; }
    if (fn === 'push_drop') { dropped.push(...args.p_ids); return { ok: true, data: args.p_ids.length }; }
    throw new Error(fn);
  } };
  const send = async (dev, payload, o) => { sent.push([dev.id, payload, o.urgency, o.ttl]); return { status: dev.id === 'd2' ? 410 : 201 }; };
  const w = prayerWorker({ push: { subject: 'mailto:x' } }, { sb, vapid: {}, send, now: () => clock, log: { warn() {} } });
  await w.round();                                   // 05:56:40: nothing due yet (Dhuhr reminder at 05:57)
  assert.equal(sent.length, 0);
  clock += 30e3; await w.round();                    // 05:57:10
  assert.deepEqual(sent.map(s => s[0]), ['d1', 'd2']);
  assert.deepEqual(sent[0][1], { title: 'Alfrzo Ilm', body: 'ज़ुहर का वक़्त 10 मिनट में (11:37 am)', url: '/prayer', tag: 'prayer-dhuhr' });
  assert.deepEqual([sent[0][2], sent[0][3]], ['high', 1800]);
  assert.deepEqual(dropped, ['d2']);
  clock += 30e3; await w.round(); clock += 30e3; await w.round();
  assert.equal(sent.length, 2, 'never twice');
  assert.equal(loads, 2, 'the list is read again after a dead device was dropped');
  assert.deepEqual([w.stats.sent, w.stats.failed, w.stats.dropped], [1, 1, 1]);
});

test('R3: without migration 024 the worker backs off quietly; a restart within the window does not resend old ones', async () => {
  const warns = []; let calls = 0, clock = at('2026-12-09T05:57:10Z');
  const sb = { rpc: async () => { calls++; return { ok: false, status: 404, data: { code: 'PGRST202' } }; } };
  const w = prayerWorker({ push: { subject: 's' } }, { sb, vapid: {}, send: async () => ({ status: 201 }), now: () => clock, log: { warn: m => warns.push(m) } });
  await w.round(); clock += 30e3; await w.round();
  assert.equal(calls, 1); assert.equal(warns.length, 1); assert.match(warns[0], /024 is not applied/);
  clock += 601e3; await w.round(); assert.equal(calls, 2, 'checks again after 10 minutes');
  // a fresh worker starting at 06:30 looks back only one round (30 s): the 05:57 Dhuhr reminder is not sent late
  const sent = []; const sb2 = { rpc: async () => ({ ok: true, data: [DH] }) };
  const w2 = prayerWorker({ push: { subject: 's' } }, { sb: sb2, vapid: {}, send: async d => { sent.push(d.id); return { status: 201 }; }, now: () => at('2026-12-09T06:30:00Z'), log: {} });
  await w2.round(); assert.equal(sent.length, 0);
});

test('R4: after the list could not be read for a while, late reminders are not sent; a failed refresh keeps the old list', async () => {
  // a round at 05:50, then none until 06:30 (the server was asleep or the list could not be read): the 05:57 Dhuhr
  // reminder is not sent 33 minutes late
  let clock = at('2026-12-09T05:50:00Z'), fail = false; const sent = [];
  const sb = { rpc: async () => (fail ? { ok: false, status: 500, data: {} } : { ok: true, data: [DH] }) };
  const w = prayerWorker({ push: { subject: 's' } }, { sb, vapid: {}, send: async d => { sent.push(d.id); return { status: 201 }; }, now: () => clock, log: { warn() {} } });
  await w.round();
  clock = at('2026-12-09T06:30:00Z'); await w.round();
  assert.equal(sent.length, 0, 'not sent 33 minutes late');
  // the list was read once; a later refresh fails: the reminder still goes out on time with the list already read
  let clock2 = at('2026-12-09T05:40:00Z'), fail2 = false; const sent2 = [];
  const sb2 = { rpc: async () => (fail2 ? { ok: false, status: 500, data: {} } : { ok: true, data: [DH] }) };
  const w2 = prayerWorker({ push: { subject: 's' } }, { sb: sb2, vapid: {}, send: async d => { sent2.push(d.id); return { status: 201 }; }, now: () => clock2, log: { warn() {} }, refreshMs: 60e3 });
  await w2.round(); fail2 = true;
  for (clock2 += 30e3; clock2 <= at('2026-12-09T05:58:00Z'); clock2 += 30e3) await w2.round();
  assert.deepEqual(sent2, ['d1', 'd2'], 'sent once to both devices, on time');
});
