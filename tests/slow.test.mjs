import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanSet } from '../worker/race.js';
import { DAY, GRACE, act, create, view } from '../worker/slow.js';

const set = cleanSet({ name: 'Bones', list: ['206', 'Femur', 'Stapes', 'Patella', 'Ulna'].map((a, i) => ({ q: `Q${i}?`, a })) });
const make = (days = 7) => create({ code: '9', pin: 'pin', owner: 'host', name: 'Laci', set, days }, 0);
const join = (race, key, now = 1) => { assert.equal(act(race, { t: 'look', key, pin: 'pin', name: key }, now), null); act(race, { t: 'let', key: 'host', id: race.asking.at(-1).id, ok: true }, now); };
/** Plays everything from the given time on; `good` questions right, each after `took` ms. */
const play = (race, key, at, good, took = 1000) => {
  for (let i = 0; i < 5; i++) { act(race, { t: 'next', key }, at); const { right } = race.round[i]; act(race, { t: 'pick', key, pos: i, i: i < good ? right : (right + 1) % 4 }, at + took); at += DAY / 24; }
};

test('the host lets people in, also days later, and a refused one stays out', () => {
  const race = make();
  assert.equal(act(race, { t: 'look', key: 'anna', pin: 'bad' }, 1), 'pin');
  assert.equal(act(race, { t: 'look', key: 'anna', pin: 'pin', name: 'Anna' }, 1), null);
  assert.deepEqual(view(race, 'anna', 1), { t: 'wait', ends: 7 * DAY }, 'the door shows nothing of the race');
  act(race, { t: 'next', key: 'anna' }, 2); act(race, { t: 'let', key: 'anna', id: 'a1', ok: true }, 2);
  assert.equal(view(race, 'anna', 2).t, 'wait', 'nobody lets themselves in');
  assert.deepEqual(view(race, 'host', 2 * DAY).asking, [{ id: 'a1', name: 'Anna' }]);
  act(race, { t: 'let', key: 'host', id: 'a1', ok: true }, 2 * DAY);
  assert.equal(view(race, 'anna', 2 * DAY).t, 'state');
  act(race, { t: 'look', key: 'bela', pin: 'pin' }, 3); act(race, { t: 'let', key: 'host', id: 'a2', ok: false }, 3);
  assert.equal(act(race, { t: 'look', key: 'bela', pin: 'pin' }, 4), 'declined');
  act(race, { t: 'look', key: 'cili', pin: 'pin' }, 5);
  for (const ok of [true, false]) act(race, { t: 'let', key: 'anna', id: 'a3', ok }, 6);
  assert.equal(view(race, 'cili', 6).t, 'wait', 'only the host decides'); assert.equal(race.asking.length, 1);
});

test('one plays now, one an hour later, one two weeks later: one ranking', () => {
  const race = make(21); join(race, 'anna'); join(race, 'bela');
  play(race, 'host', 1000, 3); play(race, 'anna', DAY / 24, 5);
  let seen = view(race, 'anna', DAY);
  assert.deepEqual(seen.seats.map((s) => [s.state, s.place]), [['done', 2], ['done', 1], ['new', undefined]]);
  assert.equal(seen.final, false); assert.equal(seen.waiting, 1);
  play(race, 'bela', 14 * DAY, 4);
  seen = view(race, 'host', 15 * DAY);
  assert.deepEqual(seen.seats.map((s) => s.place), [3, 1, 2]); assert.equal(seen.waiting, 0);
});

test('who has not finished learns nothing about answers or the lamps of others', () => {
  const race = make(); join(race, 'anna'); play(race, 'host', 1000, 4);
  act(race, { t: 'next', key: 'anna' }, DAY);
  const seen = view(race, 'anna', DAY), text = JSON.stringify(seen);
  assert.equal(seen.seats[0].hits, undefined); assert.equal(seen.seats[0].ms, undefined); assert.equal(seen.seats[0].place, undefined);
  assert.equal(seen.review, undefined); assert.equal(seen.pin, undefined); assert.equal(seen.asking, undefined);
  assert.doesNotMatch(text, /right|"key"|host"?:"|"last"/); assert.equal(text.includes(race.round[1].q), false, 'only the open question');
  act(race, { t: 'pick', key: 'anna', pos: 0, i: 0 }, DAY + 500);
  assert.equal(view(race, 'anna', DAY + 500).last.right, race.round[0].right);
});

test('the clock runs on when the page is closed, but not between questions', () => {
  const race = make(); act(race, { t: 'next', key: 'host' }, 1000);
  assert.equal(view(race, 'host', 6000).ask.left, 15_000);
  act(race, { t: 'next', key: 'host' }, 9000); assert.equal(view(race, 'host', 9000).ask.left, 12_000, 'asking again does not turn it back');
  assert.equal(act(race, { t: 'pick', key: 'host', pos: 0, i: race.round[0].right }, 1000 + 20_000 + GRACE + 1), null);
  let seen = view(race, 'host', DAY); assert.equal(seen.pos, 1); assert.deepEqual(seen.seats[0].hits, [false], 'too late'); assert.equal(race.seats[0].ms, 20_000);
  act(race, { t: 'next', key: 'host' }, 2 * DAY); assert.equal(view(race, 'host', 2 * DAY).ask.left, 20_000, 'a pause costs nothing');
  act(race, { t: 'pick', key: 'host', pos: 1, i: race.round[1].right }, 2 * DAY + 300); act(race, { t: 'pick', key: 'host', pos: 1, i: 0 }, 2 * DAY + 400);
  seen = view(race, 'host', 2 * DAY + 400); assert.equal(seen.pos, 2, 'one answer for one question'); assert.equal(race.seats[0].ms, 20_300);
});

test('at the deadline the race is over for everybody, and stopping early gives no advantage', () => {
  const race = make(1); join(race, 'anna'); join(race, 'bela'); join(race, 'cili');
  play(race, 'host', 1000, 1, 5000);
  act(race, { t: 'next', key: 'anna' }, 5000); act(race, { t: 'pick', key: 'anna', pos: 0, i: race.round[0].right }, 5100);
  act(race, { t: 'next', key: 'cili' }, DAY - 5000);
  assert.equal(view(race, 'host', DAY + 1000).final, false, 'an open question may still be answered');
  const seen = view(race, 'bela', DAY + 20_000);
  assert.equal(seen.final, true); assert.deepEqual(seen.seats.map((s) => s.place), [1, 2, undefined, 3]); assert.equal(seen.review.length, 5);
  act(race, { t: 'next', key: 'bela' }, DAY + 30_000); assert.equal(view(race, 'bela', DAY + 30_000).ask, undefined, 'too late to start');
  assert.equal(act(race, { t: 'look', key: 'new', pin: 'pin' }, DAY + 1), 'missing');
});

test('leaving: without an answer the place is free, afterwards nobody waits', () => {
  const race = make(); join(race, 'anna'); join(race, 'bela');
  act(race, { t: 'next', key: 'bela' }, 10); act(race, { t: 'quit', key: 'anna' }, 11); act(race, { t: 'quit', key: 'bela' }, 12); act(race, { t: 'quit', key: 'host' }, 13);
  assert.deepEqual(race.seats.map((s) => [s.key, s.gone]), [['host', false], ['bela', true]]);
  assert.equal(view(race, 'host', 14).waiting, 1);
});

test('eight places, a full door, and odd messages', () => {
  const race = make(); for (let i = 0; i < 7; i++) join(race, 'p' + i);
  assert.equal(act(race, { t: 'look', key: 'p9', pin: 'pin' }, 5), 'full'); assert.equal(new Set(race.seats.map((s) => s.look)).size, 8);
  const before = JSON.stringify(race);
  for (const m of [{ t: 'pick', pos: 0, i: 1 }, { t: 'let', id: 'zz', ok: true }, { t: 'nothing' }, {}]) assert.equal(act(race, { ...m, key: 'host' }, 6), null);
  assert.equal(JSON.stringify(race), before);
  act(race, { t: 'next', key: 'host' }, 7); for (const i of [4, -1, 1.5, '1', undefined]) act(race, { t: 'pick', key: 'host', pos: 0, i }, 8); assert.equal(view(race, 'host', 8).pos, 0);
  assert.equal(create({ owner: 'x', set, days: 5000 }, 0).ends, 7 * DAY);
});
