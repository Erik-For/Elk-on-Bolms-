// ---------- Independent Wildlife Threat: Bolmsö Grey Wolves (Varg) ----------
// Completely independent of Police / Wanted stars — prowls the deep forests.
const WOLVES = (() => {
  let list = [];
  let models = null;
  let hAt = () => 0;
  let blds = [];
  let treeCollide = null;
  let eng = null;
  let audio = null;
  let cbs = {};
  let worldBounds = { x0: -128, x1: 252, z0: -165, z1: 612 };
  let camEye = [0, 10, 0];

  function resolveSolid(nx, nz) {
    for (let i = 0; i < blds.length; i++) {
      const b = blds[i];
      const dx = nx - b.x, dz = nz - b.z;
      const u = dx * b.c + dz * b.s;
      const v = -dx * b.s + dz * b.c;
      if (Math.abs(u) < b.hw && Math.abs(v) < b.hd) {
        const pu = b.hw - Math.abs(u), pv = b.hd - Math.abs(v);
        let U = u, V = v;
        if (pu < pv) U = (u >= 0 ? 1 : -1) * b.hw;
        else V = (v >= 0 ? 1 : -1) * b.hd;
        nx = b.x + U * b.c - V * b.s;
        nz = b.z + U * b.s + V * b.c;
      }
    }
    if (treeCollide) {
      const p = treeCollide(nx, nz, 0.45);
      nx = p[0]; nz = p[1];
    }
    return [nx, nz];
  }

  function makeWolf(spec, idx) {
    const x = spec.x, z = spec.z;
    return {
      id: idx,
      x, z, y: hAt(x, z),
      homeX: spec.homeX ?? x,
      homeZ: spec.homeZ ?? z,
      patrolR: spec.patrolR ?? 65,
      h: (idx * 1.7) % (Math.PI * 2),
      sp: 0,
      ph: idx * 2.1,
      state: 'patrol', // 'patrol' | 'stalk' | 'chase' | 'flee' | 'stun'
      stateT: 0,
      wpX: x, wpZ: z,
      wpTimer: 0,
      biteCd: 0,
      howlCd: 3 + idx * 4,
      stunT: 0,
      fleeT: 0,
      lungeT: 0,
      aggroDist: 36,
    };
  }

  function pickPatrolPoint(w) {
    for (let tries = 0; tries < 10; tries++) {
      const a = Math.random() * Math.PI * 2;
      const r = 14 + Math.random() * w.patrolR;
      const tx = Math.max(worldBounds.x0 + 8, Math.min(worldBounds.x1 - 8, w.homeX + Math.cos(a) * r));
      const tz = Math.max(worldBounds.z0 + 8, Math.min(worldBounds.z1 - 8, w.homeZ + Math.sin(a) * r));
      if (hAt(tx, tz) > 0.35) {
        w.wpX = tx; w.wpZ = tz; w.wpTimer = 6 + Math.random() * 6;
        return;
      }
    }
    w.wpX = w.homeX; w.wpZ = w.homeZ; w.wpTimer = 5;
  }

  function init(world, mdl, hAtFn, bldColliders, treeCollideFn, engine, aud, callbacks) {
    models = mdl;
    hAt = hAtFn;
    blds = bldColliders || [];
    treeCollide = treeCollideFn;
    eng = engine;
    audio = aud;
    cbs = callbacks || {};
    worldBounds = {
      x0: world.ox + 4, x1: world.ox + world.W - 4,
      z0: world.oz + 4, z1: world.oz + world.H - 4,
    };
    init._specs = world.wolves || [];
    reset();
  }

  function reset() {
    list = (init._specs || []).map((s, i) => {
      const w = makeWolf(s, i);
      pickPatrolPoint(w);
      return w;
    });
  }

  function ramCheck(elkX, elkZ, elkH) {
    const fx = Math.sin(elkH), fz = Math.cos(elkH);
    const hitX = elkX + fx * 2.4, hitZ = elkZ + fz * 2.4;
    let hitAny = false;
    for (let i = 0; i < list.length; i++) {
      const w = list[i];
      const d = Math.hypot(w.x - hitX, w.z - hitZ);
      const d2 = Math.hypot(w.x - elkX, w.z - elkZ);
      if (d < 2.6 || d2 < 2.9) {
        hitAny = true;
        w.state = 'flee';
        w.fleeT = 11.0;
        w.stunT = 0.65;
        w.biteCd = 3.0;
        // Knock wolf away
        const kx = w.x - elkX, kz = w.z - elkZ;
        const kl = Math.hypot(kx, kz) || 1;
        w.x += (kx / kl) * 2.4;
        w.z += (kz / kl) * 2.4;
        w.h = Math.atan2(kx, kz);
        if (audio && audio.wolfYelp) audio.wolfYelp();
        if (eng && eng.particles) eng.particles.burst(w.x, w.y + 0.8, w.z, 12, [0.55, 0.52, 0.48], 5.5, 0.18, 0.55, 11);
        if (cbs.onSay) cbs.onSay('Fended off a Bolmsö wolf with your antlers!', 2600);
      }
    }
    return hitAny;
  }

  function alertNearby(elkX, elkZ, radius = 58) {
    for (let i = 0; i < list.length; i++) {
      const w = list[i];
      if (w.state === 'flee') continue;
      if (Math.hypot(w.x - elkX, w.z - elkZ) < radius) {
        w.state = 'chase';
        w.stateT = 0;
        if (w.howlCd <= 0 && audio && audio.wolfHowl) {
          audio.wolfHowl();
          w.howlCd = 16;
        }
      }
    }
  }

  function scareFrom(srcX, srcZ, radius = 70, duration = 18) {
    let scared = 0;
    for (let i = 0; i < list.length; i++) {
      const w = list[i];
      if (Math.hypot(w.x - srcX, w.z - srcZ) < radius) {
        w.state = 'flee';
        w.fleeT = Math.max(w.fleeT, duration);
        w.h = Math.atan2(w.x - srcX, w.z - srcZ);
        scared++;
      }
    }
    return scared;
  }

  function update(dt, elk, eye) {
    if (eye) camEye = eye;
    let nearestChasing = 999;
    let anyChasing = false;
    let bittenDamage = 0;

    for (let i = 0; i < list.length; i++) {
      const w = list[i];
      w.biteCd = Math.max(0, w.biteCd - dt);
      w.howlCd = Math.max(0, w.howlCd - dt);
      w.lungeT = Math.max(0, w.lungeT - dt);
      w.stateT += dt;

      const dxE = elk.x - w.x, dzE = elk.z - w.z;
      const distE = Math.hypot(dxE, dzE);
      const elkInDeepWater = elk.swim || hAt(elk.x, elk.z) < -0.55;

      if (w.stunT > 0) {
        w.stunT -= dt;
        w.sp *= Math.max(0, 1 - dt * 6);
      } else if (w.state === 'flee') {
        w.fleeT -= dt;
        const awayH = Math.atan2(-dxE, -dzE);
        let dH = awayH - w.h;
        dH = Math.atan2(Math.sin(dH), Math.cos(dH));
        w.h += dH * Math.min(1, dt * 7);
        w.sp += (10.5 - w.sp) * Math.min(1, dt * 5);
        if (w.fleeT <= 0) {
          w.state = 'patrol';
          pickPatrolPoint(w);
        }
      } else if (w.state === 'chase') {
        // Give up if elk swims into deep Lake Bolmen or gets > 78m away or chased too long
        if (elkInDeepWater && distE > 12) {
          w.state = 'patrol';
          pickPatrolPoint(w);
          if (cbs.onSay) cbs.onSay('The wolf stopped at the shoreline!', 2200);
        } else if (distE > 82 || w.stateT > 26) {
          w.state = 'patrol';
          pickPatrolPoint(w);
        } else {
          anyChasing = true;
          if (distE < nearestChasing) nearestChasing = distE;
          // Lead slightly ahead of moving elk
          const tx = elk.x + Math.sin(elk.h) * Math.min(3.0, elk.sp * 0.25);
          const tz = elk.z + Math.cos(elk.h) * Math.min(3.0, elk.sp * 0.25);
          const wantH = Math.atan2(tx - w.x, tz - w.z);
          let dH = wantH - w.h;
          dH = Math.atan2(Math.sin(dH), Math.cos(dH));
          w.h += dH * Math.min(1, dt * 8);
          // Wolf sprint speed ~11.3 m/s (faster than elk trot, slower than elk full gallop of 14 m/s!)
          const targetSp = elkInDeepWater ? 0 : (distE < 5 ? 12.2 : 11.2);
          w.sp += (targetSp - w.sp) * Math.min(1, dt * 5);

          // Bite attack!
          if (distE < 2.25 && w.biteCd <= 0 && !elkInDeepWater && elk.y < elk.gy + 0.9) {
            w.biteCd = 2.0;
            w.lungeT = 0.35;
            bittenDamage += 34; // 3 bites takes down an unhealed elk
            if (audio && audio.wolfBite) audio.wolfBite();
            if (eng && eng.particles) eng.particles.burst(elk.x, elk.y + 1.1, elk.z, 10, [0.72, 0.14, 0.12], 4.2, 0.16, 0.45, 10);
            if (cbs.onBite) cbs.onBite(34, w);
          }
        }
      } else {
        // Patrol
        w.wpTimer -= dt;
        const dxW = w.wpX - w.x, dzW = w.wpZ - w.z;
        const distW = Math.hypot(dxW, dzW);
        if (distW < 4 || w.wpTimer <= 0) pickPatrolPoint(w);
        const wantH = Math.atan2(dxW, dzW);
        let dH = wantH - w.h;
        dH = Math.atan2(Math.sin(dH), Math.cos(dH));
        w.h += dH * Math.min(1, dt * 4);
        w.sp += (3.8 - w.sp) * Math.min(1, dt * 3);

        // Occasional ambient distant forest howl
        if (distE < 95 && distE > 38 && w.howlCd <= 0 && Math.random() < dt * 0.08) {
          w.howlCd = 28 + Math.random() * 18;
          if (audio && audio.wolfHowl) audio.wolfHowl();
          if (cbs.onSay) cbs.onSay('A grey wolf howls in the forest nearby…', 2400);
        }

        // Spot elk!
        const detectR = elk.sp > 7 ? 42 : 31;
        if (!elkInDeepWater && distE < detectR) {
          w.state = 'chase';
          w.stateT = 0;
          anyChasing = true;
          if (distE < nearestChasing) nearestChasing = distE;
          if (audio && audio.wolfGrowl) audio.wolfGrowl();
          if (cbs.onSay) cbs.onSay('A wild wolf spotted you! Gallop, swim, or ram it!', 2800);
        }
      }

      // Move wolf & avoid deep water / buildings / trees
      let nx = w.x + Math.sin(w.h) * w.sp * dt;
      let nz = w.z + Math.cos(w.h) * w.sp * dt;
      if (hAt(nx, nz) < -0.25) {
        // Steer back onto dry land
        w.h += 1.6 * dt * 4;
        nx = w.x; nz = w.z;
        if (w.state === 'patrol') pickPatrolPoint(w);
      } else {
        const res = resolveSolid(nx, nz);
        nx = Math.max(worldBounds.x0, Math.min(worldBounds.x1, res[0]));
        nz = Math.max(worldBounds.z0, Math.min(worldBounds.z1, res[1]));
      }
      w.x = nx; w.z = nz;
      w.y = hAt(w.x, w.z);
      w.ph += dt * (2.5 + w.sp * 1.45);
    }

    return { anyChasing, nearestChasing, bittenDamage };
  }

  function draw(engine, T) {
    if (!models || !models.wolf) return;
    const wm = models.wolf;
    for (let i = 0; i < list.length; i++) {
      const w = list[i];
      const dCam = Math.hypot(w.x - camEye[0], w.z - camEye[2]);
      if (dCam > 190) continue;

      const sprint = w.sp > 7.5;
      const bob = sprint ? Math.abs(Math.sin(w.ph)) * 0.14 : Math.sin(w.ph * 2) * 0.03;
      const pitch = (w.lungeT > 0 ? -0.22 : 0) + (sprint ? Math.sin(w.ph) * 0.08 : 0);
      const W = M4.ch(M4.T(w.x, w.y + bob, w.z), M4.RY(w.h), M4.RX(pitch));

      // Subtle tint variation per wolf (Nordic grey / timber grey)
      const tint = i % 2 === 0 ? [1.0, 1.0, 1.0] : [0.88, 0.86, 0.82];
      engine.draw(wm.body, W, 0, 1, tint);
      const headPitch = w.state === 'chase' ? 0.12 : -0.05 + Math.sin(T * 2 + i) * 0.04;
      engine.draw(wm.head, M4.ch(W, M4.T(0, 0.78, 0.62), M4.RX(headPitch)), 0, 1, tint);
      if (wm.tail) {
        const tailWag = Math.sin(w.ph * 1.2) * 0.25;
        engine.draw(wm.tail, M4.ch(W, M4.T(0, 0.68, -0.62), M4.RY(tailWag)), 0, 1, tint);
      }
      const amp = sprint ? 0.72 : 0.38 * Math.min(1, w.sp / 3.5);
      const legs = [
        [0.18, 0.56, 0.42, 0],
        [-0.18, 0.56, 0.42, sprint ? 0.5 : Math.PI],
        [0.18, 0.56, -0.42, Math.PI],
        [-0.18, 0.56, -0.42, sprint ? Math.PI + 0.5 : 0],
      ];
      for (let k = 0; k < 4; k++) {
        const [lx, ly, lz, off] = legs[k];
        const sw = Math.sin(w.ph + off) * amp;
        engine.draw(wm.leg, M4.ch(W, M4.T(lx, ly, lz), M4.RX(-sw)), 0, 1, tint);
      }

      // Ground blob shadow
      if (models.blob) {
        engine.setBlend(true, false, false);
        engine.draw(models.blob, M4.ch(M4.T(w.x, w.y + 0.08, w.z), M4.RY(w.h), M4.S(0.6, 1, 1.1)), 4, 0.38);
        engine.setBlend(false, false, true);
      }
    }
  }

  function getMinimapWolves(elkX, elkZ) {
    // Only reveal wolves on radar when they are chasing OR fairly close (< 55m), so you can be surprised!
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const w = list[i];
      const d = Math.hypot(w.x - elkX, w.z - elkZ);
      if (w.state === 'chase' || d < 55) {
        out.push({ x: w.x, z: w.z, chasing: w.state === 'chase' });
      }
    }
    return out;
  }

  return { init, reset, ramCheck, alertNearby, scareFrom, update, draw, getMinimapWolves };
})();
