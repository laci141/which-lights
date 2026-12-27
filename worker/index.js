// Rooms for two to eight players. The room asks the questions, keeps the time and counts the lamps; browsers only
// send which option was picked. The right option leaves the server when a question is over, not before.

import { DurableObject } from 'cloudflare:workers';
import { PLACES, TIMES, attempt, cleanName, cleanSet, deal, notice, places, tooMany } from './race.js';
import { KEEP, act, create, view } from './slow.js';

const CODE = /^\d{32}$/;
const KEY = /^[\w-]{16,64}$/;
const BODY = 60_000;
const IDLE = 10 * 60_000;
const STALE = 25 * 60_000; // an open room tells the list about itself at least every ten minutes
const LISTED = 30;
const HOUR = 60 * 60_000;
// What one internet connection may do before it has to wait
const LIMITS = { wrong: { most: 3, span: 4 * HOUR }, refused: { most: 5, span: HOUR }, open: { most: 30, span: HOUR } };
const ASKING = 12; // people waiting at one door

/** 32 random digits, about 106 bits. A room has two: one is in the link, the other is sent separately, so a link in wrong hands is not enough. */
const newCode = () => {
  let code = '';
  while (code.length < 32) for (const n of crypto.getRandomValues(new Uint8Array(32))) if (n < 250 && code.length < 32) code += n % 10; // 250: every digit equally likely
  return code;
};
// The first digit tells the page and the server which kind of race it is: 9 for one that everybody plays at their own time
const SLOW = /^9\d{31}$/;
const roomCode = (slow) => { for (;;) { const code = newCode(); if (slow) return `9${code.slice(1)}`; if (code[0] !== '9') return code; } };

/** A name for one internet connection that does not show its address. An IPv6 connection owns the whole first half. */
const sender = async (request) => {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local', part = ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip;
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`which-lights ${part}`));
  return Array.from(new Uint8Array(hash).slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    // Only pages from this address may use the rooms.
    const origin = request.headers.get('Origin');
    const reading = request.method === 'GET' && !request.headers.has('Upgrade');
    if (origin ? !URL.canParse(origin) || new URL(origin).host !== url.host : !reading) return new Response('Forbidden', { status: 403 });
    if (url.pathname === '/api/rooms' && request.method === 'GET') return Response.json({ rooms: true });
    if (url.pathname === '/api/rooms/open' && request.method === 'GET') return Response.json({ rooms: await env.LOBBY.getByName('all').rooms() }, { headers: { 'Cache-Control': 'no-store' } });
    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      const body = await request.text();
      if (body.length > BODY) return new Response('Too long', { status: 413 });
      let set = null, open = false, owner = '';
      try { const sent = JSON.parse(body); set = cleanSet(sent); open = sent.open === true; owner = String(sent.key); } catch { /* answered below */ }
      if (!set) return new Response('Not enough questions', { status: 400 });
      if (!KEY.test(owner)) return new Response('No key', { status: 400 });
      const guard = env.GUARD.getByName(await sender(request));
      if (await guard.over('open')) return new Response('Too many rooms', { status: 429 });
      await guard.note('open');
      for (let i = 0; i < 6; i++) {
        const code = roomCode(false);
        if (await env.ROOMS.getByName(code).claim(code, set, open, owner)) return Response.json({ code });
      }
      return new Response('No free room', { status: 503 });
    }
    if (url.pathname === '/api/slow' && request.method === 'POST') return slow(request, env);
    const code = url.pathname.match(/^\/api\/rooms\/(\d+)$/)?.[1];
    if (!code || !CODE.test(code)) return new Response('Not found', { status: 404 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    const from = await sender(request), inner = new Request(request);
    inner.headers.set('X-From', from);
    inner.headers.set('X-Shut', await env.GUARD.getByName(from).shut() ? '1' : '0');
    return env.ROOMS.getByName(code).fetch(inner);
  },
};

/** A race at everybody's own time. Codes and keys come in the body, so that they are in no address and in no log. */
async function slow(request, env) {
  const body = await request.text(), refuse = (why, left) => Response.json({ t: 'refused', why, left });
  if (body.length > BODY) return new Response('Too long', { status: 413 });
  let m = null;
  try { m = JSON.parse(body); } catch { /* answered below */ }
  if (!KEY.test(typeof m?.key === 'string' ? m.key : '')) return new Response('No key', { status: 400 });
  const guard = env.GUARD.getByName(await sender(request));
  if (m.t === 'new') {
    const set = cleanSet(m);
    if (!set) return refuse('few');
    if (await guard.over('open')) return refuse('slow');
    await guard.note('open');
    const code = roomCode(true);
    return Response.json({ code, ...(await env.SLOW.getByName(code).open({ code, pin: newCode(), owner: m.key, name: m.me, set })) });
  }
  if (typeof m.code !== 'string' || !SLOW.test(m.code) || body.length > 1000) return new Response('Not found', { status: 404 });
  const got = await env.SLOW.getByName(m.code).act(m, await guard.shut());
  if (got.why === 'wrong' || got.why === 'pin') { const left = await guard.note('wrong'); return refuse(left ? got.why : 'slow', left); }
  return Response.json(got);
}

/** Remembers for a while what went wrong from one connection: wrong codes, refused requests, opened rooms. */
export class Guard extends DurableObject {
  /** Notes one more and returns how many are left. */
  async note(kind) {
    const { most, span } = LIMITS[kind], log = attempt(await this.ctx.storage.get(kind), span);
    await this.ctx.storage.put(kind, log);
    await this.ctx.storage.setAlarm(Date.now() + LIMITS.wrong.span); // then everything is forgotten
    return Math.max(0, most - log.n);
  }

  async over(kind) { return tooMany(await this.ctx.storage.get(kind), LIMITS[kind].span, LIMITS[kind].most); }

  async shut() { return await this.over('wrong') || await this.over('refused'); }

  async alarm() { await this.ctx.storage.deleteAll(); }
}

/** The list of public rooms. Rooms write themselves in and out; private rooms never get here. */
export class Lobby extends DurableObject {
  async tell(code, entry) {
    if (entry) await this.ctx.storage.put(code, { ...entry, at: Date.now() }); else await this.ctx.storage.delete(code);
  }

  async rooms() {
    const all = [...(await this.ctx.storage.list())], old = all.filter(([, e]) => Date.now() - e.at > STALE).map(([code]) => code);
    if (old.length) await this.ctx.storage.delete(old.slice(0, 128));
    const order = ['waiting', 'full', 'playing'];
    return all.filter(([code]) => !old.includes(code)).sort(([, a], [, b]) => order.indexOf(a.state) - order.indexOf(b.state) || b.at - a.at)
      .slice(0, LISTED).map(([code, { at, ...entry }]) => ({ code, ...entry }));
  }
}

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => { this.room = (await ctx.storage.get('room')) ?? null; this.ended = !this.room && !!(await ctx.storage.get('ended')); });
    this.pace = new Map();
    this.told = undefined; // what the list last heard
    this.telling = Promise.resolve();
  }

  /** Opens the room under this code, unless somebody already uses it. */
  async claim(code, set, open, owner) {
    if (this.room || this.ended) return false;
    this.room = { code, open, owner, pin: newCode(), asking: [], out: [], phase: 'lobby', set, round: [], pos: 0, began: 0, ends: 0, seats: [] };
    await this.#keep(IDLE);
    return true;
  }

  /** Stores the room; the one alarm of the room either moves the race on or closes an empty room. */
  async #keep(wait) {
    await this.ctx.storage.put('room', this.room);
    if (wait) await this.ctx.storage.setAlarm(Date.now() + wait);
  }

  /** Keeps the list of public rooms up to date, one message after the other. A private room says nothing. */
  #list(again = false) {
    if (!this.room?.code) return;
    const { code } = this.room, entry = notice(this.room, this.#online()), now = JSON.stringify(entry);
    if (now === this.told && !again || !entry && !this.room.listed) return;
    this.told = now;
    this.room.listed = !!entry;
    this.telling = this.telling.then(() => this.env.LOBBY.getByName('all').tell(code, entry)).catch(() => { this.told = undefined; });
    this.ctx.waitUntil(this.telling);
  }

  #sockets() { return this.ctx.getWebSockets().filter((ws) => ws.readyState === 1 && typeof ws.deserializeAttachment() === 'string'); }

  #online() { const keys = new Set(this.#sockets().map((ws) => ws.deserializeAttachment())); return this.room.seats.filter((s) => keys.has(s.key)); }

  /** Opens the line. Who it is and the second code follow in the first message, so that they are in no address and in no log. */
  async fetch(request) {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    const silent = this.ctx.getWebSockets().filter((ws) => ws.deserializeAttachment()?.since);
    for (const ws of silent) if (Date.now() - ws.deserializeAttachment().since > 10_000) this.#refuse(ws, 'missing');
    const from = request.headers.get('X-From'), shut = request.headers.get('X-Shut') === '1';
    if (!this.room && shut) this.#refuse(server, 'slow');
    else if (this.ended || silent.length > 20) this.#refuse(server, 'missing'); // an old invitation is not a wrong try
    else if (!this.room) await this.#wrong(server, from, 'wrong');
    else server.serializeAttachment({ since: Date.now(), from, shut });
    return new Response(null, { status: 101, webSocket: client });
  }

  /** A wrong code: counted, and the player hears how many tries are left. */
  async #wrong(ws, from, why) {
    const left = await this.env.GUARD.getByName(from).note('wrong');
    this.#refuse(ws, left ? why : 'slow', left);
  }

  #refuse(ws, why, left) {
    ws.serializeAttachment(null);
    try { ws.send(JSON.stringify({ t: 'refused', why, left })); } catch { /* it is leaving */ }
    ws.close(4000, why);
  }

  /** The first message of a connection: {key, name, pin}. */
  async #admit(server, { from, shut }, m) {
    const key = typeof m?.key === 'string' ? m.key : '', refuse = (why) => this.#refuse(server, why);
    if (m?.t !== 'hello' || !this.room || !KEY.test(key)) return refuse('missing');
    const { room } = this, online = this.#online(), known = key === room.owner || room.seats.some((s) => s.key === key) || room.asking.some((a) => a.key === key);
    if (!known && shut) return refuse('slow'); // players who are already in may come back
    if (!known && !online.length) return refuse('missing'); // nobody is there who could open the door
    if (!known && !room.open && m.pin !== room.pin) return void await this.#wrong(server, from, 'pin');
    if (room.out.includes(key)) return refuse('out');
    const playing = !['lobby', 'over'].includes(room.phase);
    let seat = room.seats.find((s) => s.key === key);
    if (!seat) {
      if (playing) return refuse('running');
      if (room.seats.length >= PLACES) room.seats = online; // gives away the places of those who left
      if (room.seats.length >= PLACES) return refuse('full');
      if (key === room.owner) seat = this.#sit(key);
      else {
        // Everybody else asks first; the host lets them in
        seat = room.asking.find((a) => a.key === key);
        if (!seat && room.asking.length >= ASKING) return refuse('full');
        if (!seat) room.asking.push(seat = { key, id: crypto.randomUUID().slice(0, 8), from });
      }
    }
    seat.name = cleanName(m.name) || seat.name || (seat.id ? 'Player' : `Player ${seat.look + 1}`);
    // The same browser coming back: its old connection ends here
    for (const ws of this.#sockets()) if (ws.deserializeAttachment() === key) { ws.serializeAttachment(null); ws.close(4001, 'replaced'); }
    server.serializeAttachment(key);
    this.#tell();
    await this.#keep(playing ? 0 : IDLE);
  }

  #sit(key, name) {
    const look = [...Array(PLACES).keys()].find((n) => !this.room.seats.some((s) => s.look === n)), seat = { key, name, look, hits: [], ms: 0, pick: null, took: 0 };
    this.room.seats.push(seat);
    return seat;
  }

  /** Ends the connection of one player or of somebody at the door. */
  #dismiss(key, why) {
    for (const ws of this.#sockets()) if (ws.deserializeAttachment() === key) this.#refuse(ws, why);
    this.pace.delete(key);
  }

  /** Everybody gets the whole state each time, so a lost message or connection leaves nothing behind. */
  #tell() {
    this.#list();
    const { phase, set, round, pos, ends, seats } = this.room, online = this.#online(), host = online[0];
    const card = round[pos], order = phase === 'over' ? places(seats) : [];
    for (const ws of this.#sockets()) {
      const key = ws.deserializeAttachment();
      if (!seats.some((s) => s.key === key)) { try { ws.send('{"t":"wait"}'); } catch { /* it is leaving */ } continue; } // the door shows nothing of the room
      const message = {
        t: 'state', phase, open: !!this.room.open, set: set.name, count: set.list.length, pos,
        ...(host?.key === key ? { pin: this.room.pin, asking: this.room.asking.map(({ id, name }) => ({ id, name })) } : {}), left: Math.max(0, ends - Date.now()),
        seats: seats.map((s, i) => ({ look: s.look, name: s.name, me: s.key === key, host: s === host, on: online.includes(s), hits: s.hits, ms: s.ms, done: s.pick !== null, ...(phase === 'show' ? { pick: s.pick } : {}), ...(phase === 'over' ? { place: order[i] } : {}) })),
        ...(phase === 'ask' || phase === 'show' ? { q: card.q, options: card.options, pick: seats.find((s) => s.key === key)?.pick ?? null } : {}),
        ...(phase === 'show' ? { right: card.right } : {}),
        ...(phase === 'over' ? { review: round.map((c) => ({ q: c.q, a: c.options[c.right] })) } : {}),
      };
      try { ws.send(JSON.stringify(message)); } catch { /* it is leaving */ }
    }
  }

  async #phase(phase) {
    this.room.phase = phase;
    this.room.began = Date.now();
    this.room.ends = Date.now() + (TIMES[phase] ?? 0);
    this.#tell();
    await this.#keep(TIMES[phase] ?? IDLE);
  }

  async #ask() { for (const s of this.room.seats) { s.pick = null; s.took = TIMES.ask; } await this.#phase('ask'); }

  async #show() {
    const { round, pos, seats } = this.room;
    for (const s of seats) { s.hits[pos] = s.pick === round[pos].right; s.ms += s.took; }
    await this.#phase('show');
  }

  async alarm() {
    if (!this.room) { this.ended = false; return void await this.ctx.storage.deleteAll(); }
    const { phase, ends, pos, round } = this.room;
    if (phase in TIMES && Date.now() < ends - 20) return void await this.ctx.storage.setAlarm(ends);
    if (phase === 'count') await this.#ask();
    else if (phase === 'ask') await this.#show();
    else if (phase === 'show' && this.#online().length && pos + 1 < round.length) { this.room.pos++; await this.#ask(); }
    else if (phase === 'show') { this.room.seats.forEach((s) => { s.pick = null; }); await this.#phase('over'); }
    else if (this.#online().length) { this.#list(true); await this.ctx.storage.setAlarm(Date.now() + IDLE); }
    else { for (const a of this.room.asking) this.#dismiss(a.key, 'missing'); this.room = null; this.ended = true; await this.ctx.storage.deleteAll(); await this.ctx.storage.put('ended', true); await this.ctx.storage.setAlarm(Date.now() + 24 * HOUR); }
  }

  async webSocketMessage(ws, data) {
    const key = ws.deserializeAttachment();
    if (!key || !this.room || typeof data !== 'string' || data.length > 300) return;
    if (key.since) {
      let hello = null;
      try { hello = JSON.parse(data); } catch { /* refused below */ }
      return void await this.#admit(ws, key, hello);
    }
    const second = Math.floor(Date.now() / 1000), pace = this.pace.get(key);
    if (pace?.second === second) { if (++pace.n > 10) return; } else this.pace.set(key, { second, n: 1 });
    let m;
    try { m = JSON.parse(data); } catch { return; }
    const room = this.room, seat = room.seats.find((s) => s.key === key), online = this.#online();
    if (!seat) { if (m?.t === 'leave') { ws.serializeAttachment(null); ws.close(4002, 'left'); await this.#gone(key); } return; }
    if (m?.t === 'start' && seat === online[0] && online.length > 1 && ['lobby', 'over'].includes(room.phase)) {
      room.seats = online;
      for (const s of room.seats) { s.hits = []; s.ms = 0; s.pick = null; }
      room.round = deal(room.set.list);
      room.pos = 0;
      await this.#phase('count');
    } else if (m?.t === 'pick' && room.phase === 'ask' && m.pos === room.pos && seat.pick === null && Number.isInteger(m.i) && m.i >= 0 && m.i < 4) {
      seat.pick = m.i;
      seat.took = Date.now() - room.began;
      if (online.every((s) => s.pick !== null)) await this.#show();
      else { this.#tell(); await this.#keep(); }
    } else if (m?.t === 'let' && seat === online[0]) {
      const guest = room.asking.find((a) => a.id === m.id);
      if (!guest || m.ok && !['lobby', 'over'].includes(room.phase)) return;
      if (m.ok === true) {
        if (room.seats.length >= PLACES) room.seats = online;
        if (room.seats.length >= PLACES) return;
        room.asking = room.asking.filter((a) => a !== guest);
        this.#sit(guest.key, guest.name);
      } else {
        room.asking = room.asking.filter((a) => a !== guest);
        this.#dismiss(guest.key, 'declined');
        this.ctx.waitUntil(this.env.GUARD.getByName(guest.from).note('refused').catch(() => {})); // asking again and again ends too
      }
      this.#tell();
      await this.#keep();
    } else if (m?.t === 'kick' && seat === online[0] && ['lobby', 'over'].includes(room.phase)) {
      const guest = room.seats.find((s) => s.look === m.look && s !== seat);
      if (!guest) return;
      room.seats = room.seats.filter((s) => s !== guest);
      room.out = [...room.out, guest.key].slice(-50);
      room.pin = newCode(); // the old one is known to somebody who should not come back
      this.#dismiss(guest.key, 'out');
      this.#tell();
      await this.#keep();
    } else if (m?.t === 'open' && seat === online[0] && typeof m.on === 'boolean') {
      room.open = m.on;
      this.#tell();
      await this.#keep();
    } else if (m?.t === 'leave') {
      ws.serializeAttachment(null);
      ws.close(4002, 'left');
      if (['lobby', 'over'].includes(room.phase)) room.seats = room.seats.filter((s) => s !== seat);
      await this.#gone(key);
    }
  }

  /** Nobody waits for a player who is gone. */
  async #gone(key) {
    if (!this.room) return;
    this.pace.delete(key);
    this.room.asking = this.room.asking.filter((a) => a.key !== key);
    const online = this.#online();
    if (this.room.phase === 'ask' && online.length && online.every((s) => s.pick !== null)) await this.#show();
    else { this.#tell(); await this.#keep(); }
  }

  async webSocketClose(ws) { const key = ws.deserializeAttachment(); ws.serializeAttachment(null); if (typeof key === 'string') await this.#gone(key); }

  async webSocketError(ws) { await this.webSocketClose(ws); }
}

/** One race that everybody plays at their own time. It lives until the host deletes it or nobody opens it for a long time. */
export class Slow extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => { this.race = (await ctx.storage.get('race')) ?? null; this.ended = !this.race && !!(await ctx.storage.get('ended')); });
    this.pace = new Map();
  }

  async open(start) {
    this.race = create(start);
    await this.ctx.storage.put('race', this.race);
    await this.#stay();
    return view(this.race, start.owner, Date.now());
  }

  /** Puts off the end; once a day is enough. */
  async #stay() { if (Date.now() - (this.stayed ?? 0) < 24 * HOUR) return; this.stayed = Date.now(); await this.ctx.storage.setAlarm(this.stayed + KEEP); }

  async act(m, shut) {
    const now = Date.now(), { race } = this, second = Math.floor(now / 1000), pace = this.pace.get(m.key);
    if (!race) return { t: 'refused', why: shut ? 'slow' : this.ended ? 'missing' : 'wrong' };
    if (pace?.second === second) { if (++pace.n > 10) return { t: 'busy' }; } else { if (this.pace.size > 100) this.pace.clear(); this.pace.set(m.key, { second, n: 1 }); }
    if (shut && ![...race.seats, ...race.asking].some((s) => s.key === m.key)) return { t: 'refused', why: 'slow' };
    if (m.t === 'delete' && m.key === race.owner) { await this.#end(); return { t: 'refused', why: 'gone' }; }
    const before = JSON.stringify(race), why = act(race, m, now);
    if (JSON.stringify(race) !== before) await this.ctx.storage.put('race', race);
    if (why) return { t: 'refused', why };
    await this.#stay();
    return m.t === 'quit' ? { t: 'refused', why: 'gone' } : view(race, m.key, now);
  }

  /** An old invitation is not a wrong try, so the code is remembered for a while, without anything else. */
  async #end() {
    this.race = null; this.ended = true;
    await this.ctx.storage.deleteAll();
    await this.ctx.storage.put('ended', true);
    await this.ctx.storage.setAlarm(Date.now() + 365 * 24 * HOUR);
  }

  async alarm() { if (this.race) await this.#end(); else { this.ended = false; await this.ctx.storage.deleteAll(); } }
}
