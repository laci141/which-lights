import test from 'node:test';
import assert from 'node:assert/strict';
import { attempt, cleanName, cleanSet, deal, notice, places, tooMany, wrongs } from '../worker/race.js';

const bones = [['How many bones?', '206'], ['Longest bone?', 'Femur'], ['Smallest bone?', 'Stapes'], ['Forearm?', 'Ulna and radius'], ['Knee?', 'Patella'], ['Ribs?', '12']].map(([q, a]) => ({ q, a, w: [] }));

test('every question has four different options and one right one', () => {
  for (let i = 0; i < 200; i++) for (const c of deal(bones)) {
    assert.equal(new Set(c.options).size, 4);
    assert.equal(c.options[c.right], bones.find((b) => b.q === c.q).a);
  }
});

test('a number is hidden among numbers', () => {
  for (let i = 0; i < 50; i++) for (const a of ['0', '7', '12', '206', '1848']) assert.ok(wrongs({ a, w: [] }, bones).every((x) => /^\d+$/.test(x) && x !== a));
});

test('wrong answers that came with the question go first', () => {
  assert.deepEqual(wrongs({ a: 'Femur', w: ['Tibia', 'femur', 'Humerus', 'Fibula'] }, bones).sort(), ['Fibula', 'Humerus', 'Tibia']);
});

test('the place of the right option changes', () => {
  assert.equal(new Set([...Array(200)].flatMap(() => deal(bones).map((c) => c.right))).size, 4);
});

test('bad or too small sets are refused', () => {
  assert.equal(cleanSet(null), null);
  assert.equal(cleanSet({ list: [{ q: 'a', a: 'b' }, { q: 'c', a: 'b' }] }), null);
  assert.equal(cleanSet({ list: 'x' }), null);
  assert.equal(cleanSet({ list: bones, name: ' My  set ' }).name, 'My set');
  assert.equal(cleanSet({ list: [...Array(50)].map((_, i) => ({ q: `q${i}`, a: `a${i}` })) }).list.length, 20);
});

test('lamps decide, then time, and equal players share a place', () => {
  const p = (hits, ms) => ({ hits, ms });
  assert.deepEqual(places([p([true, false], 900), p([true, true], 5000), p([false, true], 400), p([true, false], 900)]), [3, 1, 2, 3]);
});

test('names keep letters of every language, not markup', () => {
  assert.equal(cleanName(' <b>Űrhajós Ödön</b>'), 'bŰrhajós Ödö');
  assert.equal(cleanName(null), '');
});

test('only a public room with somebody in it is listed, without its answers', () => {
  const room = { open: true, phase: 'lobby', set: { name: 'Bones', list: bones } }, two = [{ name: 'Lara', key: 'secret' }, { name: 'Anna', key: 'secret' }];
  assert.deepEqual(notice(room, two), { name: 'Lara', set: 'Bones', count: 6, players: 2, state: 'waiting' });
  assert.equal(notice({ ...room, open: false }, two), null);
  assert.equal(notice(room, []), null);
  assert.equal(notice({ ...room, phase: 'ask' }, two).state, 'playing');
  assert.equal(notice(room, Array(8).fill(two[0])).state, 'full');
});

test('three wrong codes close the door for four hours, counted from the first', () => {
  const four = 4 * 3600_000;
  let log;
  for (let i = 0; i < 3; i++) { assert.equal(tooMany(log, four, 3, 1000 + i), false); log = attempt(log, four, 1000 + i); }
  assert.equal(tooMany(log, four, 3, 1000 + four - 1), true);
  assert.equal(tooMany(log, four, 3, 1000 + four), false);
  assert.deepEqual(attempt(log, four, 1000 + four), { n: 1, since: 1000 + four });
});
