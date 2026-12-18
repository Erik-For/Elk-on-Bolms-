// Starts the relay on a free port and checks the basics with two fake players.
'use strict';
process.env.PORT = '0';
const assert = require('assert');
const WebSocket = require('ws');
const { server, cleanName } = require('./index.js');

assert.strictEqual(cleanName('  Gösta  '), 'Gösta');
assert.strictEqual(cleanName('Thora'), 'Thora');
assert.strictEqual(cleanName('fuckface'), 'Älg');
assert.strictEqual(cleanName(''), 'Älg');
assert.strictEqual(cleanName('a\u0000b\u202ec'), 'abc');
assert.strictEqual(cleanName('x'.repeat(40)).length, 16);

const wait = (ws, t) => new Promise((res, rej) => {
  const to = setTimeout(() => rej(new Error('timeout waiting for ' + t)), 3000);
  ws.on('message', function h(d) { const m = JSON.parse(d); if (m.t === t) { clearTimeout(to); ws.off('message', h); res(m); } });
});

server.on('listening', async () => {
  const url = 'ws://127.0.0.1:' + server.address().port;
  const origin = 'https://ghosthugger.github.io';
  try {
    const bad = new WebSocket(url, { origin: 'https://evil.example' });
    await new Promise(r => bad.on('close', r));

    const a = new WebSocket(url, { origin });
    await new Promise(r => a.on('open', r));
    const wa = wait(a, 'welcome');
    a.send(JSON.stringify({ t: 'hello', name: 'Anna' }));
    const welA = await wa;
    assert.deepStrictEqual(welA.players, []);

    const b = new WebSocket(url, { origin });
    await new Promise(r => b.on('open', r));
    const joined = wait(a, 'join');
    const wb = wait(b, 'welcome');
    b.send(JSON.stringify({ t: 'hello', name: 'Bertil' }));
    const welB = await wb;
    assert.deepStrictEqual(welB.players, [[welA.you, 'Anna']]);
    assert.strictEqual((await joined).name, 'Bertil');

    const snap = wait(b, 's');
    a.send(JSON.stringify({ t: 's', x: 10.123, y: 2, z: -5, h: 1.5, sp: 3, ph: 7, f: 1 }));
    const s = await snap;
    assert.deepStrictEqual(s.p[0], [welA.you, 10.12, 2, -5, 1.5, 3, 7, 1]);

    const ev = wait(b, 'e');
    a.send(JSON.stringify({ t: 'e', k: 'bellow' }));
    assert.strictEqual((await ev).k, 'bellow');

    const left = wait(b, 'leave');
    a.close();
    assert.strictEqual((await left).n, welA.you);
    b.close();
    console.log('relay tests passed');
    process.exit(0);
  } catch (e) { console.error(e); process.exit(1); }
});
