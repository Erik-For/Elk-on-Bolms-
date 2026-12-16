// Urban, the barn keys and the old grey tractor at Hjärtstorp.
// Urban hangs around house 2 (the start house) and Gärdstorp (house 10), and now and then bikes between them.
// Now and then he drives the black Kia to ICA To Go in Tannåker to buy food (the trip itself is run by family.js,
// which sets ur.state to 'tocar' and then 'incar'; while he is in the car he is not drawn here).
// Meet him and he hands over the keys to the long barn by house 10. With the keys, the double door at the
// barn's northern end swings open; inside stands an old grey tractor the elk can drive anywhere on land.
const BARN = (() => {
  function create(ENG, opts) {
    const { U, B, hAt, inBuilding, say } = opts;
    const deckY = opts.deckY || (() => null);   // U = Wd.urban, B = Wd.barnTractor

    // ---------- barn frame: u along the long side (towards the door), v across ----------
    const ux = Math.cos(B.r) * B.door, uz = Math.sin(B.r) * B.door;   // points out of the door end
    const vx = -uz, vz = ux;
    const HL = B.w / 2, HW = B.d / 2;
    const toLocal = (x, z) => { const dx = x - B.x, dz = z - B.z; return [dx * ux + dz * uz, dx * vx + dz * vz]; };
    const toWorld = (u, v) => [B.x + ux * u + vx * v, B.z + uz * u + vz * v];
    const doorW = 3.9, doorH = Math.min(3.8, (B.h || 4.2) - 0.35);   // tall enough for an elk standing on the tractor
    const [dcx, dcz] = toWorld(HL, 0);
    const doorY = hAt(dcx, dcz);
    const outward = Math.atan2(ux, uz);   // RY angle that turns local +z to point out of the door

    // ---------- meshes ----------
    const FALU = [0.55, 0.13, 0.10], WHITE = [0.93, 0.92, 0.88], DARK = [0.05, 0.04, 0.035];
    function leafGeo(sign) {
      // one door leaf, hinge at x = 0, leaf extending towards x = sign * doorW / 2
      const g = new Geo(), w = doorW / 2;
      g.mat = ENG.MAT.WOOD;
      g.box(M4.T(sign * w / 2, doorH / 2, 0), w, doorH, 0.08, FALU);
      g.mat = -1;
      g.box(M4.T(sign * w / 2, doorH - 0.06, 0.05), w, 0.12, 0.03, WHITE);
      g.box(M4.T(sign * w / 2, 0.06, 0.05), w, 0.12, 0.03, WHITE);
      g.box(M4.T(sign * 0.06, doorH / 2, 0.05), 0.12, doorH, 0.03, WHITE);
      g.box(M4.T(sign * (w - 0.06), doorH / 2, 0.05), 0.12, doorH, 0.03, WHITE);
      const diag = Math.hypot(w, doorH), ang = Math.atan2(doorH, w);
      g.box(M4.ch(M4.T(sign * w / 2, doorH / 2, 0.05), M4.RZ(sign * ang)), diag - 0.2, 0.11, 0.03, WHITE);
      g.box(M4.T(sign * (w - 0.25), doorH * 0.5, 0.09), 0.05, 0.3, 0.05, [0.15, 0.15, 0.15]);   // handle
      return g;
    }
    const leafL = ENG.mesh(leafGeo(1)), leafR = ENG.mesh(leafGeo(-1));
    const og = new Geo();
    og.quad([-doorW / 2, 0, 0], [doorW / 2, 0, 0], [doorW / 2, doorH, 0], [-doorW / 2, doorH, 0], DARK);
    og.box(M4.T(0, doorH + 0.08, 0.02), doorW + 0.3, 0.16, 0.06, WHITE);
    for (const s of [-1, 1]) og.box(M4.T(s * (doorW / 2 + 0.08), doorH / 2, 0.02), 0.16, doorH + 0.1, 0.06, WHITE);
    const opening = ENG.mesh(og);

    // the old grey tractor ("Gråtass" type): open seat, big rear wheels, +z forward, ground y = 0
    const GREY = [0.56, 0.58, 0.58], GREYDK = [0.40, 0.42, 0.42], BLK = [0.07, 0.07, 0.08], RED = [0.62, 0.12, 0.10];
    const tg = new Geo();
    tg.box(M4.T(0, 1.0, 0.75), 0.62, 0.62, 1.7, GREY);        // engine / hood
    tg.box(M4.T(0, 0.78, 1.62), 0.66, 0.5, 0.12, GREYDK);     // grille
    tg.box(M4.T(0, 0.85, -0.45), 0.78, 0.55, 0.9, GREYDK);    // gearbox / rear axle housing
    tg.box(M4.T(0, 1.25, -0.25), 0.36, 0.12, 0.34, BLK);      // seat
    tg.box(M4.T(0, 1.48, -0.42), 0.36, 0.34, 0.08, BLK);      // seat back
    tg.cyl(M4.ch(M4.T(0, 1.25, 1.05), M4.RX(0.75)), 0.035, 0.035, 0.6, 5, BLK);   // steering column up to the wheel
    tg.cyl(M4.T(0.22, 1.25, 1.2), 0.04, 0.04, 0.55, 6, BLK);  // exhaust
    for (const s of [-1, 1]) {
      tg.box(M4.T(s * 0.62, 1.42, -0.55), 0.3, 0.06, 0.95, GREY);   // rear mudguards
      tg.cyl(M4.ch(M4.T(s * 0.42, 0.7, -0.55), M4.RZ(-Math.PI / 2 * s)), 0.7, 0.7, 0.3, 14, BLK);
      tg.cyl(M4.ch(M4.T(s * 0.43, 0.7, -0.55), M4.RZ(-Math.PI / 2 * s)), 0.36, 0.36, 0.32, 10, GREY);
      tg.cyl(M4.ch(M4.T(s * 0.4, 0.38, 1.25), M4.RZ(-Math.PI / 2 * s)), 0.38, 0.38, 0.18, 12, BLK);
      tg.cyl(M4.ch(M4.T(s * 0.41, 0.38, 1.25), M4.RZ(-Math.PI / 2 * s)), 0.2, 0.2, 0.2, 8, GREY);
    }
    tg.box(M4.T(0, 0.42, 1.25), 0.9, 0.1, 0.1, GREYDK);       // front axle
    tg.box(M4.T(0, 1.33, 1.63), 0.3, 0.06, 0.02, RED);         // badge
    const tractorMs = ENG.mesh(tg);
    // steering wheel (separate so it can turn): rim, hub and three spokes, axis = local y
    const swg = new Geo();
    for (let k = 0; k < 14; k++) {
      const a0 = k / 14 * Math.PI * 2, a1 = (k + 1) / 14 * Math.PI * 2, r = 0.24;
      const p0 = [Math.cos(a0) * r, 0, Math.sin(a0) * r], p1 = [Math.cos(a1) * r, 0, Math.sin(a1) * r];
      const L = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
      swg.box(M4.ch(M4.T((p0[0] + p1[0]) / 2, 0, (p0[2] + p1[2]) / 2), M4.RY(-Math.atan2(p1[2] - p0[2], p1[0] - p0[0]))), L + 0.02, 0.04, 0.04, BLK);
    }
    for (let k = 0; k < 3; k++) swg.box(M4.ch(M4.RY(k * Math.PI * 2 / 3), M4.T(0.12, 0, 0)), 0.24, 0.025, 0.035, BLK);
    swg.cyl(M4.T(0, -0.03, 0), 0.05, 0.05, 0.06, 8, RED);
    const wheelMs = ENG.mesh(swg);
    const WHEEL_AT = [0, 1.62, 1.5], WHEEL_TILT = -0.7;   // where the elk's front hooves hold it

    // Urban: green shirt, jeans, cap (skinned person, src/human.js); and his bicycle
    const urbanH = HUMAN.make({ shirt: [0.16, 0.46, 0.2], trousers: [0.22, 0.26, 0.38], hair: [0.45, 0.36, 0.28], hairStyle: 'short', cap: [0.86, 0.80, 0.30], shoes: [0.25, 0.18, 0.12] });
    const bg = new Geo();
    const FR = [0.12, 0.38, 0.30];
    for (const z of [-0.52, 0.52]) {
      for (let k = 0; k < 12; k++) {
        const a0 = k / 12 * Math.PI * 2, a1 = (k + 1) / 12 * Math.PI * 2;
        const p0 = [0, 0.34 + Math.sin(a0) * 0.33, z + Math.cos(a0) * 0.33], p1 = [0, 0.34 + Math.sin(a1) * 0.33, z + Math.cos(a1) * 0.33];
        const L = Math.hypot(p1[1] - p0[1], p1[2] - p0[2]);
        bg.box(M4.ch(M4.T(0, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2), M4.RX(-Math.atan2(p1[1] - p0[1], p1[2] - p0[2]))), 0.04, 0.04, L + 0.02, BLK);
      }
    }
    bg.box(M4.ch(M4.T(0, 0.55, -0.05), M4.RX(0.25)), 0.04, 0.04, 0.95, FR);
    bg.box(M4.ch(M4.T(0, 0.55, -0.28), M4.RX(-0.5)), 0.04, 0.5, 0.04, FR);
    bg.box(M4.T(0, 0.86, -0.3), 0.16, 0.05, 0.24, BLK);        // saddle
    bg.box(M4.ch(M4.T(0, 0.62, 0.42), M4.RX(0.3)), 0.04, 0.6, 0.04, FR);
    bg.box(M4.T(0, 0.95, 0.5), 0.52, 0.04, 0.04, BLK);         // handlebar
    bg.box(M4.T(0, 0.7, 0.6), 0.28, 0.16, 0.2, [0.6, 0.45, 0.25]);   // basket
    const bike = ENG.mesh(bg);

    // ---------- state ----------
    const P = U.path, cum = [0];
    for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const total = cum[cum.length - 1] || 1;
    function along(d) {
      d = Math.max(0, Math.min(total, d));
      let i = 1;
      while (i < P.length - 1 && cum[i] < d) i++;
      const f = (d - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
      return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * f, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * f, Math.atan2(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])];
    }
    const homeSpot = k => k === 0 ? P[0] : P[P.length - 1];
    const ur = { home: 0, state: 'idle', t: 12, x: P[0][0], z: P[0][1], h: 0, d: 0, dir: 1, tx: P[0][0], tz: P[0][1], ph: 0, talkCd: 0, wait: 0 };
    ur.homes0 = P[0];   // where he potters about at house 2 (family.js sends him back here after shopping)
    const tr = { x: 0, z: 0, h: 0, v: 0, steer: 0, aboard: false, armed: true, pitch: 0, roll: 0 };
    const st = { keys: false, doorA: 0, open: false };
    function parkTractor() {
      const [x, z] = toWorld(HL - 2.3, 0);
      tr.x = x; tr.z = z; tr.h = outward; tr.v = 0; tr.steer = 0; tr.aboard = false; tr.armed = true;
    }
    function reset() {
      st.keys = false; st.doorA = 0; st.open = false;
      Object.assign(ur, { atCar: false, home: 0, state: 'idle', t: 12, x: P[0][0], z: P[0][1], d: 0, dir: 1, tx: P[0][0], tz: P[0][1], talkCd: 0, wait: 0 });
      parkTractor();
    }
    reset();

    // inside the barn the tractor may move freely; it leaves only through the door
    function insideBarn(x, z, pad) {
      const [u, v] = toLocal(x, z);
      return Math.abs(u) < HL + pad && Math.abs(v) < HW + pad;
    }
    function tractorFree(x, z) {
      const [u, v] = toLocal(x, z);
      // around the barn, decide here (the building's own collider is a little bigger than its walls)
      if (Math.abs(u) < HL + 1.6 && Math.abs(v) < HW + 1.6) {
        const interior = Math.abs(u) < HL - 0.5 && Math.abs(v) < HW - 0.7;
        const doorway = st.open && Math.abs(v) < doorW / 2 - 0.35 && u > HL - 1.2;
        const outside = Math.abs(u) > HL + 0.25 || Math.abs(v) > HW + 0.25;
        if (interior || doorway) return true;
        if (!outside) return false;
        return hAt(x, z) >= 0.15 || deckY(x, z, (tr.y || 0) + 2.5) !== null;
      }
      if (deckY(x, z, (tr.y || 0) + 2.5) !== null) return true;   // bridges
      if (inBuilding(x, z)) return false;
      if (hAt(x, z) < 0.15) return false;   // no driving into the lake
      return true;
    }

    let elkNow = null;
    function update(dt, elk, started) {
      elkNow = elk;
      if (ur.state === 'incar') return;   // off shopping in the Kia: family.js moves the car
      ur.talkCd = Math.max(0, ur.talkCd - dt);
      const ed = Math.hypot(elk.x - ur.x, elk.z - ur.z);
      // Urban notices the elk: stops, turns and talks
      if (started && ed < 7 && ur.talkCd <= 0) {
        ur.talkCd = 14;
        ur.wait = 3.5;
        if (!st.keys) {
          st.keys = true;
          say('Urban: "Hej där, älgen! Är det ladnycklarna du är ute efter? Varsågod. Gamla traktorn står i långladan vid Gärdstorp, porten är på norra gaveln." (Du har fått ladnycklarna: traktorn står i långladan vid Gärdstorp, porten är på norra gaveln.)', 7500);
        } else {
          say(['Urban: "Kör försiktigt med traktorn nu!"', 'Urban: "Fin dag idag, va?"', 'Urban: "Har du sett stenmuren vid vägen? Den är över tvåhundra år gammal!"', 'Urban: "Jag ska nog ta Kian till ICA i Tannåker och handla lite mat sen."'][Math.floor(Math.random() * 4)], 3200);
        }
      }
      if (ur.wait > 0) {
        ur.wait -= dt;
        ur.h = Math.atan2(elk.x - ur.x, elk.z - ur.z);
        if (ur.state === 'bike') ur.ph = 0;
      } else if (ur.state === 'tocar') {
        // walking over to the Kia by the access road (family.js puts him in it when he gets there)
        const dx = ur.tx - ur.x, dz = ur.tz - ur.z, L = Math.hypot(dx, dz);
        if (L > 0.4) {
          const s = Math.min(L, 1.3 * dt); ur.x += dx / L * s; ur.z += dz / L * s; ur.h = Math.atan2(dx, dz); ur.ph += dt * 6;
          TRAFFIC.report('urban', ur.x, ur.z, ur.h, 1.3, 'ped');
        } else ur.atCar = true;
      } else if (ur.state === 'idle') {
        ur.t -= dt;
        // potter about the yard
        const dx = ur.tx - ur.x, dz = ur.tz - ur.z, L = Math.hypot(dx, dz);
        if (L > 0.3) {
          // keep right when meeting someone in the yard
          const adv = TRAFFIC.advise('urban', ur.x, ur.z, Math.atan2(dx, dz), 'ped', false);
          TRAFFIC.report('urban', ur.x, ur.z, ur.h, 1.2, 'ped');
          const ox = -dz / L * adv.off, oz = dx / L * adv.off, mx = dx + ox, mz = dz + oz, ML = Math.hypot(mx, mz) || 1;
          const s = Math.min(L, 1.2 * adv.slow * dt); ur.x += mx / ML * s; ur.z += mz / ML * s; ur.h = Math.atan2(dx, dz); ur.ph += dt * 6;
        }
        else if (Math.random() < dt * 0.25) {
          const hs = U.homes[ur.home], a = Math.random() * 6.28, r = 6 + Math.random() * 6;
          const nx = hs[0] + Math.cos(a) * r, nz = hs[1] + Math.sin(a) * r;
          if (!inBuilding(nx, nz) && hAt(nx, nz) > 0.3) { ur.tx = nx; ur.tz = nz; }
        }
        if (ur.t <= 0) {   // off he bikes
          ur.state = 'bike'; ur.dir = ur.home === 0 ? 1 : -1; ur.d = ur.home === 0 ? 0 : total;
        }
      } else {
        // on the bike: keep right on the road, further right (and slower) when meeting traffic
        const [cx0, cz0, h0] = along(ur.d);
        const adv = TRAFFIC.advise('urban', cx0, cz0, ur.dir > 0 ? h0 : h0 + Math.PI, 'bike', true);
        ur.d += ur.dir * 5.2 * adv.slow * dt;
        const [x, z, h] = along(ur.d);
        ur.h = ur.dir > 0 ? h : h + Math.PI; ur.ph += dt * 9;
        ur.lane = TRAFFIC.ease(ur.lane || 0, adv.off * Math.min(1, Math.min(ur.d, total - ur.d) / 8), dt, 2);
        ur.x = x - Math.cos(ur.h) * ur.lane; ur.z = z + Math.sin(ur.h) * ur.lane;
        TRAFFIC.report('urban', x, z, ur.h, 5.2 * adv.slow, 'bike');
        if ((ur.dir > 0 && ur.d >= total) || (ur.dir < 0 && ur.d <= 0)) {
          ur.home = ur.dir > 0 ? 1 : 0; ur.state = 'idle'; ur.t = 35 + Math.random() * 40;
          const hs = homeSpot(ur.home); ur.tx = hs[0]; ur.tz = hs[1];
        }
      }

      // the door opens when the elk brings the keys
      const dd = Math.hypot(elk.x - dcx, elk.z - dcz);
      if (st.keys && !st.open && dd < 9 && started) {
        st.open = true;
        say('Du låser upp ladporten med Urbans nycklar. Där inne står en gammal grå traktor! Gå in och kliv upp.', 4500);
      }
      if (!st.keys && dd < 5 && started && !st.lockedMsg) { st.lockedMsg = true; say('Ladporten är låst. Urban har nycklarna, han brukar vara vid hus 2 eller på Gärdstorp.', 4000); }
      if (dd > 15) st.lockedMsg = false;
      st.doorA += ((st.open ? 1 : 0) - st.doorA) * Math.min(1, dt * 1.6);

      // climbing onto the tractor
      if (!tr.aboard && started) {
        const td = Math.hypot(elk.x - tr.x, elk.z - tr.z);
        if (td > 6) tr.armed = true;
        const reachable = !insideBarn(tr.x, tr.z, 0) || st.open;
        if (tr.armed && reachable && (td < 2.6 || (insideBarn(tr.x, tr.z, 0) && dd < 3.2))) {
          tr.aboard = true; tr.armed = false;
          say('Du sitter på traktorn! W/S kör, A/D styr, håll Shift för full gas. Hoppa för att kliva av.', 4500);
        }
      }
    }

    function drive(dt, fwd, turn, fast) {
      const vmax = fast ? 36 : 18, acc = fast ? 9 : 6;   // full throttle: twice the elk's gallop
      const target = fwd >= 0 ? fwd * vmax : fwd * 3.5;
      tr.v += Math.max(-acc * dt * 1.6, Math.min(acc * dt, target - tr.v));
      if (Math.abs(fwd) < 0.05) tr.v *= Math.exp(-1.4 * dt);
      tr.steer += (turn * 0.55 / (1 + Math.abs(tr.v) / 9) - tr.steer) * Math.min(1, dt * 5);
      tr.wheel = (tr.wheel || 0) + (turn * 1.6 - (tr.wheel || 0)) * Math.min(1, dt * 6);
      const dh = -tr.v * Math.tan(tr.steer) / 2.1 * dt;
      const h2 = tr.h + dh;
      const nx = tr.x + Math.sin(h2) * tr.v * dt, nz = tr.z + Math.cos(h2) * tr.v * dt;
      const sg = tr.v >= 0 ? 1 : -1;
      const fx = nx + Math.sin(h2) * 1.9 * sg, fz = nz + Math.cos(h2) * 1.9 * sg;
      const sx = Math.cos(h2) * 0.8, sz = -Math.sin(h2) * 0.8;
      const ox = tr.x, oz = tr.z;
      if (tractorFree(fx, fz) && tractorFree(fx + sx, fz + sz) && tractorFree(fx - sx, fz - sz) && tractorFree(nx, nz)) {
        tr.x = nx; tr.z = nz; tr.h = h2;
      } else {
        if (Math.abs(tr.v) > 4) say('Bonk!', 700);
        tr.v = -tr.v * 0.2;
      }
      // follow the ground
      tr.y = groundY();
      const hf = surfY(tr.x + Math.sin(tr.h) * 1.3, tr.z + Math.cos(tr.h) * 1.3);
      const hb = surfY(tr.x - Math.sin(tr.h) * 0.9, tr.z - Math.cos(tr.h) * 0.9);
      tr.pitch = -Math.atan2(hf - hb, 2.2);
      const hr = surfY(tr.x + Math.cos(tr.h) * 0.8, tr.z - Math.sin(tr.h) * 0.8), hl = surfY(tr.x - Math.cos(tr.h) * 0.8, tr.z + Math.sin(tr.h) * 0.8);
      tr.roll = Math.atan2(hr - hl, 1.6) * 0.8;
      return { dx: tr.x - ox, dz: tr.z - oz, dh };
    }
    function surfY(x, z) {
      const g = Math.max(0.15, hAt(x, z)), d = deckY(x, z, (tr.y || g) + 2.5);
      return d !== null ? Math.max(d, g) : g;
    }
    function groundY() { return insideBarn(tr.x, tr.z, 0) ? doorY : surfY(tr.x, tr.z); }
    function matrix() { return M4.ch(M4.T(tr.x, groundY(), tr.z), M4.RY(tr.h), M4.RX(tr.pitch), M4.RZ(tr.roll)); }
    function seat() {
      // the elk sits on the seat (this is where its hips go) and holds the steering wheel with its front hooves
      const y = groundY() + 1.3;
      return { x: tr.x - Math.sin(tr.h) * 0.3, z: tr.z - Math.cos(tr.h) * 0.3, y, h: tr.h, wheel: tr.wheel || 0 };
    }
    function leave(elk) {
      tr.aboard = false; tr.v = 0;
      const sx = Math.cos(tr.h), sz = -Math.sin(tr.h);
      let s = 1;
      if (!tractorFree(tr.x + sx * 2.4, tr.z + sz * 2.4)) s = -1;
      elk.x = tr.x + sx * 2.4 * s; elk.z = tr.z + sz * 2.4 * s;
      if (insideBarn(elk.x, elk.z, 0.3)) { const [x, z] = toWorld(HL + 3, 0); elk.x = x; elk.z = z; }
      elk.y = groundY() + 0.8; elk.vy = 3;
    }

    function draw(eye, shadow) {
      const far = shadow ? 140 : 500;
      // barn door
      if (Math.hypot(eye[0] - dcx, eye[2] - dcz) < far) {
        const D = M4.ch(M4.T(dcx, doorY, dcz), M4.RY(outward));
        if (st.doorA > 0.02) ENG.draw(opening, M4.ch(D, M4.T(0, 0, 0.02)));
        const a = st.doorA * 1.75;
        ENG.draw(leafL, M4.ch(D, M4.T(-doorW / 2, 0, 0.07), M4.RY(-a)));
        ENG.draw(leafR, M4.ch(D, M4.T(doorW / 2, 0, 0.07), M4.RY(a)));
      }
      if (Math.hypot(eye[0] - tr.x, eye[2] - tr.z) < far) {
        const Tm = matrix();
        ENG.draw(tractorMs, Tm);
        ENG.draw(wheelMs, M4.ch(Tm, M4.T(...WHEEL_AT), M4.RX(WHEEL_TILT), M4.RY(-(tr.wheel || 0) * 1.4)));
      }
      if (ur.state !== 'incar' && Math.hypot(eye[0] - ur.x, eye[2] - ur.z) < (shadow ? 90 : 260)) {
        const gy = Math.max(0.2, hAt(ur.x, ur.z));
        const dist = Math.hypot(eye[0] - ur.x, eye[2] - ur.z), now = performance.now() / 1000;
        const moving = Math.hypot(ur.tx - ur.x, ur.tz - ur.z) > 0.3 && ur.wait <= 0;
        if (!shadow) {
          const dt = Math.min(0.1, now - (ur.lastAnim || now)); ur.lastAnim = now;
          const rx = HUMAN.rx;
          HUMAN.update(urbanH, ur.state === 'bike' ? { dt, clip: 'sit', fn: (P, J) => {
            rx(P, J.spine_01, 0.25);
            for (const [k, ph] of [['l', 0], ['r', Math.PI]]) { const c = Math.sin(ur.ph + ph); rx(P, J['thigh_' + k], -0.1 + c * 0.35); rx(P, J['calf_' + k], -0.15 - c * 0.35); rx(P, J['upperarm_' + k], 0.4); rx(P, J['lowerarm_' + k], 0.35); }
          } } : ur.wait <= 0 && !moving ? (() => {
            // standing around: weight shifts, glances, fidgets, waves at the elk, steps back if it crowds him
            const lf = HUMAN.life(urbanH, { x: ur.x, z: ur.z, h: ur.h, ex: elkNow ? elkNow.x : undefined, ez: elkNow ? elkNow.z : undefined, now, seed: 11 });
            if (lf.back > 0 && elkNow) { const dx = ur.x - elkNow.x, dz = ur.z - elkNow.z, L = Math.hypot(dx, dz) || 1; const mx = dx / L * lf.back * dt, mz = dz / L * lf.back * dt; ur.x += mx; ur.z += mz; ur.tx += mx; ur.tz += mz; }
            return { dt, clip: 'idle', fn: lf.fn };
          })() : { dt, clip: ur.wait > 0 ? 'talk' : moving ? 'walk' : 'idle', speed: moving ? 1.25 : 1 });
        }
        if (ur.state === 'bike') {
          const Bm = M4.ch(M4.T(ur.x, gy, ur.z), M4.RY(ur.h));
          ENG.draw(bike, Bm);
          HUMAN.draw(urbanH, M4.ch(M4.T(ur.x, gy + 0.36, ur.z), M4.RY(ur.h), M4.T(0, 0, -0.22)), dist, shadow);
        } else {
          HUMAN.draw(urbanH, M4.ch(M4.T(ur.x, gy, ur.z), M4.RY(ur.h)), dist, shadow);
          // his bike leans against the house wall nearby
          const hs = U.homes[ur.home];
          const [bx, bz] = [(hs[0] + homeSpot(ur.home)[0]) / 2, (hs[1] + homeSpot(ur.home)[1]) / 2];
          ENG.draw(bike, M4.ch(M4.T(bx, Math.max(0.2, hAt(bx, bz)), bz), M4.RY(0.7), M4.RZ(0.12)));
        }
      }
    }
    function minimap(P2, mx, big, k) {
      const [x, y] = P2(ur.x, ur.z), r = (big ? 4.5 : 3.6) * (k || 1) * 0.6;
      if (ur.state !== 'incar') {   // no dot while he is out shopping in the Kia
        mx.fillStyle = '#3d7bff'; mx.strokeStyle = '#fff'; mx.lineWidth = 1.5;
        mx.beginPath(); mx.arc(x, y, r + 1.5, 0, 7); mx.fill(); mx.stroke();
      }
      if (st.keys) {
        const [bx, by] = P2(dcx, dcz);
        mx.font = `${Math.round((big ? 16 : 13) * (k || 1) * 0.6)}px system-ui,sans-serif`;
        mx.textAlign = 'center'; mx.textBaseline = 'middle';
        mx.fillText('🔑', bx, by);
      }
    }
    return { reset, update, drive, seat, leave, draw, minimap, state: st, urban: ur, tractor: tr, get aboard() { return tr.aboard; } };
  }
  return { create };
})();
