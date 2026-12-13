// People: skinned mannequin bodies (male / female rig, CC0 Mesh2Motion) dressed by painting body regions,
// with hair, eyes, helmets and caps attached to the head joint, and real clips (walk, jog, run, swim, sit, fish, idle, talk).
const HUMAN = (() => {
  let MAN = null, WOMAN = null, CL = null, tex = null, eyeMs = null;
  function init() {
    if (MAN) return;
    MAN = SKIN.rig(SKDATA.man); WOMAN = SKIN.rig(SKDATA.woman);
    CL = {};
    for (const k in SKDATA.humanClips) CL[k] = SKIN.clip(SKDATA.humanClips[k]);
    tex = SKIN.whiteTex();
  }
  const SKINC = [0.93, 0.76, 0.64];
  // body regions baked in tools/bake_characters.py: 0 skin, 1 shirt, 2 forearm, 3 trousers, 4 shoes, 5 hair, 6 shin, 7 beard, 8 hands
  function colours(look) {
    const sk = look.skin || SKINC;
    return [sk, look.shirt, look.sleeves === 'short' ? sk : look.shirt, look.trousers, look.shoes || [0.22, 0.17, 0.13],
      look.hairStyle === 'bald' ? sk : look.hair, look.shorts ? sk : look.trousers, look.beard || sk, look.gloves || sk];
  }

  // Hair pieces / hats in the rig's rest space (head bbox from the bake)
  function extras(look, R) {
    const H = R.D.head, g = new Geo(), hc = look.hair;
    const cy = (H.y0 + H.y1) / 2 + 0.03, cz = (H.z0 + H.z1) / 2 - 0.005, top = H.y1;
    if (look.hairStyle === 'long') {
      g.sph(M4.ch(M4.T(0, cy + 0.035, cz - 0.012), M4.S(1.08, 1.0, 1.06)), H.xw * 1.03, 10, 7, hc);
      g.box(M4.ch(M4.T(0, cy - 0.14, H.z0 + 0.03), M4.RX(0.08)), H.xw * 2.05, 0.3, 0.055, hc);
    } else if (look.hairStyle === 'pony') {
      g.sph(M4.ch(M4.T(0, cy + 0.03, cz - 0.01), M4.S(1.06, 1.0, 1.05)), H.xw * 1.0, 10, 7, hc);
      g.box(M4.ch(M4.T(0, cy - 0.02, H.z0 - 0.03), M4.RX(-0.35)), 0.06, 0.2, 0.06, hc);
    } else if (look.hairStyle !== 'bald') {
      g.sph(M4.ch(M4.T(0, cy + 0.045, cz - 0.008), M4.S(1.04, 0.92, 1.04)), H.xw * 1.0, 10, 7, hc);
    }
    // face: eyes (white + dark iris), eyebrows, mouth
    for (const e of H.eyes) {
      g.sph(M4.T(e[0], e[1], e[2] - 0.001), 0.0118, 8, 6, [0.92, 0.92, 0.9]);
      g.sph(M4.T(e[0] * 0.97, e[1], e[2] + 0.0075), 0.0068, 7, 5, [0.12, 0.09, 0.07]);
      g.box(M4.ch(M4.T(e[0] * 1.05, e[1] + 0.024, e[2] + 0.006), M4.RZ(e[0] > 0 ? -0.12 : 0.12)), 0.034, 0.008, 0.012, look.hairStyle === 'bald' ? [0.4, 0.3, 0.25] : hc.map(c => c * 0.7));
    }
    g.box(M4.T(0, H.eyes[0][1] - 0.072, H.eyes[0][2] - 0.012), 0.038, 0.007, 0.012, [0.55, 0.28, 0.26]);
    g.box(M4.ch(M4.T(0, H.eyes[0][1] - 0.03, H.eyes[0][2] + 0.008), M4.RX(0.35)), 0.016, 0.04, 0.02, look.skin || SKINC);
    if (look.helmet) {
      g.sph(M4.ch(M4.T(0, top - 0.07, cz), M4.S(1.12, 0.85, 1.3)), H.xw * 1.25, 10, 6, look.helmet);
      g.box(M4.T(0, top - 0.035, cz + 0.02), 0.04, 0.03, 0.26, [0.15, 0.15, 0.16]);
    }
    if (look.cap) {
      g.sph(M4.ch(M4.T(0, top - 0.055, cz - 0.005), M4.S(1.08, 0.7, 1.12)), H.xw * 1.12, 10, 6, look.cap);
      g.box(M4.T(0, top - 0.06, H.z1 + 0.03), H.xw * 1.6, 0.012, 0.1, look.cap);
    }
    return g.d.length ? ENG.mesh(g) : null;
  }

  function make(look) {
    init();
    const R = look.female ? WOMAN : MAN;
    const col = colours(look);
    const inst = SKIN.instance(R, v => col[R.reg[v]] || SKINC);
    return { R, inst, P: SKIN.pose(R), look, head: extras(look, R), clip: 'idle', prev: null, blend: 1, t: 0, tPrev: 0, skinT: -1, J: R.ji };
  }

  // st: { clip, speed (clip playback rate), dt, fn(P, J) extra joint rotations }
  function update(h, st) {
    const clip = st.clip in CL ? st.clip : 'idle';
    if (clip !== h.clip) { h.prev = h.clip; h.tPrev = h.t; h.clip = clip; h.t = 0; h.blend = 0; }
    const dt = st.dt || 0.016;
    h.t += dt * (st.speed || 1); h.tPrev += dt * (st.speed || 1);
    h.blend = Math.min(1, h.blend + dt * 4);
    h.fn = st.fn || null;
  }

  function pose(h) {
    const P = h.P, R = h.R;
    SKIN.rest(R, P);
    if (h.prev && h.blend < 1) { SKIN.play(P, CL[h.prev], h.tPrev, 1); SKIN.play(P, CL[h.clip], h.t, h.blend); }
    else SKIN.play(P, CL[h.clip], h.t, 1);
    if (h.fn) h.fn(P, h.J);
  }

  // M: world matrix (position, heading, scale). camDist decides how often the body is re-skinned.
  function draw(h, M, camDist, shadow) {
    const now = performance.now();
    const every = camDist < 20 ? 0 : camDist < 80 ? 66 : 400;
    if (!shadow && now - h.skinT > every) { pose(h); SKIN.skin(h.inst, h.P); h.skinT = now; }
    if (!h.inst.fresh) return;
    ENG.bindModelTex(tex);
    ENG.draw(h.inst.ms, M, 6);
    const K = SKIN.jointMat(h.inst, h.J.head);
    if (h.head) ENG.draw(h.head, M4.ch(M, K), 0);
  }

  // Matrix for something held in a hand: rest-space hand position, item's +z pointing forward from the fist
  function handMat(h, M, side) {
    const k = side === 'l' ? 'hand_l' : 'hand_r', H = h.R.D.hands[k];
    return M4.ch(M, SKIN.jointMat(h.inst, H.j), M4.T(H.p[0] + (side === 'l' ? 0.08 : -0.08), H.p[1] - 0.01, H.p[2] + 0.02));
  }

  // joint rotation helpers (axes measured on the rig: local x swings limbs forward / back, see tools/bake_characters.py)
  const rx = (P, j, a) => SKIN.rot(P, j, 1, 0, 0, a);
  const rz = (P, j, a) => SKIN.rot(P, j, 0, 0, 1, a);
  const ry = (P, j, a) => SKIN.rot(P, j, 0, 1, 0, a);

  // ---------- idle life: people standing around shift their weight, look about, fidget, follow the elk with their
  // eyes, wave when it comes over, and step back if it gets right up close ----------
  //   o: { x, z, h (heading), ex, ez (the elk, or undefined), now (s), seed, talk (talking: keep the hands free) }
  // Returns { fn(P, J), back } where back is metres/s to step backwards (away from the elk) this frame.
  function life(h, o) {
    const now = o.now, L = h.life || (h.life = { g: 'none', end: 0, waved: -99, look: 0, seed: o.seed || Math.random() * 100 });
    let ang = 0, dist = 99;
    if (o.ex !== undefined) {
      dist = Math.hypot(o.ex - o.x, o.ez - o.z);
      ang = Math.atan2(o.ex - o.x, o.ez - o.z) - o.h;
      ang = Math.atan2(Math.sin(ang), Math.cos(ang));
    }
    if (dist > 22) L.waved = -99;                         // walked away: wave again next time it comes over
    if (now > L.end) {
      if (dist < 13 && dist > 2.5 && L.waved < 0) { L.g = 'wave'; L.end = now + 2.6; L.waved = now; }
      else {
        const r = Math.abs(Math.sin(now * 12.9898 + L.seed * 78.233) * 43758.5453) % 1;
        L.g = o.talk ? ['shift', 'none', 'hips'][Math.floor(r * 3)] : ['shift', 'look', 'hips', 'scratch', 'arms', 'shift', 'look', 'none'][Math.floor(r * 8)];
        L.end = now + 3 + r * 4;
      }
      L.start = now;
    }
    const g = L.g, k = Math.min(1, (now - L.start) * 2.5, (L.end - now) * 2.5);   // ease in / out of a gesture
    // where to look: at the elk when it is near and in front-ish, otherwise glance around now and then
    let lookT = 0;
    if (dist < 18 && Math.abs(ang) < 2.0) lookT = Math.max(-1.1, Math.min(1.1, ang));
    else if (g === 'look') lookT = Math.sin((now - L.start) * 0.9 + L.seed) * 0.9;
    L.look += (lookT - L.look) * 0.08;
    const s = L.seed, sway = Math.sin(now * 0.7 + s);
    const fn = (P, J) => {
      // weight shift from foot to foot, a little breathing
      rz(P, J.pelvis, sway * 0.045 + (g === 'shift' ? Math.sin((now - L.start) * 1.3) * 0.06 * k : 0));
      rz(P, J.spine_01, -sway * 0.035);
      rx(P, J.spine_02, Math.sin(now * 1.6 + s) * 0.015);
      if (g === 'shift') { rx(P, J.thigh_l, -0.12 * k * Math.max(0, Math.sin((now - L.start) * 1.3))); rx(P, J.calf_l, -0.2 * k * Math.max(0, Math.sin((now - L.start) * 1.3))); }
      // head and upper body turn to look
      ry(P, J.neck_01, L.look * 0.45); ry(P, J.head, L.look * 0.4); ry(P, J.spine_03, L.look * 0.18);
      if (g === 'wave') {
        rz(P, J.upperarm_r, (-2.2 + Math.sin((now - L.start) * 9) * 0.3) * k); rx(P, J.lowerarm_r, 0.4 * k);
      } else if (g === 'hips') {
        for (const [sd, sg] of [['l', 1], ['r', -1]]) { rz(P, J['upperarm_' + sd], sg * 0.6 * k); rx(P, J['upperarm_' + sd], -0.35 * k); rx(P, J['lowerarm_' + sd], 1.4 * k); }
      } else if (g === 'scratch') {
        const w = Math.sin((now - L.start) * 14) * 0.08;
        rx(P, J.upperarm_r, 2.4 * k); rz(P, J.upperarm_r, -0.4 * k); rx(P, J.lowerarm_r, (1.9 + w) * k);
      } else if (g === 'arms') {
        rx(P, J.upperarm_l, 0.5 * k); rx(P, J.upperarm_r, 0.5 * k); rx(P, J.lowerarm_l, 1.7 * k); rx(P, J.lowerarm_r, 1.7 * k);
        rz(P, J.upperarm_l, -0.25 * k); rz(P, J.upperarm_r, 0.25 * k);
      }
    };
    return { fn, back: dist < 2.6 ? (2.6 - dist) * 1.2 : 0, gesture: g };
  }
  return { make, update, draw, handMat, rx, rz, ry, life, init };
})();
