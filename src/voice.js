// Experimental proximity-based voice chat relayed through the game server (opt-in, multiplayer only).
//
// Audio is captured at 12 kHz mono, compressed with 4-bit IMA-ADPCM (~6 KB/s only while speaking),
// and sent as binary WebSocket frames to the Forsum Cloud relay. The relay forwards each frame
// strictly to opted-in players within 95 m (and never to players in minigames), so player IP
// addresses are never exposed to other players and voice works behind mobile CGNAT / firewalls.
//
// Incoming voices are decoded into Web Audio with jitter buffering, 3D distance falloff (10–85 m),
// and stereo left/right panning.
const VOICE = (() => {
  const NEAR_DIST = 10;          // full volume within 10 m
  const MAX_DIST = 85;           // fades smoothly to silence at 85 m
  const RELAY_DIST = 95;         // server proximity forwarding range (m)
  const VOICE_RATE = 12000;      // 12 kHz mono speech sample rate
  const FRAME_SAMPLES = 600;     // 50 ms per packet (307 bytes C2S = ~6.1 KB/s while talking)
  const VOICE_MAGIC = 0x56;      // 'V' binary frame header tag
  const VAD_THRESH = 0.015;      // RMS threshold to trigger speech transmission
  const VAD_HANG_FRAMES = 6;     // 300 ms hang-time so word endings are never clipped
  const SENDER_IDLE_MS = 15000;  // release idle remote audio nodes after 15 s of silence

  // Standard IMA-ADPCM tables (zero dependencies, cross-browser identical on iOS/Android/Desktop).
  const IMA_INDEX = [-1, -1, -1, -1, 2, 4, 6, 8, -1, -1, -1, -1, 2, 4, 6, 8];
  const IMA_STEP = [
    7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66,
    73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449,
    494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272,
    2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442,
    11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767,
  ];

  function encodeFrame(samples, count, seq, state) {
    const out = new Uint8Array(7 + Math.ceil(count / 2));
    const dv = new DataView(out.buffer);
    let pred = state.pred | 0;
    let idx = state.idx | 0;
    out[0] = VOICE_MAGIC;
    out[1] = seq & 255;
    dv.setInt16(2, pred, true);
    out[4] = idx;
    dv.setUint16(5, count, true);

    for (let i = 0; i < count; i++) {
      const s = Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767)));
      let diff = s - pred;
      let code = 0;
      if (diff < 0) { code = 8; diff = -diff; }
      const step = IMA_STEP[idx];
      let delta = step >> 3;
      if (diff >= step) { code |= 4; diff -= step; delta += step; }
      if (diff >= (step >> 1)) { code |= 2; diff -= (step >> 1); delta += (step >> 1); }
      if (diff >= (step >> 2)) { code |= 1; delta += (step >> 2); }
      pred += (code & 8) ? -delta : delta;
      if (pred > 32767) pred = 32767;
      else if (pred < -32768) pred = -32768;
      idx += IMA_INDEX[code];
      if (idx < 0) idx = 0;
      else if (idx > 88) idx = 88;
      if (i & 1) out[7 + (i >> 1)] |= (code << 4);
      else out[7 + (i >> 1)] = code;
    }
    state.pred = pred;
    state.idx = idx;
    return out;
  }

  function decodeFrame(bytes) {
    if (!bytes || bytes.length < 12 || bytes[0] !== VOICE_MAGIC) return null;
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const seq = bytes[5];
    let pred = dv.getInt16(6, true);
    let idx = bytes[8];
    const count = dv.getUint16(9, true);
    if (idx > 88 || count < 1 || count > 1200) return null;
    if (bytes.length !== 11 + Math.ceil(count / 2)) return null;

    const samples = new Float32Array(count);
    let sumSq = 0;
    for (let i = 0; i < count; i++) {
      const b = bytes[11 + (i >> 1)];
      const code = (i & 1) ? ((b >> 4) & 15) : (b & 15);
      const step = IMA_STEP[idx];
      let delta = step >> 3;
      if (code & 4) delta += step;
      if (code & 2) delta += (step >> 1);
      if (code & 1) delta += (step >> 2);
      pred += (code & 8) ? -delta : delta;
      if (pred > 32767) pred = 32767;
      else if (pred < -32768) pred = -32768;
      idx += IMA_INDEX[code];
      if (idx < 0) idx = 0;
      else if (idx > 88) idx = 88;
      const v = pred / 32768;
      samples[i] = v;
      sumSq += v * v;
    }
    return { seq, samples, rms: Math.sqrt(sumSq / count) };
  }

  const AC = typeof AudioContext !== 'undefined' ? AudioContext : (typeof webkitAudioContext !== 'undefined' ? webkitAudioContext : null);
  const supported = !!AC &&
    typeof navigator !== 'undefined' &&
    !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

  let active = false;
  let muted = false;
  let joining = false;
  let localSpeaking = false;
  let joinGen = 0;
  let joinPromise = null;
  let nearbyCount = 0;

  let ctx = null;
  let workletLoaded = false;
  let localStream = null;
  let localSource = null;
  let captureNode = null;
  let zeroGain = null;
  let lastElk = null;
  let lastCamYaw = 0;
  let lastAway = false;
  let sendSeq = 0;
  let vadHang = 0;
  let encState = { pred: 0, idx: 0 };

  // Downsampling accumulator (ctx.sampleRate -> VOICE_RATE)
  const capBuf = new Float32Array(FRAME_SAMPLES);
  let capLen = 0;
  let resPhase = 0;
  let resPrev = 0;

  // senderId -> { id, gain, panner, nextTime, lastRecvAt, lastSeq, lastGain }
  const senders = new Map();
  const stateCbs = [];
  const noticeCbs = [];

  function notify() {
    const st = {
      active,
      muted,
      joining,
      speaking: localSpeaking,
      supported,
      peerCount: nearbyCount,
      connectedCount: nearbyCount,
    };
    for (const fn of stateCbs) {
      try { fn(st); } catch (e) { console.warn('[VOICE] state callback failed:', e); }
    }
  }

  function emitNotice(msg) {
    for (const fn of noticeCbs) {
      try { fn(msg); } catch (e) { console.warn('[VOICE] notice callback failed:', e); }
    }
  }

  function ensureCtx() {
    if (!ctx && AC) ctx = new AC();
    if (ctx && ctx.state === 'suspended') {
      try { ctx.resume(); } catch (e) { console.warn('[VOICE] AudioContext resume failed:', e); }
    }
    return ctx;
  }

  function isMasterMuted() {
    return typeof AUDIO !== 'undefined' && AUDIO.isMuted && AUDIO.isMuted();
  }

  function canTransmit() {
    return active && !muted && !lastAway && !isMasterMuted() && nearbyCount > 0 && typeof NET !== 'undefined' && NET.supportsChat;
  }

  function applyTrackEnabled(allow) {
    if (!localStream) return;
    for (const tr of localStream.getAudioTracks()) {
      if (tr.enabled !== allow) tr.enabled = allow;
    }
  }

  function stopStream(stream) {
    if (!stream) return;
    for (const tr of stream.getTracks()) {
      try { tr.onended = null; tr.stop(); } catch (e) {}
    }
  }

  function removeSender(id) {
    const s = senders.get(id);
    if (!s) return;
    senders.delete(id);
    for (const node of [s.panner, s.gain]) {
      if (node && node.disconnect) {
        try { node.disconnect(); } catch (e) {}
      }
    }
    const o = typeof NET !== 'undefined' ? NET.others.get(id) : null;
    if (o) o.speaking = false;
  }

  function getOrCreateSender(id) {
    let s = senders.get(id);
    if (s) return s;
    const c = ensureCtx();
    if (!c) return null;
    const o = typeof NET !== 'undefined' ? NET.others.get(id) : null;
    const initSp = (lastElk && o && o.st) ? computeSpatial(lastElk, o.st, lastCamYaw) : { gain: 0, pan: 0 };
    const gain = c.createGain();
    gain.gain.value = initSp.gain;
    let panner = null;
    if (typeof c.createStereoPanner === 'function') {
      panner = c.createStereoPanner();
      panner.pan.value = initSp.pan;
      panner.connect(gain);
    }
    gain.connect(c.destination);
    s = { id, gain, panner, nextTime: 0, lastRecvAt: 0, lastSeq: -1, lastGain: initSp.gain };
    senders.set(id, s);
    return s;
  }

  function computeSpatial(elk, st, camYaw) {
    if (!elk || !st || st.away || lastAway || isMasterMuted()) return { gain: 0, pan: 0 };
    const dx = st.x - elk.x;
    const dy = st.y - elk.y;
    const dz = st.z - elk.z;
    const d = Math.hypot(dx, dy, dz);
    if (d >= MAX_DIST) return { gain: 0, pan: 0 };
    let gain;
    if (d <= NEAR_DIST) gain = 1;
    else {
      const u = 1 - (d - NEAR_DIST) / (MAX_DIST - NEAR_DIST);
      gain = Math.max(0, Math.min(1, Math.pow(u, 1.8)));
    }
    let pan = 0;
    const hDist = Math.hypot(dx, dz);
    if (hDist > 0.5) {
      const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
      pan = Math.max(-0.92, Math.min(0.92, (dx * rx + dz * rz) / hDist));
    }
    return { gain, pan };
  }

  function processMicSamples(input, inRate) {
    if (!active) return;
    const allow = canTransmit();
    if (!allow) {
      capLen = 0;
      resPhase = 0;
      resPrev = 0;
      vadHang = 0;
      if (localSpeaking) { localSpeaking = false; notify(); }
      return;
    }

    const ratio = inRate / VOICE_RATE;
    let pos = resPhase;
    const n = input.length;
    while (pos < n) {
      const i0 = Math.floor(pos);
      const frac = pos - i0;
      const s0 = i0 < 0 ? resPrev : input[i0];
      const s1 = i0 + 1 < n ? input[i0 + 1] : input[n - 1];
      capBuf[capLen++] = s0 + (s1 - s0) * frac;
      pos += ratio;

      if (capLen >= FRAME_SAMPLES) {
        let sumSq = 0;
        for (let k = 0; k < FRAME_SAMPLES; k++) sumSq += capBuf[k] * capBuf[k];
        const rms = Math.sqrt(sumSq / FRAME_SAMPLES);
        if (rms > VAD_THRESH) vadHang = VAD_HANG_FRAMES;
        else if (vadHang > 0) vadHang--;

        if (vadHang > 0) {
          const pkt = encodeFrame(capBuf, FRAME_SAMPLES, sendSeq++, encState);
          NET.sendVoiceFrame(pkt);
        } else {
          encState.pred = 0;
          encState.idx = 0;
        }
        const spk = vadHang > 0;
        if (spk !== localSpeaking) { localSpeaking = spk; notify(); }
        capLen = 0;
      }
    }
    resPhase = pos - n;
    if (n > 0) resPrev = input[n - 1];
  }

  async function setupCapture(c, stream) {
    const src = c.createMediaStreamSource(stream);
    const zGain = c.createGain();
    zGain.gain.value = 0;
    zGain.connect(c.destination);

    let node = null;
    if (c.audioWorklet && typeof AudioWorkletNode !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL) {
      try {
        if (!workletLoaded) {
          const workletSrc = 'class ElkMic extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(2048);this.n=0}process(i){const ch=i[0]&&i[0][0];if(!ch||!ch.length)return true;let o=0;while(o<ch.length){const k=Math.min(ch.length-o,2048-this.n);this.b.set(ch.subarray(o,o+k),this.n);this.n+=k;o+=k;if(this.n>=2048){const out=this.b;this.b=new Float32Array(2048);this.n=0;this.port.postMessage(out,[out.buffer])}}return true}}registerProcessor("elk-mic",ElkMic);';
          const blobUrl = URL.createObjectURL(new Blob([workletSrc], { type: 'application/javascript' }));
          try {
            await c.audioWorklet.addModule(blobUrl);
            workletLoaded = true;
          } finally {
            URL.revokeObjectURL(blobUrl);
          }
        }
        node = new AudioWorkletNode(c, 'elk-mic');
        node.port.onmessage = e => {
          if (e.data && e.data.length) processMicSamples(e.data, c.sampleRate);
        };
        src.connect(node);
        node.connect(zGain);
      } catch (e) {
        console.warn('[VOICE] AudioWorklet unavailable, falling back to ScriptProcessor:', e);
        node = null;
      }
    }

    if (!node && typeof c.createScriptProcessor === 'function') {
      node = c.createScriptProcessor(2048, 1, 1);
      node.onaudioprocess = e => {
        const ch = e.inputBuffer.getChannelData(0);
        if (ch && ch.length) processMicSamples(ch, c.sampleRate);
      };
      src.connect(node);
      node.connect(zGain);
    }

    return { src, node, zGain };
  }

  function handleVoiceData(from, bytes) {
    if (!active || lastAway || isMasterMuted()) return;
    if (typeof NET === 'undefined' || !NET.online || (NET.isPlayerMuted && NET.isPlayerMuted(from))) return;
    const o = NET.others.get(from);
    if (!o || !o.voice) return;

    const dec = decodeFrame(bytes);
    if (!dec) return;
    const c = ensureCtx();
    if (!c) return;
    const s = getOrCreateSender(from);
    if (!s) return;

    const nowMs = performance.now();
    const gap = nowMs - s.lastRecvAt > 180 || ((s.lastSeq + 1) & 255) !== dec.seq;
    s.lastRecvAt = nowMs;
    s.lastSeq = dec.seq;

    // Gentle 2 ms fade-in at talkspurt boundaries prevents audible clicks.
    const samples = dec.samples;
    if (gap) {
      const fade = Math.min(24, samples.length);
      for (let i = 0; i < fade; i++) samples[i] *= i / fade;
    }

    try {
      const abuf = c.createBuffer(1, samples.length, VOICE_RATE);
      abuf.copyToChannel(samples, 0);
      const bsrc = c.createBufferSource();
      bsrc.buffer = abuf;
      bsrc.connect(s.panner || s.gain);
      bsrc.onended = () => { try { bsrc.disconnect(); } catch (e) {} };

      const now = c.currentTime;
      if (!s.nextTime || s.nextTime < now + 0.01 || s.nextTime > now + 0.35) {
        s.nextTime = now + 0.075;
      }
      bsrc.start(s.nextTime);
      s.nextTime += samples.length / VOICE_RATE;
    } catch (e) {
      console.warn('[VOICE] playback schedule failed:', e);
    }

    o.speaking = s.lastGain > 0.04 && dec.rms > 0.012;
  }

  function join() {
    if (!supported) return Promise.resolve({ ok: false, reason: 'Röstchatt stöds inte i den här webbläsaren.' });
    if (typeof NET === 'undefined' || !NET.supportsChat) return Promise.resolve({ ok: false, reason: 'Röstchatt kräver anslutning till en uppdaterad flerspelarserver.' });
    if (active) return Promise.resolve({ ok: true });
    if (joinPromise) return joinPromise;

    const myGen = ++joinGen;
    joining = true;
    notify();

    joinPromise = (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
          video: false,
        });

        // Guard against disconnect, leave(), or a newer join() while awaiting permission.
        if (myGen !== joinGen || !NET.online) {
          stopStream(stream);
          if (myGen === joinGen) { joining = false; joinPromise = null; notify(); }
          return { ok: false, reason: 'Anslutningen avbröts innan mikrofonen startade.' };
        }

        const c = ensureCtx();
        if (!c) {
          stopStream(stream);
          if (myGen === joinGen) { joining = false; joinPromise = null; notify(); }
          return { ok: false, reason: 'Ljudmotorn kunde inte startas i webbläsaren.' };
        }

        const cap = await setupCapture(c, stream);
        if (!cap.node) {
          try { cap.src && cap.src.disconnect(); cap.zGain && cap.zGain.disconnect(); } catch (e) {}
          stopStream(stream);
          if (myGen === joinGen) { joining = false; joinPromise = null; notify(); }
          return { ok: false, reason: 'Ljudinspelning stöds inte i den här webbläsaren.' };
        }
        if (myGen !== joinGen || !NET.online) {
          try { cap.node && cap.node.disconnect(); cap.src && cap.src.disconnect(); cap.zGain && cap.zGain.disconnect(); } catch (e) {}
          stopStream(stream);
          if (myGen === joinGen) { joining = false; joinPromise = null; notify(); }
          return { ok: false, reason: 'Anslutningen avbröts innan mikrofonen startade.' };
        }

        localStream = stream;
        localSource = cap.src;
        captureNode = cap.node;
        zeroGain = cap.zGain;
        capLen = 0;
        resPhase = 0;
        resPrev = 0;
        vadHang = 0;
        encState = { pred: 0, idx: 0 };

        for (const tr of stream.getAudioTracks()) {
          tr.onended = () => {
            if (active && localStream === stream) {
              leave();
              emitNotice('Mikrofonen kopplades från.');
            }
          };
        }

        active = true;
        muted = false;
        joining = false;
        joinPromise = null;
        applyTrackEnabled(canTransmit());
        NET.setVoice(true);
        notify();
        return { ok: true };
      } catch (e) {
        if (myGen === joinGen) leave();
        return { ok: false, reason: 'Kunde inte starta mikrofonen (kontrollera tillåtelse och HTTPS).' };
      }
    })();

    return joinPromise;
  }

  function leave() {
    joinGen++;
    joinPromise = null;
    joining = false;
    const wasActive = active;
    active = false;
    muted = false;
    localSpeaking = false;
    nearbyCount = 0;
    capLen = 0;
    vadHang = 0;

    if (captureNode) {
      try {
        if (captureNode.port) captureNode.port.onmessage = null;
        captureNode.onaudioprocess = null;
        captureNode.disconnect();
      } catch (e) {}
      captureNode = null;
    }
    if (localSource) {
      try { localSource.disconnect(); } catch (e) {}
      localSource = null;
    }
    if (zeroGain) {
      try { zeroGain.disconnect(); } catch (e) {}
      zeroGain = null;
    }
    for (const id of [...senders.keys()]) removeSender(id);
    stopStream(localStream);
    localStream = null;
    if (ctx && ctx.state === 'running' && typeof ctx.suspend === 'function') {
      try { ctx.suspend(); } catch (e) {}
    }
    if (wasActive && typeof NET !== 'undefined' && NET.online) NET.setVoice(false);
    notify();
  }

  function setMuted(m) {
    muted = !!m;
    if (muted) {
      applyTrackEnabled(false);
      vadHang = 0;
      localSpeaking = false;
    } else {
      applyTrackEnabled(canTransmit());
    }
    notify();
  }

  function toggleMute() {
    if (!active) return join();
    setMuted(!muted);
    return Promise.resolve({ ok: true });
  }

  // Update nearby voice count, outgoing mic gate, incoming 3D proximity gain/pan & speaking decay.
  function update(elk, camYaw, selfAway) {
    lastElk = elk;
    lastCamYaw = camYaw || 0;
    lastAway = !!selfAway;
    if (!active || typeof NET === 'undefined') return;

    const nowMs = performance.now();
    const now = ctx ? ctx.currentTime : 0;
    const masterMuted = isMasterMuted();

    let near = 0;
    for (const [id, o] of NET.others) {
      const peerMuted = NET.isPlayerMuted && NET.isPlayerMuted(id);
      const s = o.st;
      if (o.voice && !peerMuted && !lastAway && s && !s.away) {
        const d = Math.hypot(s.x - elk.x, s.y - elk.y, s.z - elk.z);
        if (d <= RELAY_DIST) near++;
      }

      const snd = senders.get(id);
      if (snd) {
        if (nowMs - snd.lastRecvAt > SENDER_IDLE_MS) {
          removeSender(id);
          continue;
        }
        const sp = (!peerMuted && !masterMuted && o.voice) ? computeSpatial(elk, s, camYaw) : { gain: 0, pan: 0 };
        snd.lastGain = sp.gain;
        if (ctx) {
          snd.gain.gain.setTargetAtTime(sp.gain, now, 0.06);
          if (snd.panner) snd.panner.pan.setTargetAtTime(sp.pan, now, 0.06);
        }
        if (sp.gain <= 0.04 || nowMs - snd.lastRecvAt > 260) {
          o.speaking = false;
        }
      } else if (o.speaking) {
        o.speaking = false;
      }
    }

    const prevNear = nearbyCount;
    nearbyCount = near;
    applyTrackEnabled(canTransmit());
    if (!canTransmit() && localSpeaking) {
      localSpeaking = false;
      notify();
    } else if (nearbyCount !== prevNear) {
      notify();
    }
  }

  if (typeof NET !== 'undefined') {
    NET.on('status', online => { if (!online) leave(); });
    NET.on('voice', (id, on) => { if (!on) removeSender(id); });
    NET.on('mute', (id, isMuted) => { if (isMuted) removeSender(id); });
    NET.on('leave', id => removeSender(id));
    NET.on('voice_data', handleVoiceData);
  }

  return {
    get supported() { return supported; },
    get active() { return active; },
    get joining() { return joining; },
    get muted() { return muted; },
    get speaking() { return localSpeaking; },
    get peerCount() { return nearbyCount; },
    get connectedCount() { return nearbyCount; },
    NEAR_DIST,
    MAX_DIST,
    RELAY_DIST,
    join,
    leave,
    setMuted,
    toggleMute,
    update,
    onState(fn) { stateCbs.push(fn); },
    onNotice(fn) { noticeCbs.push(fn); },
    _codec: { encodeFrame, decodeFrame, FRAME_SAMPLES, VOICE_RATE },
  };
})();
