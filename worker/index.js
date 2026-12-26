// Rooms for two to eight players. The room asks the questions, keeps the time and counts the lamps; browsers only
// send which option was picked. The right option leaves the server when a question is over, not before.

import { DurableObject } from 'cloudflare:workers';
import { PLACES, TIMES, cleanName, cleanSet, deal, places } from './race.js';

const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels, so no words
const CODE = /^[BCDFGHJKLMNPQRSTVWXZ]{4}$/;
const KEY = /^[\w-]{16,64}$/;
const BODY = 60_000;
const IDLE = 10 * 60_000;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    // Only pages from this address may use the rooms.
    const origin = request.headers.get('Origin');
    if (origin && (!URL.canParse(origin) || new URL(origin).host !== url.host)) return new Response('Forbidden', { status: 403 });
    if (url.pathname === '/api/rooms' && request.method === 'GET') return Response.json({ rooms: true });
    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      const body = await request.text();
      if (body.length > BODY) return new Response('Too long', { status: 413 });
      let set = null;
      try { set = cleanSet(JSON.parse(body)); } catch { /* answered below */ }
      if (!set) return new Response('Not enough questions', { status: 400 });
      for (let i = 0; i < 6; i++) {
        const code = Array.from(crypto.getRandomValues(new Uint8Array(4)), (n) => LETTERS[n % LETTERS.length]).join('');
        if (await env.ROOMS.getByName(code).claim(set)) return Response.json({ code });
      }
      return new Response('No free room', { status: 503 });
    }
    const code = url.pathname.match(/^\/api\/rooms\/([A-Z]{4})$/)?.[1];
    if (!code || !CODE.test(code)) return new Response('Not found', { status: 404 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    return env.ROOMS.getByName(code).fetch(request);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => { this.room = (await ctx.storage.get('room')) ?? null; });
    this.pace = new Map();
  }

  /** Opens the room under this code, unless somebody already uses it. */
  async claim(set) {
    if (this.room) return false;
    this.room = { phase: 'lobby', set, round: [], pos: 0, began: 0, ends: 0, seats: [] };
    await this.#keep(IDLE);
    return true;
  }

  /** Stores the room; the one alarm of the room either moves the race on or closes an empty room. */
  async #keep(wait) {
    await this.ctx.storage.put('room', this.room);
    if (wait) await this.ctx.storage.setAlarm(Date.now() + wait);
  }

  #sockets() { return this.ctx.getWebSockets().filter((ws) => ws.readyState === 1 && ws.deserializeAttachment()); }

  #online() { const keys = new Set(this.#sockets().map((ws) => ws.deserializeAttachment())); return this.room.seats.filter((s) => keys.has(s.key)); }

  async fetch(request) {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    const answer = () => new Response(null, { status: 101, webSocket: client });
    const refuse = (why) => { server.send(JSON.stringify({ t: 'refused', why })); server.close(4000, why); return answer(); };
    const query = new URL(request.url).searchParams, key = query.get('key') ?? '';
    if (!this.room) return refuse('missing');
    if (!KEY.test(key)) return refuse('missing');
    const seats = this.room.seats, playing = !['lobby', 'over'].includes(this.room.phase);
    let seat = seats.find((s) => s.key === key);
    if (!seat) {
      if (playing) return refuse('running');
      const online = this.#online();
      if (seats.length >= PLACES) this.room.seats = online; // gives away the places of those who left
      if (this.room.seats.length >= PLACES) return refuse('full');
      const look = [...Array(PLACES).keys()].find((n) => !this.room.seats.some((s) => s.look === n));
      seat = { key, look, hits: [], ms: 0, pick: null, took: 0 };
      this.room.seats.push(seat);
    }
    seat.name = cleanName(query.get('name')) || seat.name || `Player ${seat.look + 1}`;
    // The same browser coming back: its old connection ends here
    for (const ws of this.#sockets()) if (ws.deserializeAttachment() === key) { ws.serializeAttachment(null); ws.close(4001, 'replaced'); }
    server.serializeAttachment(key);
    await this.#keep(playing ? 0 : IDLE);
    this.#tell();
    return answer();
  }

  /** Everybody gets the whole state each time, so a lost message or connection leaves nothing behind. */
  #tell() {
    const { phase, set, round, pos, ends, seats } = this.room, online = this.#online(), host = online[0];
    const card = round[pos], order = phase === 'over' ? places(seats) : [];
    for (const ws of this.#sockets()) {
      const key = ws.deserializeAttachment();
      const message = {
        t: 'state', phase, set: set.name, count: set.list.length, pos, left: Math.max(0, ends - Date.now()),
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
    await this.#keep(TIMES[phase] ?? IDLE);
    this.#tell();
  }

  async #ask() { for (const s of this.room.seats) { s.pick = null; s.took = TIMES.ask; } await this.#phase('ask'); }

  async #show() {
    const { round, pos, seats } = this.room;
    for (const s of seats) { s.hits[pos] = s.pick === round[pos].right; s.ms += s.took; }
    await this.#phase('show');
  }

  async alarm() {
    if (!this.room) return;
    const { phase, ends, pos, round } = this.room;
    if (phase in TIMES && Date.now() < ends - 20) return void await this.ctx.storage.setAlarm(ends);
    if (phase === 'count') await this.#ask();
    else if (phase === 'ask') await this.#show();
    else if (phase === 'show' && this.#sockets().length && pos + 1 < round.length) { this.room.pos++; await this.#ask(); }
    else if (phase === 'show') { this.room.seats.forEach((s) => { s.pick = null; }); await this.#phase('over'); }
    else if (this.#sockets().length) await this.ctx.storage.setAlarm(Date.now() + IDLE);
    else { this.room = null; await this.ctx.storage.deleteAll(); }
  }

  async webSocketMessage(ws, data) {
    const key = ws.deserializeAttachment();
    if (!key || !this.room || typeof data !== 'string' || data.length > 200) return;
    const second = Math.floor(Date.now() / 1000), pace = this.pace.get(key);
    if (pace?.second === second) { if (++pace.n > 10) return; } else this.pace.set(key, { second, n: 1 });
    let m;
    try { m = JSON.parse(data); } catch { return; }
    const room = this.room, seat = room.seats.find((s) => s.key === key), online = this.#online();
    if (!seat) return;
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
      else { await this.#keep(); this.#tell(); }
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
    const online = this.#online();
    if (this.room.phase === 'ask' && online.length && online.every((s) => s.pick !== null)) await this.#show();
    else { await this.#keep(); this.#tell(); }
  }

  async webSocketClose(ws) { const key = ws.deserializeAttachment(); ws.serializeAttachment(null); if (key) await this.#gone(key); }

  async webSocketError(ws) { await this.webSocketClose(ws); }
}
