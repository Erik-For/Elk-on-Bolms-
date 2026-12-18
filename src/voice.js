// Experimental proximity-based voice chat over WebRTC P2P (opt-in, multiplayer only).
//
// Signaling (SDP offer/answer + ICE candidates) is relayed through server/index.js only between
// players who have opted into voice. Audio itself flows peer-to-peer between browsers and is
// never sent through the game server.
//
// Privacy & load safeguards:
// - Connections are only opened to opted-in, unmuted peers within CONNECT_DIST (110 m, capped at
//   MAX_PEERS closest peers) and closed beyond DISCONNECT_DIST (135 m).
// - Outgoing microphone tracks are automatically muted at the sender whenever no unmuted voice peer
//   is within MAX_DIST (85 m), while inside a minigame/end screen, or when game audio is muted.
// - Incoming peer audio is routed through Web Audio StereoPannerNode + GainNode for smooth 3D
//   distance attenuation and left/right panning.
const VOICE = (() => {
  const NEAR_DIST = 10;          // full volume within 10 m
  const MAX_DIST = 85;           // fades smoothly to silence at 85 m
  const CONNECT_DIST = 110;      // negotiate WebRTC only when a peer is within 110 m
  const DISCONNECT_DIST = 135;   // hysteresis distance before tearing down peer connection
  const MAX_PEERS = 8;           // cap simultaneous P2P voice links (protects phones & bandwidth)
  const DISC_GRACE_MS = 4000;    // allow transient ICE 'disconnected' blips to recover
  const SYNC_INTERVAL_MS = 1200; // periodic proximity sync & backoff recovery
  const ICE_SERVERS = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];

  const supported = typeof RTCPeerConnection !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

  let active = false;
  let muted = false;
  let joining = false;
  let localSpeaking = false;
  let joinGen = 0;
  let joinPromise = null;
  let peerSeq = 0;

  let ctx = null;
  let localStream = null;
  let localSource = null;
  let localAnalyser = null;
  let localBuf = null;
  let lastElk = null;
  let lastAway = false;
  let lastSyncAt = 0;

  // peerId -> { id, gen, pc, audioEl, src, gain, panner, analyser, buf, iceQueue, discT, connected }
  const peers = new Map();
  // peerId -> { at, ms } exponential backoff after failed connections
  const retryState = new Map();
  const stateCbs = [];
  const noticeCbs = [];

  function connectedCount() {
    let n = 0;
    for (const p of peers.values()) {
      if (p.connected) n++;
    }
    return n;
  }

  function notify() {
    const st = {
      active,
      muted,
      joining,
      speaking: localSpeaking,
      supported,
      peerCount: peers.size,
      connectedCount: connectedCount(),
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
    if (!ctx) {
      const AC = typeof AudioContext !== 'undefined' ? AudioContext : (typeof webkitAudioContext !== 'undefined' ? webkitAudioContext : null);
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') {
      try { ctx.resume(); } catch (e) { console.warn('[VOICE] AudioContext resume failed:', e); }
    }
    return ctx;
  }

  function rmsOf(analyser, buf) {
    if (!analyser || !buf) return 0;
    analyser.getByteTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) {
      const v = (buf[i] - 128) / 128;
      sum += v * v;
    }
    return Math.sqrt(sum / buf.length);
  }

  function distTo(elk, st) {
    if (!elk || !st) return Infinity;
    return Math.hypot(st.x - elk.x, st.y - elk.y, st.z - elk.z);
  }

  function recordFailure(id) {
    const prev = retryState.get(id);
    const ms = prev ? Math.min(15000, prev.ms * 2) : 3000;
    retryState.set(id, { at: performance.now() + ms, ms });
  }

  function closePeer(id, expected) {
    const p = peers.get(id);
    if (!p) return;
    if (expected && p !== expected) return;
    peers.delete(id);
    if (p.discT) { clearTimeout(p.discT); p.discT = null; }
    try {
      p.pc.onicecandidate = null;
      p.pc.ontrack = null;
      p.pc.oniceconnectionstatechange = null;
      p.pc.close();
    } catch (e) { console.warn('[VOICE] pc.close failed:', e); }
    for (const node of [p.src, p.panner, p.gain, p.analyser]) {
      if (node && node.disconnect) {
        try { node.disconnect(); } catch (e) {}
      }
    }
    if (p.audioEl) {
      try { p.audioEl.pause && p.audioEl.pause(); p.audioEl.srcObject = null; p.audioEl.remove(); } catch (e) {}
    }
    const o = typeof NET !== 'undefined' ? NET.others.get(id) : null;
    if (o) o.speaking = false;
    notify();
  }

  function attachRemoteStream(p, stream) {
    if (peers.get(p.id) !== p) return;
    if (p.src) { try { p.src.disconnect(); } catch (e) {} p.src = null; }
    if (p.audioEl) { try { p.audioEl.srcObject = null; p.audioEl.remove(); } catch (e) {} p.audioEl = null; }

    // Hidden muted <audio> keeps Chromium's remote WebRTC audio pipeline flowing into Web Audio.
    const el = document.createElement('audio');
    el.autoplay = true;
    el.playsInline = true;
    el.muted = true;
    el.srcObject = stream;
    el.style.display = 'none';
    document.body.appendChild(el);
    try { const pr = el.play(); if (pr && pr.catch) pr.catch(() => {}); } catch (e) {}
    p.audioEl = el;

    const c = ensureCtx();
    if (!c) {
      // Fallback when Web Audio is unavailable: control volume on the <audio> element directly.
      el.muted = false;
      el.volume = 0;
      return;
    }

    try {
      const src = c.createMediaStreamSource(stream);
      const analyser = c.createAnalyser();
      analyser.fftSize = 256;
      const gain = c.createGain();
      gain.gain.value = 0;

      let panner = null;
      if (typeof c.createStereoPanner === 'function') {
        panner = c.createStereoPanner();
        panner.pan.value = 0;
        src.connect(analyser);
        analyser.connect(panner);
        panner.connect(gain);
      } else {
        src.connect(analyser);
        analyser.connect(gain);
      }
      gain.connect(c.destination);

      p.src = src;
      p.analyser = analyser;
      p.buf = new Uint8Array(analyser.fftSize);
      p.panner = panner;
      p.gain = gain;
    } catch (e) {
      console.warn('[VOICE] Web Audio pipeline failed, falling back to audio element:', e);
      el.muted = false;
      el.volume = 0;
    }
  }

  function createPeer(id, initiator) {
    if (!active || !localStream || typeof NET === 'undefined' || !NET.online) return null;
    if (NET.isPlayerMuted && NET.isPlayerMuted(id)) return null;
    if (peers.has(id)) return peers.get(id);

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const p = {
      id,
      gen: ++peerSeq,
      pc,
      audioEl: null,
      src: null,
      gain: null,
      panner: null,
      analyser: null,
      buf: null,
      iceQueue: [],
      discT: null,
      connected: false,
    };
    peers.set(id, p);

    for (const tr of localStream.getAudioTracks()) {
      pc.addTrack(tr, localStream);
    }

    pc.onicecandidate = e => {
      if (peers.get(id) !== p || !e.candidate || !active) return;
      const c = e.candidate;
      NET.sendRtc(id, {
        type: 'ice',
        candidate: {
          candidate: c.candidate,
          sdpMid: c.sdpMid ?? null,
          sdpMLineIndex: c.sdpMLineIndex ?? null,
          ...(c.usernameFragment ? { usernameFragment: c.usernameFragment } : {}),
        },
      });
    };

    pc.ontrack = e => {
      if (peers.get(id) !== p) return;
      const stream = (e.streams && e.streams[0]) || (typeof MediaStream !== 'undefined' ? new MediaStream([e.track]) : null);
      if (stream) attachRemoteStream(p, stream);
    };

    pc.oniceconnectionstatechange = () => {
      if (peers.get(id) !== p) return;
      const st = pc.iceConnectionState;
      if (st === 'connected' || st === 'completed') {
        if (p.discT) { clearTimeout(p.discT); p.discT = null; }
        retryState.delete(id);
        if (!p.connected) { p.connected = true; notify(); }
      } else if (st === 'disconnected') {
        if (p.connected) { p.connected = false; notify(); }
        if (!p.discT) {
          p.discT = setTimeout(() => {
            if (peers.get(id) !== p) return;
            if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed') {
              recordFailure(id);
              closePeer(id, p);
            }
          }, DISC_GRACE_MS);
        }
      } else if (st === 'failed') {
        const wasConnected = p.connected;
        recordFailure(id);
        closePeer(id, p);
        if (!wasConnected) emitNotice('Kunde inte koppla röstchatt till en spelare i närheten (nätverk/NAT).');
      } else if (st === 'closed') {
        closePeer(id, p);
      }
    };

    if (initiator) {
      pc.createOffer()
        .then(offer => {
          if (peers.get(id) !== p) return;
          return pc.setLocalDescription(offer).then(() => {
            if (peers.get(id) !== p || !active) return;
            NET.sendRtc(id, { type: 'offer', sdp: offer.sdp });
          });
        })
        .catch(e => {
          console.warn('[VOICE] createOffer failed:', e);
          recordFailure(id);
          closePeer(id, p);
        });
    }

    notify();
    return p;
  }

  async function handleRtc(from, sig) {
    if (!active || !localStream || !sig || typeof NET === 'undefined' || !NET.online) return;
    if (NET.isPlayerMuted && NET.isPlayerMuted(from)) return;
    const o = NET.others.get(from);
    if (!o || !o.voice) return;

    if (sig.type === 'offer') {
      // Enforce proximity on incoming offers so remote clients cannot force island-wide links.
      if (lastAway || (o.st && o.st.away)) return;
      if (lastElk && o.st && distTo(lastElk, o.st) > DISCONNECT_DIST) return;
      if (!peers.has(from) && peers.size >= MAX_PEERS) return;

      const existing = peers.get(from);
      if (existing) {
        // Deterministic glare resolution: higher ID stays initiator and ignores competing offers.
        if (NET.me > from && existing.pc.signalingState !== 'stable') return;
        closePeer(from, existing);
      }
      const p = createPeer(from, false);
      if (!p) return;
      try {
        await p.pc.setRemoteDescription({ type: 'offer', sdp: sig.sdp });
        if (peers.get(from) !== p) return;
        const ans = await p.pc.createAnswer();
        if (peers.get(from) !== p) return;
        await p.pc.setLocalDescription(ans);
        if (peers.get(from) !== p || !active) return;
        NET.sendRtc(from, { type: 'answer', sdp: ans.sdp });
        for (const c of p.iceQueue.splice(0)) {
          if (peers.get(from) !== p) return;
          try { await p.pc.addIceCandidate(c); } catch (e) {}
        }
      } catch (e) {
        console.warn('[VOICE] handleOffer failed:', e);
        recordFailure(from);
        closePeer(from, p);
      }
    } else if (sig.type === 'answer') {
      const p = peers.get(from);
      if (!p) return;
      try {
        await p.pc.setRemoteDescription({ type: 'answer', sdp: sig.sdp });
        if (peers.get(from) !== p) return;
        for (const c of p.iceQueue.splice(0)) {
          if (peers.get(from) !== p) return;
          try { await p.pc.addIceCandidate(c); } catch (e) {}
        }
      } catch (e) {
        console.warn('[VOICE] handleAnswer failed:', e);
        recordFailure(from);
        closePeer(from, p);
      }
    } else if (sig.type === 'ice' && sig.candidate) {
      const p = peers.get(from);
      if (!p) return;
      if (p.pc.remoteDescription) {
        try { await p.pc.addIceCandidate(sig.candidate); } catch (e) {}
      } else if (p.iceQueue.length < 32) {
        p.iceQueue.push(sig.candidate);
      }
    }
  }

  function syncPeers(elk, selfAway) {
    if (!active || typeof NET === 'undefined' || !NET.online) return;
    const now = performance.now();

    // 1. Collect eligible nearby opted-in peers (sorted closest first, capped at MAX_PEERS).
    const candidates = [];
    if (!selfAway) {
      for (const [id, o] of NET.others) {
        if (!o.voice) continue;
        if (NET.isPlayerMuted && NET.isPlayerMuted(id)) continue;
        const s = o.st;
        if (!s || s.away) continue;
        const d = distTo(elk, s);
        if (d <= CONNECT_DIST || (peers.has(id) && d <= DISCONNECT_DIST)) {
          candidates.push({ id, d });
        }
      }
    }
    candidates.sort((a, b) => a.d - b.d);
    const keepIds = new Set(candidates.slice(0, MAX_PEERS).map(c => c.id));

    // 2. Tear down peers that left range, went into a minigame, got muted, or fell outside MAX_PEERS.
    for (const [id, p] of [...peers]) {
      if (!keepIds.has(id)) closePeer(id, p);
    }

    // 3. Initiate offers for eligible nearby peers where our ID > peer ID (deterministic tie-break).
    for (const c of candidates.slice(0, MAX_PEERS)) {
      if (peers.has(c.id)) continue;
      if (c.d > CONNECT_DIST) continue;
      if (NET.me <= c.id) continue;
      const r = retryState.get(c.id);
      if (r && now < r.at) continue;
      createPeer(c.id, true);
    }
  }

  function stopStream(stream) {
    if (!stream) return;
    for (const tr of stream.getTracks()) {
      try { tr.onended = null; tr.stop(); } catch (e) {}
    }
  }

  function applyOutgoingTrackState(allowSend) {
    if (!localStream) return;
    for (const tr of localStream.getAudioTracks()) {
      if (tr.enabled !== allowSend) tr.enabled = allowSend;
    }
  }

  function join() {
    if (!supported) return Promise.resolve({ ok: false, reason: 'Röstchatt stöds inte i den här webbläsaren.' });
    if (typeof NET === 'undefined' || !NET.online) return Promise.resolve({ ok: false, reason: 'Du måste vara ansluten till servern för röstchatt.' });
    if (active) return Promise.resolve({ ok: true });
    if (joinPromise) return joinPromise;

    const myGen = ++joinGen;
    joining = true;
    notify();

    joinPromise = (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false,
        });

        // Guard against disconnect, leave(), or a newer join() occurring while awaiting permission.
        if (myGen !== joinGen || !NET.online) {
          stopStream(stream);
          if (myGen === joinGen) { joining = false; joinPromise = null; notify(); }
          return { ok: false, reason: 'Anslutningen avbröts innan mikrofonen startade.' };
        }

        localStream = stream;
        // Start muted at track level until update() confirms a nearby unmuted peer is in range.
        applyOutgoingTrackState(false);

        for (const tr of stream.getAudioTracks()) {
          tr.onended = () => {
            if (active && localStream === stream) {
              leave();
              emitNotice('Mikrofonen kopplades från.');
            }
          };
        }

        const c = ensureCtx();
        if (c) {
          localSource = c.createMediaStreamSource(stream);
          localAnalyser = c.createAnalyser();
          localAnalyser.fftSize = 256;
          localSource.connect(localAnalyser);
          localBuf = new Uint8Array(localAnalyser.fftSize);
        }

        active = true;
        muted = false;
        joining = false;
        joinPromise = null;
        NET.setVoice(true);
        syncPeers(lastElk, lastAway);
        notify();
        return { ok: true };
      } catch (e) {
        if (myGen === joinGen) {
          leave();
        }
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
    if (localSource) {
      try { localSource.disconnect(); } catch (e) {}
      localSource = null;
    }
    if (localAnalyser) {
      try { localAnalyser.disconnect(); } catch (e) {}
      localAnalyser = null;
    }
    localBuf = null;
    retryState.clear();
    for (const [id, p] of [...peers]) closePeer(id, p);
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
      applyOutgoingTrackState(false);
      localSpeaking = false;
    }
    notify();
  }

  function toggleMute() {
    if (!active) return join();
    setMuted(!muted);
    return Promise.resolve({ ok: true });
  }

  // Update proximity connections, outgoing mic gating, incoming 3D gain/pan, and speaking badges.
  function update(elk, camYaw, selfAway) {
    lastElk = elk;
    lastAway = !!selfAway;
    if (!active) return;

    const nowMs = performance.now();
    if (nowMs - lastSyncAt >= SYNC_INTERVAL_MS) {
      lastSyncAt = nowMs;
      syncPeers(elk, lastAway);
    }

    const masterMuted = typeof AUDIO !== 'undefined' && AUDIO.isMuted && AUDIO.isMuted();
    const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    const now = ctx ? ctx.currentTime : 0;

    let hasNearbyPeer = false;

    for (const [id, p] of peers) {
      const o = NET.others.get(id);
      const s = o && o.st;
      const peerMuted = NET.isPlayerMuted && NET.isPlayerMuted(id);
      let targetGain = 0;
      let targetPan = 0;

      if (!masterMuted && !lastAway && !peerMuted && s && !s.away) {
        const dx = s.x - elk.x;
        const dy = s.y - elk.y;
        const dz = s.z - elk.z;
        const d = Math.hypot(dx, dy, dz);
        if (d < MAX_DIST) {
          hasNearbyPeer = true;
          if (d <= NEAR_DIST) targetGain = 1;
          else {
            const u = 1 - (d - NEAR_DIST) / (MAX_DIST - NEAR_DIST);
            targetGain = Math.max(0, Math.min(1, Math.pow(u, 1.8)));
          }
          const hDist = Math.hypot(dx, dz);
          if (hDist > 0.5) {
            targetPan = Math.max(-0.92, Math.min(0.92, (dx * rx + dz * rz) / hDist));
          }
        }
      }

      if (p.gain && ctx) {
        p.gain.gain.setTargetAtTime(targetGain, now, 0.06);
        if (p.panner) p.panner.pan.setTargetAtTime(targetPan, now, 0.06);
      } else if (p.audioEl && !p.audioEl.muted) {
        p.audioEl.volume = targetGain;
      }

      if (o) {
        o.speaking = !peerMuted && targetGain > 0.04 && p.analyser ? rmsOf(p.analyser, p.buf) > 0.025 : false;
      }
    }

    // Gate outgoing mic at the sender so audio is never transmitted while away, muted, or alone.
    const allowSend = active && !muted && !lastAway && !masterMuted && hasNearbyPeer;
    applyOutgoingTrackState(allowSend);

    const prevSpk = localSpeaking;
    localSpeaking = allowSend && localAnalyser ? rmsOf(localAnalyser, localBuf) > 0.03 : false;
    if (localSpeaking !== prevSpk) notify();
  }

  // Hook into NET lifecycle automatically
  if (typeof NET !== 'undefined') {
    NET.on('status', online => {
      if (!online) leave();
      else if (active) syncPeers(lastElk, lastAway);
    });
    NET.on('voice', (id, on) => {
      if (!active) return;
      if (on) syncPeers(lastElk, lastAway);
      else closePeer(id);
    });
    NET.on('mute', (id, isMuted) => {
      if (isMuted) closePeer(id);
      else if (active) syncPeers(lastElk, lastAway);
    });
    NET.on('leave', id => {
      retryState.delete(id);
      closePeer(id);
    });
    NET.on('rtc', handleRtc);
  }

  return {
    get supported() { return supported; },
    get active() { return active; },
    get joining() { return joining; },
    get muted() { return muted; },
    get speaking() { return localSpeaking; },
    get peerCount() { return peers.size; },
    get connectedCount() { return connectedCount(); },
    NEAR_DIST,
    MAX_DIST,
    CONNECT_DIST,
    join,
    leave,
    setMuted,
    toggleMute,
    update,
    onState(fn) { stateCbs.push(fn); },
    onNotice(fn) { noticeCbs.push(fn); },
  };
})();
