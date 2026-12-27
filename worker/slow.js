// Rules of a race that everybody plays at their own time, for as long as the host keeps it open. Nothing from Cloudflare, so that they can be tested in Node.
// Everybody gets the same questions in the same order; the server starts the clock of a question when it hands it out.

import { PLACES, TIMES, cleanName, deal, places } from './race.js';

export const DAY = 24 * 60 * 60_000;
export const KEEP = 60 * DAY; // a race that nobody has opened for so long is deleted
export const GRACE = 2000; // for a slow line
const ASKING = 12, TRIES = 40; // people at the door at one time, and altogether

const sit = (race, key, name) => {
  const look = [...Array(PLACES).keys()].find((n) => !race.seats.some((s) => s.look === n));
  race.seats.push({ key, name: cleanName(name) || `Player ${look + 1}`, look, hits: [], ms: 0, began: 0, last: null, gone: false });
};

export function create({ code, pin, owner, name, set }) {
  const race = { code, pin, owner, set: set.name, round: deal(set.list), open: true, seats: [], asking: [], out: [], tries: 0 };
  sit(race, owner, name);
  return race;
}

const finished = (race, seat) => seat.hits.length === race.round.length;

/** Closes the open question of a player: with an answer, or without one when the time is over. */
const close = (race, seat, pick, took) => {
  const pos = seat.hits.length;
  seat.hits.push(pick === race.round[pos].right);
  seat.ms += Math.min(TIMES.ask, took);
  seat.last = { pos, pick };
  seat.began = 0;
};
const settle = (race, now) => { for (const s of race.seats) if (s.began && now - s.began > TIMES.ask + GRACE) close(race, s, null, TIMES.ask); };

/** What one player may do. Returns why it is refused, or null. Doing the same twice changes nothing, so a lost reply can be asked for again. */
export function act(race, m, now) {
  settle(race, now);
  const seat = race.seats.find((s) => s.key === m.key), { open } = race;
  if (race.out.includes(m.key)) return 'declined';
  if (!seat) {
    if (race.asking.some((a) => a.key === m.key)) { if (m.t === 'quit') race.asking = race.asking.filter((a) => a.key !== m.key); return null; }
    if (m.pin !== race.pin) return 'pin';
    if (!open) return 'shut';
    if (race.seats.length >= PLACES || race.asking.length >= ASKING || race.tries >= TRIES) return 'full';
    race.tries++;
    race.asking.push({ key: m.key, id: `a${race.tries}`, name: cleanName(m.name) || 'Player' });
    return null;
  }
  if (m.t === 'next' && open && !seat.began && !finished(race, seat)) { seat.began = now; seat.last = null; seat.gone = false; }
  else if (m.t === 'pick' && seat.began && m.pos === seat.hits.length && (m.i === null || Number.isInteger(m.i) && m.i >= 0 && m.i < 4)) close(race, seat, m.i, m.i === null ? TIMES.ask : now - seat.began);
  else if (m.t === 'let' && m.key === race.owner) {
    const guest = race.asking.find((a) => a.id === m.id);
    if (!guest || m.ok === true && race.seats.length >= PLACES) return null;
    race.asking = race.asking.filter((a) => a !== guest);
    if (m.ok === true) sit(race, guest.key, guest.name); else race.out.push(guest.key);
  } else if (m.t === 'open' && m.key === race.owner && typeof m.on === 'boolean') race.open = m.on;
  else if (m.t === 'quit' && m.key !== race.owner) {
    if (seat.hits.length || seat.began) seat.gone = true; else race.seats = race.seats.filter((s) => s !== seat);
  }
  return null;
}

/** What one player may see. Lamps of others show only when both have finished, or when the race is closed; the right option only after the answer. */
export function view(race, key, now) {
  settle(race, now);
  const me = race.seats.find((s) => s.key === key), count = race.round.length;
  if (!me) return { t: 'wait', open: race.open };
  const final = !race.open && !race.seats.some((s) => s.began), ready = finished(race, me);
  const known = (s) => (final ? s.hits.length > 0 : ready && finished(race, s));
  // Questions nobody opened count as 20 seconds each, so stopping early never makes anybody faster
  const score = (s) => ({ hits: s.hits, ms: s.ms + (count - s.hits.length) * TIMES.ask });
  const ranked = race.seats.filter(known), order = places(ranked.map(score));
  const { pos, pick } = me.last ?? {}, card = me.began ? race.round[me.hits.length] : null, old = me.last ? race.round[pos] : null;
  return {
    t: 'state', set: race.set, count, open: race.open, final, host: key === race.owner, pos: me.hits.length,
    waiting: race.seats.filter((s) => !finished(race, s) && !s.gone).length,
    ...(key === race.owner ? { pin: race.pin, asking: race.asking.map(({ id, name }) => ({ id, name })) } : {}),
    seats: race.seats.map((s) => ({
      look: s.look, name: s.name, me: s === me, host: s.key === race.owner, state: finished(race, s) ? 'done' : s.gone ? 'gone' : s.hits.length || s.began ? 'playing' : 'new',
      ...(known(s) ? { ...score(s), place: order[ranked.indexOf(s)] } : s === me ? { hits: s.hits } : {}),
    })),
    ...(card ? { ask: { q: card.q, options: card.options, left: Math.max(0, me.began + TIMES.ask - now) } } : {}),
    ...(old ? { last: { pos, pick, q: old.q, options: old.options, right: old.right } } : {}),
    // The host may open a closed race again, so whoever has not finished sees only the questions behind them
    ...(ready || final ? { review: race.round.slice(0, me.hits.length).map((c) => ({ q: c.q, a: c.options[c.right] })) } : {}),
  };
}
