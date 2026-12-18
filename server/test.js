// Starts the relay on a free port and checks the basics with two fake players.
'use strict';
process.env.PORT = '0';
const assert = require('assert');
const WebSocket = require('ws');
const { server, cleanName, cleanChat, isValidVoiceFrame } = require('./index.js');

assert.strictEqual(cleanName('  Gösta  '), 'Gösta');
assert.strictEqual(cleanName('Thora'), 'Thora');
assert.strictEqual(cleanName('fuckface'), 'Älg');
assert.strictEqual(cleanName(''), 'Älg');
assert.strictEqual(cleanName({ toString: null }), 'Älg');
assert.strictEqual(cleanName('a\u0000b\u202ec'), 'abc');
assert.strictEqual(cleanName('x'.repeat(40)).length, 16);

assert.strictEqual(cleanChat('  Hej på Bolmsö!  '), 'Hej på Bolmsö!');
assert.strictEqual(cleanChat('Hej idiot där'), 'Hej *** där');
assert.strictEqual(cleanChat('Hej fuuuuck och f.u.c.k och skitstövel'), 'Hej *** och *** och ***');
assert.strictEqual(cleanChat('Fika på Bolmsö med traktor'), 'Fika på Bolmsö med traktor');
assert.strictEqual(cleanName('f.u.c.k'), 'Älg');
assert.strictEqual(cleanChat('   '), '');
assert.strictEqual(cleanChat({ toString: null }), '');
assert.strictEqual(cleanChat('a\u0000b\u202ec'), 'abc');
assert.strictEqual(cleanChat('x'.repeat(200)).length, 140);
// Emoji / surrogate pair must not be split at 140 code points
const emojiStr = 'a'.repeat(139) + '🦌x';
assert.strictEqual(cleanChat(emojiStr), 'a'.repeat(139) + '🦌');

// Binary voice frame validation
function makeVoiceFrame(seq, sampleCount) {
  const b = Buffer.alloc(7 + Math.ceil(sampleCount / 2));
  b[0] = 0x56;
  b[1] = seq & 255;
  b.writeInt16LE(1234, 2);
  b[4] = 12;
  b.writeUInt16LE(sampleCount, 5);
  b[7] = 0xab;
  return b;
}
assert.strictEqual(isValidVoiceFrame(makeVoiceFrame(1, 600)), true);
assert.strictEqual(isValidVoiceFrame(Buffer.from([0x00, 1, 0, 0, 0, 2, 0, 0])), false);
{ const bad = makeVoiceFrame(1, 10); bad[4] = 99; assert.strictEqual(isValidVoiceFrame(bad), false); }
assert.strictEqual(isValidVoiceFrame(makeVoiceFrame(1, 10).subarray(0, 9)), false);
assert.strictEqual(isValidVoiceFrame(Buffer.alloc(700, 0x56)), false);

const wait = (ws, t) => new Promise((res, rej) => {
  const to = setTimeout(() => rej(new Error('timeout waiting for ' + t)), 3000);
  ws.on('message', function h(d, isBin) {
    if (isBin) return;
    const m = JSON.parse(d);
    if (m.t === t) { clearTimeout(to); ws.off('message', h); res(m); }
  });
});
const waitBin = ws => new Promise((res, rej) => {
  const to = setTimeout(() => rej(new Error('timeout waiting for binary voice frame')), 3000);
  ws.on('message', function h(d, isBin) {
    if (!isBin) return;
    clearTimeout(to); ws.off('message', h); res(Buffer.from(d));
  });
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
    assert.deepStrictEqual(welA.voice, []);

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

    // Text chat broadcast (both sender and other player receive sanitized text)
    const chatA = wait(a, 'chat');
    const chatB = wait(b, 'chat');
    a.send(JSON.stringify({ t: 'chat', text: 'Hej Bertil, kom till bryggan!' }));
    const [mA, mB] = await Promise.all([chatA, chatB]);
    assert.strictEqual(mA.name, 'Anna');
    assert.strictEqual(mB.text, 'Hej Bertil, kom till bryggan!');

    // Chat rate limit sends chat_err without dropping connection
    const rateErr = wait(a, 'chat_err');
    a.send(JSON.stringify({ t: 'chat', text: 'För snabbt!' }));
    assert.strictEqual((await rateErr).code, 'rate');

    // Malformed payloads must not crash the relay
    a.send(JSON.stringify({ t: 'chat', text: { toString: null } }));
    a.send(JSON.stringify({ t: 'voice', on: 'not-a-bool' }));

    // Binary voice frames must not relay while voice is off
    let leakedBin = false;
    const onBinLeak = (d, isBin) => { if (isBin) leakedBin = true; };
    b.on('message', onBinLeak);
    b.send(JSON.stringify({ t: 's', x: 12, y: 2, z: -5, h: 0, sp: 0, ph: 0, f: 0 }));
    await new Promise(r => setTimeout(r, 40));
    a.send(makeVoiceFrame(1, 20), { binary: true });
    await new Promise(r => setTimeout(r, 80));
    assert.strictEqual(leakedBin, false, 'voice frame must not relay while voice is off');

    // Voice presence opt-in for both players
    const vOnB = wait(b, 'voice');
    a.send(JSON.stringify({ t: 'voice', on: true }));
    assert.deepStrictEqual(await vOnB, { t: 'voice', n: welA.you, on: true });

    // Still blocked while target has voice off
    a.send(makeVoiceFrame(2, 20), { binary: true });
    await new Promise(r => setTimeout(r, 80));
    assert.strictEqual(leakedBin, false, 'voice frame must not relay while target voice is off');

    const vOnA = wait(a, 'voice');
    b.send(JSON.stringify({ t: 'voice', on: true }));
    assert.deepStrictEqual(await vOnA, { t: 'voice', n: welB.you, on: true });

    // Far away (> 95 m) must NOT relay!
    b.send(JSON.stringify({ t: 's', x: 300, y: 2, z: -5, h: 0, sp: 0, ph: 0, f: 0 }));
    await new Promise(r => setTimeout(r, 40));
    a.send(makeVoiceFrame(3, 20), { binary: true });
    await new Promise(r => setTimeout(r, 80));
    assert.strictEqual(leakedBin, false, 'voice frame must not relay beyond 95m');

    // Inside minigame (F_AWAY = 16) must NOT relay even when close!
    b.send(JSON.stringify({ t: 's', x: 12, y: 2, z: -5, h: 0, sp: 0, ph: 0, f: 16 }));
    await new Promise(r => setTimeout(r, 40));
    a.send(makeVoiceFrame(4, 20), { binary: true });
    await new Promise(r => setTimeout(r, 80));
    assert.strictEqual(leakedBin, false, 'voice frame must not relay to away/minigame player');
    b.off('message', onBinLeak);

    // Close & not away -> relays with trusted senderId prepended!
    b.send(JSON.stringify({ t: 's', x: 25, y: 2, z: -5, h: 0, sp: 0, ph: 0, f: 0 }));
    await new Promise(r => setTimeout(r, 40));
    const binP = waitBin(b);
    const frame = makeVoiceFrame(7, 20);
    a.send(frame, { binary: true });
    const got = await binP;
    assert.strictEqual(got[0], 0x56);
    assert.strictEqual(got.readUInt32LE(1), welA.you);
    assert.strictEqual(got[5], 7);
    assert.strictEqual(got.readInt16LE(6), 1234);
    assert.strictEqual(got[8], 12);
    assert.strictEqual(got.readUInt16LE(9), 20);
    assert.strictEqual(got[11], 0xab);

    // Voice burst protection: 35 voice frames drop excess without kicking sender
    for (let i = 0; i < 35; i++) a.send(makeVoiceFrame(i, 20), { binary: true });
    const stillAlive = wait(b, 's');
    a.send(JSON.stringify({ t: 's', x: 12, y: 2, z: -4, h: 1, sp: 2, ph: 8, f: 0 }));
    assert.strictEqual((await stillAlive).p[0][1], 12);

    // Newcomer receives active voice list in welcome
    const c = new WebSocket(url, { origin });
    await new Promise(r => c.on('open', r));
    const wc = wait(c, 'welcome');
    c.send(JSON.stringify({ t: 'hello', name: 'Cesar' }));
    const welC = await wc;
    assert.deepStrictEqual(welC.voice.sort((x, y) => x - y), [welA.you, welB.you].sort((x, y) => x - y));
    c.close();

    const left = wait(b, 'leave');
    a.close();
    assert.strictEqual((await left).n, welA.you);
    b.close();
    console.log('relay tests passed');
    process.exit(0);
  } catch (e) { console.error(e); process.exit(1); }
});
