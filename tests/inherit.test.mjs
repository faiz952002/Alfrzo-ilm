// The inheritance calculator against well-known textbook cases (Hanafi). A scholar still has to check it: these tests only
// prove that the code does what it says.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shares, toDivide, HEIRS } from '../public/js/inherit.js';

const of = x => Object.fromEntries(Object.entries(shares(x).shares).map(([k, v]) => [k, `${v.all.n}/${v.all.d}`]));
const sum = r => Object.values(r.shares).reduce((s, v) => s + v.all.n / v.all.d, r.left.n / r.left.d);

test('IH1: children, parents, husband or wife', () => {
  assert.deepEqual(of({ son: 1, daughter: 1 }), { son: '2/3', daughter: '1/3' });
  assert.deepEqual(of({ wife: 2, son: 2, daughter: 3 }), { wife: '1/8', son: '1/2', daughter: '3/8' });
  assert.deepEqual(of({ husband: 1, father: 1, mother: 1, son: 1 }), { husband: '1/4', father: '1/6', mother: '1/6', son: '5/12' });
  assert.deepEqual(of({ father: 1, daughter: 2 }), { father: '1/3', daughter: '2/3' });
  assert.deepEqual(of({ father: 1, mother: 1 }), { father: '2/3', mother: '1/3' });
  assert.deepEqual(of({ father: 1, mother: 1, brother: 2 }), { father: '5/6', mother: '1/6' }, 'two brothers lower the mother\'s share although the father keeps them out');
  assert.equal(shares({ wife: 4, son: 1 }).shares.wife.each.d, 32);
});

test('IH2: the two cases of Umar: the mother has a third of what the husband or wife leaves; with a grandfather a full third', () => {
  assert.deepEqual(of({ husband: 1, father: 1, mother: 1 }), { husband: '1/2', father: '1/3', mother: '1/6' });
  assert.deepEqual(of({ wife: 1, father: 1, mother: 1 }), { wife: '1/4', father: '1/2', mother: '1/4' });
  assert.deepEqual(of({ husband: 1, mother: 1, grandfather: 1 }), { husband: '1/2', mother: '1/3', grandfather: '1/6' });
});

test('IH3: awl: shares of more than the whole are lowered in proportion', () => {
  assert.deepEqual(of({ wife: 1, father: 1, mother: 1, daughter: 2 }), { wife: '1/9', father: '4/27', mother: '4/27', daughter: '16/27' }, 'the case of the pulpit (24 becomes 27)');
  assert.deepEqual(of({ husband: 1, sister: 2 }), { husband: '3/7', sister: '4/7' });
  assert.deepEqual(of({ husband: 1, mother: 1, mSibling: 2, sister: 2 }), { husband: '3/10', mother: '1/10', sister: '2/5', mSibling: '1/5' });
  assert.equal(shares({ husband: 1, sister: 2 }).awl, true);
});

test('IH4: radd: what is left goes back to the blood relatives, not to the husband or wife', () => {
  assert.deepEqual(of({ mother: 1, daughter: 1 }), { mother: '1/4', daughter: '3/4' });
  assert.deepEqual(of({ wife: 1, mother: 1, daughter: 1 }), { wife: '1/8', mother: '7/32', daughter: '21/32' });
  const r = shares({ wife: 1 }); assert.deepEqual([r.left.n, r.left.d, r.radd], [3, 4, false], 'only a wife: the rest is a question for a scholar');
});

test('IH5: brothers and sisters', () => {
  assert.deepEqual(of({ daughter: 1, sister: 1 }), { daughter: '1/2', sister: '1/2' });
  assert.deepEqual(of({ daughter: 1, sonDaughter: 1, sister: 1 }), { daughter: '1/2', sonDaughter: '1/6', sister: '1/3' }, 'the judgement of Ibn Masud (Bukhari 6736)');
  assert.deepEqual(of({ sister: 1, pSister: 1, mother: 1 }), { mother: '1/5', sister: '3/5', pSister: '1/5' });
  assert.deepEqual(of({ husband: 1, mother: 1, mSibling: 2, brother: 1 }), { husband: '1/2', mother: '1/6', brother: '0/1', mSibling: '1/3' });
  assert.deepEqual(shares({ son: 1, brother: 2, mSibling: 1, sonSon: 1 }).blocked, { sonSon: 'son', brother: 'son', mSibling: 'son' });
  assert.deepEqual(shares({ grandfather: 1, brother: 1 }).blocked, { brother: 'grandfather' });
  assert.deepEqual(of({ mother: 1, brother: 1, sister: 1 }), { mother: '1/6', brother: '5/9', sister: '5/18' });
});

test('IH6: grandchildren and grandmothers', () => {
  assert.deepEqual(of({ daughter: 2, sonDaughter: 1, sonSon: 1 }), { daughter: '2/3', sonSon: '2/9', sonDaughter: '1/9' });
  assert.deepEqual(of({ daughter: 2, sonDaughter: 1, brother: 1 }), { daughter: '2/3', brother: '1/3' });
  assert.deepEqual(of({ gmFather: 1, gmMother: 1, son: 1 }), { gmFather: '1/12', gmMother: '1/12', son: '5/6' });
  assert.deepEqual(shares({ gmFather: 1, gmMother: 1, father: 1 }).blocked, { gmFather: 'father' });
  assert.deepEqual(shares({ gmFather: 1, gmMother: 1, mother: 1 }).blocked, { gmFather: 'mother', gmMother: 'mother' });
});

test('IH7: in 30,000 random families the shares together are always exactly the whole, and nobody has less than nothing', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 30000; i++) {
    const x = Object.fromEntries(HEIRS.map(k => [k, rnd() < 0.35 ? 1 + Math.floor(rnd() * 3) : 0])), r = shares(x);
    if (!Object.keys(r.shares).length) continue;
    assert.ok(Math.abs(sum(r) - 1) < 1e-9, JSON.stringify([x, r])); assert.ok(Object.values(r.shares).every(v => v.all.n >= 0 && Number.isSafeInteger(v.all.d)), JSON.stringify(x));
  }
});

test('IH8: funeral, debts and a will of at most a third come first', () => {
  assert.deepEqual(toDivide({ total: 1000, funeral: 100, debts: 300, will: 100 }), { net: 500, will: 100, cut: false });
  assert.deepEqual(toDivide({ total: 900, will: 600 }), { net: 600, will: 300, cut: true }); assert.equal(toDivide({ total: 100, debts: 500 }).net, 0);
});
