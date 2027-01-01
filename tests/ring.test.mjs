// The ring of an incoming call: the 20 ringtones (made in the browser, js/ringtones.js), their names in four languages,
// own ringtones cut from a file (js/ringown.js; keeping and playing them: tests/e2e/calls.test.mjs),
// and the phone alert of a call for a closed app (server/calls/ring.js; nothing is sent here).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DEFAULT_TONE, RATE, TONES, render, toneOf } from '../public/js/ringtones.js';
import { GROUPS, ISLAMIC, islamicOf } from '../public/js/ringislam.js';
import { loudness, paperTurn } from '../public/js/pagesound.js';
import { CLIP, OWN_RATE, isOwn, mp3Part, shape } from '../public/js/ringown.js';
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

test('100 Islamic ringtones in five groups: each is heard, different, and the loop has no crack and no long silence', () => {
  assert.equal(ISLAMIC.length, 100); assert.deepEqual(GROUPS.map(g => ISLAMIC.filter(id => islamicOf(id).g === g).length), [20, 30, 20, 20, 10]);
  const seen = new Set();
  for (const id of ISLAMIC) {
    assert.equal(toneOf(id), id); assert.match(id, /^i-[a-z]+$/);
    const d = render(id), s = d.length / RATE; let top = 0, sum = 0, step = 0, calm = 0, longest = 0;
    d.forEach((v, i) => { assert.ok(Number.isFinite(v)); top = Math.max(top, Math.abs(v)); sum += v * v; if (i) step = Math.max(step, Math.abs(v - d[i - 1])); calm = Math.abs(v) < 0.02 ? calm + 1 : 0; longest = Math.max(longest, calm); });
    assert.ok(s >= 2 && s <= 6.5, `${id}: ${s} s`); assert.ok(top > 0.85 && top <= 1, `${id}: peak ${top}`); assert.ok(Math.sqrt(sum / d.length) > 0.09, id + ' is heard'); assert.ok(longest < RATE, id + ': silent for less than a second');
    assert.ok(Math.abs(d[0] - d[d.length - 1]) <= step, id + ': no crack where the loop closes');
    seen.add(d.length + '|' + d.filter((_, i) => i % 997 === 0).map(v => v.toFixed(3)).join()); assert.deepEqual(render(id).slice(0, 50), d.slice(0, 50));
  }
  assert.equal(seen.size, 100, 'no two are the same');
});

test('the Islamic ringtones have their own name in each language, in its script, and none uses a sacred name', () => {
  const script = { en: /^[A-Za-zÀ-ž' ]+$/, hi: /^[\u0900-\u097f\- ]+$/, ur: /^[\u0600-\u06ff ]+$/, ar: /^[\u0600-\u06ff ]+$/ };
  for (const l of Object.keys(script)) { const all = ISLAMIC.map(id => islamicOf(id).name[l]); for (const n of all) assert.match(n, script[l]); assert.equal(new Set(all).size, 100, l); }
  for (const id of ISLAMIC) { const n = islamicOf(id).name; assert.doesNotMatch(n.en, /allah|muhammad|prophet|quran|adhan|azan|dua\b|salam\b|noor|rahman/i); assert.doesNotMatch(n.ar, /الله|محمد|الرحمن|القرآن|أذان/); }
  const src = fs.readFileSync(new URL('../public/js/i18n.ring.js', import.meta.url), 'utf8');
  for (const k of ['ring.groups', 'ring.g.usual', ...GROUPS.flatMap(g => ['ring.g.' + g, 'ring.g.d.' + g])]) assert.equal(src.split(`'${k}':`).length - 1, 4, k);
});

test('own ringtone: the right frames of an MP3, whatever their size, also of a very long one', () => {
  // MPEG 1 layer III, 44.1 kHz: 128 kbit/s and 320 kbit/s frames in turn; byte 4 of each carries its number
  const frames = Array.from({ length: 12000 }, (_, n) => { const big = n % 2, pad = n % 3 === 0, f = new Uint8Array(Math.floor((144000 * (big ? 320 : 128)) / 44100) + (pad ? 1 : 0)); f.set([0xff, 0xfb, (big ? 0xe0 : 0x90) | (pad ? 2 : 0), 0, n >> 8, n & 255]); return f; });
  const join = l => { const u = new Uint8Array(l.reduce((a, f) => a + f.length, 0)); let i = 0; for (const f of l) { u.set(f, i); i += f.length; } return u; }, dur = 1152 / 44100;
  const tag = new Uint8Array(10 + 300); tag.set([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 2, 44]); tag.fill(0xff, 40, 60);   // 2 * 128 + 44 = 300 bytes
  for (const lead of [[], [tag], [new Uint8Array(700)]]) {
    const u = join([...lead, ...frames]);
    for (const start of [0, 1, 100.5, 280]) {
      const { part, skip } = mp3Part(u, start, CLIP), first = part[4] * 256 + part[5];
      assert.deepEqual([part[0], part[1]], [0xff, 0xfb]); assert.ok(Math.abs(first * dur + skip - start) < 0.001, `${start}: frame ${first}, skip ${skip}`);
      assert.ok(skip <= 0.4 + dur && (start === 0 || skip > 0.3), 'a little before it, not more'); let bytes = 0, k = first; while (bytes < part.length) bytes += frames[k++].length;
      assert.equal(bytes, part.length, 'whole frames'); assert.ok(k * dur >= start + CLIP && k * dur < start + CLIP + 0.5, `up to the end of the piece: ${k * dur}`);
    }
    assert.ok(mp3Part(u, 310, CLIP).part.length > 0, 'near the end: what is left');
  }
  for (const no of [[], [1, 2, 3], new Uint8Array(20000), new Uint8Array(20000).fill(0xff), [...'....ftypM4A '].map(c => c.charCodeAt(0))]) assert.equal(mp3Part(Uint8Array.from(no), 0, CLIP), null, 'not an MP3');
});

test('own ringtone: one channel, a quiet recording is made loud, soft ends, silence is refused', () => {
  const wave = (sec, a, f = 440) => Float32Array.from({ length: sec * OWN_RATE }, (_, i) => a * Math.sin((2 * Math.PI * f * i) / OWN_RATE)), top = d => d.reduce((m, v) => Math.max(m, Math.abs(v)), 0) / 32767;
  const d = shape([wave(40, 0.05), wave(40, 0.05)], OWN_RATE, 5, CLIP); assert.ok(d instanceof Int16Array); assert.equal(d.length, CLIP * OWN_RATE);
  assert.ok(top(d) > 0.75 && top(d) <= 0.99, `loud: ${top(d)}`); assert.ok(Math.abs(d[0]) < 50 && Math.abs(d[d.length - 1]) < 50, 'no crack where it begins again');
  const crack = wave(10, 0.1); crack[90000] = 1; const e = shape([crack], OWN_RATE, 0, CLIP); assert.equal(e.length, 10 * OWN_RATE, 'a short sound: all of it'); assert.ok(top(e) <= 0.99); assert.ok(Math.max(...e.slice(40000, 50000)) > 0.7 * 32767, 'one crack does not keep the rest quiet');
  assert.equal(shape([new Float32Array(OWN_RATE * 5)], OWN_RATE, 0, CLIP), null); assert.equal(shape([wave(10, 0.5)], OWN_RATE, 9.8, CLIP), null, 'nothing left there');
  for (const id of ['own-my5jedeivq6i']) assert.ok(isOwn(id)); for (const id of [undefined, null, '', 'classic', 'own-', 'own-<b>', 'own-A"B1234']) assert.ok(!isOwn(id));
});

test('own ringtone: its texts are there in the four languages, and nothing of it is sent', () => {
  const src = fs.readFileSync(new URL('../public/js/i18n.ring.js', import.meta.url), 'utf8'), ui = fs.readFileSync(new URL('../public/js/ringsettings.js', import.meta.url), 'utf8'), own = fs.readFileSync(new URL('../public/js/ringown.js', import.meta.url), 'utf8');
  const keys = new Set([...ui.matchAll(/t\('(ring\.own\.\w+)'/g), ...ui.matchAll(/'(ring\.own\.(?:back|on|listen))'/g)].map(m => m[1])); for (const m of own.matchAll(/fail\('(\w+)'\)/g)) keys.add('ring.e.' + m[1]);
  assert.ok(keys.size >= 18, [...keys].join()); for (const k of keys) assert.equal(src.split(`'${k}': '`).length - 1, 4, k);
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|S\.sb|\bapi\(/.test(own + ui));
});

test('the sound of paper: as long as the turn, never silent, three different ones', () => {
  // how loud: 50 as it always was; more is louder, and even the hardest turn at 100 stays below the limit of the loudspeaker (samples end at 0.9)
  assert.equal(loudness(50), 0.34); for (let v = 10; v <= 100; v += 5) assert.ok(loudness(v) > loudness(v - 5)); assert.ok(loudness(100, 1.2) * 0.9 <= 1);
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
