// The ring of an incoming call: the 20 ringtones (made in the browser, js/ringtones.js), their names in four languages,
// and the phone alert of a call for a closed app (server/calls/ring.js; nothing is sent here).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DEFAULT_TONE, RATE, TONES, render, toneOf } from '../public/js/ringtones.js';
import { paperTurn } from '../public/js/pagesound.js';
import { ringPayload, ringer } from '../server/calls/ring.js';

test('20 different ringtones: each is heard, none is too loud, and the end meets the beginning', () => {
  assert.equal(TONES.length, 20); assert.equal(new Set(TONES).size, 20); assert.ok(TONES.includes(DEFAULT_TONE));
  assert.equal(toneOf('no-such-tone'), DEFAULT_TONE); assert.equal(toneOf('birds'), 'birds');
  const seen = new Set();
  for (const id of TONES) {
    const d = render(id), s = d.length / RATE; let top = 0, sum = 0; for (const v of d) { assert.ok(Number.isFinite(v)); top = Math.max(top, Math.abs(v)); sum += v * v; }
    assert.ok(s >= 1.5 && s <= 4.5, `${id}: ${s} s`); assert.ok(top > 0.85 && top <= 1, `${id}: peak ${top}`); assert.ok(Math.sqrt(sum / d.length) > 0.03, id + ' is heard');
    assert.ok(Math.abs(d[0]) < 0.25 && Math.abs(d[d.length - 1]) < 0.01, id + ': no crack where the loop closes');
    seen.add(d.length + '|' + d.filter((_, i) => i % 997 === 0).map(v => v.toFixed(3)).join()); assert.deepEqual(render(id).slice(0, 50), d.slice(0, 50));
  }
  assert.equal(seen.size, 20, 'no two are the same');
});

test('every ringtone has a name in the four languages', () => {
  const src = fs.readFileSync(new URL('../public/js/i18n.ring.js', import.meta.url), 'utf8'), blocks = [...src.matchAll(/\.\.\.names\(\{([^}]*)\}\)/g)].map(m => m[1]);
  assert.equal(blocks.length, 4);
  for (const b of blocks) for (const id of TONES) assert.match(b, new RegExp(`\\b${id}: '[^']+'`), id);
});

test('the sound of paper: as long as the turn, never silent, three different ones', () => {
  for (const ms of [420, 820]) { const l = [1, 2, 3].map(s => paperTurn(16000, s, ms)); for (const d of l) { assert.ok(d.length / 16 > ms * 0.8 && d.length / 16 < ms * 1.35); assert.ok(d.some(v => Math.abs(v) > 0.5)); assert.ok(d.every(v => Math.abs(v) <= 1)); } assert.notDeepEqual(l[0].slice(0, 200), l[1].slice(0, 200)); }
});

const U = n => `${String(n).repeat(8)}-1111-4111-8111-111111111111`;
test('phone alert of a call: once per call, only to the devices of the people called, in their language', async () => {
  const sent = [], asked = [];
  const read = async p => { asked.push(p); return p.includes('/profiles') ? [{ id: U(2), language: 'ur' }, { id: U(3), language: 'en' }] : [{ user_id: U(2), endpoint: 'a' }, { user_id: U(3), endpoint: 'b' }, { user_id: U(4), endpoint: 'suspended' }]; };
  const r = ringer({ push: { ready: true, vapid: {}, subject: 's' } }, { read, now: () => 1000, send: async (d, p, o) => { sent.push([d.endpoint, p, o.ttl, o.urgency]); return { status: 201 }; } });
  await r.ring({ id: 'c1', what: 'video', name: 'Ali\n', users: async () => [U(2), U(3), U(4)], seconds: 45 });
  await r.ring({ id: 'c1', what: 'video', name: 'Ali', users: [U(2)], seconds: 45 });
  assert.deepEqual(sent.map(x => x[0]), ['a', 'b'], 'a suspended member is not rung; the second time nothing is sent');
  assert.deepEqual(sent[1][1], { title: '📞 Incoming video call', body: 'Ali', url: '/calls', tag: 'call-c1', call: { until: 46000 } }); assert.match(sent[0][1].title, /ویڈیو/);
  assert.deepEqual(sent[0].slice(2), [45, 'high']); assert.ok(asked.every(p => p.startsWith('/rest/v1/profiles?') || p.startsWith('/rest/v1/push_subscriptions?')));
  assert.deepEqual({ ...ringPayload({ id: 'r', what: 'request', until: 5 }, 'xx'), title: '' }, { title: '', body: 'Alfrzo Ilm', url: '/dashboard', tag: 'call-r', call: { until: 5 } }, 'a request names nobody');
});

test('phone alert of a call: without push keys nothing is read; a failure stays inside', async () => {
  let n = 0; const o = { id: 'x', what: 'audio', users: [U(2)], seconds: 45 };
  await ringer({ push: { ready: false } }, { read: async () => { n++; return []; } }).ring(o); assert.equal(n, 0);
  const r = ringer({ push: { ready: true } }, { log: {}, read: async () => { throw new Error('down'); } }); assert.equal((await r.ring(o)).failed, 1);
  const q = ringer({ push: { ready: true } }, { log: {}, read: async p => (p.includes('/profiles') ? [{ id: U(2), language: 'hi' }] : [{ user_id: U(2), endpoint: 'a' }]), send: async () => { throw new Error('refused'); } }); assert.equal((await q.ring(o)).failed, 1);
});
