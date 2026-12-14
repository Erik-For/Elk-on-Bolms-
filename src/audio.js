// Procedural Web Audio synthesizer for "The Elk of Bolmsö"
const AUDIO = (() => {
  let ctx = null, master = null, whiteBuf = null, pinkBuf = null;
  let muted = false, ready = false;
  let windFilter = null, windGain = null, waterGain = null;
  let sirenOsc1 = null, sirenOsc2 = null, sirenGain = null;
  let heliGain = null, heliFilter = null;
  let sirenPhase = 0, birdTimer = 3.5;

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  function ensureRunning() {
    if (!ctx || !ready) return false;
    if (ctx.state === 'suspended') {
      try { ctx.resume().catch(() => {}); } catch (_) {}
    }
    return ctx.state !== 'closed';
  }

  function makeFilter(type, freq, q = 1) {
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    return f;
  }

  function makeNoiseBuffers(c) {
    const len = Math.floor(c.sampleRate * 2);
    const w = c.createBuffer(1, len, c.sampleRate), p = c.createBuffer(1, len, c.sampleRate);
    const wd = w.getChannelData(0), pd = p.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const n = Math.random() * 2 - 1;
      wd[i] = n;
      b0 = 0.99886 * b0 + n * 0.0555179; b1 = 0.99332 * b1 + n * 0.0750759;
      b2 = 0.96900 * b2 + n * 0.1538520; b3 = 0.86650 * b3 + n * 0.3104856;
      b4 = 0.55000 * b4 + n * 0.5329522; b5 = -0.7616 * b5 - n * 0.0168980;
      pd[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + n * 0.5362) * 0.11;
      b6 = n * 0.115926;
    }
    whiteBuf = w; pinkBuf = p;
  }

  function makeNoiseLoop(buf, filterType, freq, q) {
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const flt = makeFilter(filterType, freq, q);
    const gain = ctx.createGain(); gain.gain.value = 0;
    src.connect(flt).connect(gain).connect(master);
    src.start();
    return { flt, gain };
  }

  function init() {
    if (ctx) { ensureRunning(); return; }
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.75;
      master.connect(ctx.destination);
      makeNoiseBuffers(ctx);

      // Continuous wind & water swish loops
      const wind = makeNoiseLoop(pinkBuf, 'bandpass', 340, 0.85);
      windFilter = wind.flt; windGain = wind.gain;
      waterGain = makeNoiseLoop(pinkBuf, 'bandpass', 680, 1.1).gain;

      // Swedish police siren (dual-oscillator filtered hi-lo / wail)
      sirenOsc1 = ctx.createOscillator(); sirenOsc2 = ctx.createOscillator();
      sirenOsc1.type = 'sawtooth'; sirenOsc2.type = 'triangle';
      sirenOsc1.frequency.value = 587; sirenOsc2.frequency.value = 589;
      const sFlt = makeFilter('bandpass', 1150, 1.4);
      sirenGain = ctx.createGain(); sirenGain.gain.value = 0;
      sirenOsc1.connect(sFlt); sirenOsc2.connect(sFlt);
      sFlt.connect(sirenGain).connect(master);
      sirenOsc1.start(); sirenOsc2.start();

      // Helicopter rotor rhythmic thump (~14 Hz LFO modulating low-pass noise)
      const hSrc = ctx.createBufferSource(); hSrc.buffer = pinkBuf; hSrc.loop = true;
      heliFilter = makeFilter('lowpass', 135, 2.4);
      const hAmp = ctx.createGain(); hAmp.gain.value = 0.55;
      const hLfo = ctx.createOscillator(); hLfo.type = 'sine'; hLfo.frequency.value = 13.8;
      const hDepth = ctx.createGain(); hDepth.gain.value = 0.45;
      hLfo.connect(hDepth).connect(hAmp.gain);
      heliGain = ctx.createGain(); heliGain.gain.value = 0;
      hSrc.connect(heliFilter).connect(hAmp).connect(heliGain).connect(master);
      hSrc.start(); hLfo.start();

      ready = true;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    } catch (_) {
      ctx = null; ready = false;
    }
  }

  function setMuted(m) {
    muted = !!m;
    if (ctx && master) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(muted ? 0 : 0.75, now, 0.03);
    }
  }

  function isMuted() { return muted; }

  function tone(f0, f1, dur, type, vol, delay = 0, lp = 0) {
    if (!ensureRunning() || muted) return;
    const t = ctx.currentTime + delay, d = Math.max(0.015, dur), v = Math.max(0.0002, vol);
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), t);
    if (f1 && f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + Math.min(0.012, d * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    (lp > 0 ? osc.connect(makeFilter('lowpass', lp, 0.8)) : osc).connect(g).connect(master);
    osc.start(t); osc.stop(t + d + 0.02);
  }

  // a big ship's horn: two deep, slightly detuned reed tones with a slow swell and a long fade (vol 0..1)
  function horn(vol = 0.5, dur = 2.6) {
    if (!ensureRunning() || muted) return;
    const t = ctx.currentTime, v = Math.max(0.0002, vol);
    for (const [f, w] of [[73, 1], [110.5, 0.7], [146, 0.35], [74.2, 0.6]]) {
      const osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * 0.97, t);
      osc.frequency.linearRampToValueAtTime(f, t + 0.35);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(v * 0.16 * w, t + 0.4);
      g.gain.setValueAtTime(v * 0.16 * w, t + dur - 0.5);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.6);
      osc.connect(makeFilter('lowpass', 420, 0.7)).connect(g).connect(master);
      osc.start(t); osc.stop(t + dur + 0.7);
    }
  }

  function noise(dur, freq, q, filterType, vol, delay = 0, usePink = false) {
    if (!ensureRunning() || muted || !whiteBuf) return;
    const t = ctx.currentTime + delay, d = Math.max(0.015, dur), v = Math.max(0.0002, vol);
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = usePink ? pinkBuf : whiteBuf;
    const flt = makeFilter(filterType, freq, q);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + Math.min(0.008, d * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    src.connect(flt).connect(g).connect(master);
    src.start(t, Math.random() * Math.max(0.1, 1.9 - d), d + 0.02);
  }

  function stepAt(surface, gallop, delay) {
    if (!ensureRunning() || muted) return;
    const v = gallop ? 1.3 : 0.85, p = rand(0.88, 1.14);
    if (surface === 'asphalt') {
      noise(0.04, 2100 * p, 1.6, 'bandpass', 0.16 * v, delay);
      tone(520 * p, 170 * p, 0.04, 'triangle', 0.14 * v, delay);
      tone(115 * p, 52, 0.05, 'sine', 0.12 * v, delay);
    } else if (surface === 'wood') {
      noise(0.05, 950 * p, 1.4, 'bandpass', 0.13 * v, delay, true);
      tone(215 * p, 98 * p, 0.07, 'triangle', 0.18 * v, delay);
      tone(440 * p, 210 * p, 0.035, 'sine', 0.09 * v, delay);
    } else if (surface === 'gravel') {
      noise(0.065, 2900 * p, 1.1, 'bandpass', 0.15 * v, delay);
      noise(0.055, 1400 * p, 1.2, 'bandpass', 0.11 * v, delay + 0.015);
      tone(125 * p, 60, 0.045, 'sine', 0.09 * v, delay);
    } else if (surface === 'water') {
      noise(0.14, 1150 * p, 0.9, 'bandpass', 0.2 * v, delay, true);
      tone(320 * p, 640 * p, 0.07, 'sine', 0.07 * v, delay + 0.01);
    } else {
      noise(0.065, 620 * p, 0.9, 'lowpass', 0.17 * v, delay, true);
      tone(105 * p, 46, 0.06, 'sine', 0.13 * v, delay);
    }
  }

  function step(surface, gallop) { stepAt(surface || 'grass', !!gallop, 0); }

  function jump() {
    if (!ensureRunning() || muted) return;
    noise(0.14, 520, 0.8, 'bandpass', 0.16, 0, true);
    tone(140, 62, 0.09, 'sine', 0.18, 0);
    tone(220, 320, 0.08, 'triangle', 0.06, 0.02);
  }

  function land(surface) {
    if (!ensureRunning() || muted) return;
    const s = surface || 'grass';
    stepAt(s, true, 0); stepAt(s, true, 0.052);
    if (s === 'water') { noise(0.28, 900, 0.7, 'bandpass', 0.34, 0, true); tone(170, 58, 0.16, 'sine', 0.2, 0); }
    else tone(98, 36, 0.14, 'sine', 0.28, 0);
  }

  function apple() {
    if (!ensureRunning() || muted) return;
    noise(0.045, 2500, 1.4, 'bandpass', 0.24, 0);
    noise(0.05, 1750, 1.3, 'bandpass', 0.2, 0.05);
    noise(0.04, 3100, 1.5, 'bandpass', 0.16, 0.1);
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const d = 0.04 + i * 0.055;
      tone(f, f * 1.003, 0.22, 'triangle', 0.16, d, 2600);
      tone(f * 2, f * 2, 0.1, 'sine', 0.05, d);
    });
  }

  function bellow() {
    if (!ensureRunning() || muted) return;
    const t = ctx.currentTime, dur = 1.08;
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
    const vib = ctx.createOscillator(), vibG = ctx.createGain(), g = ctx.createGain();
    const f1 = makeFilter('bandpass', 520, 2.8), f2 = makeFilter('bandpass', 1180, 3.5);
    o1.type = 'sawtooth'; o2.type = 'triangle';
    [o1, o2].forEach((o, idx) => {
      const m = idx ? 0.5 : 1;
      o.frequency.setValueAtTime(140 * m, t);
      o.frequency.exponentialRampToValueAtTime(320 * m, t + 0.34);
      o.frequency.exponentialRampToValueAtTime(285 * m, t + 0.54);
      o.frequency.exponentialRampToValueAtTime(110 * m, t + dur);
    });
    vib.frequency.value = 6.4; vibG.gain.value = 9.5;
    vib.connect(vibG); vibG.connect(o1.frequency); vibG.connect(o2.frequency);
    f1.frequency.linearRampToValueAtTime(760, t + 0.36); f1.frequency.linearRampToValueAtTime(420, t + dur);
    f2.frequency.linearRampToValueAtTime(1520, t + 0.36); f2.frequency.linearRampToValueAtTime(920, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.32, t + 0.09);
    g.gain.setValueAtTime(0.28, t + 0.58); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o1.connect(f1); o1.connect(f2); o2.connect(f1); o2.connect(f2);
    f1.connect(g); f2.connect(g); g.connect(master);
    o1.start(t); o2.start(t); vib.start(t);
    o1.stop(t + dur + 0.03); o2.stop(t + dur + 0.03); vib.stop(t + dur + 0.03);
    noise(0.75, 900, 1.5, 'bandpass', 0.08, 0.06, true);
  }

  function smash(kind) {
    if (!ensureRunning() || muted) return;
    if (kind === 'metal') {
      noise(0.09, 2600, 1.2, 'bandpass', 0.26, 0);
      [385, 618, 972, 1490].forEach((f, i) => tone(f * rand(0.95, 1.05), f * 0.94, 0.36 - i * 0.05, i % 2 ? 'square' : 'triangle', 0.13 - i * 0.02, 0, 2800));
    } else if (kind === 'car') {
      tone(125, 36, 0.2, 'sine', 0.34, 0);
      noise(0.18, 1600, 0.9, 'bandpass', 0.34, 0);
      [310, 520, 890].forEach(f => tone(f, f * 0.9, 0.24, 'sawtooth', 0.1, 0, 1800));
      [0.09, 0.23].forEach(d => { tone(425, 420, 0.095, 'sawtooth', 0.11, d, 1600); tone(532, 528, 0.095, 'sawtooth', 0.1, d, 1600); });
    } else if (kind === 'bush') {
      noise(0.22, 1450, 0.9, 'bandpass', 0.2, 0, true);
      noise(0.18, 2700, 1.1, 'bandpass', 0.14, 0.04, true);
    } else {
      tone(185, 52, 0.13, 'triangle', 0.28, 0);
      noise(0.09, 1250, 1.1, 'bandpass', 0.3, 0);
      noise(0.07, 2400, 1.4, 'bandpass', 0.2, 0.045);
      noise(0.06, 1700, 1.5, 'bandpass', 0.14, 0.09);
    }
  }

  function dart() {
    if (!ensureRunning() || muted) return;
    noise(0.055, 3400, 1.2, 'highpass', 0.2, 0);
    tone(1650, 290, 0.085, 'triangle', 0.16, 0);
  }

  function hit() {
    if (!ensureRunning() || muted) return;
    tone(132, 40, 0.15, 'sine', 0.32, 0);
    noise(0.085, 360, 0.9, 'lowpass', 0.22, 0, true);
  }

  function starUp(stars) {
    if (!ensureRunning() || muted) return;
    const s = clamp(Math.round(stars || 1), 1, 5);
    const root = 146.83 * Math.pow(1.05946, s - 1);
    const ratios = s >= 4 ? [1, 1.414, 1.888, 2.378] : [1, 1.5, 1.782, 2.245];
    tone(root * 0.5, root * 0.48, 0.42, 'sine', 0.26, 0);
    ratios.forEach((r, i) => tone(root * r, root * r * 1.004, 0.42, 'sawtooth', 0.1, i * 0.035, 1750 + s * 220));
  }

  function escaped() {
    if (!ensureRunning() || muted) return;
    [293.66, 369.99, 440, 554.37, 659.25].forEach((f, i) => {
      tone(f, f, 0.85, 'triangle', 0.12, i * 0.055, 2200);
      tone(f * 0.5, f * 0.5, 0.9, 'sine', 0.07, i * 0.055);
    });
  }

  function busted() {
    if (!ensureRunning() || muted) return;
    const t = ctx.currentTime;
    tone(92, 34, 1.35, 'sine', 0.38, 0);
    [73.42, 110, 174.61, 207.65, 233.08].forEach((f, i) => {
      const osc = ctx.createOscillator(), flt = makeFilter('lowpass', 1450, 0.9), g = ctx.createGain();
      osc.type = 'sawtooth'; osc.frequency.setValueAtTime(f, t); osc.frequency.exponentialRampToValueAtTime(f * 0.96, t + 1.4);
      flt.frequency.exponentialRampToValueAtTime(220, t + 1.35);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.11 - i * 0.01, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.45);
      osc.connect(flt).connect(g).connect(master);
      osc.start(t); osc.stop(t + 1.5);
    });
  }

  function victory() {
    if (!ensureRunning() || muted) return;
    const melody = [
      [293.66, 0.00, 0.16], [440.00, 0.11, 0.16], [587.33, 0.22, 0.16],
      [659.25, 0.33, 0.16], [739.99, 0.44, 0.22], [880.00, 0.58, 0.18],
      [783.99, 0.72, 0.16], [880.00, 0.84, 0.18], [1174.66, 0.98, 0.78]
    ];
    melody.forEach(([f, d, len]) => {
      tone(f, f, len, 'triangle', 0.15, d, 3200);
      tone(f * 0.5, f * 0.5, len, 'sawtooth', 0.06, d, 1400);
    });
    [293.66, 440, 587.33, 739.99].forEach(f => tone(f, f, 0.9, 'triangle', 0.08, 0.98, 2200));
  }

  function wolfHowl() {
    if (!ensureRunning() || muted) return;
    const t = ctx.currentTime, dur = 1.65, p = rand(0.92, 1.08);
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
    const vib = ctx.createOscillator(), vibG = ctx.createGain(), g = ctx.createGain();
    const flt = makeFilter('bandpass', 780 * p, 2.4);
    o1.type = 'triangle'; o2.type = 'sawtooth';
    [o1, o2].forEach((o, i) => {
      const m = (i ? 1.003 : 1) * p;
      o.frequency.setValueAtTime(285 * m, t);
      o.frequency.exponentialRampToValueAtTime(590 * m, t + 0.42);
      o.frequency.exponentialRampToValueAtTime(560 * m, t + 0.78);
      o.frequency.exponentialRampToValueAtTime(325 * m, t + dur);
    });
    vib.frequency.value = 5.2; vibG.gain.value = 7.5;
    vib.connect(vibG); vibG.connect(o1.frequency); vibG.connect(o2.frequency);
    flt.frequency.linearRampToValueAtTime(1250 * p, t + 0.45);
    flt.frequency.linearRampToValueAtTime(640 * p, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.22);
    g.gain.setValueAtTime(0.19, t + 0.85);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const g2 = ctx.createGain(); g2.gain.value = 0.28;
    o1.connect(flt); o2.connect(g2).connect(flt);
    flt.connect(g).connect(master);
    o1.start(t); o2.start(t); vib.start(t);
    o1.stop(t + dur + 0.03); o2.stop(t + dur + 0.03); vib.stop(t + dur + 0.03);
    noise(1.15, 860 * p, 1.8, 'bandpass', 0.045, 0.14, true);
  }

  function wolfGrowl() {
    if (!ensureRunning() || muted) return;
    const t = ctx.currentTime, dur = 0.52, p = rand(0.9, 1.1);
    const osc = ctx.createOscillator(), rasp = ctx.createOscillator();
    const raspG = ctx.createGain(), g = ctx.createGain();
    const flt = makeFilter('bandpass', 420 * p, 2.0);
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(86 * p, t);
    osc.frequency.exponentialRampToValueAtTime(62 * p, t + dur);
    rasp.frequency.value = rand(24, 31); raspG.gain.value = 18;
    rasp.connect(raspG).connect(osc.frequency);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.26, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(flt).connect(g).connect(master);
    osc.start(t); rasp.start(t);
    osc.stop(t + dur + 0.03); rasp.stop(t + dur + 0.03);
    noise(0.42, 680 * p, 1.4, 'bandpass', 0.13, 0.03, true);
  }

  function wolfBite() {
    if (!ensureRunning() || muted) return;
    // Sharp jaw snap
    noise(0.038, 2900, 1.5, 'bandpass', 0.3, 0);
    tone(720, 170, 0.035, 'triangle', 0.24, 0);
    // Hurt elk grunt + impact thud
    tone(128, 46, 0.13, 'sine', 0.28, 0.02);
    tone(195, 92, 0.24, 'sawtooth', 0.18, 0.035, 620);
    tone(155, 82, 0.22, 'triangle', 0.14, 0.04, 480);
  }

  function wolfYelp() {
    if (!ensureRunning() || muted) return;
    const t = ctx.currentTime, dur = 0.25, p = rand(0.94, 1.08);
    const osc = ctx.createOscillator(), g = ctx.createGain();
    const flt = makeFilter('bandpass', 1450 * p, 1.8);
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(540 * p, t);
    osc.frequency.exponentialRampToValueAtTime(1120 * p, t + 0.065);
    osc.frequency.exponentialRampToValueAtTime(440 * p, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.24, t + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(flt).connect(g).connect(master);
    osc.start(t); osc.stop(t + dur + 0.02);
    tone(150, 58, 0.08, 'sine', 0.18, 0);
  }

  function fika() {
    if (!ensureRunning() || muted) return;
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      tone(f, f * 1.01, 0.3, 'triangle', 0.16, i * 0.045, 3200);
      tone(f * 0.5, f * 0.5, 0.35, 'sine', 0.08, i * 0.045);
    });
  }

  function carAlarm() {
    if (!ensureRunning() || muted) return;
    for (let i = 0; i < 3; i++) {
      const d = i * 0.22;
      tone(440, 440, 0.11, 'sawtooth', 0.09, d, 1800);
      tone(554.37, 554.37, 0.11, 'sawtooth', 0.08, d, 1800);
    }
  }

  function sanctuary() {
    if (!ensureRunning() || muted) return;
    [293.66, 440, 587.33, 739.99, 880, 1174.66].forEach((f, i) => {
      tone(f, f, 1.1, 'sine', 0.11, i * 0.06);
      tone(f * 2, f * 2, 0.65, 'triangle', 0.04, i * 0.06 + 0.03, 2800);
    });
  }

  function chirpBird() {
    const base = rand(2300, 3500), n = Math.random() < 0.5 ? 2 : 3;
    for (let i = 0; i < n; i++) {
      tone(base * rand(0.95, 1.05), base * rand(1.12, 1.28), rand(0.06, 0.095), 'sine', 0.022, i * rand(0.09, 0.14));
    }
  }

  function update(dt, state) {
    if (!ready || !ctx || ctx.state !== 'running') return;
    const s = state || {}, stepDt = clamp(dt || 0, 0, 0.25), now = ctx.currentTime;
    const speed = Math.max(0, s.speed || 0), inForest = !!s.inForest, swim = !!s.swim;

    // Wind ambience (stronger in open fields & when galloping)
    const windVol = clamp((inForest ? 0.028 : 0.05) + Math.min(speed / 18, 1) * 0.075, 0, 0.14);
    windGain.gain.setTargetAtTime(windVol, now, 0.18);
    windFilter.frequency.setTargetAtTime((inForest ? 260 : 380) + Math.min(speed, 20) * 18, now, 0.18);

    // Water wading/swimming swish
    waterGain.gain.setTargetAtTime(swim && speed > 0.5 ? clamp((speed / 8) * 0.18, 0.04, 0.22) : 0, now, 0.12);

    // Swedish police siren (audible <= 160m, loud <= 30m)
    const sDist = typeof s.nearestSirenDist === 'number' ? s.nearestSirenDist : 999;
    let sirenVol = 0;
    if (s.sirenActive && sDist < 160) {
      const att = sDist <= 30 ? 1 : Math.pow(1 - (sDist - 30) / 130, 1.8);
      sirenVol = clamp(att * 0.16, 0, 0.16);
      sirenPhase += stepDt;
      const f = Math.floor(sirenPhase / 0.44) % 2 === 0 ? 784 : 587;
      sirenOsc1.frequency.setTargetAtTime(f, now, 0.03);
      sirenOsc2.frequency.setTargetAtTime(f * 1.004, now, 0.03);
    }
    sirenGain.gain.setTargetAtTime(sirenVol, now, 0.12);

    // Helicopter rotor thump (audible <= 200m)
    const hDist = typeof s.heliDist === 'number' ? s.heliDist : 999;
    let heliVol = 0;
    if (s.heliActive && hDist < 200) {
      const att = Math.pow(clamp(1 - hDist / 200, 0, 1), 1.6);
      heliVol = clamp(att * 0.34, 0, 0.34);
      heliFilter.frequency.setTargetAtTime(115 + att * 95, now, 0.15);
    }
    heliGain.gain.setTargetAtTime(heliVol, now, 0.15);

    // Occasional distant birdsong when siren isn't blasting
    if (!muted && sirenVol < 0.04) {
      birdTimer -= stepDt;
      if (birdTimer <= 0) {
        chirpBird();
        birdTimer = rand(inForest ? 3.2 : 6.5, inForest ? 7.8 : 13.5);
      }
    }
  }

  // ---------- Twin diesel engines (the Coronet race) ----------
  // Each engine: 6-cylinder firing (3 pulses per rev) through a growling low-pass + soft clipping, injector clatter
  // (noise gated at the firing rate), exhaust/intake roar, and a turbo whine + whoosh that spools in above ~3000 rpm.
  let eng = null;
  function makeEngine(pan) {
    const out = ctx.createGain(); out.gain.value = 0;
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panner) { panner.pan.value = pan; out.connect(panner).connect(master); } else out.connect(master);
    // firing pulses
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
    o1.type = 'sawtooth'; o2.type = 'square';
    const shaper = ctx.createWaveShaper(), curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(x * 3.2); }
    shaper.curve = curve;
    const lp = makeFilter('lowpass', 300, 1.6), g1 = ctx.createGain(), g2 = ctx.createGain();
    g1.gain.value = 0.55; g2.gain.value = 0.3;
    o1.connect(g1).connect(shaper); o2.connect(g2).connect(shaper); shaper.connect(lp);
    const body = ctx.createGain(); body.gain.value = 0.5; lp.connect(body).connect(out);
    // clatter: band-passed noise, amplitude driven by the firing oscillator
    const cs = ctx.createBufferSource(); cs.buffer = whiteBuf; cs.loop = true;
    const cbp = makeFilter('bandpass', 1900, 1.3), cg = ctx.createGain(); cg.gain.value = 0;
    const cmod = ctx.createOscillator(); cmod.type = 'square';
    const cmodG = ctx.createGain(); cmodG.gain.value = 0.5; cmod.connect(cmodG).connect(cg.gain);
    const clat = ctx.createGain(); clat.gain.value = 0.08;
    cs.connect(cbp).connect(cg).connect(clat).connect(out);
    // roar: low pink noise
    const rs = ctx.createBufferSource(); rs.buffer = pinkBuf; rs.loop = true;
    const rlp = makeFilter('lowpass', 350, 0.9), rg = ctx.createGain(); rg.gain.value = 0;
    rs.connect(rlp).connect(rg).connect(out);
    // turbo: whine + whoosh
    const tw = ctx.createOscillator(); tw.type = 'sine';
    const tw2 = ctx.createOscillator(); tw2.type = 'triangle';
    const tg = ctx.createGain(); tg.gain.value = 0;
    tw.connect(tg); tw2.connect(tg); tg.connect(out);
    const ts = ctx.createBufferSource(); ts.buffer = whiteBuf; ts.loop = true;
    const tbp = makeFilter('bandpass', 3800, 3.5), tsg = ctx.createGain(); tsg.gain.value = 0;
    ts.connect(tbp).connect(tsg).connect(out);
    for (const n of [o1, o2, cmod, tw, tw2]) n.start();
    for (const n of [cs, rs, ts]) n.start(0, Math.random() * 1.5);
    return { out, o1, o2, lp, body, cmod, cg, cbp, rg, rlp, tw, tw2, tg, tsg, tbp };
  }
  function makeBoat() {
    const hull = makeNoiseLoop(pinkBuf, 'bandpass', 700, 0.7);
    eng = { L: makeEngine(-0.35), R: makeEngine(0.35), hull, det: [1, 1.013] };
  }
  // st: { on, rpmL, rpmR (700..3900), loadL, loadR (0..1), speed (m/s) }
  function boat(st) {
    if (!ready || !ctx || ctx.state !== 'running') return;
    if (!eng) { if (!st.on) return; makeBoat(); }
    const now = ctx.currentTime;
    const one = (E, rpm, load, det) => {
      const fire = rpm / 60 * 3 * det;                 // 6 cylinders, 4-stroke
      E.o1.frequency.setTargetAtTime(fire, now, 0.05);
      E.o2.frequency.setTargetAtTime(fire * 0.5, now, 0.05);
      E.cmod.frequency.setTargetAtTime(fire, now, 0.05);
      E.lp.frequency.setTargetAtTime(170 + rpm * 0.16 + load * 320, now, 0.08);
      E.cbp.frequency.setTargetAtTime(1500 + rpm * 0.25, now, 0.1);
      const r = (rpm - 700) / 3200;
      E.rg.gain.setTargetAtTime(st.on ? 0.05 + r * 0.22 + load * 0.12 : 0, now, 0.12);
      E.rlp.frequency.setTargetAtTime(260 + r * 700, now, 0.12);
      // turbo spools in from ~2800 and is clearly audible above 3000 rpm
      const boost = Math.max(0, Math.min(1, (rpm - 2700) / 800));
      const tf = 2100 + Math.max(0, rpm - 2000) * 2.2;
      E.tw.frequency.setTargetAtTime(tf * det, now, 0.25);
      E.tw2.frequency.setTargetAtTime(tf * 1.5 * det, now, 0.25);
      E.tg.gain.setTargetAtTime(st.on ? boost * boost * (0.03 + load * 0.02) : 0, now, 0.3);
      E.tsg.gain.setTargetAtTime(st.on ? boost * (0.05 + load * 0.06) : 0, now, 0.3);
      E.tbp.frequency.setTargetAtTime(2600 + boost * 2400, now, 0.3);
      E.out.gain.setTargetAtTime(st.on ? (0.34 + load * 0.22) * 0.8 : 0, now, st.on ? 0.15 : 0.4);   // 20% quieter
    };
    one(eng.L, st.rpmL || 700, st.loadL || 0, eng.det[0]);
    one(eng.R, st.rpmR || 700, st.loadR || 0, eng.det[1]);
    eng.hull.flt.frequency.setTargetAtTime(400 + (st.speed || 0) * 45, now, 0.2);
    eng.hull.gain.gain.setTargetAtTime(st.on ? Math.min(0.2, (st.speed || 0) / 15 * 0.2) : 0, now, 0.2);
  }
  // hull slamming into a wave
  function slam(k) {
    if (!ensureRunning() || muted) return;
    const now = ctx.currentTime, src = ctx.createBufferSource(); src.buffer = pinkBuf;
    const f = makeFilter('lowpass', 220, 0.8), g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(0.25 * k + 0.05, now + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
    src.connect(f).connect(g).connect(master); src.start(now, Math.random()); src.stop(now + 0.4);
  }
  // a duck's quack (nasal: buzzy saw through two formants, falling pitch)
  function quack(vol = 0.12) {
    if (!ensureRunning() || muted) return;
    const now = ctx.currentTime, o = ctx.createOscillator(); o.type = 'sawtooth';
    const f0 = rand(380, 520);
    o.frequency.setValueAtTime(f0, now); o.frequency.exponentialRampToValueAtTime(f0 * 0.7, now + 0.16);
    const b1 = makeFilter('bandpass', 1100, 4), b2 = makeFilter('bandpass', 2300, 5), g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(vol, now + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    o.connect(b1).connect(g); o.connect(b2).connect(g); g.connect(master);
    o.start(now); o.stop(now + 0.22);
  }

  return {
    boat, slam, quack, horn,
    init, setMuted, isMuted, step, jump, land, apple, bellow,
    smash, dart, hit, starUp, escaped, busted, victory,
    wolfHowl, wolfGrowl, wolfBite, wolfYelp, fika, carAlarm, sanctuary, update,
  };
})();
