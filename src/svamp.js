// Kantarellplockning: a mushroom-picking minigame in the forest at Haganäs.
// The elk, Lisa and Åsa pick chanterelles from the same patch of forest until they run out; the one who has picked
// the largest volume wins. Chanterelles grow in clusters of similar size: the ones in the middle of a cluster are quick
// to pick, the stragglers round the edge take longer to find and cut. Volume grows with the cube of the cap size, so
// big ones are worth a lot more.
const SVAMP = (() => {
  function create(ENG, o) {
    const { hAt, inBuilding, say, people } = o;           // people(): [{ name, look, s }] for Lisa and Åsa
    const AREA = { x: -500, z: -1548, r: 58 };          // the forest between Haganäs and Haganäs udde
    const START = { x: -458, z: -1530 };                // basket on a stump at the forest edge: walk up to it to start
    const REACH = 1.5;                                  // how far the elk's mouth reaches (m)
    const VIS = 2.7;                                    // mushrooms are drawn a bit larger than life so they can be seen
    const st = { active: false, ended: false, M: [], C: [], pickers: [], t: 0, cool: 0, dirty: true, panel: null };

    // ---------- meshes: one chanterelle (unit cap diameter 1) copied into a dynamic buffer for every mushroom ----------
    const tmpl = (() => {
      const g = new Geo();
      const gold = [0.96, 0.66, 0.16], deep = [0.88, 0.55, 0.12], stem = [0.95, 0.74, 0.32];
      g.cyl(M4.id(), 0.11, 0.17, 0.42, 7, stem, false);                          // stem, widening upwards
      g.cyl(M4.T(0, 0.38, 0), 0.17, 0.5, 0.2, 9, deep, false);                  // funnel underside with the false gills
      g.cyl(M4.T(0, 0.58, 0), 0.5, 0.42, 0.05, 9, gold, true);                  // wavy cap top, dipped in the middle
      g.cyl(M4.T(0, 0.6, 0), 0.3, 0.05, 0.03, 7, [0.9, 0.6, 0.15], true);
      return new Float32Array(g.d);
    })();
    const TV = tmpl.length / 11;
    let mushMs = null, mushBuf = null;
    const basketMs = (() => {
      const g = new Geo();
      const wick = [0.62, 0.45, 0.25], dark = [0.45, 0.32, 0.18];
      g.cyl(M4.id(), 0.32, 0.36, 0.55, 12, [0.4, 0.3, 0.2]);                    // stump
      g.cyl(M4.T(0, 0.55, 0), 0.2, 0.26, 0.22, 10, wick, false);                // basket
      g.cyl(M4.T(0, 0.55, 0), 0.19, 0.25, 0.2, 10, dark, false);
      for (let k = 0; k < 8; k++) { const a = k * 0.8; g.box(M4.ch(M4.T(Math.sin(a) * 0.12, 0.76, Math.cos(a) * 0.12), M4.RY(a)), 0.1, 0.05, 0.08, [0.96, 0.66, 0.16]); }
      for (let k = 0; k <= 10; k++) { const a = Math.PI * k / 10; g.box(M4.T(Math.cos(a) * 0.24, 0.77 + Math.sin(a) * 0.22, 0), 0.04, 0.04, 0.04, wick); }   // handle
      g.box(M4.T(0.5, 1.0, 0), 0.06, 2.0, 0.06, [0.5, 0.4, 0.3]);                // sign post
      g.box(M4.T(0.5, 1.85, 0.04), 0.9, 0.35, 0.04, [0.95, 0.92, 0.8]);
      g.box(M4.T(0.5, 1.85, 0.065), 0.55, 0.08, 0.01, [0.86, 0.5, 0.1]);
      return ENG.mesh(g);
    })();
    // the basket the pickers carry (no stump or sign)
    const carryMs = (() => {
      const g = new Geo();
      const wick = [0.62, 0.45, 0.25], dark = [0.45, 0.32, 0.18];
      g.cyl(M4.id(), 0.16, 0.22, 0.2, 10, wick, false);
      g.cyl(M4.id(), 0.15, 0.21, 0.18, 10, dark, false);
      g.cyl(M4.T(0, 0.01, 0), 0.155, 0.155, 0.01, 10, dark, true);
      for (let k = 0; k < 7; k++) { const a = k * 0.9; g.box(M4.ch(M4.T(Math.sin(a) * 0.1, 0.19, Math.cos(a) * 0.1), M4.RY(a)), 0.08, 0.05, 0.07, [0.96, 0.66, 0.16]); }
      for (let k = 0; k <= 10; k++) { const a = Math.PI * k / 10; g.box(M4.T(Math.cos(a) * 0.2, 0.2 + Math.sin(a) * 0.2, 0), 0.035, 0.035, 0.035, wick); }
      return ENG.mesh(g);
    })();

    // ---------- the forest floor: clusters of chanterelles ----------
    let seed = 1;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    function grow() {
      seed = (Date.now() % 100000) + 7;
      st.M = []; st.C = [];
      let tries = 0;
      while (st.C.length < 24 && tries++ < 600) {
        const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * AREA.r;
        const cx = AREA.x + Math.sin(a) * r, cz = AREA.z + Math.cos(a) * r;
        if (hAt(cx, cz) < 0.7 || inBuilding(cx, cz) || st.C.some(c => Math.hypot(c.x - cx, c.z - cz) < 7)) continue;
        // a cluster's mushrooms are about the same size: small buttons, medium or big old ones
        const kind = rnd(), size = kind < 0.3 ? 2.5 + rnd() * 1.5 : kind < 0.78 ? 4 + rnd() * 2 : 6 + rnd() * 3;
        const n = 4 + Math.floor(rnd() * 12), rad = 0.5 + n * 0.07 + rnd() * 0.5;
        const c = { x: cx, z: cz, rad, n, left: n };
        st.C.push(c);
        for (let k = 0; k < n; k++) {
          // dense in the middle, stragglers further out (hidden under moss and twigs)
          const rr = Math.pow(rnd(), 0.75), aa = rnd() * Math.PI * 2;
          const x = cx + Math.sin(aa) * rr * rad, z = cz + Math.cos(aa) * rr * rad;
          if (hAt(x, z) < 0.5) continue;
          const d = size * (0.8 + rnd() * 0.4) * (1.08 - rr * 0.16);
          st.M.push({ x, z, y: hAt(x, z), d, ml: 0.14 * d * d * d, rr, c, h: rnd() * 6.3, tilt: (rnd() - 0.5) * 0.3, gone: false, by: null });
        }
      }
      st.total = st.M.reduce((s, m) => s + m.ml, 0);
      mushBuf = new Float32Array(st.M.length * TV * 11);
      if (!mushMs) mushMs = ENG.dynMesh(Math.max(400 * TV, st.M.length * TV));
      st.dirty = true;
    }
    function rebuild() {
      let n = 0;
      const b = mushBuf;
      for (const m of st.M) {
        if (m.gone) continue;
        const s = m.d / 100 * VIS;
        const M = M4.ch(M4.T(m.x, m.y - 0.01, m.z), M4.RY(m.h), M4.RX(m.tilt), M4.S(s, s * 0.9, s));
        for (let v = 0; v < TV; v++) {
          const i = v * 11, o = n * 11;
          const px = tmpl[i], py = tmpl[i + 1], pz = tmpl[i + 2], nx = tmpl[i + 3], ny = tmpl[i + 4], nz = tmpl[i + 5];
          b[o] = M[0] * px + M[4] * py + M[8] * pz + M[12];
          b[o + 1] = M[1] * px + M[5] * py + M[9] * pz + M[13];
          b[o + 2] = M[2] * px + M[6] * py + M[10] * pz + M[14];
          const qx = M[0] * nx + M[4] * ny + M[8] * nz, qy = M[1] * nx + M[5] * ny + M[9] * nz, qz = M[2] * nx + M[6] * ny + M[10] * nz, ql = Math.hypot(qx, qy, qz) || 1;
          b[o + 3] = qx / ql; b[o + 4] = qy / ql; b[o + 5] = qz / ql;
          b[o + 6] = tmpl[i + 6]; b[o + 7] = tmpl[i + 7]; b[o + 8] = tmpl[i + 8]; b[o + 9] = tmpl[i + 9]; b[o + 10] = tmpl[i + 10];
          n++;
        }
      }
      ENG.updateMesh(mushMs, b, n);
      st.dirty = false;
    }

    // picking time: quick for the easy ones in the middle of a cluster, slower for the stragglers round the edge
    const pickTime = m => 0.3 + 1.15 * m.rr * m.rr + m.d * 0.02;
    function take(m, who) {
      m.gone = true; m.by = who; m.c.left--;
      who.ml += m.ml; who.n++;
      st.dirty = true;
    }
    const remaining = () => st.M.reduce((s, m) => s + (m.gone ? 0 : m.ml), 0);

    // ---------- Lisa and Åsa ----------
    const LINES = {
      Lisa: ['"Oj, vilken fin ring här borta!"', '"Ta det lugnt, älgen, det finns så det räcker åt alla."', '"De här blir goda på en smörgås."', '"Mina knän är inte vad de har varit…"', '"Små och fina, de bästa är de små."'],
      Åsa: ['"Ha! Den här klungan är min!"', '"Hörru älgen, det där var mitt ställe!"', '"Snabbare, mamma! Älgen tar alla de stora!"', '"Titta här, riktiga jättar!"', '"Nu är korgen snart full."']
    };
    function makePickers() {
      st.pickers = [];
      for (const p of people()) {
        const fast = p.name === 'Åsa';
        st.pickers.push({
          name: p.name, hm: HUMAN.make(p.look), s: p.s, x: START.x + (fast ? 1.5 : -1.5), z: START.z + 2, h: 0,
          walk: fast ? 2.8 : 1.7, skill: fast ? 0.9 : 1.0, ml: 0, n: 0, tgt: null, pick: 0, talkT: 4 + Math.random() * 6, moving: false, last: 0
        });
      }
      st.elk = { name: 'Älgen', ml: 0, n: 0, pick: 0, tgt: null };
    }
    function aiUpdate(p, dt) {
      // keep the current mushroom while it is still there; otherwise choose a new one
      if (p.tgt && p.tgt.gone) { p.tgt = null; p.pick = 0; }
      if (!p.tgt) {
        let best = null, bs = -1;
        for (const m of st.M) {
          if (m.gone) continue;
          const d = Math.hypot(m.x - p.x, m.z - p.z);
          // value: big ones, easy ones in the middle, close by; avoid one someone else is already picking at
          const busy = st.pickers.some(q => q !== p && q.tgt && q.tgt.c === m.c) ? 0.55 : 1;
          const sc = m.ml / (pickTime(m) * p.skill + d / p.walk + 1.5) * busy * (0.85 + Math.random() * 0.3);
          if (sc > bs) { bs = sc; best = m; }
        }
        p.tgt = best; p.pick = 0;
        if (!best) return;
      }
      const m = p.tgt, dx = m.x - p.x, dz = m.z - p.z, d = Math.hypot(dx, dz);
      if (d > 0.55) {
        const sp = Math.min(d, (d > 6 ? p.walk : 1.2) * dt);
        p.x += dx / d * sp; p.z += dz / d * sp; p.h = Math.atan2(dx, dz); p.moving = d > 6 ? 'far' : 'near';
        p.pick = 0;
      } else {
        p.moving = false;
        p.pick += dt;
        if (p.pick >= pickTime(m) * p.skill + 0.15) { take(m, p); p.tgt = null; }
      }
      p.talkT -= dt;
      if (p.talkT <= 0) {
        p.talkT = 9 + Math.random() * 9;
        const L = LINES[p.name] || [];
        if (L.length) say(p.name + ': ' + L[Math.floor(Math.random() * L.length)], 2600);
      }
    }

    // ---------- the elk picks whatever is under its nose while it stands still ----------
    function elkUpdate(elk, dt) {
      const E = st.elk;
      const hx = elk.x + Math.sin(elk.h) * 1.6, hz = elk.z + Math.cos(elk.h) * 1.6;
      if (E.tgt && (E.tgt.gone || Math.hypot(E.tgt.x - hx, E.tgt.z - hz) > REACH)) { E.tgt = null; E.pick = 0; }
      if ((elk.sp || 0) > 0.6 || elk.swim) { E.pick = 0; E.tgt = null; return; }
      if (!E.tgt) {
        let best = null, bd = REACH;
        for (const m of st.M) {
          if (m.gone) continue;
          const d = Math.hypot(m.x - hx, m.z - hz);
          if (d < bd) { bd = d; best = m; }
        }
        E.tgt = best; E.pick = 0;
      }
      if (!E.tgt) return;
      elk.idle = Math.max(elk.idle || 0, 4.8);          // head down
      E.pick += dt;
      if (E.pick >= pickTime(E.tgt)) {
        const m = E.tgt;
        take(m, E); E.tgt = null; E.pick = 0;
        if (m.d > 7) say('Jättekantarell! +' + fmtL(m.ml), 900);
      }
    }

    // ---------- HUD ----------
    const fmtL = ml => (ml / 1000).toFixed(2).replace('.', ',') + ' l';
    const hud = document.createElement('div');
    hud.id = 'svamp-hud';
    hud.style.cssText = 'position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 10px);transform:translateX(-50%);z-index:40;display:none;' +
      'background:rgba(30,24,12,0.82);color:#fff;border-radius:14px;padding:8px 14px;font:600 13px system-ui,sans-serif;text-align:center;min-width:220px;pointer-events:none;box-shadow:0 4px 14px rgba(0,0,0,.35)';
    document.body.appendChild(hud);
    const panel = document.createElement('div');
    panel.id = 'svamp-end';
    panel.style.cssText = 'position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;background:rgba(10,8,4,0.55)';
    panel.innerHTML = '<div style="background:#fbf5e6;color:#2b2112;border-radius:18px;padding:22px 24px;max-width:340px;width:86%;text-align:center;font:15px system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.4)">' +
      '<h2 id="sv-title" style="margin:0 0 8px;font-size:22px">Kantarellerna är slut!</h2><div id="sv-res" style="text-align:left;margin:10px 0 16px;line-height:1.7"></div>' +
      '<button id="sv-again" style="font:700 15px system-ui;padding:10px 16px;border-radius:12px;border:0;background:#e0901c;color:#fff;margin:4px">Plocka igen</button>' +
      '<button id="sv-done" style="font:700 15px system-ui;padding:10px 16px;border-radius:12px;border:0;background:#4a5a3a;color:#fff;margin:4px">Fortsätt</button></div>';
    document.body.appendChild(panel);
    const stop = e => e.stopPropagation();
    for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'click']) panel.addEventListener(ev, stop);
    panel.querySelector('#sv-again').addEventListener('click', e => { e.stopPropagation(); panel.style.display = 'none'; start(); });
    panel.querySelector('#sv-done').addEventListener('click', e => { e.stopPropagation(); panel.style.display = 'none'; st.ended = false; st.cool = 12; if (o.onClose) o.onClose(); });

    function hudUpdate() {
      const rows = [st.elk, ...st.pickers].map(p => `<span style="margin:0 6px;white-space:nowrap">${p.name} <b style="color:#ffd27a">${fmtL(p.ml)}</b></span>`).join('');
      const E = st.elk;
      const pr = E.tgt ? Math.min(1, E.pick / pickTime(E.tgt)) : 0;
      hud.innerHTML = `<div style="font-size:12px;opacity:.85;margin-bottom:3px">🍄 Kantarellplockning · kvar i skogen ${fmtL(remaining())}</div><div>${rows}</div>` +
        `<div style="height:5px;margin-top:6px;border-radius:3px;background:rgba(255,255,255,.18);overflow:hidden"><div style="height:100%;width:${Math.round(pr * 100)}%;background:#ffc24a"></div></div>`;
    }

    function start() {
      grow(); makePickers();
      st.active = true; st.ended = false; st.t = 0;
      hud.style.display = 'block';
      if (o.onStart) o.onStart();
      say('Kantarellplockning med Lisa och Åsa! Stå still med mulen vid svamparna för att plocka. Stora kantareller är värda mest: den som plockar flest liter vinner!', 6500);
    }
    function finish() {
      st.active = false; st.ended = true;
      hud.style.display = 'none';
      const all = [st.elk, ...st.pickers].sort((a, b) => b.ml - a.ml);
      const win = all[0];
      panel.querySelector('#sv-title').textContent = win === st.elk ? 'Älgen vann kantarelltävlingen!' : win.name + ' vann kantarelltävlingen!';
      panel.querySelector('#sv-res').innerHTML = all.map((p, i) => `${['🥇', '🥈', '🥉'][i]} <b>${p.name}</b>: ${fmtL(p.ml)} <span style="opacity:.6">(${p.n} st)</span>`).join('<br>');
      panel.style.display = 'flex';
      if (document.pointerLockElement) document.exitPointerLock();
      say(win === st.elk ? 'Åsa: "Vad?! Älgen plockade mest! Det är inte rättvist, den har fyra ben."' : win.name + ': "Ha! Bättre lycka nästa år, älgen."', 4000);
    }

    function update(dt, elk, playing) {
      st.cool = Math.max(0, st.cool - dt);
      if (!st.active) {
        if (playing && !st.ended && st.cool <= 0 && Math.hypot(elk.x - START.x, elk.z - START.z) < 3.2) start();
        return;
      }
      st.t += dt;
      elkUpdate(elk, dt);
      for (const p of st.pickers) aiUpdate(p, dt);
      // the patch is picked clean (a few hidden stragglers are left for next year), or time has run out
      if (st.M.every(m => m.gone) || remaining() < st.total * 0.015 || st.t > 420) finish();
      // the elk wandered off: give up
      else if (Math.hypot(elk.x - AREA.x, elk.z - AREA.z) > AREA.r + 90) { st.active = false; hud.style.display = 'none'; st.cool = 20; say('Du lämnade svampskogen. Lisa och Åsa plockar vidare utan dig.', 3000); if (o.onClose) o.onClose(); }
      hudUpdate();
    }

    function drawPicker(p, eye, shadow) {
      const dist = Math.hypot(eye[0] - p.x, eye[2] - p.z);
      if (dist > 200) return;
      const gy = Math.max(0.2, hAt(p.x, p.z));
      const crouch = !p.moving && p.tgt;
      if (!shadow) {
        const now = performance.now() / 1000, dt = Math.min(0.1, now - (p.last || now)); p.last = now;
        const rx = HUMAN.rx;
        HUMAN.update(p.hm, crouch ? { dt, clip: 'sit', fn: (P, J) => {
          rx(P, J.spine_01, 0.55); rx(P, J.spine_02, 0.25);
          const w = Math.sin(now * 7) * 0.12;
          rx(P, J.upperarm_r, 1.0 + w); rx(P, J.lowerarm_r, 0.4); rx(P, J.upperarm_l, 0.7 - w); rx(P, J.lowerarm_l, 0.5);
        } } : p.moving === 'far' && p.walk > 2 ? { dt, clip: 'run', speed: p.walk / 4.6 } : { dt, clip: p.moving ? 'walkF' : 'idle', speed: 1.0 });
      }
      const M = M4.ch(M4.T(p.x, gy - (crouch ? 0.42 * p.s : 0), p.z), M4.RY(p.h), M4.S(p.s, p.s, p.s));
      HUMAN.draw(p.hm, M, dist, shadow);
      // the basket: on the ground beside them while they pick, swinging at the hip while they walk
      if (p.hm.inst.fresh) ENG.draw(carryMs, crouch ? M4.ch(M4.T(p.x, gy, p.z), M4.RY(p.h), M4.T(0.55, 0, 0.1)) : M4.ch(M, M4.T(-0.34, 0.62, 0.02)), 0);
    }
    function draw(eye, shadow) {
      const near = Math.hypot(eye[0] - AREA.x, eye[2] - AREA.z) < AREA.r + 260;
      if (!near) return;
      if (!shadow) ENG.draw(basketMs, M4.T(START.x, Math.max(0.2, hAt(START.x, START.z)), START.z), 0);
      if (!st.active) return;
      if (st.dirty) rebuild();
      if (!shadow) ENG.draw(mushMs, M4.id(), 0);
      for (const p of st.pickers) drawPicker(p, eye, shadow);
    }
    function minimap(P2, mx, big, k) {
      const [x, y] = P2(START.x, START.z);
      mx.fillStyle = '#f0a020'; mx.strokeStyle = '#fff'; mx.lineWidth = 1.5;
      mx.beginPath(); mx.arc(x, y, big ? 5 : 4, 0, 7); mx.fill(); mx.stroke();
      if (big) { mx.fillStyle = '#fff'; mx.font = 'bold 12px system-ui'; mx.fillText('Svampskogen', x + 7, y + 4); }
      if (!st.active) return;
      mx.fillStyle = '#ffc83d';
      for (const c of st.C) {
        if (c.left <= 0) continue;
        const [cx, cy] = P2(c.x, c.z);
        mx.beginPath(); mx.arc(cx, cy, Math.max(1.5, 1 + c.left * 0.12) * Math.max(1, k * 0.5), 0, 7); mx.fill();
      }
      for (const p of st.pickers) {
        const [px, py] = P2(p.x, p.z);
        mx.fillStyle = p.name === 'Lisa' ? '#d62020' : '#2a9a5a'; mx.strokeStyle = '#fff';
        mx.beginPath(); mx.arc(px, py, big ? 3.5 : 2.8, 0, 7); mx.fill(); mx.stroke();
      }
    }
    return { update, draw, minimap, start, get active() { return st.active; }, st, AREA, START };
  }
  return { create };
})();
