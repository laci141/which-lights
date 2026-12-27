import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanSet } from '../worker/race.js';
import { act, create, view } from '../worker/slow.js';

const set = cleanSet({ name: 'Bones', list: ['206', 'Femur', 'Stapes', 'Patella', 'Ulna'].map((a, i) => ({ q: `Q${i}?`, a })) });
const make = () => create({ code: '9', pin: 'pin', owner: 'host', name: 'Laci', set });
const join = (race, key) => { assert.equal(act(race, { t: 'look', key, pin: 'pin', name: key }), null); act(race, { t: 'let', key: 'host', id: race.asking.at(-1).id, ok: true }); };
/** Plays everything, the first `good` questions right. */
const play = (race, key, good) => {
  for (let i = 0; i < 5; i++) { act(race, { t: 'next', key }); const { right } = race.round[i]; act(race, { t: 'pick', key, pos: i, i: i < good ? right : (right + 1) % 4 }); }
};

test('the host lets people in, also later, and a refused one stays out', () => {
  const race = make();
  assert.equal(act(race, { t: 'look', key: 'anna', pin: 'bad' }), 'pin');
  assert.equal(act(race, { t: 'look', key: 'anna', pin: 'pin', name: 'Anna' }), null);
  assert.deepEqual(view(race, 'anna'), { t: 'wait', open: true }, 'the door shows nothing of the race');
  act(race, { t: 'next', key: 'anna' }); act(race, { t: 'let', key: 'anna', id: 'a1', ok: true });
  assert.equal(view(race, 'anna').t, 'wait', 'nobody lets themselves in');
  assert.deepEqual(view(race, 'host').asking, [{ id: 'a1', name: 'Anna' }]);
  act(race, { t: 'let', key: 'host', id: 'a1', ok: true });
  assert.equal(view(race, 'anna').t, 'state');
  act(race, { t: 'look', key: 'bela', pin: 'pin' }); act(race, { t: 'let', key: 'host', id: 'a2', ok: false });
  assert.equal(act(race, { t: 'look', key: 'bela', pin: 'pin' }), 'declined');
  act(race, { t: 'look', key: 'cili', pin: 'pin' });
  for (const ok of [true, false]) act(race, { t: 'let', key: 'anna', id: 'a3', ok });
  assert.equal(view(race, 'cili').t, 'wait', 'only the host decides'); assert.equal(race.asking.length, 1);
});

test('one after the other: the ranking grows', () => {
  const race = make(); join(race, 'anna'); join(race, 'bela');
  play(race, 'host', 3); play(race, 'anna', 5);
  let seen = view(race, 'anna');
  assert.deepEqual(seen.seats.map((s) => [s.state, s.place]), [['done', 2], ['done', 1], ['new', undefined]]);
  assert.equal(seen.final, false); assert.equal(seen.waiting, 1);
  play(race, 'bela', 4);
  seen = view(race, 'host');
  assert.deepEqual(seen.seats.map((s) => s.place), [3, 1, 2]); assert.equal(seen.waiting, 0);
});

test('who has not finished learns nothing about answers or the lamps of others', () => {
  const race = make(); join(race, 'anna'); play(race, 'host', 4);
  act(race, { t: 'next', key: 'anna' });
  const seen = view(race, 'anna'), text = JSON.stringify(seen);
  assert.equal(seen.seats[0].hits, undefined); assert.equal(seen.seats[0].place, undefined);
  assert.equal(seen.review, undefined); assert.equal(seen.pin, undefined); assert.equal(seen.asking, undefined);
  assert.doesNotMatch(text, /right|"key"|host"?:"|"last"/); assert.equal(text.includes(race.round[1].q), false, 'only the open question');
  act(race, { t: 'pick', key: 'anna', pos: 0, i: 0 });
  assert.equal(view(race, 'anna').last.right, race.round[0].right);
});

test('there is no clock: a question waits for its answer, and speed does not count', () => {
  const race = make(); join(race, 'anna');
  act(race, { t: 'next', key: 'host' }); const open = view(race, 'host').ask;
  act(race, { t: 'next', key: 'host' }); assert.deepEqual(view(race, 'host').ask, open, 'asking again changes nothing'); assert.deepEqual(Object.keys(open), ['q', 'options']);
  act(race, { t: 'pick', key: 'host', pos: 0, i: null }); assert.equal(view(race, 'host').pos, 0, 'only a real answer counts');
  act(race, { t: 'pick', key: 'host', pos: 0, i: race.round[0].right }); act(race, { t: 'pick', key: 'host', pos: 0, i: (race.round[0].right + 1) % 4 }); act(race, { t: 'pick', key: 'host', pos: 1, i: 0 });
  assert.deepEqual(view(race, 'host').seats[0].hits, [true], 'one answer for one question');
  const twin = make(); join(twin, 'anna'); play(twin, 'host', 4); play(twin, 'anna', 4);
  assert.deepEqual(view(twin, 'host').seats.map((s) => s.place), [1, 1], 'equal lamps share a place'); assert.doesNotMatch(JSON.stringify(view(twin, 'host')), /"ms"/);
});

test('the host closes and opens the race', () => {
  const race = make(); join(race, 'anna'); join(race, 'bela'); join(race, 'cili');
  play(race, 'host', 2);
  act(race, { t: 'next', key: 'anna' }); act(race, { t: 'pick', key: 'anna', pos: 0, i: race.round[0].right });
  act(race, { t: 'open', key: 'anna', on: false }); act(race, { t: 'open', key: 'host' }); assert.equal(race.open, true, 'only the host, and only with a clear word');
  act(race, { t: 'next', key: 'cili' }); act(race, { t: 'open', key: 'host', on: false });
  const seen = view(race, 'anna');
  assert.equal(seen.final, true); assert.deepEqual(seen.seats.map((s) => s.place), [1, 2, undefined, undefined]);
  assert.deepEqual(seen.review.map((c) => c.q), [race.round[0].q], 'no answers to questions that may still come'); assert.equal(view(race, 'host').review.length, 5);
  act(race, { t: 'next', key: 'bela' }); assert.equal(view(race, 'bela').ask, undefined, 'closed');
  act(race, { t: 'pick', key: 'cili', pos: 0, i: 0 }); assert.equal(view(race, 'cili').ask, undefined); assert.equal(view(race, 'cili').pos, 0, 'an open question waits');
  assert.equal(act(race, { t: 'look', key: 'new', pin: 'pin' }), 'shut'); assert.equal(act(race, { t: 'look', key: 'new', pin: 'bad' }), 'pin');
  act(race, { t: 'open', key: 'host', on: true }); assert.equal(view(race, 'cili').ask.q, race.round[0].q, 'and is still there'); play(race, 'bela', 5);
  assert.deepEqual(view(race, 'host').seats.map((s) => s.place), [2, undefined, 1, undefined]);
});

test('leaving: without an answer the place is free, afterwards nobody waits', () => {
  const race = make(); join(race, 'anna'); join(race, 'bela');
  act(race, { t: 'next', key: 'bela' }); act(race, { t: 'quit', key: 'anna' }); act(race, { t: 'quit', key: 'bela' }); act(race, { t: 'quit', key: 'host' });
  assert.deepEqual(race.seats.map((s) => [s.key, s.gone]), [['host', false], ['bela', true]]);
  assert.equal(view(race, 'host').waiting, 1);
});

test('eight places, a full door, and odd messages', () => {
  const race = make(); for (let i = 0; i < 7; i++) join(race, 'p' + i);
  assert.equal(act(race, { t: 'look', key: 'p9', pin: 'pin' }), 'full'); assert.equal(new Set(race.seats.map((s) => s.look)).size, 8);
  const before = JSON.stringify(race);
  for (const m of [{ t: 'pick', pos: 0, i: 1 }, { t: 'let', id: 'zz', ok: true }, { t: 'nothing' }, {}]) assert.equal(act(race, { ...m, key: 'host' }), null);
  assert.equal(JSON.stringify(race), before);
  act(race, { t: 'next', key: 'host' }); for (const i of [4, -1, 1.5, '1', undefined]) act(race, { t: 'pick', key: 'host', pos: 0, i }); assert.equal(view(race, 'host').pos, 0);
});
