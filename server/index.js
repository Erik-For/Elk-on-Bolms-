// Multiplayer relay for The Elk of Bolmsö.
//
// Every browser runs its own world and sends only its own elk's state. The
// server keeps the latest state per player and sends everyone a combined
// snapshot 10 times a second. It runs no game logic, so police, wolves,
// apples and smashed things stay local to each player.
//
// Protocol (JSON text frames):
//   client -> server
//     {t:'hello', name}                         first message, once
//     {t:'s', x, y, z, h, sp, ph, f}            elk state, up to 15 times a second
//     {t:'e', k}                                one-off event: 'bellow' or 'ram'
//   server -> client
//     {t:'welcome', you, players:[[n, name]]}   your number and everyone already here
//     {t:'join', n, name} / {t:'leave', n}
//     {t:'s', p:[[n, x, y, z, h, sp, ph, f]]}   latest state of everyone else
//     {t:'e', n, k}                             someone bellowed or rammed
'use strict';

const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT !== undefined ? Number(process.env.PORT) : 8080;
const MAX_PLAYERS = Number(process.env.MAX_PLAYERS) || 64;
const TICK_MS = 100;            // snapshot rate: 10 per second
const STALE_MS = 10000;         // a player silent this long is dropped
const PING_MS = 25000;          // keeps proxies from closing idle sockets
const MAX_MSGS_PER_S = 30;      // the game sends 10-15; more than this is a misbehaving client
const ALLOWED = (process.env.ALLOWED_ORIGINS || 'https://ghosthugger.github.io')
  .split(',').map(s => s.trim()).filter(Boolean);

function originOk(origin) {
  if (!origin) return false;
  if (ALLOWED.includes('*') || ALLOWED.includes(origin)) return true;
  // Local testing: python3 -m http.server, opening game.html from disk
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) || origin === 'null';
}

// Names float over the elk for everyone to see, so they must stay kind (constitution rule 8).
// A name is replaced if any word in it starts with one of these.
const BLOCKED = ['fitta', 'kuk', 'hora', 'jävl', 'javl', 'neger', 'bög', 'mongo', 'idiot', 'hitler', 'nazi', 'cp',
  'fuck', 'shit', 'cunt', 'bitch', 'whore', 'nigg', 'fag', 'retard', 'slut', 'rape', 'våldt', 'sieg'];
function cleanName(raw) {
  let s = String(raw || '').normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  const words = s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!s || words.some(w => BLOCKED.some(b => w.startsWith(b)))) s = 'Älg';
  return s;
}

const num = (v, lim) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= lim) ? Math.round(v * 100) / 100 : null;

const players = new Map();      // n -> {ws, name, st, seen, joined}
let nextN = 1;

const server = http.createServer((req, res) => {
  // Plain HTTP answers health checks and shows how many elks are online.
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify({ ok: true, players: [...players.values()].filter(p => p.joined).length }));
});

const wss = new WebSocketServer({ server, maxPayload: 1024, perMessageDeflate: false });

function send(ws, obj) { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); }
function broadcast(obj, except) {
  const data = JSON.stringify(obj);
  for (const [n, p] of players) if (n !== except && p.joined && p.ws.readyState === 1) p.ws.send(data);
}

function drop(n) {
  const p = players.get(n);
  if (!p) return;
  players.delete(n);
  if (p.joined) broadcast({ t: 'leave', n });
  try { p.ws.terminate(); } catch (e) { /* already closed */ }
}

wss.on('connection', (ws, req) => {
  if (!originOk(req.headers.origin)) { ws.close(1008, 'origin'); return; }
  if (players.size >= MAX_PLAYERS) { ws.close(1013, 'full'); return; }
  const n = nextN++;
  const p = { ws, name: 'Älg', st: null, seen: Date.now(), joined: false, alive: true, budget: MAX_MSGS_PER_S, ev: 0 };
  players.set(n, p);

  ws.on('pong', () => { p.alive = true; });
  ws.on('message', (data, isBinary) => {
    if (isBinary) return drop(n);
    if (--p.budget < 0) return drop(n);
    let m;
    try { m = JSON.parse(data.toString()); } catch (e) { return drop(n); }
    if (!m || typeof m !== 'object') return;
    p.seen = Date.now();
    if (m.t === 'hello' && !p.joined) {
      p.name = cleanName(m.name);
      p.joined = true;
      const others = [];
      for (const [k, o] of players) if (k !== n && o.joined) others.push([k, o.name]);
      send(ws, { t: 'welcome', you: n, players: others });
      broadcast({ t: 'join', n, name: p.name }, n);
    } else if (m.t === 's' && p.joined) {
      const x = num(m.x, 50000), y = num(m.y, 2000), z = num(m.z, 50000);
      if (x === null || y === null || z === null) return;
      p.st = [n, x, y, z, num(m.h, 1000) || 0, num(m.sp, 100) || 0, num(m.ph, 1e6) || 0, (m.f | 0) & 255];
    } else if (m.t === 'e' && p.joined && (m.k === 'bellow' || m.k === 'ram')) {
      const now = Date.now();
      if (now - p.ev < 300) return;       // one event per 0.3 s is plenty
      p.ev = now;
      broadcast({ t: 'e', n, k: m.k }, n);
    }
  });
  ws.on('close', () => drop(n));
  ws.on('error', () => drop(n));
});

// Snapshots: one message per tick to each player, holding everyone else's latest state.
setInterval(() => {
  const now = Date.now();
  const all = [];
  for (const [n, p] of players) {
    p.budget = Math.min(MAX_MSGS_PER_S, p.budget + MAX_MSGS_PER_S * TICK_MS / 1000);
    if (now - p.seen > STALE_MS) { drop(n); continue; }
    if (p.joined && p.st) all.push(p.st);
  }
  if (!all.length) return;
  for (const [n, p] of players) {
    if (!p.joined || p.ws.readyState !== 1) continue;
    const others = all.filter(s => s[0] !== n);
    if (others.length) p.ws.send(JSON.stringify({ t: 's', p: others }));
  }
}, TICK_MS);

setInterval(() => {
  for (const [n, p] of players) {
    if (!p.alive) { drop(n); continue; }
    p.alive = false;
    try { p.ws.ping(); } catch (e) { drop(n); }
  }
}, PING_MS);

server.listen(PORT, () => console.log(`elk relay listening on :${server.address().port}, origins ${ALLOWED.join(' ')}`));
module.exports = { server, cleanName };
