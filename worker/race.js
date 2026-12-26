// Rules of the race, without anything from Cloudflare, so that they can be tested in Node.

export const PLACES = 8;
export const MOST = 20;
export const TIMES = { count: 3500, ask: 20_000, show: 4000 };

const text = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const same = (value) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const isNumber = (value) => /^\d{1,9}$/.test(value);

export function shuffle(list, random = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export const cleanName = (value) => (typeof value === 'string' ? value : '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 12);

/** Turns what the browser sent into a clean list of questions, or null when a race cannot be made of it. */
export function cleanSet(body) {
  if (!Array.isArray(body?.list)) return null;
  const list = body.list.slice(0, MOST).map((c) => ({ q: text(c?.q, 300), a: text(c?.a, 120), w: (Array.isArray(c?.w) ? c.w : []).slice(0, 6).map((x) => text(x, 120)).filter(Boolean) })).filter((c) => c.q && c.a);
  const set = { name: text(body.name, 60) || 'Race', list };
  return list.length >= 2 && list.every((c) => wrongs(c, list).length === 3) ? set : null;
}

/** Three wrong answers: the ones that came with the question, then nearby numbers, then answers to other questions. */
export function wrongs(card, list, random = Math.random) {
  const out = [], used = new Set([same(card.a)]);
  const add = (value) => { if (out.length < 3 && !used.has(same(value))) { used.add(same(value)); out.push(value); } };
  shuffle(card.w, random).forEach(add);
  if (isNumber(card.a)) {
    const n = Number(card.a), step = n >= 100 ? 10 ** (String(n).length - 2) : n >= 20 ? 5 : 1;
    shuffle([-2, -1, 1, 2, 3].map((k) => n + k * step).filter((v) => v >= 0), random).forEach((v) => add(String(v)));
  } else {
    // Answers of about the same length do not give themselves away
    const near = list.map((c) => c.a).filter((a) => !isNumber(a) && !used.has(same(a))).sort((x, y) => Math.abs(x.length - card.a.length) - Math.abs(y.length - card.a.length));
    shuffle(near.slice(0, 5), random).forEach(add);
    near.forEach(add);
    list.forEach((c) => add(c.a));
  }
  return out;
}

/** The questions of one round, in a new order and with their four options shuffled. */
export function deal(list, random = Math.random) {
  return shuffle(list, random).map((c) => {
    const options = shuffle([c.a, ...wrongs(c, list, random)], random);
    return { q: c.q, options, right: options.indexOf(c.a) };
  });
}

/** Counts tries within a span of time that starts with the first one. */
export function attempt(log, span, now = Date.now()) {
  const live = log && now - log.since < span ? log : { n: 0, since: now };
  return { n: live.n + 1, since: live.since };
}
export const tooMany = (log, span, most, now = Date.now()) => !!log && now - log.since < span && log.n >= most;

/** What strangers see of a public room, or null when there is nothing to show. The right answers and other names stay out. */
export function notice(room, online) {
  if (!room?.open || !online.length) return null;
  const playing = !['lobby', 'over'].includes(room.phase);
  return { name: online[0].name, set: room.set.name, count: room.set.list.length, players: online.length, state: playing ? 'playing' : online.length >= PLACES ? 'full' : 'waiting' };
}

/** Most lamps first; with equal lamps the faster player. Returns places from 1, equal ones shared. */
export function places(seats) {
  const lit = (s) => s.hits.filter(Boolean).length;
  const better = (a, b) => lit(b) - lit(a) || a.ms - b.ms;
  return seats.map((s) => 1 + seats.filter((o) => better(o, s) < 0).length);
}
