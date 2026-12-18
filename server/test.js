// Starts the relay on a free port and checks the basics with two fake players.
'use strict';
process.env.PORT = '0';
const assert = require('assert');
const WebSocket = require('ws');
const { server, cleanName, cleanChat, cleanRtcSig } = require('./index.js');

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

// RTC signaling validation & ICE field whitelisting
assert.strictEqual(cleanRtcSig({ type: 'offer', sdp: 'v=0' }).sdp, 'v=0');
assert.strictEqual(cleanRtcSig({ type: 'offer', sdp: 'x'.repeat(9000) }), null);
assert.strictEqual(cleanRtcSig({ type: 'ice', candidate: { candidate: 'cand:1', sdpMid: '0', sdpMLineIndex: 0, evil: 'dropme' } }).candidate.evil, undefined);
assert.strictEqual(cleanRtcSig({ type: 'ice', candidate: { candidate: 123 } }), null);
assert.strictEqual(cleanRtcSig({ type: 'ice', candidate: { candidate: 'x'.repeat(1100) } }), null);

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

    // RTC signaling must be ignored while voice is off for either peer
    let leakedRtc = false;
    const onLeak = d => { if (JSON.parse(d).t === 'rtc') leakedRtc = true; };
    b.on('message', onLeak);
    a.send(JSON.stringify({ t: 'rtc', to: welB.you, sig: { type: 'offer', sdp: 'v=0\r\nblocked' } }));
    await new Promise(r => setTimeout(r, 80));
    assert.strictEqual(leakedRtc, false, 'rtc must not relay while voice is off');

    // Voice presence + WebRTC signaling relay (only when both have voice on)
    const vOnB = wait(b, 'voice');
    a.send(JSON.stringify({ t: 'voice', on: true }));
    assert.deepStrictEqual(await vOnB, { t: 'voice', n: welA.you, on: true });

    // Still blocked while target has voice off
    a.send(JSON.stringify({ t: 'rtc', to: welB.you, sig: { type: 'offer', sdp: 'v=0\r\nblocked2' } }));
    await new Promise(r => setTimeout(r, 80));
    assert.strictEqual(leakedRtc, false, 'rtc must not relay while target voice is off');
    b.off('message', onLeak);

    const vOnA = wait(a, 'voice');
    b.send(JSON.stringify({ t: 'voice', on: true }));
    assert.deepStrictEqual(await vOnA, { t: 'voice', n: welB.you, on: true });

    const rtcB = wait(b, 'rtc');
    a.send(JSON.stringify({ t: 'rtc', to: welB.you, sig: { type: 'offer', sdp: 'v=0\r\nfake-sdp' } }));
    const sigMsg = await rtcB;
    assert.strictEqual(sigMsg.from, welA.you);
    assert.strictEqual(sigMsg.sig.type, 'offer');
    assert.strictEqual(sigMsg.sig.sdp, 'v=0\r\nfake-sdp');

    // ICE candidate whitelisting & burst protection (must not kick sender)
    const iceB = wait(b, 'rtc');
    a.send(JSON.stringify({ t: 'rtc', to: welB.you, sig: { type: 'ice', candidate: { candidate: 'candidate:1', sdpMid: '0', sdpMLineIndex: 0, extra: 'bad' } } }));
    const iceMsg = await iceB;
    assert.strictEqual(iceMsg.sig.type, 'ice');
    assert.strictEqual(iceMsg.sig.candidate.candidate, 'candidate:1');
    assert.strictEqual(iceMsg.sig.candidate.extra, undefined);
    // Burst 45 ICE messages: excess are dropped, connection stays alive
    for (let i = 0; i < 45; i++) {
      a.send(JSON.stringify({ t: 'rtc', to: welB.you, sig: { type: 'ice', candidate: { candidate: 'c:' + i, sdpMid: '0', sdpMLineIndex: 0 } } }));
    }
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
