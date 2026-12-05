// ---------- Main Game Controller: The Elk of Bolmsö ----------
(() => {
  const cv = document.getElementById('c');
  const { gl, ok } = ENG.init(cv);
  if (!ok) {
    const g = document.getElementById('go');
    g.textContent = "This browser can't run 3D (WebGL2 is off)";
    document.getElementById('err').dataset.nogl = '1';
    return;
  }

  // ---------- World Heightmap ----------
  const Wd = WORLD;
  const ox = Wd.ox, oz = Wd.oz, cell = Wd.cell, GW = Wd.gw, GH = Wd.gh;
  const WM = Wd.W, HM = Wd.H;
  const hraw = Uint8Array.from(atob(Wd.hgt), c => c.charCodeAt(0));
  const HG = new Float32Array(GW * GH);
  for (let i = 0; i < HG.length; i++) {
    let v = hraw[i];
    if (v > 127) v -= 256;
    HG[i] = v / 20;
  }
  const hg = (i, j) => HG[Math.max(0, Math.min(GH - 1, j)) * GW + Math.max(0, Math.min(GW - 1, i))];

  function hAt(x, z) {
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

  // ---------- Build Terrain, Outer Land, Water & Sky ----------
  const tg = new Geo();
  {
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
  const terrainMesh = ENG.mesh(tg);

  // Huge Lake Bolmen water plane stretching cleanly to the surrounding low-detail mainland shores
  const wg = new Geo();
  wg.quad([-3400, 0, 3400], [3400, 0, 3400], [3400, 0, -3400], [-3400, 0, -3400], [1, 1, 1]);
  const waterMesh = ENG.mesh(wg);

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
  const models = MODELS.buildAll(ENG, Wd, hAt);
  const island = (typeof ISLAND !== 'undefined') ? ISLAND.build(ENG, Wd, hAt) : null;
  const BLD = (models.buildingColliders || []).slice();
  const ISLAND_COLS = island && island.colliders ? island.colliders : [];
  const WALK_DECKS = island && island.walkableDecks ? island.walkableDecks : [];
  const jettyBox = models.jettyBox || { x0: -86.5, x1: -71.0, z0: 27.5, z1: 30.5, deckY: 0.52 };
  const logColliders = models.logColliders || [];

  function deckInfoAt(x, z, curY) {
    if (x >= jettyBox.x0 && x <= jettyBox.x1 && z >= jettyBox.z0 && z <= jettyBox.z1 && curY >= jettyBox.deckY - 0.65) {
      return { y: jettyBox.deckY, surf: 'wood' };
    }
    let best = null;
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
  const TH = new Map();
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
  function surfaceAt(x, z) {
    if (x >= jettyBox.x0 && x <= jettyBox.x1 && z >= jettyBox.z0 && z <= jettyBox.z1) return 'wood';
    const h = hAt(x, z);
    if (h < 0.08) return 'water';
    for (let i = 0; i < allPaths.length; i++) {
      const p = allPaths[i];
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
  const APPLE_GOAL = 25;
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
    { x: 96, z: 572, r: -0.6, name: 'Southern Stone Circle' },
  ];

  // ---------- UI Elements ----------
  const cntEl = document.getElementById('cnt');
  const chaosPill = document.getElementById('chaos-pill');
  const chaosVal = document.getElementById('chaos-val');
  const hpBar = document.getElementById('hp-bar');
  const stamBar = document.getElementById('stam-bar');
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
    if (document.pointerLockElement === cv && document.exitPointerLock) {
      document.exitPointerLock();
    }
    endCard.className = 'card ' + kind;
    document.getElementById('end-title').textContent = title;
    document.getElementById('end-sub').textContent = sub;
    const st = POLICE.getStats();
    document.getElementById('st-apples').textContent = got + ' / ' + APPLES.length;
    document.getElementById('st-chaos').textContent = st.chaos;
    document.getElementById('st-stars').textContent = st.maxStars + ' ★';
    document.getElementById('st-smashed').textContent = st.smashed + st.carsRammed;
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
      showEndScreen('win', allDone ? 'BOLMSÖ CHAMPION!' : 'RUN SAVED', 'Apples eaten: ' + got + ' / ' + APPLES.length);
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
      showEndScreen('busted', 'BUSTED', 'Ljungby Polis caught the rogue elk of Bolmsö! Your antler-ramming spree is over.');
    },
    onDropLoot: (kind, x, z) => {
      spawnLoot(kind, x, z);
    },
    onCarAlarm: (x, z) => {
      const scared = WOLVES.scareFrom(x, z, 72, 20);
      if (scared > 0) say('Car alarm scared off ' + scared + ' nearby wolf' + (scared > 1 ? 's' : '') + '!', 2500);
    },
  });

  WOLVES.init(Wd, models, hAt, BLD, collideTrees, ENG, AUDIO, {
    onSay: say,
    onBite: (dmg) => {
      elk.hp = Math.max(0, elk.hp - dmg);
      vignetteT = 0.45;
      say('A grey wolf bit you! Gallop, swim, or antler-ram it!', 2200);
      if (elk.hp <= 0 && !ended) {
        AUDIO.busted();
        showEndScreen('wolf', 'TAKEN DOWN', 'A pack wolf of the Småland woods caught you. Stay alert on the forest trails!');
      }
    },
  });

  function resetGame(lockNow = true) {
    ended = false;
    paused = false;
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
    elk.swim = false; elk.hp = 100; elk.stam = 100;
    elk.ramT = 0; elk.ramCd = 0; elk.bellowCd = 0; elk.fikaT = 0; elk.tranqSlow = 1;
    if (fikaPill) fikaPill.classList.remove('on');
    if (chaseStatus) chaseStatus.className = '';
    camYaw = elk.h + Math.PI; camPitch = 0.28; camDist = 10.5; actualCamDist = 10.5;
    POLICE.reset();
    WOLVES.reset();
    updateStarsUI(0, false);
    arrestBox.classList.remove('on');
    wolfWarn.classList.remove('on');
    endOv.classList.remove('on');
    pauseOv.classList.remove('on');
    introOv.classList.remove('on');
    started = true;
    say('Explore Bollstad, eat apples, or press Click/F to cause chaos!', 3200);
    if (lockNow && !isTouch && cv.requestPointerLock) {
      try { cv.requestPointerLock(); } catch (e) {}
    }
  }

  // ---------- Actions: Jump, Antler Ram, Bellow ----------
  function doJump() {
    if (!started || paused || ended) return;
    if (elk.y <= elk.gy + 0.08 && !elk.swim && elk.stam >= 8) {
      elk.vy = 6.6;
      elk.stam = Math.max(0, elk.stam - 8);
      AUDIO.jump();
    }
  }

  function doRam() {
    if (!started || paused || ended || elk.ramCd > 0) return;
    elk.ramT = 0.36;
    elk.ramCd = 0.62;
    if (!elk.swim) elk.sp = Math.max(elk.sp, 11.5);
    const pRes = POLICE.ram(elk.x, elk.z, elk.h, elk.sp);
    const wHit = WOLVES.ramCheck(elk.x, elk.z, elk.h);
    if (!pRes.hit && !wHit) {
      AUDIO.jump();
      ENG.particles.burst(elk.x + Math.sin(elk.h) * 1.8, elk.y + 1.2, elk.z + Math.cos(elk.h) * 1.8, 5, [0.75, 0.72, 0.62], 3.0, 0.14, 0.35, 9);
    }
  }

  function doBellow() {
    if (!started || paused || ended || elk.bellowCd > 0) return;
    elk.bellowCd = 2.6;
    AUDIO.bellow();
    POLICE.bellow(elk.x, elk.z);
    WOLVES.alertNearby(elk.x, elk.z, 62);
    ENG.particles.burst(elk.x + Math.sin(elk.h) * 1.9, elk.y + 2.3, elk.z + Math.cos(elk.h) * 1.9, 8, [0.92, 0.96, 1.0], 2.5, 0.14, 0.5, -1);
    say('BUUUUAAAH! (Your elk bellow echoes across Bolmsö)', 1800);
  }

  // ---------- Pointer Lock & Input Handling ----------
  const K = {};
  function clearKeys() { for (const k in K) K[k] = 0; }

  addEventListener('keydown', e => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) {
      if (started && !paused && !ended) e.preventDefault();
    }
    K[e.code] = 1;
    if (e.code === 'Space') doJump();
    else if (e.code === 'KeyF') doRam();
    else if (e.code === 'KeyQ') doBellow();
    else if (e.code === 'KeyM' || e.code === 'Tab') {
      if (started && !paused && !ended) {
        mmBig = !mmBig;
        mm.classList.toggle('big', mmBig);
      }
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
      paused = false;
      pauseOv.classList.remove('on');
    } else if (started && !ended && !isTouch) {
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

  // Prevent mobile double-tap-to-zoom & Safari pinch-zoom across buttons, canvas & HUD
  let lastTouchEnd = 0;
  document.addEventListener('touchend', e => {
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const now = Date.now();
    if (now - lastTouchEnd <= 320) e.preventDefault();
    lastTouchEnd = now;
  }, { passive: false });
  document.addEventListener('dblclick', e => {
    const tag = e.target && e.target.tagName;
    if (tag !== 'INPUT' && tag !== 'TEXTAREA') e.preventDefault();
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
  mm.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); mmBig = !mmBig; mm.classList.toggle('big', mmBig); });

  // UI Buttons
  document.getElementById('go').addEventListener('click', () => {
    AUDIO.init();
    started = true;
    introOv.classList.remove('on');
    if (isTouch) {
      try { if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {}); } catch (e) {}
    } else if (cv.requestPointerLock) {
      try { cv.requestPointerLock(); } catch (e) {}
    }
    say(isTouch
      ? 'Find all ' + APPLES.length + ' apples — or tap Ram to smash things & attract POLIS!'
      : 'Find all ' + APPLES.length + ' apples — or Click/F to smash things & attract POLIS!', 3500);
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
    muteBtn.textContent = next ? 'Sound: OFF' : 'Sound: ON';
  });

  // ---------- Movement & Collision ----------
  function move(dt) {
    elk.ramT = Math.max(0, elk.ramT - dt);
    elk.ramCd = Math.max(0, elk.ramCd - dt);
    elk.bellowCd = Math.max(0, elk.bellowCd - dt);
    if (elk.fikaT > 0) {
      elk.fikaT = Math.max(0, elk.fikaT - dt);
      elk.stam = 100;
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

    let mag = Math.min(1, Math.hypot(ix, iz));
    const wantGallop = ((K.ShiftLeft || K.ShiftRight) && mag > 0.1) || (joy && mag > 0.72);
    const canGallop = wantGallop && (elk.stam > 2 || elk.fikaT > 0) && !elk.swim;
    if (canGallop) {
      mag = 1.0;
      if (elk.fikaT <= 0) elk.stam = Math.max(0, elk.stam - dt * 15);
    } else {
      if (mag > 0 && !joy) mag = 0.58;
      elk.stam = Math.min(100, elk.stam + dt * (mag < 0.1 ? 26 : 12));
    }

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

    let target = mag < 0.08 ? 0 : (mag < 0.65 ? (mag / 0.65) * 6.2 : 6.2 + ((mag - 0.65) / 0.35) * 8.2);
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
          say('Road closed ahead — Bolmsö bridge & forestry barrier!', 2400);
        }
      }
    }

    // 360-degree Lake Bolmen Deep-Water Current — prevents the elk from swimming off Bolmsö Island!
    const deckNext = deckInfoAt(nx, nz, elk.y);
    const hNext = hAt(nx, nz);
    const nearOuterEdge = nx < ox + 42 || nx > ox + WM - 42 || nz < oz + 42 || nz > oz + HM - 42;
    if (!deckNext && (hNext < -2.35 || (nearOuterEdge && hNext < -0.5))) {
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
        say('Deep Lake Bolmen! Cold current is too strong to leave the island.', 2600);
      }
    }

    nx = Math.max(ox + 10, Math.min(ox + WM - 10, nx));
    nz = Math.max(oz + 10, Math.min(oz + HM - 10, nz));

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
      if (isYard) {
        POLICE.addHeat(22, 'Private orchard raid!', ax, az);
      }
      if (got < APPLE_GOAL) {
        if (stopBtn) stopBtn.classList.add('on');
        if (stopPauseBtn) stopPauseBtn.style.display = 'block';
      }
      if (got >= APPLE_GOAL) {
        AUDIO.victory();
        say('All ' + APPLE_GOAL + ' apples eaten! ' + (typeof window.fmt === 'function' ? window.fmt(runT) : ''), 2600);
        finishAndSave(true);
      } else {
        const quip = customQuip || (isYard
          ? ['Stolen garden apple! +Wanted', 'Orchard heist! Delicious!'][got % 2]
          : ['Mums!', 'Crunch!', 'Sweet Småland apple!', 'Another one!'][got % 4]);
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
          elk.stam = 100;
          elk.hp = Math.min(100, elk.hp + 25);
          AUDIO.fika();
          ENG.particles.burst(d.x, d.y + 0.6, d.z, 18, [0.98, 0.78, 0.24], 5.2, 0.18, 0.65, 8);
          say('FIKA KANELBULLE! 14s Turbo Gallop & unlimited stamina!', 2600);
        } else {
          collectApple(d.x, d.z, false, 'Elk Tax apple! +1');
        }
      }
    }

    // Check Viking Stone Sanctuaries (instant Wanted clear!)
    POLICE.trySanctuary(elk.x, elk.z, SANCTUARIES);

    // Update HUD bars
    hpBar.style.width = Math.round(elk.hp) + '%';
    hpBar.classList.toggle('low', elk.hp < 40);
    stamBar.style.width = Math.round(elk.stam) + '%';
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
    return { tgt, eye };
  }

  // ---------- Draw Elk ----------
  function drawElk() {
    const gallop = elk.sp > 7.2;
    const a = Math.min(1, elk.sp / 4.5);
    const bob = gallop ? Math.abs(Math.sin(elk.ph)) * 0.13 : Math.sin(elk.ph * 2) * 0.03 * a;
    const ramLunge = elk.ramT > 0 ? Math.sin((elk.ramT / 0.36) * Math.PI) : 0;
    const pitch = (gallop ? Math.sin(elk.ph) * 0.055 : 0) + ramLunge * 0.16;

    const E = M4.ch(M4.T(elk.x, elk.y + bob, elk.z), M4.RY(elk.h), M4.RX(pitch));
    ENG.draw(models.elk.body, E);

    const graze = Math.min(1, Math.max(0, elk.idle - 3) * 0.6);
    const hp = -0.12 + graze * 1.1 + ramLunge * 0.65 + Math.sin(elk.ph * 2) * 0.05 * a + Math.sin(performance.now() * 0.002) * 0.03;
    ENG.draw(models.elk.head, M4.ch(E, M4.T(0, 2.35, 1.62), M4.RX(hp)));

    const L = [
      [0.3, 1.45, 0.82, 0],
      [-0.3, 1.45, 0.82, Math.PI],
      [0.3, 1.45, -0.82, gallop ? 0.6 : Math.PI],
      [-0.3, 1.45, -0.82, gallop ? 0.6 + Math.PI * 0.3 : 0],
    ];
    const amp = elk.swim ? 0.72 : (gallop ? 0.78 : 0.42 * a);
    for (let i = 0; i < 4; i++) {
      const [x, y, z, o] = L[i];
      const p = elk.ph + o;
      const u = Math.sin(p) * amp;
      const k = Math.max(0, -Math.cos(p)) * amp * 1.3 * (z > 0 ? -1 : 1);
      const H = M4.ch(E, M4.T(x, y, z), M4.RX(-u));
      ENG.draw(models.elk.legU, H);
      ENG.draw(models.elk.legL, M4.ch(H, M4.T(0, -0.72, 0), M4.RX(k)));
    }
  }

  // ---------- Stylized GTA Minimap ----------
  const mapImg = new Image();
  function drawMap(T) {
    const W = mm.width, H = mm.height;
    if (!mapImg.complete) return;
    mx.drawImage(mapImg, 0, 0, W, H);

    const P = (x, z) => [((x - ox) / WM) * W, ((z - oz) / HM) * H];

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

    // GTA flashing Police Cars, Officers & Helicopter blips + DIRECTIONAL VISION CONES!
    const pe = POLICE.getMinimapEntities();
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

    const { tgt, eye } = computeCamera(dt);

    if (started && !paused && !ended) {
      move(dt);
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
            const modeTag = lastPolState.escapeMode === 'woods' ? 'WOODS 2×' : (lastPolState.escapeMode === 'lake' ? 'LAKE 1.8×' : 'EVADING');
            chaseLbl.textContent = modeTag + ' — ' + lastPolState.escapeRemaining.toFixed(1) + 's';
            chaseBar.style.width = Math.round((1 - (lastPolState.escapePct || 0)) * 100) + '%';
          } else {
            chaseStatus.className = 'on spotted';
            chaseLbl.textContent = lastPolState.seen ? 'SPOTTED! Break sight' : 'POLIS SEARCHING…';
          }
        } else if ((lastPolState.heat || 0) >= 6) {
          chaseStatus.className = 'on warn';
          chaseLbl.textContent = 'NEIGHBORS WATCHING…';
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

    ENG.beginFrame(w, h, eye, tgt, T, {
      elkPos: tgt,
      spotPos: lastPolState.spotPos,
      spotDir: lastPolState.spotDir,
      spotOn: lastPolState.spotOn ? 1 : 0,
      fogNear: 140,
      fogFar: 420,
    });

    // 1. Sky dome (disable cull & depth write, then IMMEDIATELY restore both!)
    ENG.setBlend(false, false, false);
    ENG.setCull(false);
    ENG.draw(skyMesh, M4.T(eye[0], 0, eye[2]), 3);
    ENG.setCull(true);
    ENG.setBlend(false, false, true);

    // 2. Low-detail surrounding Lake Bolmen mainland shores & neighboring islands (soft atmospheric blue haze)
    if (island && island.mainlandMesh) {
      ENG.setFog(440, 2650);
      ENG.draw(island.mainlandMesh, M4.id(), 0);
      ENG.setFog(140, 420);
    } else if (models.horizonMesh) {
      ENG.setFog(260, 1300);
      ENG.draw(models.horizonMesh, M4.T(ox + WM * 0.5, 0, oz + HM * 0.5), 0);
      ENG.setFog(140, 420);
    }

    // 3. High-quality procedural biome-splatted Bolmsö terrain, roads, buildings, landmarks & bridge/ferry/church
    ENG.draw(terrainMesh, M4.id(), 1);
    ENG.draw(models.roadsMesh, M4.id(), 0);
    ENG.draw(models.buildingsMesh, M4.id(), 0);
    ENG.draw(models.staticLandmarksMesh, M4.id(), 0);
    if (island && island.landmarksMesh) {
      ENG.setFog(180, 620);
      ENG.draw(island.landmarksMesh, M4.id(), 0);
      ENG.setFog(140, 420);
    }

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
    for (let i = 0; i < treeBatches.length; i++) {
      ENG.drawInstanced(treeBatches[i], eye, fwdX, fwdZ, 290, 0.75, false);
    }

    // 6. Instanced Classified Foliage (grass, wildflowers, ferns, bilberry bushes, boulders, reeds)
    ENG.setCull(false); // double-sided thin grass/fern/reed blades
    for (let i = 0; i < folBatches.length; i++) {
      const fb = folBatches[i];
      if (fb.batch) ENG.drawInstanced(fb.batch, eye, fwdX, fwdZ, fb.dist, fb.sway, false);
    }
    ENG.setCull(true);

    // 7. Elk, Apples, Home Pin, Wolves & Police/Props/Villagers
    drawElk();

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
    ENG.draw(waterMesh, M4.id(), 2);
    ENG.setBlend(false, false, true);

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
      goBtn.textContent = isTouch ? 'Start Running' : 'Click to Start & Lock Cursor';
      const resumeBtn = document.getElementById('resume');
      if (resumeBtn && isTouch) resumeBtn.textContent = 'Resume';
    }
  }

  const bmImg = new Image();
  bmImg.onload = () => { ENG.setBiomeTexture(bmImg); onAssetReady(); };
  bmImg.src = BIOME_IMG;

  mapImg.onload = onAssetReady;
  mapImg.src = MAP_IMG;

  // Debug hooks
  window.__elk = elk;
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
