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
//     {t:'chat', text}                          chat message to everyone online (<= 140 chars)
//     {t:'voice', on}                           toggle experimental proximity voice opt-in
//     binary [0x56, seq, pred(i16LE), step(u8), count(u16LE), ...imaAdpcm]   voice audio frame
//   server -> client
//     {t:'welcome', you, players:[[n, name]], voice:[n,...]}   your number, players and voice-enabled peers
//     {t:'join', n, name} / {t:'leave', n}
//     {t:'s', p:[[n, x, y, z, h, sp, ph, f]]}   latest state of everyone else
//     {t:'e', n, k}                             someone bellowed or rammed
//     {t:'chat', n, name, text}                 chat message from player n
//     {t:'chat_err', code}                      chat rejected ('rate' or 'empty')
//     {t:'voice', n, on}                        player n toggled experimental voice
//     binary [0x56, sender(u32LE), seq, pred(i16LE), step(u8), count(u16LE), ...imaAdpcm]  relayed within 95 m
'use strict';

const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT !== undefined ? Number(process.env.PORT) : 8080;
const MAX_PLAYERS = Number(process.env.MAX_PLAYERS) || 64;
const TICK_MS = 100;            // snapshot rate: 10 per second
const STALE_MS = 10000;         // a player silent this long is dropped
const PING_MS = 25000;          // keeps proxies from closing idle sockets
const MAX_MSGS_PER_S = 30;      // gameplay state/events budget per player
const MAX_VOICE_PER_S = 26;     // binary voice audio frame budget (50 ms frames = 20/s normal)
const MAX_RAW_PER_S = 100;      // hard abuse cap across all message types
const CHAT_MIN_MS = 800;        // chat rate limit per player
const MAX_VOICE_TOGGLES = 4;    // burst allowance for voice on/off toggles (refills 1/s)
const MAX_CHAT_LEN = 140;
const VOICE_MAGIC = 0x56;       // 'V' binary voice frame tag
const VOICE_RANGE = 95;         // server-enforced proximity forwarding radius (m)
const VOICE_RANGE_SQ = VOICE_RANGE * VOICE_RANGE;
const MAX_VOICE_BYTES = 640;    // max binary voice packet bytes
const MAX_VOICE_FANOUT = 16;    // max nearby recipients per voice frame
const F_AWAY = 16;              // minigame/away flag bit in state[7]
const ALLOWED = (process.env.ALLOWED_ORIGINS || 'https://ghosthugger.github.io')
  .split(',').map(s => s.trim()).filter(Boolean);

function originOk(origin) {
  if (!origin) return false;
  if (ALLOWED.includes('*') || ALLOWED.includes(origin)) return true;
  // Local testing: python3 -m http.server, opening game.html from disk
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) || origin === 'null';
}

// Names and chat messages are visible to everyone, so they must stay kind (constitution rule 8).
const BLOCKED = ['fitta', 'fittor', 'fittig', 'kuk', 'hora', 'horung', 'jävl', 'javl', 'neger', 'bög', 'mongo',
  'idiot', 'dumhuvud', 'skitstöv', 'pucko', 'arsel', 'hitler', 'nazi', 'cp', 'fuck', 'shit', 'cunt', 'bitch',
  'whore', 'nigg', 'fag', 'retard', 'slut', 'rape', 'våldt', 'sieg'];
const BLOCKED_SQUEEZED = BLOCKED.map(b => b.replace(/(.)\1+/gu, '$1'));
function isBlockedWord(w) {
  const low = w.toLowerCase();
  if (BLOCKED.some(b => low.startsWith(b))) return true;
  const sq = low.replace(/(.)\1+/gu, '$1');
  return BLOCKED_SQUEEZED.some(b => b.length >= 3 && sq.startsWith(b));
}
function cleanName(raw) {
  if (typeof raw !== 'string') return 'Älg';
  let s = [...raw.normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, 16).join('').trim();
  const compact = s.replace(/[.\-_*]+/g, '');
  const words = s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!s || words.some(isBlockedWord) || (compact && isBlockedWord(compact))) s = 'Älg';
  return s;
}

function cleanChat(raw) {
  if (typeof raw !== 'string') return '';
  let s = [...raw.normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, MAX_CHAT_LEN).join('').trim();
  if (!s) return '';
  // Catch simple symbol-separated evasions like f.u.c.k or f-u-c-k
  s = s.replace(/(^|[^\p{L}\p{N}])([\p{L}](?:[.\-_*]+[\p{L}]){2,})(?=$|[^\p{L}\p{N}])/gu, (m, pre, tok) => {
    const joined = tok.replace(/[.\-_*]+/g, '');
    return isBlockedWord(joined) ? pre + '***' : m;
  });
  s = s.replace(/[\p{L}\p{N}]+/gu, w => (isBlockedWord(w) ? '***' : w));
  return s;
}

function isValidVoiceFrame(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8 || buf.length > MAX_VOICE_BYTES) return false;
  if (buf[0] !== VOICE_MAGIC) return false;
  if (buf[4] > 88) return false; // IMA-ADPCM step index 0..88
  const sampleCount = buf.readUInt16LE(5);
  if (sampleCount < 1 || sampleCount > 1200) return false;
  return buf.length === 7 + Math.ceil(sampleCount / 2);
}

const num = (v, lim) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= lim) ? Math.round(v * 100) / 100 : null;

const players = new Map();      // n -> {ws, name, st, seen, joined, voice, ...}
let nextN = 1;

const server = http.createServer((req, res) => {
  // Plain HTTP answers health checks and shows how many elks are online.
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify({ ok: true, players: [...players.values()].filter(p => p.joined).length }));
});

// 2 KB payload limit covers chat + binary proximity voice frames while staying DoS-safe.
const wss = new WebSocketServer({ server, maxPayload: 2048, perMessageDeflate: false });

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
  const p = {
    ws, name: 'Älg', st: null, seen: Date.now(), joined: false, alive: true,
    budget: MAX_MSGS_PER_S, rawBudget: MAX_RAW_PER_S, voiceBudget: MAX_VOICE_PER_S,
    voiceToggleBudget: MAX_VOICE_TOGGLES, ev: 0, chatAt: 0, voice: false,
  };
  players.set(n, p);

  ws.on('pong', () => { p.alive = true; });
  ws.on('message', (data, isBinary) => {
    if (--p.rawBudget < 0) return drop(n);
    // Binary frames carry proximity voice audio, relayed strictly to opted-in players within VOICE_RANGE.
    if (isBinary) {
      if (!p.joined || !p.voice) return;
      if (p.voiceBudget < 1) return;
      const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
      if (!isValidVoiceFrame(buf)) return;
      p.seen = Date.now();
      if (!p.st || (p.st[7] & F_AWAY)) return;
      p.voiceBudget--;
      const sx = p.st[1], sy = p.st[2], sz = p.st[3];
      const targets = [];
      for (const [k, o] of players) {
        if (k === n || !o.joined || !o.voice || o.ws.readyState !== 1) continue;
        if (o.ws.bufferedAmount > 16384) continue;
        if (!o.st || (o.st[7] & F_AWAY)) continue;
        const dx = o.st[1] - sx, dy = o.st[2] - sy, dz = o.st[3] - sz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 <= VOICE_RANGE_SQ) targets.push([d2, o.ws]);
      }
      if (!targets.length) return;
      if (targets.length > MAX_VOICE_FANOUT) {
        targets.sort((a, b) => a[0] - b[0]);
        targets.length = MAX_VOICE_FANOUT;
      }
      const out = Buffer.allocUnsafe(buf.length + 4);
      out[0] = VOICE_MAGIC;
      out.writeUInt32LE(n >>> 0, 1);
      buf.copy(out, 5, 1);
      for (let i = 0; i < targets.length; i++) {
        targets[i][1].send(out, { binary: true });
      }
      return;
    }
    if (--p.budget < 0) return drop(n);
    let m;
    try { m = JSON.parse(data.toString()); } catch (e) { return drop(n); }
    if (!m || typeof m !== 'object') return;
    p.seen = Date.now();
    if (m.t === 'hello' && !p.joined) {
      p.name = cleanName(m.name);
      p.joined = true;
      const others = [];
      const voice = [];
      for (const [k, o] of players) {
        if (k !== n && o.joined) {
          others.push([k, o.name]);
          if (o.voice) voice.push(k);
        }
      }
      send(ws, { t: 'welcome', you: n, players: others, voice });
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
    } else if (m.t === 'chat' && p.joined) {
      if (typeof m.text !== 'string') return;
      const now = Date.now();
      if (now - p.chatAt < CHAT_MIN_MS) {
        send(ws, { t: 'chat_err', code: 'rate' });
        return;
      }
      const text = cleanChat(m.text);
      if (!text) {
        send(ws, { t: 'chat_err', code: 'empty' });
        return;
      }
      p.chatAt = now;
      broadcast({ t: 'chat', n, name: p.name, text });
    } else if (m.t === 'voice' && p.joined) {
      if (typeof m.on !== 'boolean') return;
      if (p.voice !== m.on) {
        if (m.on) {
          if (p.voiceToggleBudget < 1) return;
          p.voiceToggleBudget--;
        }
        p.voice = m.on;
        broadcast({ t: 'voice', n, on: m.on }, n);
      }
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
    p.rawBudget = Math.min(MAX_RAW_PER_S, p.rawBudget + MAX_RAW_PER_S * TICK_MS / 1000);
    p.voiceBudget = Math.min(MAX_VOICE_PER_S, p.voiceBudget + MAX_VOICE_PER_S * TICK_MS / 1000);
    p.voiceToggleBudget = Math.min(MAX_VOICE_TOGGLES, p.voiceToggleBudget + TICK_MS / 1000);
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
module.exports = { server, cleanName, cleanChat, isValidVoiceFrame };
