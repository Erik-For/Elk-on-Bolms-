// ---------- Main Game Controller: The Elk of Bolmsö ----------
(() => {
  const cv = document.getElementById('c');
  const { gl, ok } = ENG.init(cv);
  if (!ok) {
    const g = document.getElementById('go');
    g.textContent = "Den här webbläsaren kan inte visa 3D (WebGL2 är avstängt)";
    document.getElementById('err').dataset.nogl = '1';
    return;
  }

  // ---------- Graphics quality: Realistic (photo textures, sun shadows, filmic colour) or Classic ----------
  const gfxMobile = matchMedia('(pointer:coarse)').matches;
  let gfxPref = 'high';
  try { gfxPref = localStorage.getItem('elkGfx') || 'high'; } catch (e) {}
  function applyGfx(q) {
    gfxPref = q;
    try { localStorage.setItem('elkGfx', q); } catch (e) {}
    const hi = document.getElementById('gfxHigh'), lo = document.getElementById('gfxLow'), note = document.getElementById('gfxNote');
    if (hi) hi.classList.toggle('on', q === 'high');
    if (lo) lo.classList.toggle('on', q === 'low');
    ENG.setQuality(q, {
      mobile: gfxMobile,
      onProgress: f => { if (note) note.textContent = f < 1 ? 'Laddar texturer ' + Math.round(f * 100) + '%' : ''; }
    }).then(() => { if (note) note.textContent = ''; });
  }
  ['gfxHigh', 'gfxLow'].forEach(id => {
    const b = document.getElementById(id);
    if (b) b.addEventListener('click', e => { e.stopPropagation(); applyGfx(id === 'gfxHigh' ? 'high' : 'low'); });
  });
  applyGfx(gfxPref);
  // ---------- Christmas mode: winter night, snow and the elk as an illuminated light sculpture ----------
  let xmasPref = null;
  try { xmasPref = localStorage.getItem('elkXmas'); } catch (e) {}
  const dNow = new Date(), xmasSeason = dNow.getMonth() === 11 || (dNow.getMonth() === 0 && dNow.getDate() <= 6);
  function applyXmas(on, save) {
    ENG.setXmas(on);
    if (save) try { localStorage.setItem('elkXmas', on ? '1' : '0'); } catch (e) {}
    ['xmasOn', 'xmasOff'].forEach(id => { const b = document.getElementById(id); if (b) b.classList.toggle('on', (id === 'xmasOn') === on); });
    const pb = document.getElementById('xmas-btn'); if (pb) pb.textContent = 'Julläge: ' + (on ? 'PÅ' : 'AV');
  }
  ['xmasOn', 'xmasOff'].forEach(id => {
    const b = document.getElementById(id);
    if (b) b.addEventListener('click', e => { e.stopPropagation(); applyXmas(id === 'xmasOn', true); });
  });
  { const pb = document.getElementById('xmas-btn'); if (pb) pb.addEventListener('click', e => { e.stopPropagation(); applyXmas(!ENG.xmas, true); }); }
  applyXmas(xmasPref === null ? xmasSeason : xmasPref === '1', false);
  let shadowTick = 0;

  // ---------- World Heightmap ----------
  const Wd = WORLD;
  const ox = Wd.ox, oz = Wd.oz, cell = Wd.cell, GW = Wd.gw, GH = Wd.gh;
  const WM = Wd.W, HM = Wd.H;
  const hraw = Uint8Array.from(atob(Wd.hgt), c => c.charCodeAt(0));
  const HG = new Float32Array(GW * GH);
  if (Wd.hfmt === 'u8') {
    // Whole-island map: 8 m grid, 0.25 m steps
    for (let i = 0; i < HG.length; i++) HG[i] = Wd.hmin + hraw[i] * Wd.hstep;
  } else if (Wd.hbits === 16) {
    // Real terrain (Lantmäteriet laser data) needs more range: little-endian int16, 5 cm steps
    const dv = new DataView(hraw.buffer);
    for (let i = 0; i < HG.length; i++) HG[i] = dv.getInt16(i * 2, true) / 20;
  } else {
    for (let i = 0; i < HG.length; i++) {
      let v = hraw[i];
      if (v > 127) v -= 256;
      HG[i] = v / 20;
    }
  }
  // Playable area (real-data worlds have scenery margins around it)
  const PLAY = Wd.play || { x0: ox, z0: oz, x1: ox + Wd.W, z1: oz + Wd.H };
  const hg = (i, j) => HG[Math.max(0, Math.min(GH - 1, j)) * GW + Math.max(0, Math.min(GW - 1, i))];

  // 4 m detail heights around Bollstad / Hjärtstorp (the banks between houses and roads)
  const HP = Wd.hpatch ? (() => {
    const P = Wd.hpatch, bin = atob(P.u8), a = new Float32Array(bin.length);
    for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i) * 0.25 - 5;
    return { x0: P.x0, z0: P.z0, c: P.cell, w: P.w, h: P.h, a };
  })() : null;
  function hAt(x, z) {
    if (HP) {
      const px = (x - HP.x0) / HP.c, pz = (z - HP.z0) / HP.c;
      if (px >= 0 && pz >= 0 && px < HP.w - 1 && pz < HP.h - 1) {
        const i = Math.floor(px), j = Math.floor(pz), fx = px - i, fz = pz - j, w = HP.w, A = HP.a;
        return A[j * w + i] * (1 - fx) * (1 - fz) + A[j * w + i + 1] * fx * (1 - fz) + A[(j + 1) * w + i] * (1 - fx) * fz + A[(j + 1) * w + i + 1] * fx * fz;
      }
    }
    const gx = (x - ox) / cell;
    const gz = (z - oz) / cell;
    // Outside bounds: smoothly clamp to edge height (no sharp cliff artifact!), deepening into Lake Bolmen on NW water side
    const cx = Math.max(0, Math.min(GW - 1.0001, gx));
    const cz = Math.max(0, Math.min(GH - 1.0001, gz));
    const i = Math.floor(cx), j = Math.floor(cz);
    const fx = cx - i, fz = cz - j;
    let h =
      hg(i, j) * (1 - fx) * (1 - fz) +
      hg(i + 1, j) * fx * (1 - fz) +
      hg(i, j + 1) * (1 - fx) * fz +
      hg(i + 1, j + 1) * fx * fz;
    if (gx < 0 || gz < 0 || gx > GW - 1 || gz > GH - 1) {
      if (h < -0.1) {
        const outD = Math.max(0, -gx, -gz, gx - (GW - 1), gz - (GH - 1)) * cell;
        h = Math.max(-4.0, h - outD * 0.08);
      }
    }
    return h;
  }

  // ---------- Real surroundings beyond the playable map (Lantmäteriet terrain + land cover, low detail) ----------
  let farMesh = null;
  if (Wd.far) {
    const F = Wd.far;
    const fb = Uint8Array.from(atob(F.hgt), c => c.charCodeAt(0));
    const fdv = new DataView(fb.buffer);
    const fcol = Uint8Array.from(atob(F.col), c => c.charCodeAt(0));
    const fh = (i, j) => fdv.getInt16((Math.max(0, Math.min(F.gh - 1, j)) * F.gw + Math.max(0, Math.min(F.gw - 1, i))) * 2, true) / 10;
    const fc = (i, j) => { const k = (j * F.gw + i) * 3; return [fcol[k] / 255, fcol[k + 1] / 255, fcol[k + 2] / 255]; };
    const fg = new Geo();
    const FP = (i, j) => [F.ox + i * F.cell, fh(i, j), F.oz + j * F.cell];
    for (let j = 0; j < F.gh - 1; j++) {
      for (let i = 0; i < F.gw - 1; i++) {
        const c = fc(i, j);
        fg.tri(FP(i, j), FP(i, j + 1), FP(i + 1, j + 1), c);
        fg.tri(FP(i, j), FP(i + 1, j + 1), FP(i + 1, j), c);
      }
    }
    farMesh = ENG.mesh(fg);
  }

  // ---------- Build Terrain, Outer Land, Water & Sky ----------
  const tg = new Geo();
  if (!Wd.stream) {
    const nrm = (i, j) => {
      const dx = hg(i + 1, j) - hg(i - 1, j);
      const dz = hg(i, j + 1) - hg(i, j - 1);
      const l = Math.hypot(dx, 2 * cell, dz) || 1;
      return [-dx / l, (2 * cell) / l, -dz / l];
    };
    const P = (i, j) => [ox + i * cell, hg(i, j), oz + j * cell];
    const UV = (i, j) => [(i * cell) / WM, (j * cell) / HM];
    for (let j = 0; j < GH - 1; j++) {
      for (let i = 0; i < GW - 1; i++) {
        tg.tri(P(i, j), P(i, j + 1), P(i + 1, j + 1), [1, 1, 1], [nrm(i, j), nrm(i, j + 1), nrm(i + 1, j + 1)], [UV(i, j), UV(i, j + 1), UV(i + 1, j + 1)]);
        tg.tri(P(i, j), P(i + 1, j + 1), P(i + 1, j), [1, 1, 1], [nrm(i, j), nrm(i + 1, j + 1), nrm(i + 1, j)], [UV(i, j), UV(i + 1, j + 1), UV(i + 1, j)]);
      }
    }
  }
  const terrainMesh = Wd.stream ? null : ENG.mesh(tg);

  // Huge Lake Bolmen water plane stretching cleanly to the surrounding low-detail mainland shores
  const wg = new Geo();
  wg.quad([-3400, 0, 3400], [3400, 0, 3400], [3400, 0, -3400], [-3400, 0, -3400], [1, 1, 1]);
  const waterMesh = ENG.mesh(wg);

  // Inland ponds sit above Lake Bolmen: each gets its own water sheet at its own level. The builder gives
  // grid-point runs covering the pond plus its shore ring; a square is water when all four corners are listed.
  let pondMesh = null;
  if (Wd.ponds && Wd.ponds.length) {
    const pg = new Geo();
    const C = Wd.cell;
    for (const pd of Wd.ponds) {
      const S = new Set();
      for (const [r, c0, c1] of pd.runs) for (let c = c0; c <= c1; c++) S.add(r * 100000 + c);
      for (const key of S) {
        const r = Math.floor(key / 100000), c = key - r * 100000;
        if (S.has(key + 1) && S.has(key + 100000) && S.has(key + 100001)) {
          const x0 = Wd.ox + c * C, z0 = Wd.oz + r * C, x1 = x0 + C, z1 = z0 + C, y = pd.y;
          pg.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [1, 1, 1]);
        }
      }
    }
    pondMesh = ENG.mesh(pg);
  }

  // Sky Dome (mode 3 renders gradient + sun + clouds from ray dir)
  const sg = new Geo();
  {
    const R = 2900;
    for (let j = 0; j < 10; j++) {
      for (let i = 0; i < 20; i++) {
        const p = (ii, jj) => {
          const t = (jj / 10) * (Math.PI * 0.54) - 0.08;
          const a = (ii / 20) * Math.PI * 2;
          return [Math.cos(t) * Math.cos(a) * R, Math.sin(t) * R, Math.cos(t) * Math.sin(a) * R];
        };
        sg.quad(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), [1, 1, 1]);
      }
    }
  }
  const skyMesh = ENG.mesh(sg);

  // ---------- Build All 3D Models & Full Island Landmarks / Surrounding Mainland ----------
  // Tannåker (mainland, at the end of the road from the Bolmsö bridges): the map's plain shop is replaced by a
  // detailed ICA To Go and Qstar filling station
  const TANN_B = (() => {
    const T = Wd.tractor, stop = T && T.stops && T.stops.find(s => /Tannåker/.test(s.name));
    const p = stop && T.path[stop.i];
    if (!p || !Wd.bld) return null;
    let best = null, bd = 60;
    for (const b of Wd.bld) { const d = Math.hypot(b.p[0] - p[0], b.p[1] - p[1]); if (b.type === 'shop' && d < bd) { bd = d; best = b; } }
    if (best) Wd.bld = Wd.bld.filter(b => b !== best);
    // The shop and the station stand along the road from the Bolmsö bridges (the stem of the T), on the right-hand
    // side as you come from Bolmsö, facing that road, with the ICA end towards the T-junction.
    let J = null, jd = 80;
    for (const r of Wd.roads || []) for (const e of [r.p[0], r.p[r.p.length - 1]]) { const d = Math.hypot(e[0] - p[0], e[1] - p[1]); if (d < jd) { jd = d; J = e; } }
    const q = T.path[Math.max(0, stop.i - 4)];
    if (!J) return best;
    let dx = J[0] - q[0], dz = J[1] - q[1]; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    const rx = -dz, rz = dx;                              // right-hand side when driving towards the junction
    return { p: [J[0] - dx * 36 + rx * 13, J[1] - dz * 36 + rz * 13], r: Math.atan2(-dz, -dx) };   // +u away from the junction, +v towards the road
  })();
  const models = MODELS.buildAll(ENG, Wd.stream ? Object.assign({}, Wd, { bld: [], roads: [] }) : Wd, hAt);
  const STR = (Wd.stream && typeof STREAM !== 'undefined') ? STREAM.create(ENG, Wd, hAt, models, MODELS) : null;
  const FARMX = (Wd.tractor && typeof FARM !== 'undefined') ? FARM.create(ENG, Wd, hAt) : null;
  const island = (typeof ISLAND !== 'undefined') ? ISLAND.build(ENG, Wd, hAt) : null;
  const BLD = (STR ? STR.colliders : (models.buildingColliders || [])).slice();
  const TANNX = TANN_B && typeof TANNAKER !== 'undefined' ? TANNAKER.build(ENG, hAt, TANN_B) : null;
  if (TANNX) BLD.push(...TANNX.colliders);
  window.__tann = TANNX;
  const ISLAND_COLS = island && island.colliders ? island.colliders : [];
  const WALK_DECKS = (island && island.walkableDecks ? island.walkableDecks : []).concat(FARMX ? FARMX.decks : []);
  // ---------- Bolmsöleden: the yellow car ferry between Bolmsö and Sunnaryd on the mainland in the northwest ----------
  // She shuttles back and forth all day: waits at a landing, sails across (about a kilometre), waits at the other.
  // Her vehicle deck is a walkable deck that moves with her, and an elk standing on it is carried across.
  const FERRYRUN = island && island.ferry ? (() => {
    const F = island.ferry, A = F.a, B = F.b, LEN = Math.hypot(B[0] - A[0], B[1] - A[1]);
    const ux = (B[0] - A[0]) / LEN, uz = (B[1] - A[1]) / LEN, fx = Math.sin(F.ry), fz = Math.cos(F.ry);
    const st = { s: 0, v: 0, dir: 1, wait: 8, x: A[0], z: A[1], onDeck: false, said: '' };
    const HALF = 17, VMAX = 12;
    const deck = { name: 'Bolmsöleden', surface: 'asphalt', startX: 0, startZ: 0, dirX: fx, dirZ: fz, len: HALF * 2, halfW: 4.9, yStart: F.deckY, yEnd: F.deckY };
    WALK_DECKS.push(deck);
    const place = () => { st.x = A[0] + ux * st.s; st.z = A[1] + uz * st.s; deck.startX = st.x - fx * HALF; deck.startZ = st.z - fz * HALF; };
    place();
    const onDeck = e => {
      const rx = e.x - st.x, rz = e.z - st.z, along = rx * fx + rz * fz, lat = rx * fz - rz * fx;
      return Math.abs(along) < HALF && Math.abs(lat) < 5.1 && e.y > F.deckY - 0.6;
    };
    function update(dt, elk, playing) {
      const was = st.onDeck;
      st.onDeck = playing && onDeck(elk);
      const toB = st.dir > 0;
      if (st.onDeck && !was && st.v < 0.5) say(toB ? 'Ombord på Bolmsöleden! Färjan går snart över till fastlandet vid Sunnaryd.' : 'Ombord på Bolmsöleden! Färjan går snart tillbaka till Bolmsö.', 3200);
      const ox = st.x, oz = st.z;
      if (st.wait > 0) {
        st.wait -= dt;
        if (st.wait <= 0) {
          if (Math.hypot(elk.x - st.x, elk.z - st.z) < 160) AUDIO.horn && AUDIO.horn(0.35, 1.6);
          if (st.onDeck) say(toB ? 'Bolmsöleden lägger ut mot Sunnaryd på fastlandet. Stå kvar på bildäcket!' : 'Bolmsöleden lägger ut mot Bolmsö.', 3200);
        }
      } else {
        // speed up, cruise, slow down into the other landing
        const left = toB ? LEN - st.s : st.s;
        const vt = Math.min(VMAX, Math.max(1.2, Math.sqrt(2 * 0.45 * left)));
        st.v += Math.max(-1.2 * dt, Math.min(0.6 * dt, vt - st.v));
        st.s += st.dir * st.v * dt;
        if ((toB && st.s >= LEN) || (!toB && st.s <= 0)) {
          st.s = toB ? LEN : 0; st.v = 0; st.dir = -st.dir; st.wait = 20;
          if (st.onDeck) say(toB ? 'Framme vid Sunnaryd på fastlandet! Gå i land och utforska. Färjan går tillbaka om en stund.' : 'Tillbaka på Bolmsö!', 3600);
        }
      }
      place();
      // carry the elk standing on the deck
      if (st.onDeck) { elk.x += st.x - ox; elk.z += st.z - oz; }
    }
    function draw() {
      const bob = st.v > 0.5 ? Math.sin(performance.now() / 900) * 0.04 : 0;
      ENG.draw(F.mesh, M4.ch(M4.T(st.x, bob, st.z), M4.RY(F.ry)), 0);
    }
    return { update, draw, st, F };
  })() : null;
  window.__ferryRun = FERRYRUN;
  // the jetties and piers (bryggor): walkable wooden decks
  const JETTY_DECKS = models.jettyDecks || [];
  for (const d of JETTY_DECKS) WALK_DECKS.push(d);
  function onJetty(x, z) {
    for (let i = 0; i < JETTY_DECKS.length; i++) {
      const d = JETTY_DECKS[i], rx = x - d.startX, rz = z - d.startZ;
      const t = rx * d.dirX + rz * d.dirZ;
      if (t >= -0.3 && t <= d.len && Math.abs(-rx * d.dirZ + rz * d.dirX) <= d.halfW) return true;
    }
    return false;
  }
  const logColliders = models.logColliders || [];

  // Granite rocks breaking the surface off Bollstad: drawn as low weathered domes, and the elk can climb onto them
  const LAKE_ROCKS = Wd.lakeRocks || [];
  let lakeRockMesh = null;
  if (LAKE_ROCKS.length) {
    const rg = new Geo();
    LAKE_ROCKS.forEach((k, i) => {
      const base = M4.ch(M4.T(k.x, 0, k.z), M4.RY(k.r));
      const gr = [[0.47, 0.46, 0.45], [0.40, 0.40, 0.41], [0.53, 0.51, 0.48]];
      rg.mat = ENG.MAT.ROCK;
      rg.sph(M4.ch(base, M4.S(k.w / 2, k.top, k.l / 2)), 1.0, 12, 7, gr[i % 3]);
      // a few lumps so the outline isn't a perfect ellipse
      for (let j = 0; j < 3; j++) {
        const f = (j - 1) * 0.32, side = (j % 2 ? 1 : -1) * 0.18;
        rg.sph(M4.ch(base, M4.T(side * k.w, 0, f * k.l), M4.S(k.w * 0.34, k.top * 0.82, k.l * 0.22)), 1.0, 8, 5, gr[(i + j + 1) % 3]);
      }
      rg.mat = ENG.MAT.MOSS;   // pale lichen patches on top
      rg.sph(M4.ch(base, M4.T(k.w * 0.08, k.top * 0.93, -k.l * 0.12), M4.S(k.w * 0.22, 0.06, k.l * 0.16)), 1.0, 6, 3, [0.58, 0.60, 0.48]);
      rg.mat = -1;
    });
    lakeRockMesh = ENG.mesh(rg);
  }
  // The 200-year-old stone wall along the road at Hjärtstorp: rounded field stones (2-5 dm) piled about
  // 0.85 m high, grown over with grass and flowers beside it and here and there on top
  const STONE_WALLS = Wd.stoneWalls || [];
  let stoneWallMesh = null;
  const WALL_SEGS = [];
  if (STONE_WALLS.length) {
    const g = new Geo();
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const GRANITE = [[0.52, 0.50, 0.48], [0.44, 0.43, 0.42], [0.58, 0.54, 0.50], [0.40, 0.39, 0.40], [0.55, 0.47, 0.42], [0.48, 0.47, 0.44]];
    const FLOWERS = [[0.97, 0.97, 0.92], [0.98, 0.86, 0.18], [0.52, 0.42, 0.86], [0.90, 0.42, 0.66], [0.96, 0.96, 0.98], [0.86, 0.22, 0.18]];
    for (const W of STONE_WALLS) {
      seed = (W.seed || 7) * 7919;
      const P = W.p;
      for (let i = 0; i < P.length - 1; i++) WALL_SEGS.push([P[i][0], P[i][1], P[i + 1][0], P[i + 1][1]]);
      // walk along the wall in small steps
      let acc = 0;
      for (let i = 0; i < P.length - 1; i++) {
        const ax = P[i][0], az = P[i][1], bx = P[i + 1][0], bz = P[i + 1][1];
        const L = Math.hypot(bx - ax, bz - az);
        if (L < 0.01) continue;
        const ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux;
        for (let t = acc; t < L; t += 0.34) {
          const cx = ax + ux * t, cz = az + uz * t;
          const stone = (o, y, r0, r1) => {
            const r = r0 + (r1 - r0) * rnd();
            const sx = cx + nx * (o + (rnd() - 0.5) * 0.08) + ux * (rnd() - 0.5) * 0.12;
            const sz = cz + nz * (o + (rnd() - 0.5) * 0.08) + uz * (rnd() - 0.5) * 0.12;
            const gy = hAt(sx, sz);
            const mossy = y > 0.5 && rnd() < 0.35;
            g.mat = mossy ? ENG.MAT.MOSS : ENG.MAT.ROCK;
            const c = mossy ? [0.42, 0.48, 0.30] : GRANITE[Math.floor(rnd() * GRANITE.length)];
            g.sph(M4.ch(M4.T(sx, gy + y + (rnd() - 0.5) * 0.05, sz), M4.RY(rnd() * 6.28), M4.S(r * (0.95 + rnd() * 0.3), r * (0.75 + rnd() * 0.2), r * (0.9 + rnd() * 0.25))), 1.0, 6, 4, c);
          };
          stone(-0.36, 0.17, 0.18, 0.25);
          stone(0.36, 0.17, 0.18, 0.25);
          if (rnd() < 0.85) stone(-0.18, 0.44, 0.14, 0.21);
          if (rnd() < 0.85) stone(0.18, 0.44, 0.14, 0.21);
          if (rnd() < 0.8) stone((rnd() - 0.5) * 0.12, 0.66, 0.11, 0.18);
          if (rnd() < 0.5) stone(0, 0.28, 0.24, 0.3);           // filler in the core
          g.mat = -1;
          // grass and flowers along the foot of the wall, now and then on top
          for (let k = 0; k < 3; k++) {
            const top = rnd() < 0.18;
            const side = rnd() < 0.5 ? -1 : 1;
            const o = top ? (rnd() - 0.5) * 0.3 : side * (0.5 + rnd() * 0.45);
            const fx = cx + nx * o + ux * (rnd() - 0.5) * 0.3, fz = cz + nz * o + uz * (rnd() - 0.5) * 0.3;
            const fy = hAt(fx, fz) + (top ? 0.74 : 0);
            const hgt = 0.18 + rnd() * (top ? 0.2 : 0.45);
            if (rnd() < 0.55) {
              // flower: thin stem and a small head
              const col = FLOWERS[Math.floor(rnd() * FLOWERS.length)];
              g.box(M4.T(fx, fy + hgt / 2, fz), 0.015, hgt, 0.015, [0.30, 0.48, 0.18]);
              g.sph(M4.T(fx, fy + hgt, fz), 0.035 + rnd() * 0.03, 5, 3, col);
            } else {
              // grass tuft
              const gc = [0.32 + rnd() * 0.1, 0.50 + rnd() * 0.12, 0.20];
              for (let q = 0; q < 3; q++) {
                const a = rnd() * 6.28, lx = Math.cos(a) * 0.07, lz = Math.sin(a) * 0.07;
                g.triDouble([fx - lz, fy, fz + lx], [fx + lz, fy, fz - lx], [fx + lx * 2, fy + hgt, fz + lz * 2], gc);
              }
            }
          }
        }
        acc = 0;
      }
    }
    stoneWallMesh = ENG.mesh(g);
  }
  // ---------- the terrace (altan) on the lake side of the start house (house 2, Urban and Lisa's) ----------
  // Built in the house's own frame (local x along the long wall, local +z = the front door side, -z = the lake side),
  // on posts above the falling ground, with a glazed door into the house and stairs down towards the lake.
  let terraceMesh = null, TERRACE_INFO = null;
  const TERRACE_DECKS = [];
  {
    const hb = (Wd.bld || []).find(b => b.type === 'house' && Wd.family && Math.hypot(b.p[0] - Wd.family.lower[0], b.p[1] - Wd.family.lower[1]) < 3);
    if (hb) {
      const [hx, hz] = hb.p, cr = Math.cos(hb.r), sr = Math.sin(hb.r);
      const W = (lx, lz) => [hx + lx * cr - lz * sr, hz + lx * sr + lz * cr];            // house-local -> world
      const y1 = Math.max(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => hAt(...W(u * hb.w / 2, v * hb.d / 2))));
      const B = M4.ch(M4.T(hx, y1, hz), M4.RY(-hb.r));
      const gl = (lx, lz) => hAt(...W(lx, lz)) - y1;                                    // ground height in the frame
      const g = new Geo();
      const deckA = [0.52, 0.42, 0.32], deckB = [0.47, 0.38, 0.29], post = [0.42, 0.34, 0.26], white = [0.95, 0.94, 0.91];
      const FL = 0.3, x0 = -4.7, x1 = 4.7, z0 = -hb.d / 2 - 0.13, z1 = z0 - 3.6;      // floor top, extent
      const zc = (z0 + z1) / 2, dep = z0 - z1, wid = x1 - x0;
      // floor boards (running along the wall), with a frame beam round the edge
      const nb = 24;
      for (let k = 0; k < nb; k++) {
        const z = z0 - (k + 0.5) * dep / nb;
        g.box(M4.mul(B, M4.T(0, FL - 0.035, z)), wid, 0.07, dep / nb - 0.012, k % 3 === 1 ? deckB : deckA);
      }
      g.box(M4.mul(B, M4.T(0, FL - 0.17, z1 + 0.05)), wid, 0.2, 0.1, post);
      for (const x of [x0 + 0.05, x1 - 0.05]) g.box(M4.mul(B, M4.T(x, FL - 0.17, zc)), 0.1, 0.2, dep, post);
      // posts down to the ground (under the outer edge and the middle)
      for (const x of [x0 + 0.12, -1.6, 1.6, x1 - 0.12]) for (const z of [z1 + 0.12, zc]) {
        const gy = Math.min(gl(x, z), FL - 0.3), h = FL - 0.07 - gy + 0.3;
        g.box(M4.mul(B, M4.T(x, FL - 0.07 - h / 2, z)), 0.14, h, 0.14, post);
      }
      // a skirt of vertical boards hides the crawl space where the ground falls away
      for (let x = x0 + 0.1; x < x1; x += 0.16) {
        const gy = gl(x, z1), h = FL - 0.07 - gy;
        if (h > 0.08) g.box(M4.mul(B, M4.T(x, FL - 0.07 - h / 2, z1 + 0.02)), 0.12, h, 0.03, deckB);
      }
      for (const x of [x0, x1]) for (let z = z0 - 0.1; z > z1; z -= 0.16) {
        const gy = gl(x, z), h = FL - 0.07 - gy;
        if (h > 0.08) g.box(M4.mul(B, M4.T(x + (x < 0 ? 0.02 : -0.02), FL - 0.07 - h / 2, z)), 0.03, h, 0.12, deckB);
      }
      // stairs down from the lake-side edge, beside the door
      const sx = 2.9, sw = 1.3;
      let n = 0, zs = z1;
      while (n < 14) {
        const ty = FL - (n + 1) * 0.18;
        if (ty <= gl(sx, zs - 0.15) + 0.06) break;
        n++; zs -= 0.28;
      }
      for (let k = 0; k < n; k++) {
        const ty = FL - (k + 1) * 0.18, z = z1 - (k + 0.5) * 0.28;
        const gy = Math.min(gl(sx, z), ty - 0.1);
        g.box(M4.mul(B, M4.T(sx, ty - 0.03, z)), sw, 0.05, 0.3, deckA);                   // tread
        g.box(M4.mul(B, M4.T(sx, (ty - 0.06 + gy) / 2, z + 0.13)), sw, Math.max(0.05, ty - 0.06 - gy), 0.03, deckB);   // riser
      }
      const zEnd = z1 - n * 0.28, yEnd = FL - n * 0.18;
      // stringers and stair handrails
      for (const s of [-1, 1]) {
        const xs = sx + s * (sw / 2 + 0.04);
        const len = Math.hypot(n * 0.28, n * 0.18), ang = Math.atan2(n * 0.18, n * 0.28);
        g.box(M4.ch(B, M4.T(xs, (FL + yEnd) / 2 - 0.12, (z1 + zEnd) / 2), M4.RX(-ang)), 0.06, 0.24, len, post);
        g.box(M4.ch(B, M4.T(xs, (FL + yEnd) / 2 + 0.88, (z1 + zEnd) / 2), M4.RX(-ang)), 0.07, 0.07, len + 0.1, white);
        g.box(M4.mul(B, M4.T(xs, yEnd + 0.45, zEnd + 0.1)), 0.09, 0.9, 0.09, white);
      }
      // railing (white, with balusters) round the open sides, with a gap at the stairs
      const rail = (ax, az, bx, bz) => {
        const L = Math.hypot(bx - ax, bz - az), mx = (ax + bx) / 2, mz = (az + bz) / 2, alongX = Math.abs(bx - ax) > Math.abs(bz - az);
        g.box(M4.mul(B, M4.T(mx, FL + 0.95, mz)), alongX ? L : 0.09, 0.07, alongX ? 0.09 : L, white);
        g.box(M4.mul(B, M4.T(mx, FL + 0.1, mz)), alongX ? L : 0.07, 0.06, alongX ? 0.07 : L, white);
        const nbal = Math.max(1, Math.round(L / 0.13));
        for (let k = 0; k <= nbal; k++) {
          const t = k / nbal, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
          g.box(M4.mul(B, M4.T(x, FL + 0.52, z)), k === 0 || k === nbal ? 0.1 : 0.045, k === 0 || k === nbal ? 1.0 : 0.85, k === 0 || k === nbal ? 0.1 : 0.045, white);
        }
      };
      rail(x0 + 0.05, z0, x0 + 0.05, z1 + 0.05);
      rail(x1 - 0.05, z0, x1 - 0.05, z1 + 0.05);
      rail(x0 + 0.05, z1 + 0.05, sx - sw / 2 - 0.05, z1 + 0.05);
      rail(sx + sw / 2 + 0.05, z1 + 0.05, x1 - 0.05, z1 + 0.05);
      // glazed door into the house (between the back-wall windows)
      const dx = 1.88, wb = 0.34;
      const dm = M4.ch(B, M4.T(dx, wb, -hb.d / 2), M4.RY(Math.PI));
      g.box(M4.mul(dm, M4.T(0, 1.08, 0.03)), 1.18, 2.2, 0.08, white);
      g.box(M4.mul(dm, M4.T(0, 1.06, 0.06)), 0.98, 2.06, 0.07, white);
      for (const [py, ph] of [[0.62, 0.78], [1.5, 0.78]]) g.box(M4.mul(dm, M4.T(0, py, 0.1)), 0.74, ph, 0.03, [0.12, 0.2, 0.27]);
      g.box(M4.mul(dm, M4.T(0.36, 1.05, 0.13)), 0.04, 0.14, 0.05, [0.7, 0.7, 0.68]);   // handle
      g.box(M4.mul(dm, M4.T(0, -0.02, 0.2)), 1.2, 0.05, 0.3, white);                    // threshold
      // an outdoor table with two chairs, and Lisa's pelargoner in pots along the railing
      const tm = M4.mul(B, M4.T(-1.8, FL, zc - 0.2));
      g.box(M4.mul(tm, M4.T(0, 0.72, 0)), 1.4, 0.05, 0.8, [0.6, 0.48, 0.34]);
      for (const [lx, lz] of [[-0.6, -0.32], [0.6, -0.32], [-0.6, 0.32], [0.6, 0.32]]) g.box(M4.mul(tm, M4.T(lx, 0.36, lz)), 0.06, 0.72, 0.06, [0.5, 0.4, 0.3]);
      for (const s of [-1, 1]) {
        const cm = M4.mul(tm, M4.T(s * 1.05, 0, 0));
        g.box(M4.mul(cm, M4.T(0, 0.44, 0)), 0.45, 0.05, 0.45, white);
        g.box(M4.mul(cm, M4.T(s * 0.21, 0.72, 0)), 0.04, 0.6, 0.45, white);
        for (const [lx, lz] of [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]]) g.box(M4.mul(cm, M4.T(lx, 0.22, lz)), 0.04, 0.44, 0.04, white);
      }
      for (const [px, pz] of [[x0 + 0.35, z1 + 0.35], [x0 + 0.35, z0 - 0.6], [x1 - 0.35, z1 + 0.35], [sx - sw / 2 - 0.35, z1 + 0.3], [0.9, z0 - 0.35]]) {
        const pm = M4.mul(B, M4.T(px, FL, pz));
        g.cyl(pm, 0.13, 0.17, 0.3, 10, [0.72, 0.36, 0.22]);                                 // terracotta pot
        g.sph(M4.ch(pm, M4.T(0, 0.42, 0), M4.S(1, 0.7, 1)), 0.24, 8, 6, [0.2, 0.42, 0.16]); // leaves
        for (let k = 0; k < 6; k++) {
          const a = k * 1.05 + px;
          g.sph(M4.mul(pm, M4.T(Math.sin(a) * 0.15, 0.55 + (k % 2) * 0.06, Math.cos(a) * 0.15)), 0.075, 6, 5, k % 3 ? [0.86, 0.1, 0.12] : [0.95, 0.3, 0.38]);
        }
      }
      terraceMesh = ENG.mesh(g);
      // walkable: the floor, and the stairs as a slope down to the ground
      const [fx, fz] = W(x0, zc), dirX = cr, dirZ = sr;
      TERRACE_DECKS.push({ startX: fx, startZ: fz, dirX, dirZ, len: wid, halfW: dep / 2, yStart: y1 + FL, yEnd: y1 + FL, surface: 'wood' });
      if (n > 0) {
        const [s0x, s0z] = W(sx, z1 + 0.1), [s1x, s1z] = W(sx, zEnd);
        const L = Math.hypot(s1x - s0x, s1z - s0z);
        TERRACE_DECKS.push({ startX: s0x, startZ: s0z, dirX: (s1x - s0x) / L, dirZ: (s1z - s0z) / L, len: L, halfW: sw / 2, yStart: y1 + FL, yEnd: y1 + yEnd, surface: 'wood' });
      }
      for (const d of TERRACE_DECKS) WALK_DECKS.push(d);
      // the terrace door (Urban's bird room) and the view out over the lake from the terrace
      const [ddx, ddz] = W(1.88, -hb.d / 2 - 0.7), [ex0, ez0] = W(0.6, z1 + 0.9), [lx0, lz0] = W(0.6, z1 - 60);
      TERRACE_INFO = { door: [ddx, ddz], y: y1 + FL, eye: [ex0, y1 + FL + 1.65, ez0], tgt: [lx0, y1 - 2, lz0], out: W(1.88, -hb.d / 2 - 1.6), h: Math.atan2(lx0 - ex0, lz0 - ez0),
        // house frame, to tell where the elk stands relative to the wall and the door
        hx, hz, cr, sr, wallZ: -hb.d / 2, doorX: 1.88 };
      window.__terrace = { n, y1, W, hb, info: () => TERRACE_INFO };
    }
  }
  // pasture fences: grey wooden posts with two wires
  let fenceMesh = null;
  if ((Wd.fences || []).length) {
    const g = new Geo();
    for (const f of Wd.fences) {
      for (let i = 0; i < f.p.length; i++) {
        const [x, z] = f.p[i], y = hAt(x, z);
        g.box(M4.T(x, y + 0.6, z), 0.1, 1.2, 0.1, [0.5, 0.47, 0.42]);
        if (i > 0) {
          const [px, pz] = f.p[i - 1], py = hAt(px, pz);
          const L = Math.hypot(x - px, z - pz), yaw = Math.atan2(x - px, z - pz), pit = -Math.atan2(y - py, L);
          for (const h of [0.55, 0.95]) g.box(M4.ch(M4.T((x + px) / 2, (y + py) / 2 + h, (z + pz) / 2), M4.RY(yaw), M4.RX(pit)), 0.015, 0.015, L, [0.55, 0.55, 0.55]);
        }
      }
    }
    fenceMesh = ENG.mesh(g);
  }
  function stoneWallAt(x, z) {
    let best = 1e9;
    for (const [ax, az, bx, bz] of WALL_SEGS) {
      if (x < Math.min(ax, bx) - 1 || x > Math.max(ax, bx) + 1 || z < Math.min(az, bz) - 1 || z > Math.max(az, bz) + 1) continue;
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
    return best < 0.55 ? hAt(x, z) + 0.82 * Math.sqrt(1 - (best / 0.55) ** 2) : null;
  }

  function lakeRockAt(x, z) {
    for (const k of LAKE_ROCKS) {
      const dx = x - k.x, dz = z - k.z;
      if (Math.abs(dx) > k.l || Math.abs(dz) > k.l) continue;
      const c = Math.cos(k.r), s = Math.sin(k.r);
      const lx = (dx * c - dz * s) / (k.w / 2 + 0.2), lz = (dx * s + dz * c) / (k.l / 2 + 0.2);
      const u = lx * lx + lz * lz;
      if (u < 1) return k.top * Math.sqrt(1 - u);
    }
    return null;
  }

  // The little wooden boat, tied to a pole between the shore below the start house and the innermost rock
  const BOATX = Wd.stream && typeof BOAT !== 'undefined' ? BOAT.create(ENG, {
    pole: { x: (Wd.boatPole || [-22, -34])[0], z: (Wd.boatPole || [-22, -34])[1], h: -Math.PI / 2 },
    blocked: (x, z) => hAt(x, z) > -0.32 || lakeRockAt(x, z) !== null ||
      x < PLAY.x0 + 30 || x > PLAY.x1 - 30 || z < PLAY.z0 + 30 || z > PLAY.z1 - 30,
    bed: (x, z) => hAt(x, z),
    bump: () => { try { AUDIO.land(); } catch (_) {} },
  }) : null;
  window.__boat = BOATX;

  // Urban, his barn keys, and the old grey tractor in the long barn by house 10
  function inAnyBuilding(x, z) {
    for (let i = 0; i < BLD.length; i++) {
      const b = BLD[i], dx = x - b.x, dz = z - b.z;
      if (Math.abs(dx) > 40 || Math.abs(dz) > 40) continue;
      const u = dx * b.c + dz * b.s, v = -dx * b.s + dz * b.c;
      if (Math.abs(u) < b.hw + 0.3 && Math.abs(v) < b.hd + 0.3) return true;
    }
    return false;
  }
  const BARNX = Wd.urban && Wd.barnTractor && typeof BARN !== 'undefined' ? BARN.create(ENG, {
    U: Wd.urban, B: Wd.barnTractor, hAt, inBuilding: inAnyBuilding, say: (m, ms) => say(m, ms),
    // bridges and other walkable decks the tractor can drive on (not the hay wagons of the other tractors)
    deckY: (x, z, curY) => { const d = deckInfoAt(x, z, curY); return d ? d.y : null; },
  }) : null;
  window.__barn = BARNX;
  // The rest of the family: Lisa, Gösta, Yvonne, Åsa, Oskar and the kids Vidar, Jonathan, Elin, Alva and Erik
  const FAMX = Wd.family && typeof FAMILY !== 'undefined' ? FAMILY.create(ENG, {
    F: Wd.family, hAt, inBuilding: inAnyBuilding, say: (m, ms) => say(m, ms), boat: BOATX, urban: BARNX ? BARNX.urban : null,
    deckY: (x, z, curY) => { const d = deckInfoAt(x, z, curY); return d ? d.y : null; },
  }) : null;
  window.__fam = FAMX;
  // Kantarellplockning at Haganäs: the elk against Lisa and Åsa (who leave home for the forest while it lasts)
  const SVX = FAMX && typeof SVAMP !== 'undefined' ? SVAMP.create(ENG, {
    hAt, inBuilding: inAnyBuilding, say: (m, ms) => say(m, ms),
    people: () => FAMX.people.filter(a => a.name === 'Lisa' || a.name === 'Åsa').map(a => ({ name: a.name, look: a.c, s: a.s })),
    onStart: () => { for (const a of FAMX.people) if (a.name === 'Lisa' || a.name === 'Åsa') a.away = true; },
    onClose: () => { for (const a of FAMX.people) a.away = false; }
  }) : null;
  window.__svamp = SVX;
  // Fågelskådning: Urban's bird room behind the terrace door, and the contest out on the terrace
  let bdArmed = true, bdHint = true;
  const ROOMX = typeof BIRDROOM !== 'undefined' ? BIRDROOM.create(ENG) : null;
  window.__room = ROOMX;
  const BDX = typeof BIRDS !== 'undefined' ? BIRDS.create({
    say: (m, ms) => say(m, ms), room: ROOMX,
    onTerrace: () => { if (TERRACE_INFO) { elk.x = TERRACE_INFO.out[0]; elk.z = TERRACE_INFO.out[1]; elk.y = elk.gy = TERRACE_INFO.y; elk.vy = 0; elk.sp = 0; elk.h = TERRACE_INFO.h; } },
    onExit: () => { bdArmed = false; if (TERRACE_INFO) { elk.x = TERRACE_INFO.out[0]; elk.z = TERRACE_INFO.out[1]; elk.y = elk.gy = TERRACE_INFO.y; elk.vy = 0; elk.sp = 0; elk.h = TERRACE_INFO.h; } say('Tillbaka ute på altanen. Urban vinkar från dörren.', 2400); }
  }) : null;
  window.__birds = BDX;
  function tractorMove(dt) {
    let fwd = jz, turn = jx;
    if (K.KeyW || K.ArrowUp) fwd += 1;
    if (K.KeyS || K.ArrowDown) fwd -= 1;
    if (K.KeyA || K.ArrowLeft) turn -= 1;
    if (K.KeyD || K.ArrowRight) turn += 1;
    fwd = Math.max(-1, Math.min(1, fwd)); turn = Math.max(-1, Math.min(1, turn));
    const fast = !!(K.ShiftLeft || K.ShiftRight || (joy && Math.hypot(jx, jz) > 0.78));
    const r = BARNX.drive(dt, fwd, turn, fast);
    camYaw += r.dh;
    const st = BARNX.seat();
    elk.x = st.x; elk.z = st.z; elk.y = st.y; elk.gy = st.y; elk.vy = 0; elk.h = st.h;
    elk.drivePose = { wheel: st.wheel };
    elk.sp = 0; elk.swim = false; elk.idle = 0;
    elk.stam = Math.min(100, elk.stam + dt * 6);
    stamBar.style.width = Math.round(elk.stam) + '%';
    const gl = 'Traktor';
    if (gaitEl.textContent !== gl) gaitEl.textContent = gl;
  }
  function boatMove(dt) {
    let fwd = jz, turn = jx;
    if (K.KeyW || K.ArrowUp) fwd += 1;
    if (K.KeyS || K.ArrowDown) fwd -= 1;
    if (K.KeyA || K.ArrowLeft) turn -= 1;
    if (K.KeyD || K.ArrowRight) turn += 1;
    fwd = Math.max(-1, Math.min(1, fwd)); turn = Math.max(-1, Math.min(1, turn));
    const motor = !!(K.ShiftLeft || K.ShiftRight || (joy && Math.hypot(jx, jz) > 0.78));
    const r = BOATX.drive(dt, fwd, turn, motor);
    camYaw += r.dh;
    const st = BOATX.seat();
    elk.x = st.x; elk.z = st.z; elk.y = st.y; elk.gy = st.y; elk.vy = 0; elk.h = st.h;
    elk.sp = 0; elk.swim = false; elk.idle = 0;
    elk.gait = motor ? 'motor' : 'row';
    elk.stam = Math.min(100, elk.stam + dt * 6);
    stamBar.style.width = Math.round(elk.stam) + '%';
    const gl = motor ? 'Motor' : 'Ror';
    if (gaitEl.textContent !== gl) gaitEl.textContent = gl;
  }

  function deckInfoAt(x, z, curY) {
    const wy = stoneWallAt(x, z);
    if (wy !== null && curY >= wy - 1.15) return { y: wy, surf: 'asphalt' };
    const ry = lakeRockAt(x, z);
    if (ry !== null && ry > 0.05 && curY >= ry - 2.4) return { y: ry, surf: 'asphalt' };
    if (FARMX) {
      const wd = FARMX.deckAt(x, z, curY);
      if (wd) return { y: wd.y, surf: wd.surf };
    }
    let best = null;
    const ry2 = roadTopAt(x, z);
    if (ry2 !== null && curY >= ry2 - 1.15) best = { y: ry2, surf: surfaceAt(x, z) };
    for (let i = 0; i < WALK_DECKS.length; i++) {
      const d = WALK_DECKS[i];
      const rx = x - d.startX, rz = z - d.startZ;
      const t = rx * d.dirX + rz * d.dirZ;
      if (t < -0.5 || t > d.len + 0.5) continue;
      const lat = rx * d.dirZ - rz * d.dirX;
      if (Math.abs(lat) > d.halfW + 0.25) continue;
      const frac = Math.max(0, Math.min(1, t / (d.len || 1)));
      const dy = d.yStart + (d.yEnd - d.yStart) * frac;
      if (curY >= dy - 1.15 && (!best || dy > best.y)) {
        best = { y: dy, surf: d.surface === 'concrete' ? 'asphalt' : (d.surface || 'asphalt') };
      }
    }
    return best;
  }

  // ---------- Instanced Forest (3 species on Bolmsö, NO vanishing!) ----------
  const allTrees = Wd.trees.slice();

  function makeTreeInst(speciesId, geo) {
    const inst = [];
    for (let i = 0; i < allTrees.length; i++) {
      const t = allTrees[i];
      if (t[2] !== speciesId) continue;
      const v = 0.86 + rnd() * 0.28;
      const g = 0.92 + rnd() * 0.18;
      const rot = rnd() * Math.PI * 2;
      inst.push([t[0], hAt(t[0], t[1]) - 0.12, t[1], t[3], v, v * g, v, rot]);
    }
    return ENG.buildInstanced(geo, inst, 45);
  }
  const treeBatches = [
    makeTreeInst(1, models.trees.spruce),
    makeTreeInst(0, models.trees.birch),
    makeTreeInst(2, models.trees.pine),
  ];

  // Spatial hash for playable tree trunks (collision & camera spring-arm)
  const TH = STR ? STR.TH : new Map();
  for (let i = 0; i < Wd.trees.length; i++) {
    const t = Wd.trees[i];
    const k = Math.floor(t[0] / 6) + ',' + Math.floor(t[1] / 6);
    if (!TH.has(k)) TH.set(k, []);
    TH.get(k).push(t);
  }

  function collideTrees(nx, nz, extraR = 0.55) {
    const kx = Math.floor(nx / 6), kz = Math.floor(nz / 6);
    for (let a = -1; a <= 1; a++) {
      for (let c = -1; c <= 1; c++) {
        const L = TH.get((kx + a) + ',' + (kz + c));
        if (!L) continue;
        for (let i = 0; i < L.length; i++) {
          const t = L[i];
          const dx = nx - t[0], dz = nz - t[1];
          const r = extraR + 0.26 * t[3];
          const d = Math.hypot(dx, dz);
          if (d < r && d > 0.001) {
            nx = t[0] + (dx / d) * r;
            nz = t[1] + (dz / d) * r;
          }
        }
      }
    }
    return [nx, nz];
  }

  // ---------- Instanced Classified Foliage ----------
  const fol = Wd.foliage || {};
  function makeFolInst(arr, geo, chunkSize, colorFn) {
    const inst = [];
    if (!arr || !geo) return null;
    for (let i = 0; i < arr.length; i++) {
      const f = arr[i];
      const x = f[0], z = f[1], s = f[2] || 1;
      const y = hAt(x, z);
      const col = colorFn ? colorFn(f) : [0.9 + rnd() * 0.2, 0.92 + rnd() * 0.16, 0.88 + rnd() * 0.2];
      inst.push([x, y - 0.04, z, s, col[0], col[1], col[2], rnd() * Math.PI * 2]);
    }
    return ENG.buildInstanced(geo, inst, chunkSize);
  }
  const FLOWER_COLS = [
    [1.05, 0.95, 0.45], // Buttercup gold
    [1.05, 1.05, 1.02], // Oxeye daisy white
    [0.85, 0.65, 1.08], // Lupine violet
    [1.05, 0.72, 0.82], // Clover pink
  ];
  const folBatches = [
    { batch: makeFolInst(fol.grass, models.foliage.grass, 32), dist: 78, sway: 0.55 },
    { batch: makeFolInst(fol.flowers, models.foliage.flower, 32, f => FLOWER_COLS[(f[3] || 0) % 4]), dist: 72, sway: 0.45 },
    { batch: makeFolInst(fol.ferns, models.foliage.fern, 36), dist: 82, sway: 0.28 },
    { batch: makeFolInst(fol.bushes, models.foliage.bush, 36), dist: 92, sway: 0.16 },
    { batch: makeFolInst(fol.rocks, models.foliage.rock, 44, () => { const v = 0.85 + rnd() * 0.3; return [v, v, v]; }), dist: 145, sway: 0 },
    { batch: makeFolInst(fol.reeds, models.foliage.reed, 36), dist: 108, sway: 0.55 },
  ];

  // Boulder colliders for larger rocks
  const rockHash = new Map();
  if (fol.rocks) {
    for (let i = 0; i < fol.rocks.length; i++) {
      const r = fol.rocks[i];
      if (r[2] < 1.15) continue;
      const k = Math.floor(r[0] / 8) + ',' + Math.floor(r[1] / 8);
      if (!rockHash.has(k)) rockHash.set(k, []);
      rockHash.get(k).push(r);
    }
  }

  // Border dry-stone walls & road barriers & floating buoys
  const borderWallBatch = (Wd.borderWalls && models.border && models.border.stoneWall)
    ? null // models.border.stoneWall is already a mesh, draw nearby or batch
    : null;
  const BARRIERS = Wd.barriers || [];
  const BUOYS = Wd.buoys || [];
  const BORDER_WALLS = Wd.borderWalls || [];

  // Road & trail segment lookup for surface detection & speed bonus
  const allPaths = [];
  for (const r of (Wd.roads || [])) {
    for (let k = 0; k < r.p.length - 1; k++) {
      allPaths.push([r.p[k][0], r.p[k][1], r.p[k + 1][0], r.p[k + 1][1], r.w * 0.55, r.n === 'main' ? 'asphalt' : 'gravel']);
    }
  }
  for (const tr of (Wd.trails || [])) {
    for (let k = 0; k < tr.p.length - 1; k++) {
      allPaths.push([tr.p[k][0], tr.p[k][1], tr.p[k + 1][0], tr.p[k + 1][1], tr.w * 0.65, 'gravel']);
    }
  }
  const PATHCELL = 40, pathHash = new Map();
  for (const p of allPaths) {
    const x0 = Math.floor((Math.min(p[0], p[2]) - p[4]) / PATHCELL), x1 = Math.floor((Math.max(p[0], p[2]) + p[4]) / PATHCELL);
    const z0 = Math.floor((Math.min(p[1], p[3]) - p[4]) / PATHCELL), z1 = Math.floor((Math.max(p[1], p[3]) + p[4]) / PATHCELL);
    for (let a = x0; a <= x1; a++) for (let c = z0; c <= z1; c++) {
      const k = a + ',' + c;
      if (!pathHash.has(k)) pathHash.set(k, []);
      pathHash.get(k).push(p);
    }
  }
  // Road decks: the road mesh (models.buildRoadsGeo) is lifted 8 cm over the highest of its centre and edge ground
  // heights, so the elk stands on that surface instead of on the terrain underneath (feet were sinking into the road).
  // (built on first use, since deckInfoAt can run before this point of setup)
  var roadHash = null;
  function buildRoadHash() {
    roadHash = new Map();
    for (const r of (Wd.roads || [])) {
      const paved = r.n === 'main' || r.n === 'paved', hw = r.w / 2, reach = hw + (paved ? 0.42 : 0);
      for (let k = 0; k < r.p.length - 1; k++) {
        const s = [r.p[k][0], r.p[k][1], r.p[k + 1][0], r.p[k + 1][1], hw, reach, paved];
        const x0 = Math.floor((Math.min(s[0], s[2]) - reach) / 40), x1 = Math.floor((Math.max(s[0], s[2]) + reach) / 40);
        const z0 = Math.floor((Math.min(s[1], s[3]) - reach) / 40), z1 = Math.floor((Math.max(s[1], s[3]) + reach) / 40);
        for (let a = x0; a <= x1; a++) for (let c = z0; c <= z1; c++) {
          const key = a + ',' + c;
          if (!roadHash.has(key)) roadHash.set(key, []);
          roadHash.get(key).push(s);
        }
      }
    }
  }
  function roadTopAt(x, z) {
    if (!roadHash) buildRoadHash();
    const near = roadHash.get(Math.floor(x / 40) + ',' + Math.floor(z / 40));
    if (!near) return null;
    let best = null;
    for (let i = 0; i < near.length; i++) {
      const s = near[i];
      const dx = s[2] - s[0], dz = s[3] - s[1];
      const l = Math.hypot(dx, dz) || 1;
      const t = Math.max(0, Math.min(l, ((x - s[0]) * dx + (z - s[1]) * dz) / l));
      const ux = -dz / l, uz = dx / l;
      const px = s[0] + dx / l * t, pz = s[1] + dz / l * t;
      const lat = Math.abs((x - px) * ux + (z - pz) * uz);
      if (Math.hypot(x - px, z - pz) > s[5]) continue;
      const hw = s[4];
      let y = Math.max(hAt(px + ux * hw, pz + uz * hw), hAt(px - ux * hw, pz - uz * hw), hAt(px, pz)) + 0.08;
      if (s[6]) { if (lat > hw) y -= 0.03 * (lat - hw) / 0.42; }
      else y += lat < hw * 0.45 ? 0.03 : 0.03 - 0.05 * Math.min(1, (lat - hw * 0.45) / (hw * 0.55));
      if (best === null || y > best) best = y;
    }
    return best;
  }

  function surfaceAt(x, z) {
    if (onJetty(x, z)) return 'wood';
    const h = hAt(x, z);
    if (h < 0.08) return 'water';
    const near = pathHash.get(Math.floor(x / PATHCELL) + ',' + Math.floor(z / PATHCELL)) || [];
    for (let i = 0; i < near.length; i++) {
      const p = near[i];
      const dx = p[2] - p[0], dz = p[3] - p[1];
      const l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / l2));
      const d = Math.hypot(x - (p[0] + t * dx), z - (p[1] + t * dz));
      if (d < p[4]) return p[5];
    }
    return 'grass';
  }

  // ---------- Apples, Dynamic Loot Drops & Viking Sanctuaries ----------
  const APPLES = (Wd.apples || []).map(a => ({ x: a[0], z: a[1], yard: !!a[2], got: false }));
  const APPLE_GOAL = 25;   // a full run is 25 apples (the map has 30, so you don't have to find every one)
  document.getElementById('tot').textContent = APPLE_GOAL;

  // Dynamic loot drops from Elk Tax (villagers) & apple crate raids
  const lootDrops = [];
  function spawnLoot(kind, x, z) {
    const a = Math.random() * Math.PI * 2;
    const sp = 2.2 + Math.random() * 2.4;
    lootDrops.push({
      kind, // 'apple' | 'fika'
      x, z,
      y: hAt(x, z) + 0.9,
      vx: Math.cos(a) * sp,
      vy: 4.8 + Math.random() * 1.8,
      vz: Math.sin(a) * sp,
      age: 0,
      got: false,
    });
  }

  // Ancient Bolmsö Viking Stone Ship Sanctuaries (Skeppsättning) — instant Wanted Star clear!
  const SANCTUARIES = (Wd.sanctuaries && Wd.sanctuaries.length) ? Wd.sanctuaries : [
    { x: 78, z: -48, r: 0.4, name: 'Bollstad Skeppsättning' },
    { x: 96, z: 572, r: -0.6, name: 'Skeppsättningen i söder' },
  ];

  // ---------- UI Elements ----------
  const cntEl = document.getElementById('cnt');
  const chaosPill = document.getElementById('chaos-pill');
  const chaosVal = document.getElementById('chaos-val');
  const hpBar = document.getElementById('hp-bar');
  const stamBar = document.getElementById('stam-bar');
  const gaitEl = document.getElementById('gait');
  const starsBox = document.getElementById('stars');
  const starEls = Array.from(starsBox.querySelectorAll('.st'));
  const chaseStatus = document.getElementById('chase-status');
  const chaseLbl = document.getElementById('chase-lbl');
  const chaseBar = document.getElementById('chase-bar');
  const fikaPill = document.getElementById('fika-pill');
  const fikaTEl = document.getElementById('fika-t');
  const msgEl = document.getElementById('msg');
  const arrestBox = document.getElementById('arrest-box');
  const arrestFill = document.getElementById('arrest-fill');
  const wolfWarn = document.getElementById('wolf-warn');
  const vignette = document.getElementById('vignette');
  const sirenEdge = document.getElementById('siren-edge');
  const reticle = document.getElementById('reticle');
  const introOv = document.getElementById('intro');
  const pauseOv = document.getElementById('pause');
  const endOv = document.getElementById('end');
  const endCard = document.getElementById('end-card');
  const mm = document.getElementById('mm');
  const mx = mm.getContext('2d');
  let isTouch = matchMedia('(pointer:coarse)').matches || ('ontouchstart' in window && (navigator.maxTouchPoints || 0) > 0);
  function enableTouchMode() {
    if (!isTouch) {
      isTouch = true;
      if (document.body && document.body.classList) document.body.classList.add('touch');
    }
  }
  if (isTouch && document.body && document.body.classList) document.body.classList.add('touch');

  let msgTimer = 0;
  function say(text, ms = 2500) {
    msgEl.textContent = text;
    msgEl.classList.add('on');
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => msgEl.classList.remove('on'), ms);
  }

  function updateStarsUI(stars, evading) {
    for (let i = 0; i < 5; i++) starEls[i].classList.toggle('on', i < stars);
    starsBox.classList.toggle('chase', stars > 0 && !evading);
    starsBox.classList.toggle('evading', stars > 0 && evading);
    sirenEdge.classList.toggle('on', stars > 0 && !evading);
  }

  // ---------- Game State & Elk ----------
  let started = false, paused = false, ended = false;
  let got = 0, runT = 0, lastSec = -1;
  const tmEl = document.getElementById('tm');
  const stopBtn = document.getElementById('stop');
  const stopPauseBtn = document.getElementById('stop-pause');
  const endSaveBtn = document.getElementById('end-save');
  let mouseSens = 1.0;
  let isLocked = false;
  let mmBig = false;
  // zoomable big map: width of the view in metres (300 m up to the whole island), optional pan centre
  const MM_MIN = 300, MM_MAX = 12500;
  let mmZoom = 4200, mmCenter = null;
  let borderWarnCd = 0;
  let vignetteT = 0;

  const elk = {
    x: -5, z: 9.5,
    y: hAt(-5, 9.5), gy: hAt(-5, 9.5),
    h: Math.PI * 0.55,
    vy: 0, sp: 0, ph: 0, idle: 0,
    swim: false,
    hp: 100, stam: 100,
    ramT: 0, ramCd: 0, bellowCd: 0,
    fikaT: 0,
    stepAccum: 0,
    wasAirborne: false,
    tranqSlow: 1,
  };

  let camYaw = elk.h + Math.PI, camPitch = 0.28, camDist = 10.5, actualCamDist = 10.5;
  let lastManualLook = 0;

  // ---------- Initialize Police & Wolves ----------
  function showEndScreen(kind, title, sub) {
    ended = true;
    if (chatOpen) closeChat(false);
    if (document.pointerLockElement === cv && document.exitPointerLock) {
      document.exitPointerLock();
    }
    endCard.className = 'card ' + kind;
    document.getElementById('end-title').textContent = title;
    document.getElementById('end-sub').textContent = sub;
    const st = POLICE.getStats();
    document.getElementById('st-apples').textContent = got + ' / ' + APPLE_GOAL;
    document.getElementById('st-chaos').textContent = st.chaos;
    document.getElementById('st-stars').textContent = st.maxStars + ' ★';
    document.getElementById('st-smashed').textContent = st.smashed + st.carsRammed + famCarsRammed;
    arrestBox.classList.remove('on');
    wolfWarn.classList.remove('on');
    if (stopBtn) stopBtn.classList.remove('on');
    if (stopPauseBtn) stopPauseBtn.style.display = 'none';
    if (endSaveBtn) endSaveBtn.style.display = got > 0 && typeof window.showWin === 'function' ? 'block' : 'none';
    endOv.classList.add('on');
  }

  function finishAndSave(allDone) {
    if (ended || !got) return;
    ended = true;
    paused = false;
    if (chatOpen) closeChat(false);
    if (document.pointerLockElement === cv && document.exitPointerLock) {
      document.exitPointerLock();
    }
    pauseOv.classList.remove('on');
    endOv.classList.remove('on');
    if (stopBtn) stopBtn.classList.remove('on');
    if (stopPauseBtn) stopPauseBtn.style.display = 'none';
    arrestBox.classList.remove('on');
    wolfWarn.classList.remove('on');
    if (typeof window.showWin === 'function') {
      window.showWin(Math.max(runT, got + 0.5), got, allDone);
    } else {
      showEndScreen('win', allDone ? 'BOLMSÖMÄSTARE!' : 'RUNDAN SPARAD', 'Äpplen ätna: ' + got + ' / ' + APPLE_GOAL);
    }
  }

  POLICE.init(Wd, models, hAt, BLD, collideTrees, ENG, AUDIO, {
    onSay: say,
    onStars: updateStarsUI,
    onChaos: (score) => {
      chaosVal.textContent = score;
      if (score > 0) chaosPill.classList.add('on');
    },
    onArrestProgress: (pct) => {
      arrestBox.classList.toggle('on', pct > 0.02 && !ended);
      arrestFill.style.width = Math.min(100, Math.round(pct * 100)) + '%';
    },
    onBusted: () => {
      showEndScreen('busted', 'GRIPEN', 'Ljungbypolisen fick tag på buset-älgen från Bolmsö! Ditt stångande har nått vägs ände.');
    },
    onDropLoot: (kind, x, z) => {
      spawnLoot(kind, x, z);
    },
    onCarAlarm: (x, z) => {
      const scared = WOLVES.scareFrom(x, z, 72, 20);
      if (scared > 0) say('Billarmet skrämde iväg ' + scared + (scared > 1 ? ' vargar' : ' varg') + ' i närheten!', 2500);
    },
  });

  WOLVES.init(Wd, models, hAt, BLD, collideTrees, ENG, AUDIO, {
    onSay: say,
    onBite: (dmg) => {
      elk.hp = Math.max(0, elk.hp - dmg);
      vignetteT = 0.45;
      say('En gråvarg bet dig! Galoppera, simma eller stånga den!', 2200);
      if (elk.hp <= 0 && !ended) {
        AUDIO.busted();
        showEndScreen('wolf', 'NEDLAGD', 'En varg ur flocken i de småländska skogarna tog dig. Håll utkik på skogsstigarna!');
      }
    },
  });

  function resetGame(lockNow = true) {
    ended = false;
    paused = false;
    if (chatOpen) closeChat(false);
    got = 0;
    runT = 0;
    lastSec = -1;
    if (tmEl) tmEl.textContent = '0:00';
    if (stopBtn) stopBtn.classList.remove('on');
    if (stopPauseBtn) stopPauseBtn.style.display = 'none';
    const winOv = document.getElementById('win');
    if (winOv) winOv.classList.remove('on');
    const saveBox = document.getElementById('saveBox');
    if (saveBox) saveBox.style.display = '';
    cntEl.textContent = '0';
    chaosVal.textContent = '0';
    chaosPill.classList.remove('on');
    for (let i = 0; i < APPLES.length; i++) APPLES[i].got = false;
    lootDrops.length = 0;
    elk.x = -5; elk.z = 9.5;
    elk.gy = hAt(-5, 9.5); elk.y = elk.gy;
    elk.h = Math.PI * 0.55; elk.vy = 0; elk.sp = 0; elk.ph = 0; elk.idle = 0;
    elk.swim = false; elk.hp = 100; elk.stam = 100; elk.winded = false; elk.gait = 'stand';
    if (BOATX) BOATX.reset();
    if (BARNX) BARNX.reset();
    if (FAMX) FAMX.reset();
    elk.ramT = 0; elk.ramCd = 0; elk.bellowCd = 0; elk.fikaT = 0; elk.tranqSlow = 1;
    if (fikaPill) fikaPill.classList.remove('on');
    if (chaseStatus) chaseStatus.className = '';
    camYaw = elk.h + Math.PI; camPitch = 0.28; camDist = 10.5; actualCamDist = 10.5;
    POLICE.reset(); famCarsRammed = 0;
    WOLVES.reset();
    updateStarsUI(0, false);
    arrestBox.classList.remove('on');
    wolfWarn.classList.remove('on');
    endOv.classList.remove('on');
    pauseOv.classList.remove('on');
    introOv.classList.remove('on');
    started = true;
    say('Utforska Bollstad, ät äpplen eller klicka/tryck F för att ställa till kaos!', 3200);
    if (lockNow && !isTouch && cv.requestPointerLock) {
      try { cv.requestPointerLock(); } catch (e) {}
    }
  }

  // ---------- Actions: Jump, Antler Ram, Bellow ----------
  function doJump() {
    if (!started || paused || ended) return;
    if (BARNX && BARNX.aboard) {
      BARNX.leave(elk);
      say('Du hoppade av traktorn.', 1600);
      return;
    }
    if (BOATX && BOATX.aboard) {
      BOATX.leave(elk);
      say(BOATX.state.tieBack ? 'Båten är förtöjd vid sin påle igen.' : 'Du klev ur båten.', 1800);
      return;
    }
    if (elk.y <= elk.gy + 0.08 && !elk.swim && elk.stam >= 8) {
      elk.vy = 6.6;
      elk.stam = Math.max(0, elk.stam - 8);
      AUDIO.jump();
    }
  }

  let famCarsRammed = 0;
  function doRam() {
    if (!started || paused || ended || elk.ramCd > 0) return;
    elk.ramT = 0.36;
    elk.ramCd = 0.62;
    NET.event('ram');
    if (!elk.swim) elk.sp = Math.max(elk.sp, 11.5);
    const pRes = POLICE.ram(elk.x, elk.z, elk.h, elk.sp);
    const wHit = WOLVES.ramCheck(elk.x, elk.z, elk.h);
    const fHit = FAMX && FAMX.ramCars ? FAMX.ramCars(elk.x, elk.z, elk.h, elk.sp) : null;
    if (fHit) {
      famCarsRammed++;
      AUDIO.smash('car'); AUDIO.carAlarm();
      POLICE.addHeat(30, 'Stångade ' + fHit.label + '!', fHit.x, fHit.z, 350);
    }
    if (!pRes.hit && !wHit && !fHit) {
      AUDIO.jump();
      ENG.particles.burst(elk.x + Math.sin(elk.h) * 1.8, elk.y + 1.2, elk.z + Math.cos(elk.h) * 1.8, 5, [0.75, 0.72, 0.62], 3.0, 0.14, 0.35, 9);
    }
  }

  function doBellow() {
    if (!started || paused || ended || elk.bellowCd > 0) return;
    elk.bellowCd = 2.6;
    AUDIO.bellow();
    NET.event('bellow');
    POLICE.bellow(elk.x, elk.z);
    WOLVES.alertNearby(elk.x, elk.z, 62);
    ENG.particles.burst(elk.x + Math.sin(elk.h) * 1.9, elk.y + 2.3, elk.z + Math.cos(elk.h) * 1.9, 8, [0.92, 0.96, 1.0], 2.5, 0.14, 0.5, -1);
    say('BUUUUAAAH! (Ditt älgvrål ekar över Bolmsö)', 1800);
  }

  // ---------- Pointer Lock & Input Handling ----------
  const K = {};
  let chatOpen = false, chatHadLock = false, voicePrompting = false;
  function clearKeys() { for (const k in K) K[k] = 0; }

  addEventListener('keydown', e => {
    if (chatOpen) {
      if (e.code === 'Escape') { e.preventDefault(); closeChat(false); }
      return;
    }
    const tgt = e.target;
    if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.tagName === 'SELECT' || tgt.isContentEditable)) return;
    if (SBX && SBX.active) { if (e.code === 'Escape') SBX.exit(); return; }
    if (BDX && BDX.active) { if (e.code === 'Escape') BDX.exit(); return; }
    if (RACEX && RACEX.active) {
      K[e.code] = 1;
      if (e.code === 'Escape') RACEX.exit();
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      return;
    }
    if (started && !paused && !ended && NET.online && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const onBtn = tgt && (tgt.tagName === 'BUTTON' || tgt.tagName === 'A');
      if ((e.code === 'KeyT' || (e.code === 'Enter' && !onBtn))) { e.preventDefault(); openChat(true); return; }
      if (e.code === 'KeyV' && !onBtn) { e.preventDefault(); toggleVoiceAction(); return; }
    }
    if (e.code === 'KeyJ' && !e.repeat) { applyXmas(!ENG.xmas, true); say(ENG.xmas ? 'God jul! Julläget är på.' : 'Julläget är av.', 1800); }
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'AltLeft', 'AltRight'].includes(e.code)) {
      if (started && !paused && !ended) e.preventDefault();
    }
    K[e.code] = 1;
    if (e.code === 'Space') doJump();
    else if (e.code === 'KeyF') doRam();
    else if (e.code === 'KeyQ') doBellow();
    else if (e.code === 'KeyM' || e.code === 'Tab') {
      if (started && !paused && !ended) {
        setMapBig(!mmBig);
      }
    } else if ((e.code === 'Equal' || e.code === 'NumpadAdd') && mmBig) {
      mmZoomBy(1 / 1.6);
    } else if ((e.code === 'Minus' || e.code === 'NumpadSubtract') && mmBig) {
      mmZoomBy(1.6);
    } else if (e.code === 'KeyR' && ended) {
      resetGame(true);
    } else if (e.code === 'Escape' && started && !ended) {
      // If pointer wasn't locked, Escape still toggles Pause cleanly
      if (!isLocked) {
        paused = !paused;
        pauseOv.classList.toggle('on', paused);
        if (paused) clearKeys();
      }
    }
  });
  addEventListener('keyup', e => { K[e.code] = 0; });
  addEventListener('blur', clearKeys);

  document.addEventListener('pointerlockchange', () => {
    isLocked = (document.pointerLockElement === cv);
    reticle.classList.toggle('on', isLocked);
    if (isLocked) {
      if (chatOpen) closeChat(false);
      paused = false;
      pauseOv.classList.remove('on');
    } else if (started && !ended && !isTouch && !chatOpen && !voicePrompting) {
      // User pressed Esc (or exited lock): release cursor cleanly & open pause menu
      paused = true;
      clearKeys();
      pauseOv.classList.add('on');
    }
  });

  // Mouse look when pointer-locked
  document.addEventListener('mousemove', e => {
    if (!isLocked || paused || ended) return;
    // Clamp extreme browser jump spikes on lock entry
    const dx = Math.max(-180, Math.min(180, e.movementX || 0));
    const dy = Math.max(-180, Math.min(180, e.movementY || 0));
    camYaw -= dx * 0.0024 * mouseSens;
    camPitch = Math.max(-0.08, Math.min(1.18, camPitch + dy * 0.0020 * mouseSens));
    lastManualLook = performance.now();
  });

  // Mouse clicks on canvas: lock cursor or antler ram / bellow when locked
  cv.addEventListener('mousedown', e => {
    if (isTouch) return;
    if (!started || ended) return;
    AUDIO.init();
    if (chatOpen) closeChat(false);
    if (!isLocked) {
      if (!paused && cv.requestPointerLock) {
        try { cv.requestPointerLock(); } catch (err) {}
      }
      return;
    }
    if (e.button === 0) doRam();
    else if (e.button === 2) doBellow();
  });
  cv.addEventListener('contextmenu', e => e.preventDefault());

  cv.addEventListener('wheel', e => {
    camDist = Math.max(4.5, Math.min(24, camDist * (1 + e.deltaY * 0.001)));
    e.preventDefault();
  }, { passive: false });

  // Prevent mobile double-tap-to-zoom & Safari pinch-zoom across canvas & non-interactive HUD
  let lastTouchEnd = 0;
  function isInteractiveTarget(t) {
    if (!t || !t.tagName) return false;
    if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'BUTTON' || t.tagName === 'A' || t.tagName === 'SELECT' || t.tagName === 'LABEL') return true;
    return typeof t.closest === 'function' && !!t.closest('button, input, textarea, a, select, #mp-chat, .mp-controls');
  }
  document.addEventListener('touchend', e => {
    if (isInteractiveTarget(e.target)) return;
    const now = Date.now();
    if (now - lastTouchEnd <= 320) e.preventDefault();
    lastTouchEnd = now;
  }, { passive: false });
  document.addEventListener('dblclick', e => {
    if (!isInteractiveTarget(e.target)) e.preventDefault();
  }, { passive: false });
  document.addEventListener('gesturestart', e => e.preventDefault(), { passive: false });
  document.addEventListener('gesturechange', e => e.preventDefault(), { passive: false });

  // Mobile Touch Controls (virtual left joystick + right orbit drag)
  let joy = null, jx = 0, jz = 0, drag = null;
  const jb = document.getElementById('joy'), jk = document.getElementById('knob');
  const touchHint = document.getElementById('touch-hint');
  cv.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') enableTouchMode();
    if (e.pointerType !== 'touch' && !isTouch) return;
    if (!started || paused || ended) return;
    if (chatOpen) { closeChat(false); return; }
    AUDIO.init();
    if (touchHint) touchHint.classList.add('hide');
    try { cv.setPointerCapture(e.pointerId); } catch (err) {}
    if (e.clientX < innerWidth * 0.45 && !joy) {
      joy = { id: e.pointerId, x: e.clientX, y: e.clientY };
      jb.style.display = 'block';
      jb.style.left = e.clientX + 'px';
      jb.style.top = e.clientY + 'px';
      jk.style.transform = 'translate(-50%,-50%)';
    } else if (!drag) {
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    }
  });
  cv.addEventListener('pointermove', e => {
    if (!started || paused || ended) return;
    if (joy && e.pointerId === joy.id) {
      let dx = e.clientX - joy.x, dy = e.clientY - joy.y;
      const l = Math.hypot(dx, dy), m = 55;
      if (l > m) { dx *= m / l; dy *= m / l; }
      jx = dx / m; jz = -dy / m;
      jk.style.transform = `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px))`;
    } else if (drag && e.pointerId === drag.id) {
      camYaw -= (e.clientX - drag.x) * 0.0075 * mouseSens;
      camPitch = Math.max(-0.04, Math.min(1.18, camPitch + (e.clientY - drag.y) * 0.005 * mouseSens));
      drag.x = e.clientX; drag.y = e.clientY;
      lastManualLook = performance.now();
    }
  });
  const endTouch = e => {
    if (joy && e.pointerId === joy.id) { joy = null; jx = jz = 0; jb.style.display = 'none'; }
    if (drag && e.pointerId === drag.id) drag = null;
  };
  cv.addEventListener('pointerup', endTouch);
  cv.addEventListener('pointercancel', endTouch);

  document.getElementById('jump').addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); AUDIO.init(); doJump(); });
  document.getElementById('bash').addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); AUDIO.init(); doRam(); });
  document.getElementById('bellow').addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); AUDIO.init(); doBellow(); });
  document.getElementById('zoom').addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); camDist = camDist > 13 ? 7 : (camDist > 8.5 ? 16 : 10.5); });
  const pauseBtn = document.getElementById('pause-btn');
  if (pauseBtn) {
    pauseBtn.addEventListener('pointerdown', e => {
      e.stopPropagation(); e.preventDefault();
      if (!started || ended) return;
      paused = !paused;
      joy = null; jx = jz = 0; drag = null; jb.style.display = 'none';
      pauseOv.classList.toggle('on', paused);
    });
  }
  // Big map: drag to pan, pinch / mouse wheel / + − buttons to zoom, tap to close, ◎ re-centres on the elk
  const mmPtrs = new Map();
  let mmMoved = false, mmPinch0 = 0, mmZoom0 = 0;
  const mmK = () => mm.width / Math.max(40, mm.clientWidth || mm.width);
  function mmButtons() {
    const W = mm.width, H = mm.height, r = 26, x = W - r - 12;
    return [{ id: 'in', x, y: H - r * 5.4 - 12, r }, { id: 'out', x, y: H - r * 3.2 - 12, r }, { id: 'me', x, y: H - r - 12, r }];
  }
  function mmZoomBy(f) { mmZoom = Math.max(MM_MIN, Math.min(MM_MAX, mmZoom * f)); }
  function setMapBig(b) {
    mmBig = b; mm.classList.toggle('big', b);
    if (!b) mmCenter = null;
  }
  mm.addEventListener('pointerdown', e => {
    e.stopPropagation(); e.preventDefault();
    if (!mmBig) { setMapBig(true); return; }
    const k = mmK(), cx = e.offsetX * k, cy = e.offsetY * k;
    for (const b of mmButtons()) {
      if (Math.hypot(cx - b.x, cy - b.y) < b.r + 8) {
        if (b.id === 'in') mmZoomBy(1 / 1.6); else if (b.id === 'out') mmZoomBy(1.6); else mmCenter = null;
        return;
      }
    }
    try { mm.setPointerCapture(e.pointerId); } catch (_) {}
    mmPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    mmMoved = mmPtrs.size > 1;
    if (mmPtrs.size === 2) {
      const [a, b] = [...mmPtrs.values()];
      mmPinch0 = Math.hypot(a.x - b.x, a.y - b.y) || 1; mmZoom0 = mmZoom;
    }
  });
  mm.addEventListener('pointermove', e => {
    const p = mmPtrs.get(e.pointerId);
    if (!p || !mmBig) return;
    e.preventDefault();
    if (mmPtrs.size === 1) {
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      if (!mmMoved && Math.hypot(dx, dy) < 6) return;
      mmMoved = true;
      const mPerPx = mmZoom / Math.max(40, mm.clientWidth);
      const c = mmCenter || { x: elk.x, z: elk.z };
      mmCenter = { x: c.x - dx * mPerPx, z: c.z - dy * mPerPx };
      p.x = e.clientX; p.y = e.clientY;
    } else {
      p.x = e.clientX; p.y = e.clientY;
      const [a, b] = [...mmPtrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      mmZoom = Math.max(MM_MIN, Math.min(MM_MAX, mmZoom0 * mmPinch0 / d));
    }
  });
  const mmUp = e => {
    if (!mmPtrs.has(e.pointerId)) return;
    mmPtrs.delete(e.pointerId);
    if (mmPtrs.size === 0 && !mmMoved && e.type === 'pointerup') setMapBig(false);
    if (mmPtrs.size === 1) mmMoved = true;
  };
  mm.addEventListener('pointerup', mmUp);
  mm.addEventListener('pointercancel', mmUp);
  mm.addEventListener('wheel', e => {
    e.preventDefault(); e.stopPropagation();
    if (!mmBig) return;
    mmZoomBy(Math.exp(e.deltaY * 0.0015));
  }, { passive: false });

  // UI Buttons
  document.getElementById('go').addEventListener('click', () => {
    AUDIO.init();
    started = true;
    startMultiplayer();
    if (FARMX) setTimeout(() => say('Traktorer kör förbi på stora vägen öster om Bollstad. Följ den gröna pilen på kartan och hoppa upp på hövagnen!', 5200), 7000);
    introOv.classList.remove('on');
    if (isTouch) {
      try { if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {}); } catch (e) {}
    } else if (cv.requestPointerLock) {
      try { cv.requestPointerLock(); } catch (e) {}
    }
    say(isTouch
      ? 'Ät ' + APPLE_GOAL + ' äpplen, eller tryck Stånga för att slå sönder saker och locka dit POLISEN!'
      : 'Ät ' + APPLE_GOAL + ' äpplen, eller klicka/tryck F för att slå sönder saker och locka dit POLISEN!', 3500);
  });

  document.getElementById('resume').addEventListener('click', () => {
    AUDIO.init();
    paused = false;
    pauseOv.classList.remove('on');
    if (!isTouch && cv.requestPointerLock) {
      try { cv.requestPointerLock(); } catch (e) {}
    }
  });
  document.getElementById('restart-p').addEventListener('click', () => { AUDIO.init(); resetGame(true); });
  document.getElementById('play-again').addEventListener('click', () => { AUDIO.init(); resetGame(true); });
  if (stopBtn) {
    stopBtn.addEventListener('pointerdown', e => e.stopPropagation());
    stopBtn.addEventListener('click', e => { e.stopPropagation(); finishAndSave(false); });
  }
  if (stopPauseBtn) {
    stopPauseBtn.addEventListener('click', () => finishAndSave(false));
  }
  if (endSaveBtn) {
    endSaveBtn.addEventListener('click', () => {
      endOv.classList.remove('on');
      if (typeof window.showWin === 'function') window.showWin(Math.max(runT, got + 0.5), got, false);
    });
  }

  const sensIn = document.getElementById('sens');
  const sensV = document.getElementById('sens-v');
  sensIn.addEventListener('input', () => {
    mouseSens = parseFloat(sensIn.value) || 1.0;
    sensV.textContent = mouseSens.toFixed(1) + '×';
  });
  const muteBtn = document.getElementById('mute-btn');
  muteBtn.addEventListener('click', () => {
    AUDIO.init();
    const next = !AUDIO.isMuted();
    AUDIO.setMuted(next);
    muteBtn.textContent = next ? 'Ljud: AV' : 'Ljud: PÅ';
  });

  // ---------- Movement & Collision ----------
  function move(dt) {
    elk.drivePose = null;
    elk.ramT = Math.max(0, elk.ramT - dt);
    elk.ramCd = Math.max(0, elk.ramCd - dt);
    elk.bellowCd = Math.max(0, elk.bellowCd - dt);
    if (elk.fikaT > 0) {
      elk.fikaT = Math.max(0, elk.fikaT - dt);
      elk.stam = 100; elk.winded = false;
      if (fikaPill) {
        fikaPill.classList.toggle('on', elk.fikaT > 0);
        if (fikaTEl) fikaTEl.textContent = Math.ceil(elk.fikaT) + 's';
      }
      if (elk.sp > 7 && Math.random() < dt * 14) {
        ENG.particles.spawn(elk.x, elk.y + 0.6, elk.z, (Math.random() - 0.5) * 1.5, 1.2, (Math.random() - 0.5) * 1.5, [1.0, 0.82, 0.24], 0.14, 0.45, 2);
      }
    } else if (fikaPill) {
      fikaPill.classList.remove('on');
    }
    borderWarnCd = Math.max(0, borderWarnCd - dt);
    vignetteT = Math.max(0, vignetteT - dt);
    vignette.classList.toggle('on', vignetteT > 0 || elk.hp < 35);

    // Passive slow health regen when not actively taking damage
    if (elk.hp > 0 && elk.hp < 100) elk.hp = Math.min(100, elk.hp + dt * 1.4);

    let ix = jx, iz = jz;
    if (K.KeyW || K.ArrowUp) iz += 1;
    if (K.KeyS || K.ArrowDown) iz -= 1;
    if (K.KeyA || K.ArrowLeft) ix -= 1;
    if (K.KeyD || K.ArrowRight) ix += 1;
    const rawLen = Math.hypot(ix, iz);
    if (rawLen > 1) { ix /= rawLen; iz /= rawLen; }

    // Gaits: walk (light stick push / Alt), trot (default long-distance pace, never tires),
    // gallop (Shift / stick pushed far) which spends stamina. Running out leaves the elk winded
    // until the bar has refilled to 30 %, so the sprint can't be feathered at zero.
    let mag = Math.min(1, Math.hypot(ix, iz));
    const wantGallop = ((K.ShiftLeft || K.ShiftRight) && mag > 0.1) || (joy && mag > 0.78);
    if (elk.winded && elk.stam >= 30) elk.winded = false;
    const canGallop = wantGallop && (elk.fikaT > 0 || (!elk.winded && elk.stam > 0)) && !elk.swim;
    let gait;
    if (canGallop) {
      gait = 'gallop';
      if (elk.fikaT <= 0) {
        elk.stam = Math.max(0, elk.stam - dt * 3.75);         // ~27 s of full gallop from a full bar
        if (elk.stam <= 0) { elk.winded = true; say('Andfådd! Trava för att hämta andan', 1600); }
      }
    } else {
      const walking = joy ? mag < 0.42 : (K.AltLeft || K.AltRight);
      gait = mag < 0.08 ? 'stand' : (walking ? 'walk' : 'trot');
      elk.stam = Math.min(100, elk.stam + dt * (gait === 'stand' ? 14 : gait === 'walk' ? 9 : 4));
    }
    elk.gait = gait;

    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
    const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    const mvx = fx * iz + rx * ix;
    const mvz = fz * iz + rz * ix;
    const ml = Math.hypot(mvx, mvz);

    // Check walkable decks (jetty, Bolmsöbron bridge, Bolmsöleden ferry pier) vs terrain height
    const deck = deckInfoAt(elk.x, elk.z, elk.y);
    const terrainH = hAt(elk.x, elk.z);
    elk.gy = deck ? Math.max(terrainH, deck.y) : terrainH;
    const depth = deck ? 0 : -terrainH;
    elk.swim = !deck && depth > 1.3;

    const surf = deck ? deck.surf : surfaceAt(elk.x, elk.z);
    const pathBoost = (surf === 'asphalt' || surf === 'gravel') ? 1.12 : 1.0;

    // Trot 7 m/s (25 km/h) can be held forever; gallop 17.3 m/s (62 km/h)
    let target = gait === 'stand' ? 0 : gait === 'walk' ? (joy ? Math.max(1.2, mag / 0.42 * 4.2) : 3.6)
      : gait === 'trot' ? 7.0 : 17.3;
    target *= pathBoost;
    if (elk.fikaT > 0) target *= 1.32;
    if (elk.swim) target *= 0.38;
    else if (depth > 0) target *= Math.max(0.45, 1 - depth * 0.35);
    if (elk.tranqSlow < 0.99) target *= elk.tranqSlow;

    elk.sp += (target - elk.sp) * Math.min(1, dt * (target > elk.sp ? 5.5 : 7.0));

    if (ml > 0.01) {
      const wantH = Math.atan2(mvx, mvz);
      let d = wantH - elk.h;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      elk.h += d * Math.min(1, dt * (elk.sp > 7 ? 6.5 : 10.0));
    }

    let nx = elk.x + Math.sin(elk.h) * elk.sp * dt;
    let nz = elk.z + Math.cos(elk.h) * elk.sp * dt;

    // Building OBB collisions + Full Island Landmark OBB colliders (Bolmsöbron barrier/rails, Ferry gate/hull, Church)
    for (let i = 0; i < BLD.length; i++) {
      const b = BLD[i];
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
    for (let i = 0; i < ISLAND_COLS.length; i++) {
      const b = ISLAND_COLS[i];
      const dx = nx - b.x, dz = nz - b.z;
      const u = dx * b.c + dz * b.s;
      const v = -dx * b.s + dz * b.c;
      const hw = b.hw + 0.55, hd = b.hd + 0.55;
      if (Math.abs(u) < hw && Math.abs(v) < hd) {
        const pu = hw - Math.abs(u), pv = hd - Math.abs(v);
        let U = u, V = v;
        if (pu < pv) U = (u >= 0 ? 1 : -1) * hw;
        else V = (v >= 0 ? 1 : -1) * hd;
        nx = b.x + U * b.c - V * b.s;
        nz = b.z + U * b.s + V * b.c;
        if (b.msg && borderWarnCd <= 0) {
          borderWarnCd = 3.2;
          say(b.msg, 2600);
        }
      }
    }

    // Tree trunk collisions
    if (FARMX) [nx, nz] = FARMX.pushOut(nx, nz);
    const trP = collideTrees(nx, nz, 0.55);
    nx = trP[0]; nz = trP[1];

    // Log piles & boat collisions
    for (let i = 0; i < logColliders.length; i++) {
      const lc = logColliders[i];
      const dx = nx - lc.x, dz = nz - lc.z, d = Math.hypot(dx, dz);
      if (d < lc.r && d > 0.001) { nx = lc.x + (dx / d) * lc.r; nz = lc.z + (dz / d) * lc.r; }
    }

    // Large mossy boulders collision
    const rkx = Math.floor(nx / 8), rkz = Math.floor(nz / 8);
    for (let a = -1; a <= 1; a++) {
      for (let c = -1; c <= 1; c++) {
        const L = rockHash.get((rkx + a) + ',' + (rkz + c));
        if (!L) continue;
        for (let i = 0; i < L.length; i++) {
          const rk = L[i];
          const dx = nx - rk[0], dz = nz - rk[1], rr = 0.72 * rk[2], d = Math.hypot(dx, dz);
          if (d < rr && d > 0.001) { nx = rk[0] + (dx / d) * rr; nz = rk[1] + (dz / d) * rr; }
        }
      }
    }

    // Police cruisers & intact parked cars / props collision
    const polP = POLICE.collide(nx, nz);
    nx = polP[0]; nz = polP[1];

    // Physical roadblock/closed-bridge barrier collisions
    for (let i = 0; i < BARRIERS.length; i++) {
      const br = BARRIERS[i];
      const dx = nx - br.x, dz = nz - br.z;
      const c = Math.cos(br.r), s = Math.sin(br.r);
      const u = dx * c - dz * s;
      const v = dx * s + dz * c;
      const hw = (br.w || 6) * 0.55, hd = 1.1;
      if (Math.abs(u) < hw && Math.abs(v) < hd) {
        const pu = hw - Math.abs(u), pv = hd - Math.abs(v);
        let U = u, V = v;
        if (pu < pv) U = (u >= 0 ? 1 : -1) * hw;
        else V = (v >= 0 ? 1 : -1) * hd;
        nx = br.x + U * c + V * s;
        nz = br.z - U * s + V * c;
        if (borderWarnCd <= 0) {
          borderWarnCd = 3.5;
          say('Här är vägen avstängd. Ta en annan väg runt.', 2400);
        }
      }
    }

    // 360-degree Lake Bolmen Deep-Water Current — the elk can't swim off Bolmsö; the ways off are the bridges and the ferry
    const deckNext = deckInfoAt(nx, nz, elk.y);
    const hNext = hAt(nx, nz);
    const nearOuterEdge = nx < PLAY.x0 + 42 || nx > PLAY.x1 - 42 || nz < PLAY.z0 + 42 || nz > PLAY.z1 - 42;
    // ...except out to the granite rocks off Bollstad, which you're welcome to swim to
    const nearLakeRock = LAKE_ROCKS.some(k => Math.hypot(nx - k.x, nz - k.z) < 80);
    // ...and out to the Coronet at her buoy (she is moored in deeper water), so you can always swim back aboard
    const nearCoronet = Math.hypot(nx - COR_AT.x, nz - COR_AT.z) < 32;
    if (!deckNext && !nearLakeRock && !nearCoronet && (hNext < -2.35 || (nearOuterEdge && hNext < -0.5))) {
      // Compute uphill gradient back toward Bolmsö shore (plus gentle nudge toward island interior)
      const eps = 6.0;
      let gx = hAt(nx + eps, nz) - hAt(nx - eps, nz);
      let gz = hAt(nx, nz + eps) - hAt(nx, nz - eps);
      let gl = Math.hypot(gx, gz);
      if (gl < 0.05) {
        gx = (ox + WM * 0.5) - nx;
        gz = (oz + HM * 0.5) - nz;
        gl = Math.hypot(gx, gz) || 1;
      }
      const push = (hNext < -2.7 ? 12.0 : 7.5) * dt;
      nx += (gx / gl) * push;
      nz += (gz / gl) * push;
      if (borderWarnCd <= 0) {
        borderWarnCd = 3.8;
        say('Djupa Bolmen! Strömmen är för stark att simma i. Ta bron eller färjan om du vill lämna ön.', 2600);
      }
    }

    const edgePad = Wd.play ? 2 : 10;
    if (Wd.play && (nx < PLAY.x0 + edgePad || nx > PLAY.x1 - edgePad || nz < PLAY.z0 + edgePad || nz > PLAY.z1 - edgePad) && borderWarnCd <= 0) {
      borderWarnCd = 3.8;
      say('Här tar kartan slut. Längre än så kommer du inte.', 2400);
    }
    nx = Math.max(PLAY.x0 + edgePad, Math.min(PLAY.x1 - edgePad, nx));
    nz = Math.max(PLAY.z0 + edgePad, Math.min(PLAY.z1 - edgePad, nz));

    if (Math.hypot(nx - elk.x, nz - elk.z) < elk.sp * dt * 0.25) elk.sp *= 0.88;
    elk.x = nx; elk.z = nz;

    const deck2 = deckInfoAt(nx, nz, elk.y);
    const h2 = hAt(nx, nz);
    elk.gy = deck2 ? Math.max(h2, deck2.y) : h2;
    elk.swim = !deck2 && -h2 > 1.3;
    const base = elk.swim ? -1.3 : elk.gy;

    elk.vy -= 17.5 * dt;
    elk.y += elk.vy * dt;
    if (elk.y <= base) {
      if (elk.wasAirborne && elk.vy < -3.5) {
        AUDIO.land(surf);
        const col = surf === 'water' ? [0.85, 0.94, 1.0] : (surf === 'gravel' ? [0.68, 0.62, 0.5] : [0.35, 0.52, 0.25]);
        ENG.particles.burst(elk.x, Math.max(0.05, elk.y + 0.1), elk.z, 7, col, 3.2, 0.15, 0.45, 10);
      }
      elk.y = base;
      elk.vy = 0;
      elk.wasAirborne = false;
    } else if (elk.y > base + 0.25) {
      elk.wasAirborne = true;
    }

    // Gait phase, hoofstep audio & movement dust/splash particles
    const dPh = dt * (elk.sp < 5 ? elk.sp * 2.1 : 6.2 + elk.sp * 0.78);
    elk.ph += dPh;
    elk.idle = elk.sp < 0.3 ? elk.idle + dt : 0;

    if (elk.sp > 0.7 && !elk.wasAirborne) {
      elk.stepAccum += dPh;
      const stepStride = elk.sp > 7 ? 2.8 : 3.2;
      if (elk.stepAccum >= stepStride) {
        elk.stepAccum -= stepStride;
        AUDIO.step(surf, elk.sp > 7.5);
        if (elk.swim || surf === 'water') {
          ENG.particles.burst(elk.x, 0.08, elk.z, 4, [0.85, 0.94, 1.0], 2.2, 0.14, 0.45, 7);
        } else if (elk.sp > 7.2) {
          const pCol = surf === 'gravel' ? [0.7, 0.64, 0.52] : (surf === 'asphalt' ? [0.55, 0.55, 0.56] : [0.38, 0.52, 0.28]);
          ENG.particles.burst(elk.x - Math.sin(elk.h) * 0.9, elk.gy + 0.12, elk.z - Math.cos(elk.h) * 0.9, 3, pCol, 2.0, 0.13, 0.4, 8);
        }
      }
    }

    // Gentle auto-follow camera ONLY on touch devices when not dragging (desktop pointer-lock stays fully under mouse control!)
    if (isTouch && ml > 0.01 && !drag && performance.now() - lastManualLook > 1800 && elk.sp > 1.5) {
      let d = elk.h + Math.PI - camYaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      camYaw += d * Math.min(1, dt * 1.4);
    }

    function collectApple(ax, az, isYard, customQuip) {
      got = Math.min(APPLE_GOAL, got + 1);
      cntEl.textContent = got;
      elk.hp = Math.min(100, elk.hp + 35);
      elk.stam = Math.min(100, elk.stam + 65);
      AUDIO.apple();
      ENG.particles.burst(ax, hAt(ax, az) + 1.5, az, 14, [0.92, 0.18, 0.12], 4.5, 0.16, 0.55, 11);
      ENG.particles.burst(ax, hAt(ax, az) + 1.6, az, 6, [0.35, 0.72, 0.22], 3.8, 0.14, 0.5, 9);
      const witnessed = isYard && POLICE.hasNearbyVillager && POLICE.hasNearbyVillager(ax, az, 36);
      if (witnessed) {
        POLICE.addHeat(22, 'Ertappad med att sno äpplen nära en bybo!', ax, az);
      }
      if (got < APPLE_GOAL) {
        if (stopBtn) stopBtn.classList.add('on');
        if (stopPauseBtn) stopPauseBtn.style.display = 'block';
      }
      if (got >= APPLE_GOAL) {
        AUDIO.victory();
        say(APPLE_GOAL + ' äpplen uppätna, rundan är klar! ' + (typeof window.fmt === 'function' ? window.fmt(runT) : ''), 2600);
        finishAndSave(true);
      } else {
        const quip = customQuip || (witnessed
          ? 'Sedd när du snodde äpplen nära en bybo! +Efterlyst'
          : (isYard ? 'Ett smygäpple från tomten!' : ['Mums!', 'Krasch!', 'Sött skogsäpple!', 'Ett till!'][got % 4]));
        say(quip + '  ' + got + ' / ' + APPLE_GOAL, 1700);
      }
    }

    // World apple pickups
    for (let i = 0; i < APPLES.length; i++) {
      const a = APPLES[i];
      if (!a.got && Math.hypot(a.x - elk.x, a.z - elk.z) < 2.5) {
        a.got = true;
        collectApple(a.x, a.z, a.yard, null);
      }
    }

    // Dynamic loot drops (Elk Tax apples & Fika Cinnamon Buns!)
    for (let i = lootDrops.length - 1; i >= 0; i--) {
      const d = lootDrops[i];
      d.age += dt;
      const gy = Math.max(0, hAt(d.x, d.z)) + 0.45;
      if (d.y > gy || d.vy > 0) {
        d.vy -= 15 * dt;
        d.x += d.vx * dt;
        d.z += d.vz * dt;
        d.y += d.vy * dt;
        if (d.y <= gy) {
          d.y = gy;
          d.vy *= -0.3;
          d.vx *= 0.5;
          d.vz *= 0.5;
          if (Math.abs(d.vy) < 0.8) { d.vy = 0; d.vx = 0; d.vz = 0; }
        }
      }
      if (d.age > 0.25 && Math.hypot(d.x - elk.x, d.z - elk.z) < 2.6) {
        lootDrops.splice(i, 1);
        if (d.kind === 'fika') {
          elk.fikaT = 14.0;
          elk.stam = 100; elk.winded = false;
          elk.hp = Math.min(100, elk.hp + 25);
          AUDIO.fika();
          ENG.particles.burst(d.x, d.y + 0.6, d.z, 18, [0.98, 0.78, 0.24], 5.2, 0.18, 0.65, 8);
          say('FIKA: KANELBULLE! 14 s turbogalopp och obegränsad ork!', 2600);
        } else {
          collectApple(d.x, d.z, false, 'Älgskatt-äpple! +1');
        }
      }
    }

    // Check Viking Stone Sanctuaries (instant Wanted clear!)
    POLICE.trySanctuary(elk.x, elk.z, SANCTUARIES);

    // Update HUD bars
    hpBar.style.width = Math.round(elk.hp) + '%';
    hpBar.classList.toggle('low', elk.hp < 40);
    stamBar.style.width = Math.round(elk.stam) + '%';
    stamBar.classList.toggle('winded', !!elk.winded);
    stamBar.classList.toggle('low', !elk.winded && elk.stam < 25 && elk.gait === 'gallop');
    const gl = elk.fikaT > 0 ? 'Turbo' : elk.winded ? 'Andfådd' : elk.swim ? 'Simmar'
      : ({ gallop: 'Galopp', trot: 'Trav', walk: 'Skritt', stand: 'Vila', row: 'Ror', motor: 'Motor' })[elk.gait] || '';
    if (gaitEl.textContent !== gl) gaitEl.textContent = gl;
  }

  // ---------- Spring-Arm Camera Collision (No Disappearing Trees!) ----------
  function computeCamera(dt) {
    const tgt = [elk.x, elk.y + 2.35, elk.z];
    const dirX = Math.sin(camYaw) * Math.cos(camPitch);
    const dirY = Math.sin(camPitch);
    const dirZ = Math.cos(camYaw) * Math.cos(camPitch);

    let maxD = camDist;
    // Ray-march 14 samples along camera arm against buildings, tree trunks, and ground!
    const steps = 14;
    for (let s = 2; s <= steps; s++) {
      const d = (s / steps) * camDist;
      const px = tgt[0] + dirX * d;
      const py = tgt[1] + dirY * d;
      const pz = tgt[2] + dirZ * d;

      // Ground clearance check
      const gh = Math.max(hAt(px, pz), 0) + 0.65;
      if (py < gh) {
        maxD = Math.min(maxD, Math.max(3.2, d - 0.8));
        break;
      }

      // Building & tall landmark OBB check
      let hitSolid = false;
      for (let i = 0; i < BLD.length; i++) {
        const b = BLD[i];
        const dx = px - b.x, dz = pz - b.z;
        const u = dx * b.c + dz * b.s;
        const v = -dx * b.s + dz * b.c;
        if (Math.abs(u) < b.hw + 0.45 && Math.abs(v) < b.hd + 0.45 && py < hAt(b.x, b.z) + (b.h || 4) + 2.5) {
          maxD = Math.min(maxD, Math.max(3.0, d - 0.9));
          hitSolid = true;
          break;
        }
      }
      if (!hitSolid) {
        for (let i = 0; i < ISLAND_COLS.length; i++) {
          const b = ISLAND_COLS[i];
          if ((b.h || 0) < 2.5) continue;
          const dx = px - b.x, dz = pz - b.z;
          const u = dx * b.c + dz * b.s;
          const v = -dx * b.s + dz * b.c;
          if (Math.abs(u) < b.hw + 0.45 && Math.abs(v) < b.hd + 0.45 && py < hAt(b.x, b.z) + b.h + 2.0) {
            maxD = Math.min(maxD, Math.max(3.0, d - 0.9));
            hitSolid = true;
            break;
          }
        }
      }
      if (hitSolid) break;

      // Tree trunk spring-arm pull-in (trees STAY visible, camera gently pulls closer if directly blocked by a trunk!)
      const kx = Math.floor(px / 6), kz = Math.floor(pz / 6);
      for (let a = -1; a <= 1 && !hitSolid; a++) {
        for (let c = -1; c <= 1 && !hitSolid; c++) {
          const L = TH.get((kx + a) + ',' + (kz + c));
          if (!L) continue;
          for (let i = 0; i < L.length; i++) {
            const t = L[i];
            if (Math.hypot(px - t[0], pz - t[1]) < 0.85) {
              maxD = Math.min(maxD, Math.max(3.6, d - 0.8));
              hitSolid = true;
              break;
            }
          }
        }
      }
      if (hitSolid) break;
    }

    const rate = maxD < actualCamDist ? 14.0 : 4.5;
    actualCamDist += (maxD - actualCamDist) * Math.min(1, dt * rate);

    const eye = [
      tgt[0] + dirX * actualCamDist,
      Math.max(tgt[1] + dirY * actualCamDist, Math.max(hAt(tgt[0] + dirX * actualCamDist, tgt[2] + dirZ * actualCamDist), 0) + 0.75),
      tgt[2] + dirZ * actualCamDist,
    ];
    if (window.__camLook) return { tgt: window.__camLook.tgt.slice(), eye: window.__camLook.eye.slice() };   // test hook
    if (BDX && BDX.onTerrace && TERRACE_INFO) return { tgt: TERRACE_INFO.tgt.slice(), eye: TERRACE_INFO.eye.slice() };   // bird watching from the terrace
    return { tgt, eye };
  }

  // ---------- Draw Elk ----------
  // ---------- The elk: skinned moose model (src/skin.js) with procedural gaits on top of its idle clip ----------
  const ELKR = SKIN.rig(SKDATA.elk), ELKI = SKIN.instance(ELKR, null), ELKP = SKIN.pose(ELKR), ELKIDLE = SKIN.clip(SKDATA.elk.clips.idle);
  const ELK_S = 1.55;            // model is 0.94 m to the hip joints; the game's elk stands about 1.45 m there
  let elkTex = null, elkSkinT = -1;
  { const im = new Image(); im.onload = () => { elkTex = ENG.modelTex(im); }; im.src = SKDATA.elk.tex; }
  const EJ = n => ELKR.ji[n];
  const ELEGS = [
    { hip: EJ('L_F_hip_JNT_029'), knee: EJ('L_F_knee_JNT_030'), ank: EJ('L_F_ankle_JNT_031'), front: true, left: true },
    { hip: EJ('R_F_hip_JNT_035'), knee: EJ('R_F_knee_JNT_036'), ank: EJ('R_F_ankle_JNT_037'), front: true, left: false },
    { hip: EJ('L_B_hip_JNT_010'), knee: EJ('L_B_knee_JNT_011'), ank: EJ('L_B_ankle_JNT_012'), front: false, left: true },
    { hip: EJ('R_B_hip_JNT_016'), knee: EJ('R_B_knee_JNT_017'), ank: EJ('R_B_ankle_JNT_02'), front: false, left: false },
  ];
  const ENECK = [EJ('neck01_JNT_025'), EJ('neck02_JNT_026'), EJ('neck03_JNT_027')];
  const ETAIL = EJ('tail01_JNT_07');
  // leg phase offsets (fraction of a stride): lateral walk, diagonal trot, rotary gallop
  const GAIT_OFF = { walk: [0, 0.5, 0.75, 0.25], trot: [0, 0.5, 0.5, 0], gallop: [0, 0.12, 0.55, 0.68] };

  function poseElk(elk) {
    const P = ELKP, t = performance.now() / 1000;
    SKIN.rest(ELKR, P);
    const driving = elk.drivePose && (elk !== window.__elk || (BARNX && BARNX.aboard));
    const a = Math.min(1, elk.sp / 4.5);
    if (!driving) SKIN.play(P, ELKIDLE, t, Math.max(0, 1 - a * 1.6));
    const rot = (j, ang) => SKIN.rot(P, j, 0, 0, 1, ang);   // local z: + swings the hoof back / dips the head
    if (driving) {
      const w = elk.drivePose.wheel || 0;
      for (const L of ELEGS) {
        if (L.front) { rot(L.hip, -1.25 + (L.left ? 1 : -1) * w * 0.18); rot(L.knee, 0.9); }
        else { rot(L.hip, -1.35); rot(L.knee, -1.1); }
      }
      rot(ENECK[0], -0.25); rot(ENECK[1], 0.35 + Math.sin(t * 3) * 0.03);
      return;
    }
    const gallop = elk.sp > 7.6, swim = elk.swim;
    const gait = gallop ? 'gallop' : elk.sp > 3.2 ? 'trot' : 'walk';
    const amp = swim ? 0.62 : gallop ? 0.72 : gait === 'trot' ? 0.5 : 0.36 * a;
    const air = elk.wasAirborne && !swim;
    ELEGS.forEach((L, i) => {
      if (air) { rot(L.hip, L.front ? -0.55 : 0.45); rot(L.knee, L.front ? 1.1 : -0.9); return; }
      if (amp < 0.01) return;
      const p = elk.ph + GAIT_OFF[gait][i] * Math.PI * 2;
      const hip = -Math.sin(p) * amp;                 // negative = leg reaching forward
      const lift = Math.max(0, Math.cos(p));          // swing phase: hoof travelling forward
      rot(L.hip, hip + (L.front ? 0 : 0.05));
      rot(L.knee, (L.front ? 1 : -1) * lift * amp * (swim ? 1.5 : 1.35));
      rot(L.ank, (L.front ? 1 : -1) * lift * amp * 0.5);
    });
    const graze = Math.min(1, Math.max(0, elk.idle - 3) * 0.6);
    const ramLunge = elk.ramT > 0 ? Math.sin((elk.ramT / 0.36) * Math.PI) : 0;
    const nod = Math.sin(elk.ph * 2) * 0.05 * a;
    rot(ENECK[0], graze * 0.75 + ramLunge * 0.45 + (gallop ? -0.12 : 0) + (swim ? -0.35 : 0));
    rot(ENECK[1], graze * 0.45 + ramLunge * 0.25 + nod);
    rot(ENECK[2], graze * 0.2 + nod * 0.5);
    if (ETAIL !== undefined) SKIN.rot(P, ETAIL, 1, 0, 0, Math.sin(t * 2.3) * 0.15);
  }

  // ---------- Multiplayer: other players' elks, text chat & experimental proximity voice ----------
  const mpRow = document.getElementById('mp-row'), mpName = document.getElementById('mp-name'), mpNote = document.getElementById('mp-note');
  const mpPill = document.getElementById('mp-pill');
  const mpControls = document.getElementById('mp-controls');
  const mpChatBtn = document.getElementById('mp-chat-btn');
  const mpVoiceBtn = document.getElementById('mp-voice-btn');
  const mpVoiceLeave = document.getElementById('mp-voice-leave');
  const mpChat = document.getElementById('mp-chat');
  const mpChatLog = document.getElementById('mp-chat-log');
  const mpChatForm = document.getElementById('mp-chat-form');
  const mpChatIn = document.getElementById('mp-chat-in');
  const mpKeys = document.getElementById('mp-keys');
  const mpVoicePauseRow = document.getElementById('mp-voice-pause-row');
  const mpVoicePauseBtn = document.getElementById('mp-voice-pause-btn');
  let mpChatFadeT = null, mpWelcomeShown = false, mpPillTxt = '';

  if (NET.enabled && mpRow) {
    try { mpName.value = localStorage.getItem('elkName') || ''; } catch (e) {}
    mpName.addEventListener('keydown', e => e.stopPropagation());
    mpName.addEventListener('keyup', e => e.stopPropagation());
    mpName.addEventListener('click', e => e.stopPropagation());
    NET.peek().then(n => {
      if (n === null) return;   // server not reachable: single player, nothing to show
      mpRow.style.display = '';
      mpNote.textContent = n === 0 ? 'Ingen annan älg är ute just nu.' : n === 1 ? '1 älg till är ute på Bolmsö just nu.' : n + ' älgar till är ute på Bolmsö just nu.';
    });
  }
  function startMultiplayer() {
    if (!NET.enabled) return;
    let n = mpName ? mpName.value.trim().slice(0, 16) : '';
    if (!n) { try { n = localStorage.getItem('elkName') || ''; } catch (e) {} }
    if (mpName && mpName.value.trim()) { try { localStorage.setItem('elkName', n); } catch (e) {} }
    NET.start(n || 'Anonym älg');
  }

  function bumpChatFade() {
    if (!mpChat) return;
    mpChat.classList.remove('idle');
    clearTimeout(mpChatFadeT);
    mpChatFadeT = setTimeout(() => {
      if (!chatOpen && mpChat) mpChat.classList.add('idle');
    }, 8000);
  }
  function syncMuteButtons(playerId) {
    if (!mpChatLog) return;
    const mutedNow = NET.isPlayerMuted(playerId);
    const btns = mpChatLog.querySelectorAll('button.mp-mute[data-pid="' + playerId + '"]');
    for (const b of btns) b.textContent = mutedNow ? 'Avtysta' : 'Tysta';
  }
  function toggleMutePlayer(playerId, name) {
    if (!playerId) return;
    const next = !NET.isPlayerMuted(playerId);
    NET.mutePlayer(playerId, next);
    syncMuteButtons(playerId);
    appendChatMsg(null, next
      ? ('Du tystade ' + name + ' (chatt och röst).')
      : ('Du avtystade ' + name + '.'), 'sys');
  }
  function appendChatMsg(who, text, kind, senderId) {
    if (!mpChatLog || !text) return;
    const row = document.createElement('div');
    row.className = 'mp-msg' + (kind ? ' ' + kind : '');
    if (who) {
      const sp = document.createElement('span');
      sp.className = 'mp-who';
      sp.textContent = who + ':';
      row.appendChild(sp);
      row.appendChild(document.createTextNode(text));
      if (senderId && kind !== 'self') {
        const mb = document.createElement('button');
        mb.type = 'button';
        mb.className = 'mp-mute';
        mb.dataset.pid = String(senderId);
        mb.textContent = NET.isPlayerMuted(senderId) ? 'Avtysta' : 'Tysta';
        mb.title = 'Tysta eller avtysta spelarens chatt och röst';
        mb.addEventListener('pointerdown', e => e.stopPropagation());
        mb.addEventListener('mousedown', e => e.preventDefault());
        mb.addEventListener('click', e => { e.stopPropagation(); toggleMutePlayer(senderId, who); });
        row.appendChild(mb);
      }
    } else {
      row.textContent = text;
    }
    mpChatLog.appendChild(row);
    while (mpChatLog.children.length > 30) mpChatLog.removeChild(mpChatLog.firstChild);
    mpChatLog.scrollTop = mpChatLog.scrollHeight;
    bumpChatFade();
  }
  function openChat(syncFocus) {
    if (!NET.online || !started || paused || ended || chatOpen || !mpChat || !mpChatIn) return;
    chatHadLock = isLocked;
    chatOpen = true;
    clearKeys();
    joy = null; jx = jz = 0; drag = null;
    if (jb) jb.style.display = 'none';
    if (document.pointerLockElement === cv && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch (e) {}
    }
    mpChatIn.placeholder = isTouch ? 'Skriv till andra älgar…' : 'Skriv till andra älgar… (Esc stänger)';
    mpChat.classList.add('open');
    mpChat.classList.remove('idle');
    clearTimeout(mpChatFadeT);
    // Focus synchronously inside the tap/key gesture so mobile Safari opens the virtual keyboard.
    if (syncFocus) mpChatIn.focus();
    else setTimeout(() => { if (chatOpen && mpChatIn) mpChatIn.focus(); }, 0);
  }
  function closeChat(relock) {
    if (!chatOpen) return;
    const shouldRelock = relock && chatHadLock && !isTouch && !paused && !ended;
    chatOpen = false;
    chatHadLock = false;
    if (mpChat) mpChat.classList.remove('open');
    if (mpChatIn) mpChatIn.blur();
    bumpChatFade();
    if (shouldRelock && cv.requestPointerLock) {
      try {
        const p = cv.requestPointerLock();
        if (p && p.catch) p.catch(() => {});
      } catch (e) {}
    }
  }
  function renderVoiceUi(st) {
    if (!mpVoiceBtn) return;
    if (!st.supported) {
      mpVoiceBtn.textContent = 'Röst (beta): Stöds ej';
      mpVoiceBtn.classList.remove('on', 'muted', 'speaking');
      if (mpVoiceLeave) mpVoiceLeave.classList.remove('on');
      if (mpVoicePauseBtn) mpVoicePauseBtn.textContent = 'Röstchatt stöds ej';
      return;
    }
    if (st.joining) {
      mpVoiceBtn.textContent = 'Röst (beta): Startar…';
      mpVoiceBtn.classList.remove('on', 'muted', 'speaking');
      if (mpVoiceLeave) mpVoiceLeave.classList.remove('on');
      if (mpVoicePauseBtn) mpVoicePauseBtn.textContent = 'Startar röstchatt…';
      return;
    }
    if (!st.active) {
      mpVoiceBtn.textContent = 'Röst (beta): Av';
      mpVoiceBtn.classList.remove('on', 'muted', 'speaking');
      if (mpVoiceLeave) mpVoiceLeave.classList.remove('on');
      if (mpVoicePauseBtn) mpVoicePauseBtn.textContent = 'Gå med i röstchatt';
    } else if (st.muted) {
      mpVoiceBtn.textContent = 'Röst (beta): Mikrofon av';
      mpVoiceBtn.classList.remove('on', 'speaking');
      mpVoiceBtn.classList.add('muted');
      if (mpVoiceLeave) mpVoiceLeave.classList.add('on');
      if (mpVoicePauseBtn) mpVoicePauseBtn.textContent = 'Lämna röstchatten';
    } else {
      const cnt = st.connectedCount || st.peerCount || 0;
      mpVoiceBtn.textContent = cnt > 0 ? 'Röst (beta): På (' + cnt + ')' : 'Röst (beta): På';
      mpVoiceBtn.classList.add('on');
      mpVoiceBtn.classList.remove('muted');
      mpVoiceBtn.classList.toggle('speaking', !!st.speaking);
      if (mpVoiceLeave) mpVoiceLeave.classList.add('on');
      if (mpVoicePauseBtn) mpVoicePauseBtn.textContent = 'Lämna röstchatten';
    }
  }
  function toggleVoiceAction() {
    if (!NET.online || typeof VOICE === 'undefined') return;
    AUDIO.init();
    if (!VOICE.active) {
      // Release pointer lock before requesting microphone permission so the browser prompt is clickable.
      if (!isTouch && document.pointerLockElement === cv && document.exitPointerLock) {
        voicePrompting = true;
        try { document.exitPointerLock(); } catch (e) {}
      }
      say('Startar röstchatt (beta) – andra röstspelare i närheten kan se din IP-adress.', 3600);
      VOICE.join().then(res => {
        voicePrompting = false;
        if (!res || !res.ok) {
          say((res && res.reason) || 'Kunde inte starta röstchatten.', 3200);
        } else {
          say(isTouch
            ? 'Röstchatt (beta) på! Hörs inom 85 m. Hörlurar rekommenderas.'
            : 'Röstchatt (beta) på! Hörs inom 85 m (tryck V för mikrofon av). Hörlurar rekommenderas.', 3400);
          appendChatMsg(null, 'Du gick med i röstchatten (beta, hörs inom 85 m). Andra röstspelare i närheten kan se din IP-adress. Hörlurar rekommenderas mot eko.', 'sys');
        }
      });
    } else {
      VOICE.toggleMute();
      say(VOICE.muted ? 'Mikrofon av.' : 'Mikrofon på.', 1400);
    }
  }
  function leaveVoiceAction() {
    if (typeof VOICE !== 'undefined' && (VOICE.active || VOICE.joining)) {
      VOICE.leave();
      say('Röstchatten är avstängd.', 1800);
      appendChatMsg(null, 'Du lämnade röstchatten.', 'sys');
    }
  }
  function syncMpOnlineUi(online) {
    if (mpControls) mpControls.classList.toggle('on', online);
    if (mpChat) mpChat.classList.toggle('on', online);
    if (mpKeys) mpKeys.style.display = online ? '' : 'none';
    if (mpVoicePauseRow) mpVoicePauseRow.style.display = online ? '' : 'none';
    if (!online) {
      voicePrompting = false;
      if (chatOpen) closeChat(false);
      mpWelcomeShown = false;
      if (mpPill) { mpPill.style.display = 'none'; mpPillTxt = ''; }
    } else if (!mpWelcomeShown) {
      mpWelcomeShown = true;
      appendChatMsg(null, isTouch
        ? 'Ansluten till Bolmsö! Tryck Chatt eller Röst (beta).'
        : 'Ansluten till Bolmsö! Tryck T för chatt eller V för röstchatt (beta).', 'sys');
    }
  }

  if (mpChatForm && mpChatIn) {
    mpChatForm.addEventListener('submit', e => {
      e.preventDefault();
      const txt = mpChatIn.value.trim();
      if (txt) {
        if (!NET.sendChat(txt)) {
          say('Kunde inte skicka – inte ansluten till servern.', 2400);
          return;
        }
      }
      mpChatIn.value = '';
      closeChat(true);
    });
    mpChatIn.addEventListener('keydown', e => {
      if (e.code === 'Escape') { e.preventDefault(); closeChat(false); }
      e.stopPropagation();
    });
    mpChatIn.addEventListener('keyup', e => e.stopPropagation());
    mpChatIn.addEventListener('pointerdown', e => e.stopPropagation());
    mpChatIn.addEventListener('mousedown', e => e.stopPropagation());
  }
  // Close chat when tapping/clicking anywhere outside the chat box (safe on iOS Safari where tapping Skicka/Tysta blurs the input without focusing the button).
  document.addEventListener('pointerdown', e => {
    if (!chatOpen) return;
    const t = e.target;
    if (mpChat && mpChat.contains(t)) return;
    if (mpChatBtn && mpChatBtn.contains(t)) return;
    closeChat(false);
  }, true);
  if (mpChat) {
    mpChat.addEventListener('pointerdown', e => { if (chatOpen) e.stopPropagation(); });
    mpChat.addEventListener('mousedown', e => { if (chatOpen) e.stopPropagation(); });
  }
  if (mpChatBtn) {
    mpChatBtn.addEventListener('pointerdown', e => e.stopPropagation());
    mpChatBtn.addEventListener('mousedown', e => e.stopPropagation());
    mpChatBtn.addEventListener('click', e => {
      e.stopPropagation();
      if (chatOpen) closeChat(false);
      else openChat(true);
    });
  }
  if (mpVoiceBtn) {
    mpVoiceBtn.addEventListener('pointerdown', e => e.stopPropagation());
    mpVoiceBtn.addEventListener('mousedown', e => e.stopPropagation());
    mpVoiceBtn.addEventListener('click', e => { e.stopPropagation(); toggleVoiceAction(); });
  }
  if (mpVoiceLeave) {
    mpVoiceLeave.addEventListener('pointerdown', e => e.stopPropagation());
    mpVoiceLeave.addEventListener('mousedown', e => e.stopPropagation());
    mpVoiceLeave.addEventListener('click', e => { e.stopPropagation(); leaveVoiceAction(); });
  }
  if (mpVoicePauseBtn) {
    mpVoicePauseBtn.addEventListener('click', e => {
      e.stopPropagation();
      if (typeof VOICE !== 'undefined' && (VOICE.active || VOICE.joining)) leaveVoiceAction();
      else toggleVoiceAction();
    });
  }

  NET.on('status', syncMpOnlineUi);
  NET.on('chat', m => appendChatMsg(m.name, m.text, m.self ? 'self' : '', m.n));
  NET.on('chat_err', code => {
    say(code === 'rate' ? 'Skriv lite lugnare i chatten.' : 'Meddelandet kunde inte skickas.', 2200);
  });
  NET.on('join', (n, o) => appendChatMsg(null, ((o && o.name) || 'En älg') + ' anslöt till Bolmsö.', 'sys'));
  NET.on('leave', (n, o) => appendChatMsg(null, ((o && o.name) || 'En älg') + ' lämnade Bolmsö.', 'sys'));
  if (typeof VOICE !== 'undefined') {
    VOICE.onState(renderVoiceUi);
    VOICE.onNotice(msg => say(msg, 3200));
    renderVoiceUi({ supported: VOICE.supported, active: VOICE.active, joining: VOICE.joining, muted: VOICE.muted, speaking: VOICE.speaking, peerCount: VOICE.peerCount, connectedCount: VOICE.connectedCount });
  }
  NET.on('event', (k, o) => {
    const s = o.st;
    if (!s || s.away || k !== 'bellow') return;
    const d = Math.hypot(s.x - elk.x, s.z - elk.z);
    if (d < 90) AUDIO.bellow();
    if (d < 250) ENG.particles.burst(s.x + Math.sin(s.h) * 1.9, s.y + 2.3, s.z + Math.cos(s.h) * 1.9, 8, [0.92, 0.96, 1.0], 2.5, 0.14, 0.5, -1);
  });
  function netTick(dt) {
    const away = !started || ended || (SBX && SBX.active) || (BDX && BDX.active && !BDX.onTerrace) || (RACEX && RACEX.active);
    if (started && !ended) {
      const seat = !!(elk.drivePose && BARNX && BARNX.aboard);
      NET.send(elk, (elk.swim ? NET.F_SWIM : 0) | (elk.wasAirborne ? NET.F_AIR : 0) | (seat ? NET.F_DRIVE | NET.F_SEAT : 0) | (away ? NET.F_AWAY : 0));
      if (away) NET.placeTags(null, null, 0, 0, true);
    }
    NET.update(dt);
    if (typeof VOICE !== 'undefined') VOICE.update(elk, camYaw, away);
    if (mpPill) {
      const c = NET.count;
      const t = NET.online ? (c === 1 ? '1 älg online' : c + ' älgar online') : '';
      if (t !== mpPillTxt) { mpPillTxt = t; mpPill.textContent = t; mpPill.style.display = t ? '' : 'none'; }
    }
  }
  const MP_MAX_DRAWN = 15;
  function drawOtherElks(tgt) {
    if (!NET.others.size) return;
    const list = [];
    for (const o of NET.others.values()) {
      const s = o.st;
      if (!s || s.away) continue;
      const d = Math.hypot(s.x - tgt[0], s.z - tgt[2]);
      if (d < 400) list.push([d, o]);
    }
    if (!list.length) return;
    list.sort((a, b) => a[0] - b[0]);
    const now = performance.now();
    for (let i = 0; i < Math.min(MP_MAX_DRAWN, list.length); i++) {
      const [d, o] = list[i], s = o.st;
      if (!o.inst) o.inst = SKIN.instance(ELKR, null);
      // Far elks are re-posed less often; it doesn't show at a distance
      if (now - o.skinT > (d < 60 ? 30 : 90)) { poseElk(s); SKIN.skin(o.inst, ELKP); o.skinT = now; }
      let M;
      if (s.seat) M = M4.ch(M4.T(s.x, s.y, s.z), M4.RY(s.h), M4.RX(-0.62), M4.T(0, -1.45, 0.82), M4.S(ELK_S, ELK_S, ELK_S));
      else {
        const gallop = s.sp > 7.6, a = Math.min(1, s.sp / 4.5);
        const bob = gallop ? Math.abs(Math.sin(s.ph)) * 0.13 : Math.sin(s.ph * 2) * 0.03 * a;
        const lunge = s.ramT > 0 ? Math.sin((s.ramT / 0.36) * Math.PI) : 0;
        const pitch = (gallop ? Math.sin(s.ph) * 0.05 : 0) + lunge * 0.12;
        M = M4.ch(M4.T(s.x, s.y + bob, s.z), M4.RY(s.h), M4.RX(pitch), M4.S(ELK_S, ELK_S, ELK_S));
      }
      drawElkMesh(M, o.inst);
    }
    elkSkinT = -1;   // ELKP was reused for the others: re-pose the player's own elk next frame
  }

  function drawElk() {
    const now = performance.now();
    const dbg = window.__elkDbg;   // test hook: {sp, ph, swim, air, idle} freezes the pose for screenshots
    const st = dbg ? { sp: dbg.sp, ph: dbg.ph, swim: !!dbg.swim, wasAirborne: !!dbg.air, idle: dbg.idle || 0, ramT: 0, drivePose: dbg.drive ? { wheel: dbg.wheel || 0 } : null } : elk;
    if (dbg) elkSkinT = -1;
    if (now - elkSkinT > 6) { poseElk(st); SKIN.skin(ELKI, ELKP); elkSkinT = now; }
    ENG.bindModelTex(elkTex || SKIN.whiteTex());
    if (elk.drivePose && BARNX && BARNX.aboard) {
      // Sitting up on the tractor seat like a person: hips on the seat, body leaning back, front hooves on the wheel
      const S = M4.ch(M4.T(elk.x, elk.y, elk.z), M4.RY(elk.h), M4.RX(-0.62), M4.T(0, -1.45, 0.82), M4.S(ELK_S, ELK_S, ELK_S));
      drawElkMesh(S);
      return;
    }
    const gallop = elk.sp > 7.6;
    const a = Math.min(1, elk.sp / 4.5);
    const bob = gallop ? Math.abs(Math.sin(elk.ph)) * 0.13 : Math.sin(elk.ph * 2) * 0.03 * a;
    const ramLunge = elk.ramT > 0 ? Math.sin((elk.ramT / 0.36) * Math.PI) : 0;
    const pitch = (gallop ? Math.sin(elk.ph) * 0.05 : 0) + ramLunge * 0.12;
    const E = M4.ch(M4.T(elk.x, elk.y + bob, elk.z), M4.RY(elk.h), M4.RX(pitch), M4.S(ELK_S, ELK_S, ELK_S));
    drawElkMesh(E);
  }

  // ---------- Christmas mode: the elk becomes an illuminated gold-wire sculpture covered in warm-white LEDs ----------
  let XM = null;
  function xmasInit() {
    const R = ELKR, n = R.nI, idx = R.idx;
    SKIN.rest(R, ELKP); SKIN.skin(ELKI, ELKP); elkSkinT = -1;
    const rp = ELKI.sp.slice();                       // rest-pose positions: the wire lattice is laid out in these
    let ymax = 0, xmax = 0;
    for (let v = 0; v < R.nV; v++) { ymax = Math.max(ymax, rp[v * 3 + 1]); xmax = Math.max(xmax, Math.abs(rp[v * 3])); }
    const head = EJ('neck02_JNT_026');
    const antler = v => R.jnt[v * 4] === head && R.wgt[v * 4] > 200 && rp[v * 3 + 1] > ymax * 0.8 && Math.abs(rp[v * 3]) > xmax * 0.22;
    const buf = new Float32Array(n * 11);
    for (let k = 0; k < n; k++) {
      const v = idx[k], o = k * 11;
      buf[o + 6] = rp[v * 3]; buf[o + 7] = rp[v * 3 + 1]; buf[o + 8] = rp[v * 3 + 2];
      buf[o + 9] = 0; buf[o + 10] = 0;
    }
    // whole triangles in the antler palms are filled gold
    for (let t = 0; t < n / 3; t++) {
      const s = antler(idx[t * 3]) && antler(idx[t * 3 + 1]) && antler(idx[t * 3 + 2]) ? 1 : 0;
      for (let c = 0; c < 3; c++) buf[(t * 3 + c) * 11 + 9] = s;
    }
    // LEDs spread evenly over the surface (area-weighted), a few more along the antler rims
    const nT = n / 3, cum = new Float32Array(nT);
    let tot = 0;
    for (let t = 0; t < nT; t++) {
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
      const ux = rp[b] - rp[a], uy = rp[b + 1] - rp[a + 1], uz = rp[b + 2] - rp[a + 2];
      const vx = rp[c] - rp[a], vy = rp[c + 1] - rp[a + 1], vz = rp[c + 2] - rp[a + 2];
      tot += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * 0.5 * (buf[t * 33 + 9] ? 0.5 : 1);
      cum[t] = tot;
    }
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const N = gfxMobile ? 2200 : 3600, led = [];
    for (let i = 0; i < N; i++) {
      const r = rnd() * tot;
      let lo = 0, hi = nT - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < r) lo = m + 1; else hi = m; }
      let u = rnd(), w = rnd();
      if (u + w > 1) { u = 1 - u; w = 1 - w; }
      if (buf[lo * 33 + 9]) { if (rnd() < 0.5) u = 1 - w; }   // antlers: push towards an edge so the rims sparkle
      led.push(idx[lo * 3], idx[lo * 3 + 1], idx[lo * 3 + 2], u, w);
    }
    XM = { buf, ms: ENG.dynMesh(n), led: Float32Array.from(led), N };
    window.__xm = XM;
  }
  const SNOW = Array.from({ length: gfxMobile ? 500 : 900 }, (_, i) => [Math.random() * 60 - 30, Math.random() * 24, Math.random() * 60 - 30, 0.6 + Math.random() * 0.6, Math.random() * 6.28]);
  let snowT = performance.now();
  function drawSnow(eye) {
    const now = performance.now(), dt = Math.min(0.1, (now - snowT) / 1000); snowT = now;
    for (const s of SNOW) {
      s[1] -= s[3] * dt; s[4] += dt * 0.9;
      if (s[1] < 0) { s[1] += 24; s[0] = Math.random() * 60 - 30; s[2] = Math.random() * 60 - 30; }
      let x = s[0] + Math.sin(s[4]) * 0.3, z = s[2] + Math.cos(s[4] * 0.8) * 0.3;
      // wrap the flakes in a box that follows the camera
      x = ((x - eye[0]) % 60 + 90) % 60 - 30 + eye[0]; z = ((z - eye[2]) % 60 + 90) % 60 - 30 + eye[2];
      ENG.glow(x, eye[1] - 8 + s[1], z, 0.035, 0.32, 0.34, 0.4);
    }
  }
  // Draw the elk mesh with model matrix M: the normal textured moose, or the Christmas light sculpture
  function drawElkMesh(M, I = ELKI) {
    if (!ENG.xmas) { ENG.bindModelTex(elkTex || SKIN.whiteTex()); ENG.draw(I.ms, M, 6); return; }
    if (!XM) xmasInit();
    const src = I.buf, dst = XM.buf, n = ELKR.nI;
    for (let k = 0; k < n; k++) { const o = k * 11; for (let c = 0; c < 6; c++) dst[o + c] = src[o + c]; }
    ENG.updateMesh(XM.ms, dst, n);
    ENG.setCull(false); ENG.draw(XM.ms, M, 8); ENG.setCull(true);
    const sp = I.sp, L = XM.led, sc = Math.cbrt(Math.abs(M[0] * (M[5] * M[10] - M[6] * M[9]) - M[4] * (M[1] * M[10] - M[2] * M[9]) + M[8] * (M[1] * M[6] - M[2] * M[5])));
    const rad = 0.024 * sc / ELK_S * 1.55;
    for (let i = 0; i < XM.N; i++) {
      const a = L[i * 5] * 3, b = L[i * 5 + 1] * 3, c = L[i * 5 + 2] * 3, u = L[i * 5 + 3], w = L[i * 5 + 4], t = 1 - u - w;
      const x = sp[a] * t + sp[b] * u + sp[c] * w, y = sp[a + 1] * t + sp[b + 1] * u + sp[c + 1] * w, z = sp[a + 2] * t + sp[b + 2] * u + sp[c + 2] * w;
      ENG.glow(M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14],
        rad * 1.15, 1.0, 0.84, 0.55);
    }
  }
  window.__drawSnow = drawSnow;

  // The elk sitting at a helm (the Coronet's flybridge): M is the seat; wheel -1..1
  let seatSkinT = -1;
  function drawElkSeated(M, wheel) {
    const now = performance.now();
    if (now - seatSkinT > 6) { poseElk({ sp: 0, ph: 0, swim: false, wasAirborne: false, idle: 0, ramT: 0, drivePose: { wheel } }); SKIN.skin(ELKI, ELKP); seatSkinT = now; elkSkinT = -1; }
    drawElkMesh(M4.ch(M, M4.RX(-0.62), M4.T(0, -1.45, 0.82), M4.S(ELK_S, ELK_S, ELK_S)));
  }

  // ---------- The Coronet 32 Oceanfarer moored in the small bay north of Hjärtsvik (the race minigame) ----------
  const COR_AT = { x: 75, z: -520, h: -Math.PI / 2 };
  const corB = Wd.stream && typeof CORONET !== 'undefined' ? CORONET.build(ENG) : null;
  const corBuoy = (() => {
    const g = new Geo();
    g.sph(M4.T(0, 0.15, 0), 0.42, 14, 8, [0.95, 0.95, 0.93]);
    g.sph(M4.ch(M4.T(0, 0.38, 0), M4.S(1, 0.5, 1)), 0.3, 12, 5, [0.85, 0.12, 0.1]);
    g.cyl(M4.T(0, 0.62, 0), 0.03, 0.03, 0.2, 6, [0.7, 0.7, 0.7]);
    return ENG.mesh(g);
  })();
  const corRope = (() => { const g = new Geo(); g.box(M4.T(0, 0, 0.5), 0.03, 0.03, 1, [0.85, 0.8, 0.65]); return ENG.mesh(g); })();
  let corArmed = true;
  function corMatrix() {
    const t = performance.now() / 1000;
    return M4.ch(M4.T(COR_AT.x, Math.sin(t * 1.1) * 0.05, COR_AT.z), M4.RY(COR_AT.h + Math.sin(t * 0.13) * 0.06), M4.RZ(Math.sin(t * 0.9) * 0.015), M4.RX(Math.sin(t * 0.7) * 0.008));
  }
  function drawMoored(eye) {
    if (!corB || Math.hypot(eye[0] - COR_AT.x, eye[2] - COR_AT.z) > 900) return;
    const M = corMatrix();
    CORONET.draw(ENG, corB, M);
    const bow = [M[0] * 0 + M[8] * 5.3 + M[12], M[9] * 5.3 + M[13] + 0.6, M[10] * 5.3 + M[14]];
    const by = [COR_AT.x + Math.sin(COR_AT.h) * 11, 0, COR_AT.z + Math.cos(COR_AT.h) * 11];
    ENG.draw(corBuoy, M4.T(by[0], Math.sin(performance.now() / 700) * 0.05, by[2]));
    const dx = by[0] - bow[0], dy = by[1] + 0.4 - bow[1], dz = by[2] - bow[2], L = Math.hypot(dx, dy, dz);
    ENG.draw(corRope, M4.ch(M4.T(...bow), M4.RY(Math.atan2(dx, dz)), M4.RX(-Math.atan2(dy, Math.hypot(dx, dz))), M4.S(1, 1, L)));
  }
  const RACEX = corB && typeof RACE !== 'undefined' ? RACE.create(ENG, {
    skyMesh, waterMesh, models, say, K,
    audioIdle: dt => AUDIO.update(dt, { speed: 0, swim: false, nearestSirenDist: 999, sirenActive: false, heliDist: 999, heliActive: false, inForest: false }),
    drawElkSeated,
  }) : null;
  window.__race = RACEX;

  // ---------- Skip-Bo with Alva and Jonathan inside house 10 (Åsa and Oskar's house) ----------
  const H10 = Wd.family && Wd.family.upper ? (() => {
    const [hx, hz] = Wd.family.upper;
    let best = null, bd = 1e9;
    for (const b of BLD) { const d = Math.hypot(b.x - hx, b.z - hz); if (d < bd && b.hw * b.hd > 12) { bd = d; best = b; } }
    return bd < 25 ? best : null;
  })() : null;
  let sbArmed = true, sbBack = null;
  const SBX = H10 && typeof SKIPBO !== 'undefined' ? SKIPBO.create({ say, onExit: () => {
    if (sbBack) { elk.x = sbBack[0]; elk.z = sbBack[1]; elk.y = Math.max(hAt(elk.x, elk.z), elk.y); elk.vy = 0; elk.h += Math.PI; }
    clearKeys();
    say('Ute från Gärdstorp igen. Alva och Jonathan blandar redan inför nästa parti.', 3200);
  } }) : null;
  window.__skipbo = SBX;
  window.__h10 = (x, z) => H10 ? h10Dist(x, z) : null;
  function h10Dist(x, z) {   // distance from a point to house 10's walls (negative inside)
    const b = H10, dx = x - b.x, dz = z - b.z, u = dx * b.c + dz * b.s, v = -dx * b.s + dz * b.c;
    const ox = Math.abs(u) - b.hw, oz = Math.abs(v) - b.hd;
    return Math.max(ox, oz) > 0 ? Math.hypot(Math.max(ox, 0), Math.max(oz, 0)) : Math.max(ox, oz);
  }

  // ---------- Stylized GTA Minimap ----------
  const mapImg = new Image();
  function drawMap(T) {
    const W = mm.width, H = mm.height;
    if (!mapImg.complete) return;
    let P;
    if (Wd.stream) {
      // Whole Bolmsö is 18 km long: show a window around the elk (tap the map for a wider view)
      const viewW = mmBig ? mmZoom : 900, viewH = viewW * H / W;
      const cen = mmBig && mmCenter ? mmCenter : { x: elk.x, z: elk.z };
      const vx0 = cen.x - viewW / 2, vz0 = cen.z - viewH / 2;
      const iw = mapImg.naturalWidth, ih = mapImg.naturalHeight;
      mx.fillStyle = '#76aad6';
      mx.fillRect(0, 0, W, H);
      mx.drawImage(mapImg, ((vx0 - ox) / WM) * iw, ((vz0 - oz) / HM) * ih, (viewW / WM) * iw, (viewH / HM) * ih, 0, 0, W, H);
      P = (x, z) => [((x - vx0) / viewW) * W, ((z - vz0) / viewH) * H];
      if (FARMX) FARMX.minimap(P, mx, mmBig, W, H, elk.x, elk.z, W / Math.max(40, mm.clientWidth || W));
      if (FAMX) FAMX.minimap(P, mx, mmBig, W / Math.max(40, mm.clientWidth || W));
      if (SVX) SVX.minimap(P, mx, mmBig, W / Math.max(40, mm.clientWidth || W));
      if (BARNX) BARNX.minimap(P, mx, mmBig, W / Math.max(40, mm.clientWidth || W));
      if (corB) {
        const [cx, cy] = P(COR_AT.x, COR_AT.z), k = W / Math.max(40, mm.clientWidth || W);
        mx.fillStyle = '#fff'; mx.strokeStyle = '#123'; mx.lineWidth = 1.5 * k;
        mx.beginPath(); mx.ellipse(cx, cy, 6 * k, 2.6 * k, 0, 0, 7); mx.fill(); mx.stroke();
        if (mmBig) { mx.font = `${Math.round(11 * k)}px system-ui`; mx.fillStyle = '#fff'; mx.fillText('Coronetracet', cx + 8 * k, cy + 4 * k); }
      }
      if (TANNX) {
        const [tx2, ty2] = P(TANNX.at[0], TANNX.at[1]), k = W / Math.max(40, mm.clientWidth || W);
        mx.fillStyle = '#e3000b'; mx.strokeStyle = '#fff'; mx.lineWidth = 1.5 * k;
        mx.beginPath(); mx.arc(tx2, ty2, 4.5 * k, 0, 7); mx.fill(); mx.stroke();
        if (mmBig) { mx.font = `${Math.round(11 * k)}px system-ui`; mx.fillStyle = '#fff'; mx.fillText('ICA To Go · Qstar', tx2 + 7 * k, ty2 + 4 * k); }
      }
      if (FERRYRUN) {
        const [fx2, fy2] = P(FERRYRUN.st.x, FERRYRUN.st.z), k = W / Math.max(40, mm.clientWidth || W);
        mx.fillStyle = '#f2c21c'; mx.strokeStyle = '#123'; mx.lineWidth = 1.5 * k;
        mx.fillRect(fx2 - 4 * k, fy2 - 4 * k, 8 * k, 8 * k); mx.strokeRect(fx2 - 4 * k, fy2 - 4 * k, 8 * k, 8 * k);
        if (mmBig) { mx.font = `${Math.round(11 * k)}px system-ui`; mx.fillStyle = '#fff'; mx.fillText('Färjan Bolmsöleden', fx2 + 7 * k, fy2 + 4 * k); }
      }
      if (BDX && TERRACE_INFO) {
        const [bx, by] = P(TERRACE_INFO.door[0], TERRACE_INFO.door[1]), k = W / Math.max(40, mm.clientWidth || W);
        mx.fillStyle = '#3f7a4a'; mx.strokeStyle = '#fff'; mx.lineWidth = 1.5 * k;
        mx.beginPath(); mx.arc(bx, by, 4 * k, 0, 7); mx.fill(); mx.stroke();
        if (mmBig) { mx.font = `${Math.round(11 * k)}px system-ui`; mx.fillStyle = '#fff'; mx.fillText('Fågelrummet', bx + 7 * k, by + 4 * k); }
      }
      if (SBX && H10) {
        const [hx, hy] = P(H10.x, H10.z), k = W / Math.max(40, mm.clientWidth || W);
        mx.fillStyle = '#fff'; mx.strokeStyle = '#c62828'; mx.lineWidth = 1.5 * k;
        mx.fillRect(hx - 4 * k, hy - 5.5 * k, 8 * k, 11 * k); mx.strokeRect(hx - 4 * k, hy - 5.5 * k, 8 * k, 11 * k);
        if (mmBig) { mx.font = `${Math.round(11 * k)}px system-ui`; mx.fillStyle = '#fff'; mx.fillText('Gärdstorp', hx + 7 * k, hy + 4 * k); }
      }
    } else {
      mx.drawImage(mapImg, 0, 0, W, H);
      P = (x, z) => [((x - ox) / WM) * W, ((z - oz) / HM) * H];
    }

    // Remaining apples (golden dots; orange ring for yard/orchard apples)
    for (let i = 0; i < APPLES.length; i++) {
      const a = APPLES[i];
      if (a.got) continue;
      const [x, y] = P(a.x, a.z);
      mx.fillStyle = a.yard ? '#ff6a3a' : '#ffd23a';
      mx.strokeStyle = '#4a1200';
      mx.lineWidth = 1.2;
      mx.beginPath();
      mx.arc(x, y, mmBig ? 4.2 : 3.2, 0, 7);
      mx.fill();
      mx.stroke();
    }

    // Nearest remaining apple: arrow on the map edge when it's outside the view
    {
      let best = null, bd = Infinity;
      for (const a of APPLES) {
        if (a.got) continue;
        const d = Math.hypot(a.x - elk.x, a.z - elk.z);
        if (d < bd) { bd = d; best = a; }
      }
      if (best) {
        const [ax, ay] = P(best.x, best.z), [ex, ey] = P(elk.x, elk.z);
        const m = 14;
        if (ax < m || ay < m || ax > W - m || ay > H - m) {
          const dx = ax - ex, dy = ay - ey;
          const cx = W / 2, cy = H / 2;
          const t = Math.min(Math.abs((W / 2 - m) / (dx || 1e-6)), Math.abs((H / 2 - m) / (dy || 1e-6)));
          const qx = cx + dx * t, qy = cy + dy * t, ang = Math.atan2(dy, dx);
          const s = mmBig ? 13 : 11;
          mx.save(); mx.translate(qx, qy); mx.rotate(ang);
          mx.fillStyle = '#ffd23a'; mx.strokeStyle = '#4a1200'; mx.lineWidth = 2;
          mx.beginPath(); mx.moveTo(s, 0); mx.lineTo(-s * 0.7, -s * 0.7); mx.lineTo(-s * 0.35, 0); mx.lineTo(-s * 0.7, s * 0.7); mx.closePath();
          mx.fill(); mx.stroke(); mx.restore();
          const label = bd > 950 ? (bd / 1000).toFixed(1) + ' km' : Math.round(bd) + ' m';
          mx.font = `700 ${mmBig ? 17 : 15}px system-ui,sans-serif`;
          mx.textAlign = 'center'; mx.textBaseline = 'middle';
          const lx = Math.max(30, Math.min(W - 30, qx - Math.cos(ang) * 30)), ly = Math.max(14, Math.min(H - 14, qy - Math.sin(ang) * 24));
          mx.lineWidth = 3.5; mx.strokeStyle = '#000a'; mx.strokeText('🍎 ' + label, lx, ly);
          mx.fillStyle = '#fff'; mx.fillText('🍎 ' + label, lx, ly);
        }
      }
    }

    // Home pin
    const [hx, hy] = P(0, 0);
    mx.fillStyle = '#e0332a';
    mx.strokeStyle = '#fff';
    mx.lineWidth = 1.5;
    mx.beginPath();
    mx.arc(hx, hy, mmBig ? 5.2 : 4.0, 0, 7);
    mx.fill();
    mx.stroke();

    // Nearby/chasing wolves (orange-red diamond)
    const wList = WOLVES.getMinimapWolves(elk.x, elk.z);
    for (let i = 0; i < wList.length; i++) {
      const [wx, wy] = P(wList[i].x, wList[i].z);
      mx.fillStyle = wList[i].chasing ? '#ff3b30' : '#ff9f43';
      mx.strokeStyle = '#111';
      mx.lineWidth = 1.2;
      const r = mmBig ? 5.5 : 4.5;
      mx.beginPath();
      mx.moveTo(wx, wy - r); mx.lineTo(wx + r, wy); mx.lineTo(wx, wy + r); mx.lineTo(wx - r, wy);
      mx.closePath();
      mx.fill(); mx.stroke();
    }

    // Viking Stone Sanctuaries (emerald diamond-ring icons on radar!)
    for (let i = 0; i < SANCTUARIES.length; i++) {
      const [sx, sy] = P(SANCTUARIES[i].x, SANCTUARIES[i].z);
      mx.fillStyle = '#10b981';
      mx.strokeStyle = '#ffffff';
      mx.lineWidth = 1.6;
      const r = mmBig ? 6.2 : 4.8;
      mx.beginPath();
      mx.arc(sx, sy, r, 0, 7);
      mx.fill();
      mx.stroke();
      if (mmBig) { const k = W / Math.max(40, mm.clientWidth || W); mx.font = `${Math.round(11 * k)}px system-ui`; mx.fillStyle = '#fff'; mx.fillText('Skeppsättning', sx + 7 * k, sy + 4 * k); }
    }

    // Dynamic loot drops (bright pulsing gold/cyan blips!)
    for (let i = 0; i < lootDrops.length; i++) {
      const d = lootDrops[i];
      const [lx, ly] = P(d.x, d.z);
      mx.fillStyle = d.kind === 'fika' ? '#ffcf33' : '#ff4757';
      mx.strokeStyle = '#fff';
      mx.lineWidth = 1.4;
      mx.beginPath();
      mx.arc(lx, ly, mmBig ? 4.8 : 3.8, 0, 7);
      mx.fill();
      mx.stroke();
    }

    // Other players' elks (white dots with a dark ring; names on the big map)
    for (const o of NET.others.values()) {
      const s = o.st;
      if (!s || s.away) continue;
      const [ox2, oy2] = P(s.x, s.z);
      mx.fillStyle = '#ffffff';
      mx.strokeStyle = '#3a1d5c';
      mx.lineWidth = 2;
      mx.beginPath();
      mx.arc(ox2, oy2, mmBig ? 5 : 3.8, 0, 7);
      mx.fill();
      mx.stroke();
      if (mmBig) {
        mx.font = '600 12px system-ui'; mx.lineWidth = 3; mx.strokeStyle = '#000a'; mx.strokeText(o.name, ox2 + 7, oy2 + 4);
        mx.fillStyle = '#fff'; mx.fillText(o.name, ox2 + 7, oy2 + 4);
      }
    }

    // Untaxed villagers on radar (warm amber dots — rob them for +2 apples & Fika Turbo!)
    const pe = POLICE.getMinimapEntities();
    if (pe.villagers) {
      for (let i = 0; i < pe.villagers.length; i++) {
        const [vx, vy] = P(pe.villagers[i].x, pe.villagers[i].z);
        mx.fillStyle = '#fbbf24';
        mx.strokeStyle = '#3b2400';
        mx.lineWidth = 1.1;
        mx.beginPath();
        mx.arc(vx, vy, mmBig ? 3.8 : 2.8, 0, 7);
        mx.fill();
        mx.stroke();
      }
    }

    // GTA flashing Police Cars, Officers & Helicopter blips + DIRECTIONAL VISION CONES!
    const flash = Math.floor(T * 6) % 2 === 0;
    const polCol = flash ? '#ff2a2a' : '#2b82ff';
    const coneCol = flash ? 'rgba(255,60,50,0.22)' : 'rgba(50,140,255,0.22)';
    const pxPerM = W / WM;
    const drawVisionCone = (wx, wz, heading, rangeM, col) => {
      const [cx, cy] = P(wx, wz);
      const radPx = rangeM * pxPerM;
      mx.save();
      mx.translate(cx, cy);
      // World forward (sin h, cos h) -> canvas angle atan2(cos h, sin h) = PI/2 - h
      const ang = Math.PI * 0.5 - (heading || 0);
      mx.fillStyle = col;
      mx.beginPath();
      mx.moveTo(0, 0);
      mx.arc(0, 0, radPx, ang - 1.05, ang + 1.05);
      mx.closePath();
      mx.fill();
      mx.restore();
    };
    for (let i = 0; i < pe.cars.length; i++) {
      drawVisionCone(pe.cars[i].x, pe.cars[i].z, pe.cars[i].h, 42, coneCol);
    }
    for (let i = 0; i < pe.officers.length; i++) {
      drawVisionCone(pe.officers[i].x, pe.officers[i].z, pe.officers[i].h, 32, pe.officers[i].ranger ? 'rgba(255,155,30,0.24)' : coneCol);
    }
    if (pe.heli && pe.heli.spotX !== undefined) {
      const [sx, sy] = P(pe.heli.spotX, pe.heli.spotZ);
      mx.fillStyle = 'rgba(255,250,190,0.34)';
      mx.strokeStyle = 'rgba(255,245,140,0.85)';
      mx.lineWidth = 1.2;
      mx.beginPath();
      mx.arc(sx, sy, 10.5 * pxPerM, 0, 7);
      mx.fill();
      mx.stroke();
    }
    if (pe.alarm) {
      const [ax, ay] = P(pe.alarm.x, pe.alarm.z);
      mx.strokeStyle = '#ffcf33';
      mx.lineWidth = 1.6;
      mx.beginPath();
      mx.arc(ax, ay, (6 + ((T * 16) % 10)), 0, 7);
      mx.stroke();
    }
    for (let i = 0; i < pe.cars.length; i++) {
      const [px, py] = P(pe.cars[i].x, pe.cars[i].z);
      mx.fillStyle = polCol;
      mx.strokeStyle = '#fff';
      mx.lineWidth = 1.5;
      mx.beginPath();
      mx.arc(px, py, mmBig ? 5.5 : 4.5, 0, 7);
      mx.fill(); mx.stroke();
    }
    for (let i = 0; i < pe.officers.length; i++) {
      const [px, py] = P(pe.officers[i].x, pe.officers[i].z);
      mx.fillStyle = pe.officers[i].ranger ? '#ff9900' : polCol;
      mx.beginPath();
      mx.arc(px, py, mmBig ? 3.5 : 2.8, 0, 7);
      mx.fill();
    }
    if (pe.heli) {
      const [px, py] = P(pe.heli.x, pe.heli.z);
      mx.strokeStyle = '#fff';
      mx.fillStyle = polCol;
      mx.lineWidth = 2;
      mx.beginPath();
      mx.arc(px, py, mmBig ? 7 : 5.5, 0, 7);
      mx.fill(); mx.stroke();
    }

    // Elk player chevron + subtle camera view cone
    const [ex, ey] = P(elk.x, elk.z);
    mx.save();
    mx.translate(ex, ey);
    // Camera cone
    mx.save();
    mx.rotate(-camYaw);
    mx.fillStyle = 'rgba(255,255,255,0.22)';
    mx.beginPath();
    mx.moveTo(0, 0);
    mx.arc(0, 0, mmBig ? 32 : 24, -Math.PI * 0.72, -Math.PI * 0.28);
    mx.closePath();
    mx.fill();
    mx.restore();
    // Elk arrow
    mx.rotate(-elk.h + Math.PI);
    mx.fillStyle = '#fff';
    mx.strokeStyle = '#000';
    mx.lineWidth = 1.8;
    const s = mmBig ? 9.5 : 7.5;
    mx.beginPath();
    mx.moveTo(0, -s); mx.lineTo(s * 0.7, s * 0.7); mx.lineTo(0, s * 0.35); mx.lineTo(-s * 0.7, s * 0.7);
    mx.closePath();
    mx.stroke(); mx.fill();
    mx.restore();

    if (mmBig && Wd.stream) {
      // zoom buttons and a scale bar
      mx.textAlign = 'center'; mx.textBaseline = 'middle';
      for (const b of mmButtons()) {
        mx.fillStyle = 'rgba(20,28,24,0.78)'; mx.strokeStyle = '#fff'; mx.lineWidth = 2;
        mx.beginPath(); mx.arc(b.x, b.y, b.r, 0, 7); mx.fill(); mx.stroke();
        mx.fillStyle = '#fff'; mx.font = '700 30px system-ui,sans-serif';
        mx.fillText(b.id === 'in' ? '+' : b.id === 'out' ? '−' : '◎', b.x, b.y + 1);
      }
      const mPerPx = mmZoom / W;
      const nice = [50, 100, 200, 500, 1000, 2000, 5000].find(v => v / mPerPx > 70) || 5000;
      const bw = nice / mPerPx, bx = 14, by = H - 22;
      mx.fillStyle = 'rgba(20,28,24,0.7)'; mx.fillRect(bx - 6, by - 24, bw + 12, 34);
      mx.strokeStyle = '#fff'; mx.lineWidth = 3;
      mx.beginPath(); mx.moveTo(bx, by - 4); mx.lineTo(bx, by + 2); mx.lineTo(bx + bw, by + 2); mx.lineTo(bx + bw, by - 4); mx.stroke();
      mx.fillStyle = '#fff'; mx.font = '700 15px system-ui,sans-serif';
      mx.fillText(nice >= 1000 ? nice / 1000 + ' km' : nice + ' m', bx + bw / 2, by - 13);
    }
  }

  // ---------- Main Loop (Fixed dt<=0 bug & proper CULL_FACE!) ----------
  let t0 = performance.now(), T = 0, fpsA = 60;
  let lastPolState = { spotOn: false, spotPos: [0, 30, 0], spotDir: [0, -1, 0], nearestSirenDist: 999, sirenActive: false, heliDist: 999, heliActive: false };

  function frame(now) {
    const rawDt = (now - t0) / 1000;
    t0 = now;
    const dt = (rawDt > 0 && rawDt < 0.5) ? Math.min(0.05, rawDt) : 0.016;
    if (!paused) T += dt;
    fpsA = fpsA * 0.95 + 0.05 / Math.max(0.004, dt);
    netTick(dt);
    if (SBX && SBX.active) { requestAnimationFrame(frame); return; }   // the card table covers the screen; the world waits
    if (BDX && BDX.active && !BDX.onTerrace) {   // inside Urban's bird room
      if (ROOMX && ROOMX.active) { const dpr = Math.min(devicePixelRatio || 1, fpsA < 34 ? 1.0 : 1.5); ROOMX.frame(dt, Math.max(1, Math.round(cv.clientWidth * dpr)), Math.max(1, Math.round(cv.clientHeight * dpr)), T); }
      requestAnimationFrame(frame); return;
    }
    if (BDX && BDX.onTerrace) BDX.frame(dt);
    if (RACEX && RACEX.active) {
      const dpr = Math.min(devicePixelRatio || 1, fpsA < 34 ? 1.0 : 1.5);
      RACEX.frame(dt, Math.max(1, Math.round(cv.clientWidth * dpr)), Math.max(1, Math.round(cv.clientHeight * dpr)), T);
      requestAnimationFrame(frame);
      return;
    }

    // Tractors drive; an elk standing on a hay wagon rides along with it
    if (FARMX && !paused) {
      if (!paused) { TRAFFIC.tick(dt); if (started && !ended) TRAFFIC.report('elk', elk.x, elk.z, elk.h, elk.sp || 0, 'elk'); }
      const moves = FARMX.update(dt, (m, ms) => say(m, ms), started && !ended ? elk : null);
      const wasRiding = FARMX.tractors.filter(t => t.rider);
      for (const t of FARMX.tractors) t.rider = false;
      if (started && !ended) {
        let dk = FARMX.deckAt(elk.x, elk.z, elk.y);
        if (!(dk && Math.abs(elk.y - dk.y) < 0.35)) {
          const bt = FARMX.tryBoard(elk);
          if (bt) dk = FARMX.deckAt(elk.x, elk.z, elk.y);
        }
        if (dk && Math.abs(elk.y - dk.y) < 0.35) {
          const m = moves.find(q => q.t === dk.tractor);
          if (m) {
            let dh = m.dh;
            dh = Math.atan2(Math.sin(dh), Math.cos(dh));
            const rx = elk.x - m.ox, rz = elk.z - m.oz;
            const c = Math.cos(dh), sn = Math.sin(dh);
            elk.x = m.ox + m.dx + rx * c + rz * sn;
            elk.z = m.oz + m.dz - rx * sn + rz * c;
            elk.h += dh;
            camYaw += dh;
            elk.y = dk.y;
            dk.tractor.rider = true;
            dk.tractor.hold = 0;
            if (!dk.tractor.greeted) {
              dk.tractor.greeted = true;
              say(dk.tractor.name + ': "Välkommen ombord! Vi åker förbi kyrkan, ICA To Go i Tannåker och Bakarebo." (Hoppa för att kliva av.)', 3400);
            }
          }
        } else {
          // just hopped off: don't pull the elk straight back on
          for (const t of wasRiding) t.boardCd = 2.5;
          const [nt, nd] = FARMX.nearest(elk.x, elk.z);
          if (nt && nd < 14 && !nt.promptShown) { nt.promptShown = true; say('Hoppa upp på ' + nt.name + 's hövagn!', 2200); }
          for (const t of FARMX.tractors) if (Math.hypot(t.wx - elk.x, t.wz - elk.z) > 40) { t.greeted = false; t.promptShown = false; }
        }
      }
    }
    if (STR) STR.update(elk.x, elk.z);
    window.__farm = FARMX; window.__str = STR;

    const { tgt, eye } = computeCamera(dt);

    if (BOATX && !paused) {
      BOATX.update(dt);
      if (started && !ended && !BOATX.aboard && !(BARNX && BARNX.aboard) && BOATX.tryBoard(elk)) {
        say('I båten! W/S ror, A/D styr, håll Shift för elmotorn. Hoppa för att kliva ur.', 4500);
      }
    }
    if (BARNX && !paused) BARNX.update(dt, elk, started && !ended && !(BOATX && BOATX.aboard));
    if (SBX && started && !ended && !paused && !(BARNX && BARNX.aboard) && !(BOATX && BOATX.aboard) && !elk.swim) {
      const d = h10Dist(elk.x, elk.z);
      if (d > 10) sbArmed = true;
      if (sbArmed && d < 1.4) {
        sbArmed = false; clearKeys();
        sbBack = [elk.x - Math.sin(elk.h) * 2.5, elk.z - Math.cos(elk.h) * 2.5];
        say('Knack knack… Du kliver in på Gärdstorp, Åsas och Oskars hus. Alva och Jonathan sitter vid köksbordet med en Skip-Bo-lek!', 2600);
        setTimeout(() => SBX.start(), 900);
      }
    }
    if (RACEX && started && !ended && !paused && !(BARNX && BARNX.aboard)) {
      const d = Math.hypot(elk.x - COR_AT.x, elk.z - COR_AT.z);
      if (d > 9) corArmed = true;
      if (corArmed && d < 7.5) {
        corArmed = false; clearKeys();
        say('Du kliver ombord på Coronet "Cheri"… nu kastar vi loss mot Stockholms skärgård!', 2500);
        const inRow = BOATX && BOATX.aboard;
        RACEX.start(() => {
          // swimming beside her on the shore side, just out of reach: swim back to her to go again
          if (!inRow) { elk.x = COR_AT.x + 9.5; elk.z = COR_AT.z + 1; elk.h = Math.PI / 2; elk.y = Math.max(elk.y, -0.5); elk.vy = 0; corArmed = false; }
          clearKeys();
          say('Tillbaka i viken på Bolmsö. Coronet:en ligger vid sin boj och väntar på nästa race.', 3500);
        });
      }
    }
    if (FERRYRUN && !paused) FERRYRUN.update(dt, elk, started && !ended);
    if (TANNX && !paused && started && !ended) TANNX.update(dt, elk, say, AUDIO);
    if (FAMX && !paused) FAMX.update(dt, elk, started && !ended);
    if (SVX && !paused) SVX.update(dt, elk, started && !ended && !(BOATX && BOATX.aboard));
    // the terrace door of the start house: walk through it into Urban's bird room
    if (BDX && TERRACE_INFO && started && !ended && !paused && !BDX.active) {
      // you go in by walking up to the door itself: right in front of it, facing it, nose to the wall
      // (the house wall stops the elk's body about 1.3 m out)
      const I = TERRACE_INFO, ox = elk.x - I.hx, oz = elk.z - I.hz;
      const lx = ox * I.cr + oz * I.sr, lz = -ox * I.sr + oz * I.cr;
      const facing = Math.sin(elk.h) * -I.sr + Math.cos(elk.h) * I.cr;          // 1 = facing the wall
      const atDoor = Math.abs(lx - I.doorX) < 0.95 && lz > I.wallZ - 1.75 && lz < I.wallZ && facing > 0.55;
      const dd = Math.hypot(elk.x - I.door[0], elk.z - I.door[1]);
      if (dd > 2.4) bdArmed = true;
      if (dd > 14) bdHint = true;
      if (bdHint && dd < 7 && Math.abs(elk.y - TERRACE_INFO.y) < 0.9) { bdHint = false; say('Altandörren leder in till Urbans fågelrum. Gå rakt fram till dörren för att gå in!', 2600); }
      if (bdArmed && atDoor && Math.abs(elk.y - TERRACE_INFO.y) < 0.9) {
        bdArmed = false;
        say('Du kliver in genom altandörren…', 1500);
        BDX.showRoom();
      }
    }
    if (started && !paused && !ended) {
      if (BARNX && BARNX.aboard) tractorMove(dt);
      else if (BOATX && BOATX.aboard) boatMove(dt); else move(dt);
      runT += dt;
      const sc = Math.floor(runT);
      if (sc !== lastSec) {
        lastSec = sc;
        if (tmEl) tmEl.textContent = Math.floor(sc / 60) + ':' + String(sc % 60).padStart(2, '0');
      }
      lastPolState = POLICE.update(dt, elk, eye);
      elk.tranqSlow = lastPolState.tranqSlow ?? 1;
      // Update Spotted / Evading / Neighbors Watching status HUD
      if (chaseStatus) {
        if (lastPolState.stars > 0) {
          if (lastPolState.evading) {
            chaseStatus.className = 'on evading';
            const modeTag = lastPolState.escapeMode === 'woods' ? 'SKOGEN 2×' : (lastPolState.escapeMode === 'lake' ? 'SJÖN 1,8×' : 'SMITER UNDAN');
            chaseLbl.textContent = modeTag + ' — ' + lastPolState.escapeRemaining.toFixed(1) + 's';
            chaseBar.style.width = Math.round((1 - (lastPolState.escapePct || 0)) * 100) + '%';
          } else {
            chaseStatus.className = 'on spotted';
            chaseLbl.textContent = lastPolState.seen ? 'UPPTÄCKT! Bryt sikten' : 'POLISEN LETAR…';
          }
        } else if ((lastPolState.heat || 0) >= 6) {
          chaseStatus.className = 'on warn';
          chaseLbl.textContent = 'GRANNARNA HÅLLER UTKIK…';
        } else {
          chaseStatus.className = '';
        }
      }
      const wRes = WOLVES.update(dt, elk, eye);
      wolfWarn.classList.toggle('on', wRes.anyChasing);
      ENG.particles.update(dt);
      AUDIO.update(dt, {
        speed: elk.sp,
        swim: elk.swim,
        nearestSirenDist: lastPolState.nearestSirenDist,
        sirenActive: lastPolState.sirenActive,
        heliDist: lastPolState.heliDist,
        heliActive: lastPolState.heliActive,
        inForest: surfaceAt(elk.x, elk.z) === 'grass',
      });
    } else if (ended) {
      // Gentle cinematic orbit around the elk on BUSTED / VICTORY screen!
      camYaw += dt * 0.35;
      ENG.particles.update(dt);
      AUDIO.update(dt, { speed: 0, swim: false, nearestSirenDist: 999, sirenActive: false, heliDist: 999, heliActive: false, inForest: false });
    } else {
      // Intro/paused idle slow camera drift
      if (!started) camYaw += dt * 0.09;
      AUDIO.update(dt, { speed: 0, swim: false, nearestSirenDist: 999, sirenActive: false, heliDist: 999, heliActive: false, inForest: true });
    }

    const dpr = Math.min(devicePixelRatio || 1, fpsA < 34 ? 1.0 : 1.5);
    const w = Math.max(1, Math.round(cv.clientWidth * dpr));
    const h = Math.max(1, Math.round(cv.clientHeight * dpr));

    // Sun shadow pass (Realistic graphics): everything solid near the elk casts a real shadow
    shadowTick = (shadowTick + 1) % (gfxMobile ? 2 : 1); // phones refresh the shadow map every other frame
    if (ENG.shadowsEnabled() && shadowTick === 0 && ENG.beginShadow(tgt)) {
      if (STR) {
        STR.drawTerrain(eye, true, tgt);
        STR.drawStatic(eye, true, tgt);
        STR.drawTrees(eye, 0, 0, 0.75, false);
      } else {
        ENG.draw(terrainMesh, M4.id(), 1);
        ENG.draw(models.buildingsMesh, M4.id(), 0);
        for (let i = 0; i < treeBatches.length; i++) ENG.drawInstanced(treeBatches[i], eye, 0, 0, 290, 0.75, false);
      }
      ENG.draw(models.staticLandmarksMesh, M4.id(), 0);
      if (lakeRockMesh) ENG.draw(lakeRockMesh, M4.id(), 0);
      if (stoneWallMesh) ENG.draw(stoneWallMesh, M4.id(), 0);
      if (terraceMesh) ENG.draw(terraceMesh, M4.id(), 0);
      if (fenceMesh) ENG.draw(fenceMesh, M4.id(), 0);
      if (island && island.landmarksMesh) ENG.draw(island.landmarksMesh, M4.id(), 0);
      if (FERRYRUN) FERRYRUN.draw();
      if (TANNX) TANNX.draw(tgt, true, models.kanelbulle);
      if (FARMX) FARMX.draw(tgt, true);
      if (BOATX) BOATX.draw(tgt, true);
      drawMoored(tgt);
      if (BARNX) BARNX.draw(tgt, true);
      if (FAMX) FAMX.draw(tgt, true);
      if (SVX) SVX.draw(tgt, true);
      drawElk();
      drawOtherElks(tgt);
      WOLVES.draw(ENG, T);
      POLICE.draw(ENG, T);
      ENG.endShadow();
    }

    ENG.beginFrame(w, h, eye, tgt, T, {
      elkPos: tgt,
      spotPos: lastPolState.spotPos,
      spotDir: lastPolState.spotDir,
      spotOn: lastPolState.spotOn ? 1 : 0,
      fogNear: Wd.stream ? 170 : 140,
      fogFar: Wd.stream ? 1500 : 420,
    });
    const FOG0 = Wd.stream ? 170 : 140, FOG1 = Wd.stream ? 1500 : 420;

    // 1. Sky dome (disable cull & depth write, then IMMEDIATELY restore both!)
    ENG.setBlend(false, false, false);
    ENG.setCull(false);
    ENG.draw(skyMesh, M4.T(eye[0], 0, eye[2]), 3);
    ENG.setCull(true);
    ENG.setBlend(false, false, true);

    // 2. Low-detail surrounding Lake Bolmen mainland shores & neighboring islands (soft atmospheric blue haze)
    if (farMesh) {
      if (!Wd.stream) ENG.setFog(300, 2300);
      ENG.setHole(Wd.far.hole || 0);
      ENG.draw(farMesh, M4.id(), 0);
      ENG.setHole(0);
      ENG.setFog(FOG0, FOG1);
    } else if (island && island.mainlandMesh) {
      ENG.setFog(440, 2650);
      ENG.draw(island.mainlandMesh, M4.id(), 0);
      ENG.setFog(140, 420);
    } else if (models.horizonMesh) {
      ENG.setFog(260, 1300);
      ENG.draw(models.horizonMesh, M4.T(ox + WM * 0.5, 0, oz + HM * 0.5), 0);
      ENG.setFog(140, 420);
    }

    // 3. High-quality procedural biome-splatted Bolmsö terrain, roads, buildings, landmarks & bridge/ferry/church
    if (STR) {
      STR.drawTerrain(eye, false);
      STR.drawStatic(eye, false);
    } else {
      ENG.draw(terrainMesh, M4.id(), 1);
      ENG.draw(models.roadsMesh, M4.id(), 0);
      ENG.draw(models.buildingsMesh, M4.id(), 0);
    }
    ENG.draw(models.staticLandmarksMesh, M4.id(), 0);
    if (lakeRockMesh) ENG.draw(lakeRockMesh, M4.id(), 0);
    if (stoneWallMesh) ENG.draw(stoneWallMesh, M4.id(), 0);
    if (terraceMesh) ENG.draw(terraceMesh, M4.id(), 0);
    if (fenceMesh) ENG.draw(fenceMesh, M4.id(), 0);
    if (FARMX) FARMX.draw(eye, false);
    if (BOATX) BOATX.draw(eye, false);
    drawMoored(eye);
    if (BARNX) BARNX.draw(eye, false);
    if (FAMX) FAMX.draw(eye, false);
    if (SVX) SVX.draw(eye, false);
    if (island && island.landmarksMesh) {
      if (!Wd.stream) ENG.setFog(180, 620);
      ENG.draw(island.landmarksMesh, M4.id(), 0);
      ENG.setFog(FOG0, FOG1);
    }
    if (FERRYRUN) FERRYRUN.draw();
    if (TANNX) TANNX.draw(eye, false, models.kanelbulle);

    // 4. Natural border props: closed-road barriers, dry-stone walls, bobbing lake buoys
    const fwdX = -Math.sin(camYaw), fwdZ = -Math.cos(camYaw);
    if (models.border) {
      if (models.border.barrier) {
        for (let i = 0; i < BARRIERS.length; i++) {
          const br = BARRIERS[i];
          if (Math.hypot(br.x - eye[0], br.z - eye[2]) > 220) continue;
          const sc = (br.w || 6) / 5.5;
          ENG.draw(models.border.barrier, M4.ch(M4.T(br.x, hAt(br.x, br.z), br.z), M4.RY(br.r), M4.S(sc, 1, 1)));
        }
      }
      if (models.border.stoneWall) {
        for (let i = 0; i < BORDER_WALLS.length; i++) {
          const bw = BORDER_WALLS[i];
          if (Math.hypot(bw[0] - eye[0], bw[1] - eye[2]) > 180) continue;
          ENG.draw(models.border.stoneWall, M4.ch(M4.T(bw[0], hAt(bw[0], bw[1]) - 0.1, bw[1]), M4.RY(bw[2]), M4.S(2.3, 1.05, 1.0)));
        }
      }
      if (models.border.buoy) {
        for (let i = 0; i < BUOYS.length; i++) {
          const bu = BUOYS[i];
          if (Math.hypot(bu[0] - eye[0], bu[1] - eye[2]) > 240) continue;
          const bobY = Math.sin(T * 2.1 + i * 1.3) * 0.12;
          const tilt = Math.cos(T * 1.7 + i) * 0.08;
          ENG.draw(models.border.buoy, M4.ch(M4.T(bu[0], bobY, bu[1]), M4.RZ(tilt)));
        }
      }
    }

    // 5. Instanced Trees (fadeCam = false -> trees NEVER vanish!)
    if (STR) STR.drawTrees(eye, fwdX, fwdZ, 0.75, false);
    for (let i = 0; i < treeBatches.length; i++) {
      ENG.drawInstanced(treeBatches[i], eye, fwdX, fwdZ, 290, 0.75, false);
    }

    // 6. Instanced Classified Foliage (grass, wildflowers, ferns, bilberry bushes, boulders, reeds)
    ENG.setCull(false); // double-sided thin grass/fern/reed blades
    if (STR) STR.drawFoliage(eye, fwdX, fwdZ);
    for (let i = 0; i < folBatches.length; i++) {
      const fb = folBatches[i];
      if (fb.batch) ENG.drawInstanced(fb.batch, eye, fwdX, fwdZ, fb.dist, fb.sway, false);
    }
    ENG.setCull(true);

    // 7. Elk, Apples, Home Pin, Wolves & Police/Props/Villagers
    drawElk();
    drawOtherElks(tgt);

    for (let i = 0; i < APPLES.length; i++) {
      const a = APPLES[i];
      if (a.got) continue;
      if (Math.hypot(a.x - eye[0], a.z - eye[2]) > 210) continue;
      const y = hAt(a.x, a.z);
      ENG.draw(models.apple.bush, M4.T(a.x, y, a.z));
      const appleTint = a.yard ? [1.12, 0.92, 0.72] : [1, 1, 1];
      ENG.draw(models.apple.apple, M4.ch(M4.T(a.x, y + 1.55 + Math.sin(T * 2.2 + a.x) * 0.2, a.z), M4.RY(T * 1.6)), 0, 1, appleTint);
    }

    // Viking Stone Sanctuaries (Skeppsättning)
    if (models.sanctuary) {
      for (let i = 0; i < SANCTUARIES.length; i++) {
        const sc = SANCTUARIES[i];
        if (Math.hypot(sc.x - eye[0], sc.z - eye[2]) > 240) continue;
        ENG.draw(models.sanctuary, M4.ch(M4.T(sc.x, hAt(sc.x, sc.z) - 0.1, sc.z), M4.RY(sc.r)));
      }
    }

    // Dynamic loot drops (bonus apples & Fika Kanelbullar!)
    for (let i = 0; i < lootDrops.length; i++) {
      const d = lootDrops[i];
      const bobY = d.y + 0.35 + Math.sin(T * 3.5 + i) * 0.14;
      const M = M4.ch(M4.T(d.x, bobY, d.z), M4.RY(T * 2.4 + i));
      if (d.kind === 'fika' && models.kanelbulle) {
        ENG.draw(models.kanelbulle, M4.mul(M, M4.S(1.35, 1.35, 1.35)));
      } else {
        ENG.draw(models.apple.apple, M4.mul(M, M4.S(1.15, 1.15, 1.15)), 0, 1, [1.15, 1.0, 0.78]);
      }
    }

    // Floating home Bollstad pin
    const py = hAt(0, 0) + 17 + Math.sin(T * 1.5) * 0.6;
    ENG.draw(models.pin, M4.ch(M4.T(-1, py, -1), M4.RY(T)));

    WOLVES.draw(ENG, T);
    POLICE.draw(ENG, T);

    // 8. Particles
    ENG.particles.draw();

    // 9. Transparent pass: altitude-scaled elk blob shadow + Lake Bolmen water
    ENG.setBlend(true, false, false);
    if (!elk.swim) {
      const alt = Math.max(0, elk.y - elk.gy);
      const sc = Math.max(0.45, 1 - alt * 0.22);
      const alpha = Math.max(0.12, 0.45 - alt * 0.14);
      ENG.draw(models.blob, M4.ch(M4.T(elk.x, elk.gy + 0.08, elk.z), M4.RY(elk.h), M4.S(1.1 * sc, 1, 2.0 * sc)), 4, alpha);
    }
    ENG.draw(waterMesh, Wd.stream ? M4.T(Math.round(eye[0] / 100) * 100, 0, Math.round(eye[2] / 100) * 100) : M4.id(), 2);
    if (pondMesh) ENG.draw(pondMesh, M4.id(), 2);
    ENG.setBlend(false, false, true);
    if (ENG.xmas) drawSnow(eye);
    ENG.flushGlow();
    NET.placeTags(ENG.getVP(), eye, cv.clientWidth, cv.clientHeight, !started);

    drawMap(T);
    requestAnimationFrame(frame);
  }

  // ---------- Load Biome Splat Texture & Stylized Minimap ----------
  let loadedCount = 0;
  function onAssetReady() {
    loadedCount++;
    if (loadedCount >= 2) {
      const goBtn = document.getElementById('go');
      goBtn.disabled = false;
      goBtn.textContent = isTouch ? 'Börja springa' : 'Klicka för att börja och låsa muspekaren';
      const resumeBtn = document.getElementById('resume');
      if (resumeBtn && isTouch) resumeBtn.textContent = 'Fortsätt';
    }
  }

  const bmImg = new Image();
  bmImg.onload = () => { ENG.setBiomeTexture(bmImg); if (STR) STR.decodeBiome(bmImg); onAssetReady(); };
  bmImg.src = BIOME_IMG;

  mapImg.onload = onAssetReady;
  mapImg.src = MAP_IMG;

  // Debug hooks
  window.__elk = elk; window.__hAt = hAt; window.__bld = BLD;
  window.__apples = APPLES;
  window.__police = POLICE;
  window.__wolves = WOLVES;
  window.__start = () => {
    started = true;
    introOv.classList.remove('on');
  };
  window.__cam = v => {
    camYaw = v.yaw ?? camYaw;
    camPitch = v.pitch ?? camPitch;
    camDist = v.dist ?? camDist;
    actualCamDist = camDist;
  };

  requestAnimationFrame(frame);
})();
