// ============================================================================
//  The Elk of Bolmsö — Full Island Landmarks & Lake Bolmen Panorama (src/island.js)
//  Depends on globals from src/engine.js: M4, tp, Geo, ENG
//  Exports global: ISLAND = { build(ENG, WORLD, hAt) }
// ============================================================================

const ISLAND = (() => {
  const PI = Math.PI;
  const TAU = PI * 2;

  // Local deterministic PRNG so island generation never perturbs global rnd()
  function makeRng(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s = (Math.imul(s, 16807) % 2147483647) >>> 0;
      return (s - 1) / 2147483646;
    };
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function mixCol(a, b, t) {
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  }

  function shade(c, f) {
    return [clamp(c[0] * f, 0, 1), clamp(c[1] * f, 0, 1), clamp(c[2] * f, 0, 1)];
  }

  function norm2(x, z, fx = 0, fz = 1) {
    const l = Math.hypot(x, z);
    return l > 1e-6 ? [x / l, z / l] : [fx, fz];
  }

  // Upward-facing CCW triangle & quad (guarantees normal.y >= 0 for CULL_FACE)
  function upTri(g, a, b, c, col) {
    const ux = b[0] - a[0], uz = b[2] - a[2];
    const vx = c[0] - a[0], vz = c[2] - a[2];
    const ny = uz * vx - ux * vz;
    if (ny >= 0) g.tri(a, b, c, col);
    else g.tri(a, c, b, col);
  }

  function upQuad(g, a, b, c, d, col) {
    upTri(g, a, b, c, col);
    upTri(g, a, c, d, col);
  }

  // Outward-facing CCW triangle relative to a reference interior point
  function outTri(g, a, b, c, ref, col) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const mx = (a[0] + b[0] + c[0]) / 3 - ref[0];
    const my = (a[1] + b[1] + c[1]) / 3 - ref[1];
    const mz = (a[2] + b[2] + c[2]) / 3 - ref[2];
    if (nx * mx + ny * my + nz * mz >= 0) g.tri(a, b, c, col);
    else g.tri(a, c, b, col);
  }

  function outQuad(g, a, b, c, d, ref, col) {
    outTri(g, a, b, c, ref, col);
    outTri(g, a, c, d, ref, col);
  }

  // Smooth value noise for distant Småland hills & agricultural patchwork
  function hash2(ix, iz) {
    const h = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
    return h - Math.floor(h);
  }

  function vnoise(x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const u = fx * fx * (3 - 2 * fx);
    const v = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz);
    const b = hash2(ix + 1, iz);
    const c = hash2(ix, iz + 1);
    const d = hash2(ix + 1, iz + 1);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  }

  function fbm(x, z) {
    return vnoise(x, z) * 0.58 + vnoise(x * 2.13 + 7.4, z * 2.07 - 3.1) * 0.29 + vnoise(x * 4.3 - 5.2, z * 4.1 + 9.8) * 0.13;
  }

  // Helper: oriented OBB collider matching M4.ch(M4.T(x, y, z), M4.RY(ry))
  // Local +X -> (cos(ry), -sin(ry)) = (c, s) where c = cos(ry), s = -sin(ry)
  // Local +Z -> (sin(ry),  cos(ry)) = (-s, c)
  function makeOBB(x, z, ry, hw, hd, h, msg) {
    const o = {
      x,
      z,
      c: Math.cos(ry),
      s: -Math.sin(ry),
      hw,
      hd,
      h: h || 2.0,
    };
    if (msg) o.msg = msg;
    return o;
  }

  // Helper: oriented walkable deck with both oriented fields and AABB bounds
  function makeWalkableDeck(name, surface, startX, startZ, dirX, dirZ, len, halfW, yStart, yEnd) {
    const rx = dirZ, rz = -dirX;
    const halfL = len * 0.5;
    const cx = startX + dirX * halfL;
    const cz = startZ + dirZ * halfL;
    const corners = [
      [startX - rx * halfW, startZ - rz * halfW],
      [startX + rx * halfW, startZ + rz * halfW],
      [startX + dirX * len - rx * halfW, startZ + dirZ * len - rz * halfW],
      [startX + dirX * len + rx * halfW, startZ + dirZ * len + rz * halfW],
    ];
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < 4; i++) {
      if (corners[i][0] < x0) x0 = corners[i][0];
      if (corners[i][0] > x1) x1 = corners[i][0];
      if (corners[i][1] < z0) z0 = corners[i][1];
      if (corners[i][1] > z1) z1 = corners[i][1];
    }
    return {
      name,
      surface,
      x0,
      x1,
      z0,
      z1,
      deckY: (yStart + yEnd) * 0.5,
      rot: Math.atan2(dirX, dirZ),
      cx,
      cz,
      halfW,
      halfL,
      dirX,
      dirZ,
      startX,
      startZ,
      len,
      yStart,
      yEnd,
    };
  }

  // Tiny low-poly Swedish red cottage / barn for distant mainland shores (18-20 tris)
  function addDistantCottage(g, x, y, z, rot, w, h, d, wallCol, roofCol) {
    const M = M4.ch(M4.T(x, y, z), M4.RY(rot));
    g.box(M4.mul(M, M4.T(0, h * 0.5 - 0.15, 0)), w, h + 0.3, d, wallCol);
    g.roof(M4.mul(M, M4.T(0, h, 0)), w + 0.4, d + 0.4, Math.max(1.4, d * 0.42), roofCol);
  }

  // Tiny low-poly distant mainland white church spire (Sunnaryd / Tannåker)
  function addDistantChurch(g, x, y, z, rot) {
    const M = M4.ch(M4.T(x, y, z), M4.RY(rot));
    const white = [0.92, 0.91, 0.87];
    const slate = [0.22, 0.24, 0.27];
    const copper = [0.26, 0.54, 0.45];
    g.box(M4.mul(M, M4.T(0, 3.5, 0)), 14, 7.5, 7.5, white);
    g.roof(M4.mul(M, M4.T(0, 7.2, 0)), 14.6, 8.1, 3.6, slate);
    g.box(M4.mul(M, M4.T(-7.5, 8.2, 0)), 4.6, 16.5, 4.6, white);
    g.cone(M4.mul(M, M4.T(-7.5, 16.4, 0)), 3.2, 7.5, 4, copper);
  }

  // =========================================================================
  // 1. SURROUNDING LAKE BOLMEN MAINLAND SHORES & NEIGHBORING ISLETS
  // =========================================================================
  function buildMainlandGeo(WORLD, bridgeInfo, ferryInfo) {
    const g = new Geo();
    const rng = makeRng(20260512);

    // Playable island bounding box (with sensible full-island defaults)
    const ox = typeof WORLD.ox === 'number' ? WORLD.ox : -160;
    const oz = typeof WORLD.oz === 'number' ? WORLD.oz : -330;
    const W = typeof WORLD.W === 'number' ? WORLD.W : 710;
    const H = typeof WORLD.H === 'number' ? WORLD.H : 1240;
    const px0 = ox, px1 = ox + W;
    const pz0 = oz, pz1 = oz + H;

    // Palette — cohesive muted Nordic Småland colors
    const colSand = [0.58, 0.55, 0.46];
    const colRock = [0.43, 0.44, 0.43];
    const colMeadow = [0.36, 0.47, 0.25];
    const colFarm = [0.49, 0.53, 0.29];
    const colForestA = [0.19, 0.31, 0.18];
    const colForestB = [0.15, 0.26, 0.16];
    const colRidge = [0.16, 0.25, 0.20];
    const faluRed = [0.58, 0.17, 0.13];
    const barnRed = [0.50, 0.15, 0.12];
    const ochre = [0.76, 0.64, 0.36];
    const roofDark = [0.22, 0.21, 0.22];

    const bridgeEndX = bridgeInfo.x + bridgeInfo.dirX * bridgeInfo.visualLen;
    const bridgeEndZ = bridgeInfo.z + bridgeInfo.dirZ * bridgeInfo.visualLen;

    // Helper: pick natural mainland cell color from elevation, band, and patchwork noise
    function landColor(x, z, y, bandIdx) {
      const pNoise = fbm(x * 0.0022 + 3.1, z * 0.0022 - 1.7);
      const mNoise = vnoise(x * 0.0045 - 8.2, z * 0.0045 + 4.4);
      if (bandIdx === 0 || y < 1.9) {
        return mixCol(colSand, colRock, clamp(mNoise * 0.85, 0, 1));
      }
      // Agricultural farmland & warm olive meadows along lower slopes
      if (bandIdx <= 2 && y < 15.5 && pNoise > 0.53) {
        return mixCol(colMeadow, colFarm, clamp((pNoise - 0.53) * 3.0, 0, 1));
      }
      if (bandIdx >= 4 || y > 24) {
        return mixCol(colForestB, colRidge, clamp((y - 20) / 18, 0, 1));
      }
      return mixCol(colForestA, colForestB, clamp(mNoise, 0, 1));
    }

    // Helper: add a curved terrain shore strip with guaranteed upward CCW winding
    // shoreFn(u) -> { sx, sz, nx, nz } where (nx, nz) points inland away from Lake Bolmen
    function addShoreStrip(nAlong, bandDists, bandBaseH, shoreFn, heightAmp, treesOut, hamletsOut) {
      const nBands = bandDists.length;
      const grid = [];
      for (let i = 0; i <= nAlong; i++) {
        const u = i / nAlong;
        const sh = shoreFn(u);
        const row = [];
        for (let b = 0; b < nBands; b++) {
          const dist = bandDists[b];
          const x = sh.sx + sh.nx * dist;
          const z = sh.sz + sh.nz * dist;
          let y = bandBaseH[b];
          if (b >= 2) {
            const n1 = fbm(x * 0.0018, z * 0.0018);
            const n2 = Math.sin(x * 0.0042 + z * 0.0035) * 0.5 + 0.5;
            const hillScale = b === nBands - 1 ? 0.55 : (b === nBands - 2 ? 1.15 : 0.78);
            y += (n1 * 0.72 + n2 * 0.28) * heightAmp * hillScale;
          } else if (b === 1) {
            y += vnoise(x * 0.006, z * 0.006) * 1.4;
          }
          // Flatten slightly right around the northern bridgehead landing so Bolmsöbron joins cleanly
          const dBr = Math.hypot(x - bridgeEndX, z - bridgeEndZ);
          if (dBr < 95 && b >= 1 && b <= 2) {
            const k = clamp(1 - dBr / 95, 0, 1);
            y = lerp(y, 2.2, k * 0.85);
          }
          row.push([x, y, z]);
        }
        grid.push(row);
      }

      for (let i = 0; i < nAlong; i++) {
        for (let b = 0; b < nBands - 1; b++) {
          const p00 = grid[i][b];
          const p10 = grid[i + 1][b];
          const p11 = grid[i + 1][b + 1];
          const p01 = grid[i][b + 1];
          const mx = (p00[0] + p10[0] + p11[0] + p01[0]) * 0.25;
          const my = (p00[1] + p10[1] + p11[1] + p01[1]) * 0.25;
          const mz = (p00[2] + p10[2] + p11[2] + p01[2]) * 0.25;
          const col = landColor(mx, mz, my, b);
          upQuad(g, p00, p10, p11, p01, col);

          // Sample candidate ridge conifer clusters & lakeside hamlet cottages
          if (treesOut && (b === 2 || b === 3) && ((i + b) % 2 === 0)) {
            treesOut.push([mx, my, mz, b]);
          }
          if (hamletsOut && b === 1 && my > 1.0 && i > 2 && i < nAlong - 2) {
            const hChance = fbm(mx * 0.0035 + 1.2, mz * 0.0035 - 2.3);
            if (hChance > 0.56) {
              const shMid = shoreFn((i + 0.5) / nAlong);
              hamletsOut.push([mx, my, mz, Math.atan2(shMid.nx, shMid.nz)]);
            }
          }
        }
      }
      return grid;
    }

    const ridgeTrees = [];
    const hamletSpots = [];

    // 1A. Western Mainland (Sunnaryd shore): x ≈ -750..-1700, bulging to x ≈ -650 near Sunnaryd ferry strait (z ≈ 1050)
    const westBands = [-28, 12, 165, 420, 740, 960];
    const westBaseH = [-2.6, 0.8, 6.2, 15.0, 21.5, 9.5];
    addShoreStrip(
      22,
      westBands,
      westBaseH,
      (u) => {
        const z = lerp(-1350, 1780, u);
        // Peninsula bulge at Sunnaryd ferry landing (z ≈ 1050)
        const sunnarydBulge = Math.exp(-Math.pow((z - 1050) / 290, 2)) * 165;
        const coveWave = Math.sin(z * 0.0038 + 0.5) * 62 + Math.cos(z * 0.0079 - 1.2) * 34;
        const sx = -820 + sunnarydBulge + coveWave;
        return { sx, sz: z, nx: -1, nz: 0 };
      },
      16.5,
      ridgeTrees,
      hamletSpots
    );

    // 1B. Northern Mainland (Bolmsöbron shore): z ≈ -720..-1650, curving to meet the northern bridgehead!
    const northBands = [-28, 14, 160, 410, 720, 940];
    const northBaseH = [-2.6, 0.9, 5.8, 14.5, 20.5, 9.0];
    addShoreStrip(
      20,
      northBands,
      northBaseH,
      (u) => {
        const x = lerp(-1250, 1550, u);
        const bridgeHead = Math.exp(-Math.pow((x - bridgeEndX) / 240, 2)) * 95;
        const coveWave = Math.sin(x * 0.0036 - 0.8) * 58 + Math.cos(x * 0.0072 + 1.1) * 32;
        const sz = Math.min(-715, bridgeEndZ + 12) - 85 + bridgeHead + coveWave;
        return { sx: x, sz, nx: 0, nz: -1 };
      },
      16.0,
      ridgeTrees,
      hamletSpots
    );

    // 1C. Eastern Mainland (Tannåker shore): x ≈ +1050..+2100
    const eastBands = [-28, 14, 180, 460, 800, 1040];
    const eastBaseH = [-2.6, 0.85, 6.0, 15.2, 22.0, 10.0];
    addShoreStrip(
      22,
      eastBands,
      eastBaseH,
      (u) => {
        const z = lerp(-1350, 1780, u);
        const tannakerHead = Math.exp(-Math.pow((z - 220) / 360, 2)) * 90;
        const coveWave = Math.sin(z * 0.0034 + 2.1) * 68 + Math.cos(z * 0.0074 + 0.4) * 36;
        const sx = 1135 - tannakerHead + coveWave;
        return { sx, sz: z, nx: 1, nz: 0 };
      },
      16.5,
      ridgeTrees,
      hamletSpots
    );

    // 1D. Southern Mainland: z ≈ +1550..+2400
    const southBands = [-28, 14, 170, 420, 720, 890];
    const southBaseH = [-2.6, 0.85, 5.8, 14.0, 19.5, 8.5];
    addShoreStrip(
      20,
      southBands,
      southBaseH,
      (u) => {
        const x = lerp(-1250, 1550, u);
        const coveWave = Math.sin(x * 0.0035 + 1.4) * 65 + Math.cos(x * 0.0068 - 0.9) * 35;
        const sz = 1615 + coveWave;
        return { sx: x, sz, nx: 0, nz: 1 };
      },
      15.5,
      ridgeTrees,
      hamletSpots
    );

    // 1E. Distant mainland treeline conifer silhouette cones (5 tris each, crisp Nordic skyline)
    const maxRidgeTrees = Math.min(ridgeTrees.length, 92);
    for (let i = 0; i < maxRidgeTrees; i++) {
      const idx = Math.floor((i / maxRidgeTrees) * ridgeTrees.length);
      const t = ridgeTrees[idx];
      const sc = 0.85 + rng() * 0.75;
      const col = mixCol([0.11, 0.23, 0.13], [0.18, 0.30, 0.16], rng());
      // Small cluster of 2 overlapping conifer spires (realistic ~11-20m Nordic spruce silhouettes)
      g.cone(M4.T(t[0], t[1] - 0.6, t[2]), 7.5 * sc, 13.5 * sc, 5, col);
      g.cone(
        M4.T(t[0] + (rng() - 0.5) * 14, t[1] - 0.8, t[2] + (rng() - 0.5) * 14),
        6.2 * sc,
        11.0 * sc,
        5,
        shade(col, 0.88)
      );
    }

    // 1F. Distant Sunnaryd ferry landing (western shore around x ≈ -655, z ≈ 1050) + Sunnaryd church!
    {
      const sfX = -652, sfZ = 1045;
      const M = M4.ch(M4.T(sfX, 0, sfZ), M4.RY(-0.18));
      // Concrete slipway ramp jutting east into the strait
      g.box(M4.mul(M, M4.T(14, 0.45, 0)), 34, 1.8, 10, [0.54, 0.55, 0.55]);
      // Timber dolphins
      g.box(M4.mul(M, M4.T(32, 1.2, -6.5)), 2.2, 4.4, 2.2, [0.32, 0.24, 0.17]);
      g.box(M4.mul(M, M4.T(32, 1.2, 6.5)), 2.2, 4.4, 2.2, [0.32, 0.24, 0.17]);
      // Little red ferry terminal cabin + yellow waiting shed
      addDistantCottage(g, sfX - 18, 1.5, sfZ - 14, 0.12, 11, 4.4, 6.5, faluRed, roofDark);
      addDistantCottage(g, sfX - 12, 1.4, sfZ + 13, -0.05, 8.5, 3.6, 5.2, ochre, roofDark);
      // Iconic distant white Sunnaryd church spire on the western rise!
      addDistantChurch(g, -855, 6.2, 955, 0.28);
      // Iconic distant white Tannåker church spire on the eastern shore!
      addDistantChurch(g, 1190, 5.8, 210, -0.15);
    }

    // 1G. Northern Bolmsöbron mainland bridgehead embankment & red hamlet cottages
    {
      const M = M4.ch(M4.T(bridgeEndX, 0, bridgeEndZ), M4.RY(Math.atan2(bridgeInfo.dirX, bridgeInfo.dirZ)));
      g.box(M4.mul(M, M4.T(0, 1.3, 18)), 14, 4.2, 44, [0.36, 0.37, 0.36]);
      g.box(M4.mul(M, M4.T(0, 3.45, 22)), 7.6, 0.25, 48, [0.24, 0.25, 0.27]);
      addDistantCottage(g, bridgeEndX - 42, 3.2, bridgeEndZ - 35, 0.35, 11, 4.5, 6.5, faluRed, roofDark);
      addDistantCottage(g, bridgeEndX + 48, 3.5, bridgeEndZ - 48, -0.22, 14, 5.2, 7.2, barnRed, roofDark);
    }

    // 1H. Scattered coastal Småland Falu-red cottage & barn clusters on all 4 mainland shores
    const maxHamlets = Math.min(hamletSpots.length, 18);
    for (let i = 0; i < maxHamlets; i++) {
      const idx = Math.floor((i / maxHamlets) * hamletSpots.length);
      const h = hamletSpots[idx];
      const wCol = rng() < 0.72 ? faluRed : ochre;
      addDistantCottage(g, h[0], h[1] - 0.2, h[2], h[3] + (rng() - 0.5) * 0.4, 10 + rng() * 4, 4.2 + rng() * 1.4, 6 + rng() * 2.2, wCol, roofDark);
      if (rng() < 0.58) {
        addDistantCottage(
          g,
          h[0] + (rng() - 0.5) * 28,
          h[1] - 0.1,
          h[2] + (rng() - 0.5) * 28,
          h[3] + 0.5 * PI,
          13 + rng() * 5,
          5.0 + rng() * 1.5,
          7 + rng() * 2.5,
          barnRed,
          roofDark
        );
      }
    }

    // 1I. 15 Low-Poly Neighboring Lake Bolmen Islets & Skerries ("kobbar")
    // All positioned safely >= 180 m outside playable world bounds [px0..px1, pz0..pz1]
    // and well clear of the bridge and ferry channels.
    const rawIslets = [
      // West channel (between Bolmsö & Sunnaryd)
      { x: -455, z: -80,  rx: 38, rz: 28, h: 6.8, trees: 6, cottage: true },
      { x: -530, z: 165,  rx: 26, rz: 20, h: 4.5, trees: 4, cottage: false },
      { x: -445, z: 420,  rx: 44, rz: 30, h: 7.4, trees: 7, cottage: true },
      { x: -565, z: 655,  rx: 24, rz: 18, h: 3.8, trees: 3, cottage: false },
      // Northwest Lake Bolmen
      { x: -460, z: -565, rx: 46, rz: 34, h: 8.2, trees: 7, cottage: false },
      { x: -245, z: -610, rx: 28, rz: 21, h: 4.9, trees: 4, cottage: false },
      { x: -615, z: -380, rx: 32, rz: 25, h: 5.6, trees: 5, cottage: false },
      // East channel (between Bolmsö & Tannåker)
      { x: 830,  z: -240, rx: 42, rz: 31, h: 7.5, trees: 6, cottage: false },
      { x: 880,  z: 85,   rx: 26, rz: 19, h: 4.4, trees: 4, cottage: false },
      { x: 825,  z: 430,  rx: 48, rz: 34, h: 8.6, trees: 7, cottage: true },
      { x: 910,  z: 780,  rx: 30, rz: 22, h: 5.2, trees: 5, cottage: false },
      // South & Southeast Lake Bolmen (clear of southern ferry lane around x=35..(-120))
      { x: 420,  z: 1215, rx: 52, rz: 36, h: 8.8, trees: 7, cottage: false },
      { x: 745,  z: 1185, rx: 34, rz: 26, h: 5.8, trees: 5, cottage: false },
      { x: 180,  z: 1320, rx: 28, rz: 21, h: 4.8, trees: 4, cottage: false },
      { x: -340, z: 1295, rx: 36, rz: 26, h: 6.2, trees: 5, cottage: false },
    ];

    const SAFE_MARGIN = 180;
    for (let k = 0; k < rawIslets.length; k++) {
      const isl = rawIslets[k];
      let ix = isl.x, iz = isl.z;
      const rad = Math.max(isl.rx, isl.rz);
      const minClear = SAFE_MARGIN + rad;
      // Enforce minimum clearance outside playable bounds [px0..px1, pz0..pz1]
      const cxClamped = clamp(ix, px0, px1);
      const czClamped = clamp(iz, pz0, pz1);
      const ddx = ix - cxClamped;
      const ddz = iz - czClamped;
      const distOut = Math.hypot(ddx, ddz);
      if (distOut < minClear) {
        const [ux, uz] = norm2(ddx, ddz, ix < (px0 + px1) * 0.5 ? -1 : 1, iz < (pz0 + pz1) * 0.5 ? -1 : 1);
        ix = cxClamped + ux * minClear;
        iz = czClamped + uz * minClear;
      }

      const rot = rng() * TAU;
      const cosR = Math.cos(rot), sinR = Math.sin(rot);
      const seg = 9;
      const ring0 = []; // underwater granite base
      const ring1 = []; // rocky shore collar
      const ring2 = []; // mossy upper shoulder
      const apex = [ix, isl.h, iz];

      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * TAU;
        const wob = 0.82 + 0.34 * Math.sin(a * 3 + k * 1.9);
        const lx = Math.cos(a) * isl.rx * wob;
        const lz = Math.sin(a) * isl.rz * wob;
        const wx = lx * cosR - lz * sinR;
        const wz = lx * sinR + lz * cosR;
        ring0.push([ix + wx * 1.18, -2.2, iz + wz * 1.18]);
        ring1.push([ix + wx * 0.92, 0.75 + rng() * 0.45, iz + wz * 0.92]);
        ring2.push([ix + wx * 0.48, isl.h * (0.64 + rng() * 0.14), iz + wz * 0.48]);
      }

      const rockShore = mixCol([0.39, 0.40, 0.39], [0.49, 0.48, 0.44], rng());
      const mossCrown = mixCol([0.21, 0.34, 0.17], [0.27, 0.39, 0.20], rng());
      const centerRef = [ix, -3.5, iz];

      for (let i = 0; i < seg; i++) {
        const j = (i + 1) % seg;
        outQuad(g, ring0[i], ring0[j], ring1[j], ring1[i], centerRef, rockShore);
        outQuad(g, ring1[i], ring1[j], ring2[j], ring2[i], centerRef, mossCrown);
        outTri(g, ring2[i], ring2[j], apex, centerRef, shade(mossCrown, 1.06));
      }

      // Clustered low-poly dark-green conifer caps on each islet
      for (let t = 0; t < isl.trees; t++) {
        const ang = (t / isl.trees) * TAU + rng() * 0.5;
        const f = t === 0 ? 0.08 : (0.22 + rng() * 0.42);
        const lx = Math.cos(ang) * isl.rx * f;
        const lz = Math.sin(ang) * isl.rz * f;
        const tx = ix + lx * cosR - lz * sinR;
        const tz = iz + lx * sinR + lz * cosR;
        const ty = isl.h * (1 - f * 0.58) - 0.5;
        const cr = (4.2 + rng() * 3.4) * (0.75 + isl.h * 0.05);
        const ch = (9.0 + rng() * 7.5) * (0.75 + isl.h * 0.05);
        const tCol = mixCol([0.10, 0.22, 0.12], [0.17, 0.29, 0.15], rng());
        g.cone(M4.T(tx, ty, tz), cr, ch, 5, tCol);
      }

      // Occasional tiny Falu-red skerry boathouse / summer cottage
      if (isl.cottage) {
        addDistantCottage(g, ix + cosR * isl.rx * 0.42, 1.25, iz + sinR * isl.rx * 0.42, rot + 0.4, 7.5, 3.2, 4.8, faluRed, roofDark);
      }
    }

    return g;
  }

  // =========================================================================
  // 2. BOLMSÖBRON — NORTHERN ISLAND BRIDGE (BLOCKED OFF!)
  // =========================================================================
  function buildBridge(g, WORLD, hAt, walkableDecks, colliders) {
    const cfg = Object.assign(
      { x: 165, z: -315, dirX: 0.12, dirZ: -0.993, len: 220, blockDist: 52 },
      WORLD.bridge || {}
    );
    const [dx, dz] = norm2(cfg.dirX, cfg.dirZ, 0.12, -0.993);
    const rx = dz, rz = -dx;
    const ry = Math.atan2(dx, dz);
    const blockDist = Math.max(24, Number(cfg.blockDist) || 52);
    const walkLen = Math.max(blockDist + 16, 68);
    // Visually span all the way north across Lake Bolmen to the northern mainland shore (~425 m)
    const visualLen = Math.max(415, (Number(cfg.len) || 220) * 1.9);

    const yShoreTerrain = hAt(cfg.x, cfg.z);
    const yStart = clamp(Math.max(1.25, yShoreTerrain + 0.12), 1.15, 2.5);
    const yEnd = 4.2;

    // Exact height function: strictly linear on walkable [0, walkLen] to match walkableDecks!
    function deckYAt(t) {
      if (t < 0) {
        const k = clamp(-t / 10, 0, 1);
        const hEdge = hAt(cfg.x + dx * t, cfg.z + dz * t);
        return lerp(yStart, Math.min(yStart, hEdge + 0.04), k);
      }
      if (t <= walkLen) {
        return lerp(yStart, yEnd, t / walkLen);
      }
      if (t <= visualLen - 75) {
        // Gentle scenic arch across the main lake channel
        const u = (t - walkLen) / Math.max(1, visualLen - 75 - walkLen);
        return yEnd + Math.sin(u * PI) * 0.95;
      }
      // Gentle descent into northern mainland bridgehead
      const u = clamp((t - (visualLen - 75)) / 75, 0, 1);
      return lerp(yEnd, 2.5, u);
    }

    // World point helper in bridge frame: (lateral, y, longitudinal t)
    const bp = (lat, y, t) => [
      cfg.x + rx * lat + dx * t,
      y,
      cfg.z + rz * lat + dz * t,
    ];
    const bMat = (lat, y, t) => M4.ch(M4.T(cfg.x + rx * lat + dx * t, y, cfg.z + rz * lat + dz * t), M4.RY(ry));

    // Palette
    const asphalt = [0.23, 0.24, 0.26];
    const asphaltEdge = [0.29, 0.30, 0.32];
    const whiteLine = [0.93, 0.93, 0.90];
    const concrete = [0.64, 0.64, 0.62];
    const concreteDark = [0.48, 0.49, 0.48];
    const steel = [0.58, 0.61, 0.64];
    const steelDark = [0.34, 0.37, 0.40];
    const railGalv = [0.73, 0.76, 0.79];
    const redBarrier = [0.86, 0.14, 0.11];
    const yelBarrier = [0.96, 0.78, 0.10];
    const coneOrange = [0.96, 0.38, 0.06];

    const halfDeck = 3.7; // 7.4 m asphalt road deck
    const curbInner = 3.65;
    const curbOuter = 4.02;

    // 2A. Segmented road deck, concrete slab, curbs & dashed center line
    const stops = [-10, -4, 0];
    for (let t = 8; t <= visualLen; t += 12) stops.push(Math.min(t, visualLen));
    if (stops[stops.length - 1] < visualLen) stops.push(visualLen);
    // Ensure exact vertex at walkLen & blockDist
    if (!stops.includes(blockDist)) stops.push(blockDist);
    if (!stops.includes(walkLen)) stops.push(walkLen);
    stops.sort((a, b) => a - b);

    for (let i = 0; i < stops.length - 1; i++) {
      const t0 = stops[i], t1 = stops[i + 1];
      if (t1 - t0 < 0.05) continue;
      const y0 = deckYAt(t0), y1 = deckYAt(t1);
      const slabD = 0.65;

      // Top asphalt road surface
      upQuad(g, bp(-halfDeck, y0, t0), bp(halfDeck, y0, t0), bp(halfDeck, y1, t1), bp(-halfDeck, y1, t1), asphalt);

      // Concrete slab side fascia & underside (skip underside on shore apron t < 0)
      const refIn = bp(0, (y0 + y1) * 0.5 - 0.3, (t0 + t1) * 0.5);
      for (const sd of [-1, 1]) {
        const xIn = sd * curbInner;
        const xOut = sd * curbOuter;
        const cH = 0.24;
        // Raised concrete curb top & inner/outer sides
        upQuad(g, bp(xIn, y0 + cH, t0), bp(xOut, y0 + cH, t0), bp(xOut, y1 + cH, t1), bp(xIn, y1 + cH, t1), concrete);
        outQuad(g, bp(xOut, y0 - slabD, t0), bp(xOut, y0 + cH, t0), bp(xOut, y1 + cH, t1), bp(xOut, y1 - slabD, t1), refIn, concreteDark);
        outQuad(g, bp(xIn, y0, t0), bp(xIn, y0 + cH, t0), bp(xIn, y1 + cH, t1), bp(xIn, y1, t1), bp(sd * (curbOuter + 1), (y0 + y1) * 0.5, (t0 + t1) * 0.5), concrete);
      }

      // White road edge stripes
      for (const sd of [-1, 1]) {
        const e0 = sd * 3.12, e1 = sd * 3.28;
        upQuad(g, bp(e0, y0 + 0.02, t0), bp(e1, y0 + 0.02, t0), bp(e1, y1 + 0.02, t1), bp(e0, y1 + 0.02, t1), whiteLine);
      }

      // Underside steel girder beams over water
      if (t0 >= 0) {
        const tm = (t0 + t1) * 0.5;
        const ym = (y0 + y1) * 0.5;
        const segLen = t1 - t0;
        const pitch = -Math.atan2(y1 - y0, segLen);
        const GM = M4.mul(bMat(0, ym - slabD - 0.18, tm), M4.RX(pitch));
        g.box(M4.mul(GM, M4.T(-2.2, 0, 0)), 0.38, 0.55, segLen + 0.08, steelDark);
        g.box(M4.mul(GM, M4.T(2.2, 0, 0)), 0.38, 0.55, segLen + 0.08, steelDark);
        // Underside concrete soffit
        g.box(M4.mul(GM, M4.T(0, 0.25, 0)), curbOuter * 2, 0.35, segLen + 0.05, concreteDark);
      }
    }

    // Dashed white road centerline
    for (let t = 2; t < visualLen - 6; t += 8.0) {
      const ta = t, tb = Math.min(t + 3.6, visualLen - 4);
      const ya = deckYAt(ta) + 0.022, yb = deckYAt(tb) + 0.022;
      upQuad(g, bp(-0.09, ya, ta), bp(0.09, ya, ta), bp(0.09, yb, tb), bp(-0.09, yb, tb), whiteLine);
    }

    // 2B. Galvanized steel guardrails & posts on both sides along the full bridge
    // Dense posts (every 4 m) on walkable portion up to 80 m, lighter spacing (every 12 m) in the far distance
    for (let t = 0; t <= visualLen; t += (t < 84 ? 4 : 12)) {
      const y = deckYAt(t);
      for (const sd of [-1, 1]) {
        g.box(bMat(sd * 3.84, y + 0.62, t), 0.11, 0.96, 0.11, steel);
      }
    }
    // Continuous upper & mid W-beam horizontal rails (segmented by slope)
    for (let i = 0; i < stops.length - 1; i++) {
      const t0 = stops[i], t1 = stops[i + 1];
      if (t1 <= 0) continue;
      const ta = Math.max(0, t0);
      const segLen = t1 - ta;
      if (segLen < 0.1) continue;
      const ya = deckYAt(ta), yb = deckYAt(t1);
      const tm = (ta + t1) * 0.5, ym = (ya + yb) * 0.5;
      const pitch = -Math.atan2(yb - ya, segLen);
      for (const sd of [-1, 1]) {
        const RM = M4.mul(bMat(sd * 3.80, ym, tm), M4.RX(pitch));
        g.box(M4.mul(RM, M4.T(0, 0.62, 0)), 0.10, 0.22, segLen + 0.04, railGalv);
        g.box(M4.mul(RM, M4.T(0, 1.04, 0)), 0.08, 0.08, segLen + 0.04, railGalv);
      }
    }

    // 2C. Concrete bridge piers descending into Lake Bolmen every 24 m!
    for (let t = 18; t <= visualLen - 16; t += 24) {
      const yTop = deckYAt(t) - 0.72;
      const pierH = yTop + 4.2;
      const yMid = yTop - pierH * 0.5;
      // Pier cap crossbeam
      g.box(bMat(0, yTop - 0.35, t), 8.2, 0.75, 1.35, concrete);
      // Twin cylindrical concrete columns + waterline ice-breaker collars
      for (const sd of [-2.45, 2.45]) {
        g.cyl(bMat(sd, -4.2, t), 0.78, 0.66, pierH, 8, concreteDark, true);
        g.cyl(bMat(sd, -1.2, t), 0.96, 0.86, 1.85, 8, concrete, true);
      }
    }

    // 2D. Shore abutment walls + "BOLMSÖBRON" entrance bridge sign + streetlamps
    {
      const yA = deckYAt(0);
      g.box(bMat(-4.2, yA - 1.1, -1.5), 0.95, 3.6, 8.5, concreteDark);
      g.box(bMat(4.2, yA - 1.1, -1.5), 0.95, 3.6, 8.5, concreteDark);
      // Blue Swedish bridge name sign on right entrance
      const SM = bMat(4.45, yA + 0.1, 2.2);
      g.cyl(SM, 0.06, 0.06, 2.8, 6, steel, true);
      g.box(M4.mul(SM, M4.T(-0.35, 2.45, 0)), 1.55, 0.52, 0.08, [0.10, 0.32, 0.66]);
      g.box(M4.mul(SM, M4.T(-0.35, 2.45, -0.045)), 1.38, 0.14, 0.02, whiteLine);
      g.box(M4.mul(SM, M4.T(-0.35, 2.45, 0.045)), 1.38, 0.14, 0.02, whiteLine);
    }

    // Nordic bridge light poles every 32 m along the east/right side
    for (let t = 14; t <= visualLen - 20; t += 32) {
      const y = deckYAt(t);
      const LM = bMat(4.02, y + 0.2, t);
      g.cyl(LM, 0.11, 0.07, 6.8, 6, steel, true);
      g.box(M4.mul(LM, M4.T(-0.75, 6.75, 0)), 1.65, 0.11, 0.11, steel);
      g.box(M4.mul(LM, M4.T(-1.45, 6.66, 0)), 0.55, 0.16, 0.24, [0.94, 0.93, 0.85]);
    }

    // 2E. Prominent Swedish Roadwork Blockade at t = blockDist (~52 m)
    {
      const yb = deckYAt(blockDist);
      const BM = bMat(0, yb, blockDist);

      // Two heavy red-and-yellow striped Swedish barrier gates spanning full 7.4 m road width
      for (const gx of [-1.75, 1.75]) {
        const GM = M4.mul(BM, M4.T(gx, 0, 0));
        // Heavy black rubber weighted feet + vertical steel legs
        for (const lx of [-1.45, 1.45]) {
          g.box(M4.mul(GM, M4.T(lx, 0.09, 0)), 0.32, 0.18, 0.85, [0.14, 0.14, 0.15]);
          g.box(M4.mul(GM, M4.T(lx, 0.72, 0)), 0.09, 1.28, 0.09, steel);
        }
        // Main upper & lower striped boards (6 alternating red & yellow blocks across 3.3 m)
        const nStripes = 6;
        const boardW = 3.32;
        const sw = boardW / nStripes;
        for (let k = 0; k < nStripes; k++) {
          const sx = -boardW * 0.5 + (k + 0.5) * sw;
          const sc = (k % 2 === 0) ? redBarrier : yelBarrier;
          g.box(M4.mul(GM, M4.T(sx, 1.08, 0)), sw + 0.01, 0.34, 0.09, sc);
          g.box(M4.mul(GM, M4.T(sx, 0.58, 0)), sw + 0.01, 0.22, 0.08, (k % 2 === 0) ? yelBarrier : redBarrier);
        }
        // Amber warning beacon lamp on top
        g.box(M4.mul(GM, M4.T(0, 1.42, 0)), 0.24, 0.24, 0.14, [0.98, 0.64, 0.08]);
      }

      // 7 orange-and-white striped traffic cones staggered in front of the blockade
      const coneOffsets = [
        [-2.8, -3.4], [-1.7, -2.5], [-0.5, -3.1], [0.6, -2.2],
        [1.8, -3.3], [2.8, -2.4], [0.0, -4.4],
      ];
      for (let i = 0; i < coneOffsets.length; i++) {
        const [cx, ct] = coneOffsets[i];
        const cy = deckYAt(blockDist + ct);
        const CM = bMat(cx, cy, blockDist + ct);
        g.box(M4.mul(CM, M4.T(0, 0.03, 0)), 0.44, 0.06, 0.44, [0.16, 0.16, 0.17]);
        g.cyl(M4.mul(CM, M4.T(0, 0.06, 0)), 0.17, 0.11, 0.24, 6, coneOrange, false);
        g.cyl(M4.mul(CM, M4.T(0, 0.30, 0)), 0.11, 0.075, 0.16, 6, whiteLine, false);
        g.cyl(M4.mul(CM, M4.T(0, 0.46, 0)), 0.075, 0.03, 0.22, 6, coneOrange, true);
      }

      // Yellow diamond Swedish roadwork sign + red "No Entry" disc on tripod behind cones
      const signT = blockDist - 1.65;
      const signY = deckYAt(signT);
      const SGN = bMat(-2.35, signY, signT);
      g.box(M4.mul(SGN, M4.T(0, 0.06, 0)), 0.68, 0.12, 0.68, [0.16, 0.16, 0.17]);
      g.cyl(M4.mul(SGN, M4.T(0, 0.12, 0)), 0.045, 0.045, 2.05, 6, steel, true);
      // Yellow diamond plate with red border
      g.box(M4.ch(SGN, M4.T(0, 1.88, -0.05), M4.RZ(PI / 4)), 0.96, 0.96, 0.06, redBarrier);
      g.box(M4.ch(SGN, M4.T(0, 1.88, -0.065), M4.RZ(PI / 4)), 0.76, 0.76, 0.06, yelBarrier);
      g.box(M4.mul(SGN, M4.T(0, 1.88, -0.085)), 0.36, 0.34, 0.04, [0.15, 0.15, 0.16]);

      // Parked white-and-orange maintenance sawhorse on right side of lane
      const shT = blockDist - 2.6;
      const shY = deckYAt(shT);
      const SH = M4.mul(bMat(2.05, shY, shT), M4.RY(-0.26));
      for (const sx of [-0.72, 0.72]) {
        g.box(M4.ch(SH, M4.T(sx, 0.48, -0.18), M4.RX(0.24)), 0.08, 1.02, 0.08, whiteLine);
        g.box(M4.ch(SH, M4.T(sx, 0.48, 0.18), M4.RX(-0.24)), 0.08, 1.02, 0.08, whiteLine);
      }
      g.box(M4.mul(SH, M4.T(0, 0.88, 0)), 1.75, 0.24, 0.09, whiteLine);
      g.box(M4.mul(SH, M4.T(-0.46, 0.88, 0)), 0.36, 0.25, 0.10, coneOrange);
      g.box(M4.mul(SH, M4.T(0.46, 0.88, 0)), 0.36, 0.25, 0.10, coneOrange);
    }

    // 2F. Walkable deck & OBB colliders for Bolmsöbron
    walkableDecks.push(
      makeWalkableDeck('Bolmsöbron', 'asphalt', cfg.x, cfg.z, dx, dz, walkLen, 3.6, yStart, yEnd)
    );
    // Short shore approach apron (-8..0) so stepping onto the bridge is butter smooth
    const yAppStart = hAt(cfg.x - dx * 8, cfg.z - dz * 8);
    walkableDecks.push(
      makeWalkableDeck('Bolmsöbrons påfart', 'asphalt', cfg.x - dx * 8, cfg.z - dz * 8, dx, dz, 8, 3.6, yAppStart, yStart)
    );

    // Left & right bridge guardrail OBBs
    const railLen = blockDist + 8;
    const railMidT = railLen * 0.5 - 2;
    for (const sd of [-1, 1]) {
      const gx = cfg.x + rx * (sd * 4.05) + dx * railMidT;
      const gz = cfg.z + rz * (sd * 4.05) + dz * railMidT;
      colliders.push(makeOBB(gx, gz, ry, 0.48, railLen * 0.5, 1.4));
    }

    // Roadblock barrier OBB
    colliders.push(
      makeOBB(
        cfg.x + dx * blockDist,
        cfg.z + dz * blockDist,
        ry,
        4.2,
        1.55,
        1.8,
        'Bolmsöbron är stängd för älgar. Stanna på ön!'
      )
    );

    return { x: cfg.x, z: cfg.z, dirX: dx, dirZ: dz, visualLen };
  }

  // =========================================================================
  // 3. BOLMSÖLEDEN — SOUTHERN FERRY PIER & DOCKED YELLOW CAR FERRY
  // =========================================================================
  // opt.mainland: the landing on the far shore (pier, shelter and signs only: the ferry itself is built once, apart,
  // so that it can sail between the two landings)
  function buildFerry(g, WORLD, hAt, walkableDecks, colliders, opt = {}) {
    const cfg = Object.assign(
      { x: 35, z: 895, dirX: -0.22, dirZ: 0.975, len: 46, blockDist: 28 },
      WORLD.ferry || {}
    );
    const [dx, dz] = norm2(cfg.dirX, cfg.dirZ, -0.22, 0.975);
    const rx = dz, rz = -dx;
    const ry = Math.atan2(dx, dz);
    const blockDist = Math.max(18, Number(cfg.blockDist) || 28);
    const pierLen = Math.max(blockDist + 6, 34);
    const deckY = 0.85;

    const fMat = (lat, y, t) => M4.ch(M4.T(cfg.x + rx * lat + dx * t, y, cfg.z + rz * lat + dz * t), M4.RY(ry));
    const fp = (lat, y, t) => [cfg.x + rx * lat + dx * t, y, cfg.z + rz * lat + dz * t];

    // Palette
    const concrete = [0.58, 0.59, 0.58];
    const concreteDark = [0.43, 0.44, 0.44];
    const asphalt = [0.25, 0.26, 0.28];
    const timber = [0.33, 0.24, 0.17];
    const timberDark = [0.23, 0.17, 0.12];
    const white = [0.95, 0.94, 0.91];
    const faluRed = [0.62, 0.17, 0.13];
    const ferryYellow = [0.96, 0.77, 0.11];
    const ferryBlue = [0.09, 0.27, 0.50];
    const hullDark = [0.14, 0.16, 0.19];
    const deckSteel = [0.31, 0.33, 0.35];
    const glass = [0.16, 0.28, 0.38];
    const redCol = [0.86, 0.15, 0.12];
    const steel = [0.60, 0.63, 0.66];

    // 3A. Wide Concrete & Timber Ferry Pier / Slipway (width = 8.4 m, deckY = 0.85 m)
    const pierStart = -6;
    const totalPier = pierLen - pierStart;
    const pierMid = (pierStart + pierLen) * 0.5;
    // Main concrete pier body extending below water
    g.box(fMat(0, (deckY - 2.6) * 0.5, pierMid), 8.4, deckY + 2.6, totalPier, concreteDark);
    // Crisp concrete deck cap + central asphalt waiting lanes
    g.box(fMat(0, deckY - 0.10, pierMid), 8.4, 0.20, totalPier, concrete);
    g.box(fMat(0, deckY + 0.015, pierMid), 6.9, 0.03, totalPier - 0.4, asphalt);

    // Painted white waiting-lane markings (2 queuing lanes + stop bar before barrier)
    for (const lx of [-3.15, 0, 3.15]) {
      g.box(fMat(lx, deckY + 0.035, (0 + blockDist - 2) * 0.5), 0.14, 0.012, blockDist - 3, white);
    }
    g.box(fMat(0, deckY + 0.038, blockDist - 2.2), 6.5, 0.014, 0.42, white);

    // Yellow-and-black hazard curb edges + steel side railings up to pier end
    for (const sd of [-1, 1]) {
      for (let t = 0; t < pierLen - 1; t += 2.2) {
        const isYel = (Math.floor(t / 2.2) % 2) === 0;
        g.box(fMat(sd * 4.02, deckY + 0.11, t + 1.0), 0.36, 0.22, 2.1, isYel ? ferryYellow : hullDark);
      }
      // Side guardrail posts + rails
      for (let t = 1; t <= pierLen - 2; t += 4.2) {
        g.box(fMat(sd * 4.12, deckY + 0.62, t), 0.10, 1.04, 0.10, steel);
      }
      g.box(fMat(sd * 4.12, deckY + 1.05, (pierLen - 1) * 0.5), 0.09, 0.09, pierLen - 1, steel);
      g.box(fMat(sd * 4.12, deckY + 0.58, (pierLen - 1) * 0.5), 0.08, 0.08, pierLen - 1, steel);
    }

    // Timber fender pilings & heavy dolphin clusters lining the ferry slipway
    for (const sd of [-1, 1]) {
      for (let t = 6; t <= pierLen; t += 7.0) {
        g.cyl(fMat(sd * 4.48, -2.5, t), 0.24, 0.21, 4.3, 6, timber, true);
      }
      // Flared guide dolphin cluster at slipway mouth (guides the car ferry in!)
      const dLat = sd * 5.25;
      const dT = pierLen + 2.2;
      for (const [ox, ot] of [[0, 0], [sd * 0.42, 0.38], [sd * 0.42, -0.38]]) {
        g.cyl(fMat(dLat + ox, -2.8, dT + ot), 0.26, 0.22, 5.4, 6, timberDark, true);
      }
      g.cyl(fMat(dLat + sd * 0.26, 2.05, dT), 0.62, 0.62, 0.18, 7, steel, true);
    }

    // 3B. Little Falu-red wooden waiting shelter ("Väntkur") on a side concrete apron
    const shLat = 6.2, shT = 7.5;
    const shY = Math.max(deckY, hAt(cfg.x + rx * shLat + dx * shT, cfg.z + rz * shLat + dz * shT));
    const SHM = fMat(shLat, shY, shT);
    // Concrete pad under shelter
    g.box(M4.mul(SHM, M4.T(0, -0.8, 0)), 4.6, 1.7, 5.4, concreteDark);
    // Back & two side walls (open facing the pier toward -X)
    g.box(M4.mul(SHM, M4.T(1.45, 1.32, 0)), 0.18, 2.64, 4.2, faluRed);
    g.box(M4.mul(SHM, M4.T(0.1, 1.32, -2.02)), 2.8, 2.64, 0.18, faluRed);
    g.box(M4.mul(SHM, M4.T(0.1, 1.32, 2.02)), 2.8, 2.64, 0.18, faluRed);
    // White corner trim & wooden bench inside
    for (const sz of [-2.05, 2.05]) {
      g.box(M4.mul(SHM, M4.T(-1.26, 1.32, sz)), 0.16, 2.68, 0.16, white);
      g.box(M4.mul(SHM, M4.T(1.52, 1.32, sz)), 0.16, 2.68, 0.16, white);
    }
    g.box(M4.mul(SHM, M4.T(0.88, 0.48, 0)), 0.55, 0.08, 3.6, timber);
    g.box(M4.mul(SHM, M4.T(0.88, 0.24, -1.4)), 0.48, 0.48, 0.10, timberDark);
    g.box(M4.mul(SHM, M4.T(0.88, 0.24, 1.4)), 0.48, 0.48, 0.10, timberDark);
    // Pitched slate roof
    g.roof(M4.mul(SHM, M4.T(0.1, 2.64, 0)), 3.4, 4.7, 1.25, [0.21, 0.22, 0.24]);
    // Trafikverket blue-and-yellow ferry timetable sign beside shelter
    const TBM = fMat(4.55, deckY, 12.2);
    g.cyl(TBM, 0.06, 0.06, 2.75, 6, steel, true);
    g.box(M4.mul(TBM, M4.T(0, 2.35, 0)), 1.35, 0.85, 0.08, ferryBlue);
    g.box(M4.mul(TBM, M4.T(0, 2.52, -0.045)), 1.12, 0.20, 0.02, ferryYellow);
    g.box(M4.mul(TBM, M4.T(0, 2.18, -0.045)), 1.02, 0.26, 0.02, white);

    // 3C. Closed Red-and-Yellow Boom Barrier Gate across the pier at t = blockDist
    {
      const GM = fMat(0, deckY, blockDist);
      // Heavy yellow-and-grey mechanical pedestal on right side + rest cradle on left
      g.box(M4.mul(GM, M4.T(3.55, 0.65, 0)), 0.58, 1.30, 0.58, ferryYellow);
      g.box(M4.mul(GM, M4.T(3.55, 1.38, 0)), 0.64, 0.18, 0.64, hullDark);
      g.box(M4.mul(GM, M4.T(-3.65, 0.52, 0)), 0.22, 1.04, 0.22, steel);
      // Red-and-yellow striped boom arm spanning the full pier width (7.2 m)
      const nSeg = 10;
      const armW = 7.2;
      const segW = armW / nSeg;
      for (let i = 0; i < nSeg; i++) {
        const ax = -armW * 0.5 + (i + 0.5) * segW;
        const sc = (i % 2 === 0) ? redCol : ferryYellow;
        g.box(M4.mul(GM, M4.T(ax, 1.02, 0)), segW + 0.01, 0.16, 0.09, sc);
        // Hanging vertical skirt bars so the gate looks unmistakable & impassable
        if (i > 0 && i < nSeg - 1) {
          g.box(M4.mul(GM, M4.T(ax, 0.62, 0)), 0.06, 0.68, 0.04, (i % 2 === 0) ? white : redCol);
        }
      }
      // Twin red ferry traffic-light signal pole right beside the boom gate
      const SIG = M4.mul(GM, M4.T(-3.72, 0, -0.6));
      g.cyl(SIG, 0.06, 0.06, 3.1, 6, steel, true);
      g.box(M4.mul(SIG, M4.T(0, 2.75, 0)), 0.36, 0.85, 0.22, hullDark);
      g.box(M4.mul(SIG, M4.T(0, 2.95, -0.12)), 0.20, 0.20, 0.04, redCol);
      g.box(M4.mul(SIG, M4.T(0, 2.58, -0.12)), 0.20, 0.20, 0.04, [0.95, 0.25, 0.15]);

      // 3 traffic cones in front of boom
      for (const cx of [-2.2, 0.0, 2.2]) {
        const CM = fMat(cx, deckY, blockDist - 1.6);
        g.box(M4.mul(CM, M4.T(0, 0.03, 0)), 0.42, 0.06, 0.42, hullDark);
        g.cyl(M4.mul(CM, M4.T(0, 0.06, 0)), 0.16, 0.04, 0.62, 6, [0.96, 0.38, 0.06], true);
      }
    }

    // 3D. Docked Iconic Yellow-and-Blue Swedish Car Ferry ("Bolmsöleden")
    // Moored right off the end of the slipway!
    const ferryCenterT = pierLen + 15.2; // pierLen = 34 -> ferry centered at t = 49.2 (spans t = 36.2..62.2)
    const gF = new Geo();
    if (!opt.mainland) {
      const FM = M4.id();   // built in the ferry's own frame: she sails between the landings
      const hullW = 10.6;
      const hullL = 24.5;

      // Dark waterline boot-top & deep underwater hull
      gF.box(M4.mul(FM, M4.T(0, -0.45, 0)), hullW - 0.3, 1.35, hullL - 1.6, hullDark);
      // Trafikverket maritime blue main hull
      gF.box(M4.mul(FM, M4.T(0, 0.58, 0)), hullW, 1.10, hullL, ferryBlue);
      // Tapered double-ended bow & stern hull noses
      for (const sd of [-1, 1]) {
        gF.box(M4.mul(FM, M4.T(0, 0.52, sd * (hullL * 0.5 + 1.05))), hullW - 1.5, 0.92, 2.2, ferryBlue);
        // White waterline trim stripe along sides
        gF.box(M4.mul(FM, M4.T(sd * (hullW * 0.5 + 0.03), 0.95, 0)), 0.08, 0.14, hullL + 0.2, white);
      }

      // Flat steel vehicle deck (y = 1.15 m) with yellow car lane stripes
      gF.box(M4.mul(FM, M4.T(0, 1.16, 0)), hullW - 0.4, 0.16, hullL + 2.2, deckSteel);
      for (const lx of [-2.4, 0, 2.4]) {
        gF.box(M4.mul(FM, M4.T(lx, 1.255, 0)), 0.14, 0.02, hullL - 1.5, ferryYellow);
      }

      // Signature Trafikverket BRIGHT YELLOW side bulwarks & handrails
      for (const sd of [-1, 1]) {
        gF.box(M4.mul(FM, M4.T(sd * (hullW * 0.5 - 0.22), 1.72, 0)), 0.42, 1.04, hullL - 0.4, ferryYellow);
        gF.box(M4.mul(FM, M4.T(sd * (hullW * 0.5 - 0.22), 2.34, 0)), 0.12, 0.10, hullL - 0.6, white);
      }

      // Raised steel loading ramps at both ends!
      // Pier-facing ramp (-Z): lowered slightly toward the slipway
      gF.box(M4.ch(FM, M4.T(0, 1.52, -(hullL * 0.5 + 2.4)), M4.RX(-0.34)), 7.2, 0.22, 3.8, deckSteel);
      gF.box(M4.ch(FM, M4.T(0, 1.66, -(hullL * 0.5 + 2.4)), M4.RX(-0.34)), 7.35, 0.12, 0.35, ferryYellow);
      // Outer-facing ramp (+Z): raised steeply upright in yellow-and-black stripes
      gF.box(M4.ch(FM, M4.T(0, 2.65, hullL * 0.5 + 1.85), M4.RX(1.18)), 7.2, 0.22, 3.6, deckSteel);
      gF.box(M4.ch(FM, M4.T(0, 3.85, hullL * 0.5 + 2.45), M4.RX(1.18)), 7.35, 0.26, 0.55, ferryYellow);

      // Side-mounted Trafikverket Ferry Superstructure & Twin-Window Wheelhouse Cabin (on starboard +X side)
      const cabX = hullW * 0.5 - 1.35;
      // Lower yellow crew/machinery deckhouse
      gF.box(M4.mul(FM, M4.T(cabX, 2.55, 0)), 2.5, 2.75, 11.2, ferryYellow);
      // Dark passenger porthole windows on deckhouse
      gF.box(M4.mul(FM, M4.T(cabX - 1.26, 2.75, 0)), 0.08, 0.92, 7.6, glass);
      gF.box(M4.mul(FM, M4.T(cabX + 1.26, 2.75, 0)), 0.08, 0.92, 7.6, glass);
      // Upper crisp white wheelhouse / bridge cabin
      gF.box(M4.mul(FM, M4.T(cabX, 4.72, 0)), 2.9, 1.95, 7.2, white);
      // Wrap-around dark-tinted panoramic bridge windows (front, back, sides)
      gF.box(M4.mul(FM, M4.T(cabX, 4.92, 0)), 2.98, 0.88, 6.4, glass);
      gF.box(M4.mul(FM, M4.T(cabX, 4.92, 0)), 2.45, 0.88, 7.28, glass);
      // Blue Trafikverket roof trim cap + sun visors
      gF.box(M4.mul(FM, M4.T(cabX, 5.76, 0)), 3.25, 0.24, 7.75, ferryBlue);
      gF.box(M4.mul(FM, M4.T(cabX, 5.96, 0)), 2.65, 0.16, 6.8, white);

      // Navigation mast, radar bar & lights atop wheelhouse
      const MAST = M4.mul(FM, M4.T(cabX, 6.0, 0.2));
      gF.cyl(MAST, 0.10, 0.06, 3.6, 6, white, true);
      gF.box(M4.mul(MAST, M4.T(0, 2.45, 0)), 2.2, 0.09, 0.09, white);
      gF.box(M4.mul(MAST, M4.T(0, 1.45, 0)), 1.35, 0.18, 0.22, white); // radar scanner
      gF.box(M4.mul(MAST, M4.T(-1.05, 2.58, 0)), 0.18, 0.18, 0.18, redCol); // port light
      gF.box(M4.mul(MAST, M4.T(1.05, 2.58, 0)), 0.18, 0.18, 0.18, [0.14, 0.82, 0.28]); // starboard light
      gF.box(M4.mul(MAST, M4.T(0, 3.68, 0)), 0.20, 0.20, 0.20, [0.98, 0.96, 0.80]); // masthead light

      // Bright orange-red life buoys mounted along both sides of the ferry
      const buoyCol = [0.95, 0.30, 0.08];
      for (const bz of [-7.5, -2.5, 2.5, 7.5]) {
        for (const sd of [-1, 1]) {
          const BM = M4.mul(FM, M4.T(sd * (hullW * 0.5 + 0.04), 1.85, bz));
          gF.box(BM, 0.14, 0.62, 0.62, buoyCol);
          gF.box(M4.mul(BM, M4.T(sd * 0.03, 0, 0)), 0.12, 0.28, 0.28, ferryYellow);
        }
      }
    }

    // 3E. Walkable deck & OBB colliders for Bolmsöleden
    walkableDecks.push(
      makeWalkableDeck('Bolmsöledens färjeläge', 'concrete', cfg.x + dx * (-4), cfg.z + dz * (-4), dx, dz, blockDist + 8, 4.1, deckY, deckY)
    );

    // Left & right pier side railings
    const rLen = blockDist + 4;
    const rMid = rLen * 0.5 - 1;
    for (const sd of [-1, 1]) {
      colliders.push(
        makeOBB(
          cfg.x + rx * (sd * 4.45) + dx * rMid,
          cfg.z + rz * (sd * 4.45) + dz * rMid,
          ry,
          0.55,
          rLen * 0.5,
          1.4
        )
      );
    }

    // Waiting shelter OBB
    colliders.push(
      makeOBB(
        cfg.x + rx * shLat + dx * shT,
        cfg.z + rz * shLat + dz * shT,
        ry,
        2.1,
        2.5,
        3.4
      )
    );

    // (the boom gate and the ferry no longer keep elks off: Bolmsöleden takes you across to the mainland)
    return { x: cfg.x, z: cfg.z, dirX: dx, dirZ: dz, ry, ferryGeo: gF, dock: [cfg.x + dx * ferryCenterT, cfg.z + dz * ferryCenterT] };
  }

  // =========================================================================
  // 4. BOLMSÖ KYRKA — ICONIC WHITE ISLAND CHURCH, BELFRY & CHURCHYARD WALL
  // =========================================================================
  function buildChurch(g, WORLD, hAt, colliders) {
    const cfg = Object.assign({ x: 372, z: 145, r: 0.12 }, WORLD.church || {});
    const cx = cfg.x, cz = cfg.z, r = cfg.r || 0;
    const c = Math.cos(r), s = Math.sin(r);
    const ry = -r; // matches models.js & game.js OBB convention: local (u, v) -> (cx + u*c - v*s, cz + u*s + v*c)

    const toWorld = (u, v) => [cx + u * c - v * s, cz + u * s + v * c];

    // Sample terrain under nave + tower + apse for solid stone plinth
    const samples = [
      [-14, -6], [-14, 6], [0, -6], [0, 6], [14, -6], [14, 6], [0, 0],
    ].map(([u, v]) => {
      const [wx, wz] = toWorld(u, v);
      return hAt(wx, wz);
    });
    const yMin = Math.min(...samples);
    const yMax = Math.max(...samples);
    const baseY = yMax;
    const B = M4.ch(M4.T(cx, baseY, cz), M4.RY(ry));

    // Palette — classic 18th/19th-century Småland parish church
    const plaster = [0.95, 0.94, 0.90];
    const plasterShade = [0.87, 0.86, 0.82];
    const stone = [0.46, 0.46, 0.45];
    const stoneDark = [0.34, 0.35, 0.34];
    const mossStone = [0.38, 0.42, 0.35];
    const slate = [0.19, 0.21, 0.24];
    const slateRidge = [0.14, 0.16, 0.18];
    const copper = [0.24, 0.56, 0.46];
    const copperDark = [0.18, 0.44, 0.36];
    const gold = [0.96, 0.79, 0.22];
    const winGlass = [0.14, 0.19, 0.26];
    const winFrame = [0.82, 0.82, 0.79];
    const oakDark = [0.26, 0.18, 0.12];
    const faluRed = [0.60, 0.16, 0.12];
    const bronze = [0.38, 0.31, 0.18];
    const clockBlue = [0.11, 0.17, 0.28];

    const plinthTop = 0.65;
    const plinthH = (yMax - yMin) + 1.55;
    const naveW = 22.0, naveD = 11.0, naveH = 6.5;
    const roofH = 4.8;

    // 4A. Granite stone plinth (stenfot) + Main White Nave (22 m × 11 m × 6.5 m)
    g.box(M4.mul(B, M4.T(0, plinthTop - plinthH * 0.5, 0)), naveW + 0.55, plinthH, naveD + 0.55, stone);
    g.box(M4.mul(B, M4.T(0, plinthTop + naveH * 0.5, 0)), naveW, naveH, naveD, plaster);
    // Classical molded white eave cornice bands
    g.box(M4.mul(B, M4.T(0, plinthTop + naveH - 0.16, 0)), naveW + 0.38, 0.32, naveD + 0.38, plasterShade);
    g.box(M4.mul(B, M4.T(0, plinthTop + 0.16, 0)), naveW + 0.24, 0.22, naveD + 0.24, plasterShade);

    // Steep dark slate gabled roof over nave
    g.roof(M4.mul(B, M4.T(0, plinthTop + naveH, 0)), naveW + 0.9, naveD + 1.1, roofH, slate);
    // Crisp white gable end infill faces (so east/west gable walls are white plaster, not slate!)
    for (const gx of [-1, 1]) {
      const M0 = M4.mul(B, M4.T(gx * (naveW * 0.5 + 0.02), plinthTop + naveH, 0));
      const a = tp(M0, [0, 0, -naveD * 0.5]);
      const b = tp(M0, [0, 0, naveD * 0.5]);
      const cPt = tp(M0, [0, roofH - 0.15, 0]);
      outTri(g, a, b, cPt, tp(B, [0, plinthTop + naveH + 1, 0]), plaster);
    }
    // Small golden ridge cross on the eastern gable peak
    g.box(M4.mul(B, M4.T(naveW * 0.5 + 0.1, plinthTop + naveH + roofH + 0.65, 0)), 0.12, 1.35, 0.12, gold);
    g.box(M4.mul(B, M4.T(naveW * 0.5 + 0.1, plinthTop + naveH + roofH + 0.95, 0)), 0.12, 0.12, 0.78, gold);

    // Tall arched recessed dark windows along North (-Z) and South (+Z) nave walls (4 per side)
    function addChurchWindow(M, w, h) {
      // White plaster recess frame + stone sill
      g.box(M4.mul(M, M4.T(0, -h * 0.5 - 0.08, 0.06)), w + 0.34, 0.16, 0.24, stone);
      g.box(M4.mul(M, M4.T(0, 0, 0.03)), w + 0.20, h + 0.18, 0.12, winFrame);
      // Recessed dark window pane
      g.box(M4.mul(M, M4.T(0, 0, 0.06)), w, h, 0.10, winGlass);
      // Stepped arched window crown
      g.box(M4.mul(M, M4.T(0, h * 0.5 + 0.24, 0.06)), w * 0.78, 0.44, 0.10, winGlass);
      g.box(M4.mul(M, M4.T(0, h * 0.5 + 0.48, 0.06)), w * 0.46, 0.24, 0.10, winGlass);
      // White vertical & horizontal mullion bars
      g.box(M4.mul(M, M4.T(0, 0.12, 0.115)), 0.08, h + 0.45, 0.04, winFrame);
      g.box(M4.mul(M, M4.T(0, h * 0.16, 0.115)), w, 0.07, 0.04, winFrame);
      g.box(M4.mul(M, M4.T(0, -h * 0.18, 0.115)), w, 0.07, 0.04, winFrame);
    }

    for (const sd of [-1, 1]) {
      for (const wx of [-7.2, -2.4, 2.4, 7.2]) {
        const WM = M4.ch(B, M4.T(wx, plinthTop + 3.55, sd * (naveD * 0.5)), M4.RY(sd > 0 ? 0 : PI));
        addChurchWindow(WM, 1.45, 3.15);
      }
    }

    // South side portal entrance (mid-south nave or west tower) + granite steps
    {
      const PM = M4.mul(B, M4.T(0, plinthTop, naveD * 0.5 + 0.15));
      g.box(M4.mul(PM, M4.T(0, 1.55, 0)), 2.3, 3.1, 0.24, plasterShade);
      g.box(M4.mul(PM, M4.T(0, 1.42, 0.06)), 1.75, 2.8, 0.18, oakDark);
      g.box(M4.mul(PM, M4.T(0, 3.22, 0.12)), 2.65, 0.28, 0.42, plaster);
      // Granite entrance steps
      g.box(M4.mul(PM, M4.T(0, -0.18, 0.55)), 2.8, 0.36, 1.05, stone);
      g.box(M4.mul(PM, M4.T(0, -0.48, 0.95)), 3.2, 0.32, 1.05, stoneDark);
    }

    // 4B. Eastern Apse / Chancel (semi-octagonal plastered projection on +X end)
    {
      const apX = naveW * 0.5 + 1.85;
      const apH = 5.6;
      const AM = M4.mul(B, M4.T(apX, plinthTop, 0));
      g.box(M4.mul(AM, M4.T(-0.3, -plinthH * 0.5, 0)), 4.6, plinthH, 7.8, stone);
      g.box(M4.mul(AM, M4.T(-0.2, apH * 0.5, 0)), 4.2, apH, 7.4, plaster);
      // Chamfered eastern end facet
      g.cyl(M4.ch(AM, M4.T(1.1, 0, 0), M4.RY(PI / 8)), 3.7, 3.7, apH, 8, plaster, true);
      g.cyl(M4.ch(AM, M4.T(1.1, -plinthH, 0), M4.RY(PI / 8)), 3.9, 3.9, plinthH, 8, stone, true);
      // Conical/hipped dark slate apse roof
      g.cone(M4.ch(AM, M4.T(0.6, apH, 0), M4.RY(PI / 8)), 4.35, 3.6, 8, slate);
      // East chancel arched window
      addChurchWindow(M4.ch(AM, M4.T(4.55, 3.1, 0), M4.RY(PI / 2)), 1.25, 2.45);
    }

    // 4C. Tall Square White West Bell Tower (5.5 m × 5.5 m × 15 m) + Copper-Green Lantern Cupola & Golden Cross!
    {
      const twX = -naveW * 0.5 - 2.35;
      const twW = 5.5, twH = 15.0;
      const TM = M4.mul(B, M4.T(twX, plinthTop, 0));

      // Tower granite plinth & main white square shaft
      g.box(M4.mul(TM, M4.T(0, -plinthH * 0.5, 0)), twW + 0.65, plinthH, twW + 0.65, stone);
      g.box(M4.mul(TM, M4.T(0, twH * 0.5, 0)), twW, twH, twW, plaster);
      // Subtle classical string-course cornices at mid-tower and eaves
      g.box(M4.mul(TM, M4.T(0, 7.2, 0)), twW + 0.34, 0.28, twW + 0.34, plasterShade);
      g.box(M4.mul(TM, M4.T(0, twH - 0.22, 0)), twW + 0.52, 0.44, twW + 0.52, plasterShade);

      // Grand West Entrance Portal on the tower face (-X)
      const WPM = M4.ch(TM, M4.T(-twW * 0.5, 0, 0), M4.RY(-PI / 2));
      g.box(M4.mul(WPM, M4.T(0, 1.75, 0.14)), 2.8, 3.5, 0.32, plasterShade);
      g.box(M4.mul(WPM, M4.T(0, 1.55, 0.20)), 2.1, 3.1, 0.20, oakDark);
      g.box(M4.mul(WPM, M4.T(0, 3.62, 0.24)), 3.2, 0.32, 0.46, plaster);
      g.box(M4.mul(WPM, M4.T(0, -0.18, 0.72)), 3.4, 0.36, 1.25, stone);
      g.box(M4.mul(WPM, M4.T(0, -0.50, 1.22)), 3.8, 0.34, 1.15, stoneDark);

      // Louvred dark-wood belfry sound openings + dark-blue-and-gold tower clock faces on all 4 sides
      for (let side = 0; side < 4; side++) {
        const SM = M4.ch(TM, M4.RY(side * PI * 0.5), M4.T(0, 0, twW * 0.5));
        // Tall arched belfry shuttered sound opening
        g.box(M4.mul(SM, M4.T(0, 12.1, 0.04)), 1.65, 2.75, 0.14, oakDark);
        g.box(M4.mul(SM, M4.T(0, 13.55, 0.04)), 1.25, 0.42, 0.14, oakDark);
        // Dark-blue tower clock face with golden hands (skip east face if obscured, fine above nave ridge!)
        g.box(M4.mul(SM, M4.T(0, 9.35, 0.05)), 1.48, 1.48, 0.08, gold);
        g.box(M4.mul(SM, M4.T(0, 9.35, 0.08)), 1.28, 1.28, 0.06, clockBlue);
        g.box(M4.mul(SM, M4.T(0.08, 9.52, 0.12)), 0.10, 0.48, 0.04, gold);
        g.box(M4.mul(SM, M4.T(0.24, 9.35, 0.12)), 0.42, 0.09, 0.04, gold);
      }

      // Flared copper-green bell roof skirt (y = 15.0 -> 17.5)
      g.cyl(M4.ch(TM, M4.T(0, twH, 0), M4.RY(PI / 4)), 4.25, 2.25, 2.45, 4, copper, true);

      // White octagonal lantern drum (y = 17.45 -> 20.15) with dark recessed openings & pillars
      g.cyl(M4.mul(TM, M4.T(0, twH + 2.4, 0)), 1.72, 1.72, 2.7, 8, oakDark, true);
      for (let p = 0; p < 8; p++) {
        const ang = (p / 8) * TAU;
        g.box(M4.mul(TM, M4.T(Math.cos(ang) * 1.82, twH + 3.75, Math.sin(ang) * 1.82)), 0.34, 2.75, 0.34, plaster);
      }
      g.cyl(M4.mul(TM, M4.T(0, twH + 5.05, 0)), 2.15, 2.15, 0.32, 8, plasterShade, true);

      // Domed patinated copper-green cupola cap + spire finial + gleaming GOLDEN CROSS!
      g.cyl(M4.mul(TM, M4.T(0, twH + 5.35, 0)), 2.05, 1.35, 1.35, 8, copper, true);
      g.cone(M4.mul(TM, M4.T(0, twH + 6.68, 0)), 1.35, 2.15, 8, copperDark);
      // Golden orb & tall cross crowning the church (~25.5 m above ground!)
      const crossY = twH + 8.85;
      g.sph(M4.mul(TM, M4.T(0, crossY, 0)), 0.26, 6, 5, gold);
      g.box(M4.mul(TM, M4.T(0, crossY + 1.15, 0)), 0.16, 2.25, 0.16, gold);
      g.box(M4.mul(TM, M4.T(0, crossY + 1.58, 0)), 1.25, 0.16, 0.16, gold);
    }

    // 4D. Separate Traditional Falu-Red Wooden Småland Belfry ("Klockstapel")
    const bfU = -12.5, bfV = 13.5;
    const [bfX, bfZ] = toWorld(bfU, bfV);
    const bfY = hAt(bfX, bfZ);
    {
      const KSM = M4.ch(M4.T(bfX, bfY, bfZ), M4.RY(ry));
      // Stone base footing
      g.box(M4.mul(KSM, M4.T(0, 0.25, 0)), 4.6, 1.2, 4.6, stone);
      // Tapered Falu-red wooden timber bell-tower lower body
      g.cyl(M4.ch(KSM, M4.T(0, 0.80, 0), M4.RY(PI / 4)), 2.95, 2.15, 5.2, 4, faluRed, true);
      // Flared dark shingle apron skirt
      g.cyl(M4.ch(KSM, M4.T(0, 5.85, 0), M4.RY(PI / 4)), 2.75, 2.10, 0.75, 4, slate, true);
      // Open wooden belfry stage with 4 red corner posts & hanging bronze church bells!
      for (const px of [-1.25, 1.25]) {
        for (const pz of [-1.25, 1.25]) {
          g.box(M4.mul(KSM, M4.T(px, 7.65, pz)), 0.28, 2.45, 0.28, faluRed);
        }
      }
      // Horizontal bell-beam & twin bronze bells
      g.box(M4.mul(KSM, M4.T(0, 8.35, 0)), 2.75, 0.24, 0.24, oakDark);
      g.cyl(M4.mul(KSM, M4.T(-0.55, 7.25, 0)), 0.44, 0.22, 0.95, 7, bronze, true);
      g.cyl(M4.mul(KSM, M4.T(0.55, 7.35, 0)), 0.36, 0.18, 0.82, 7, bronze, true);
      // Steep dark shingled pyramidal spire roof + iron finial
      g.cone(M4.ch(KSM, M4.T(0, 8.85, 0), M4.RY(PI / 4)), 2.55, 3.85, 4, slateRidge);
      g.box(M4.mul(KSM, M4.T(0, 13.1, 0)), 0.08, 1.15, 0.08, gold);
    }

    // 4E. Low Mossy Stone Churchyard Wall ("Kyrkogårdsmur") with Open Entrance Gateways!
    // Churchyard rectangle in local church coords: u ∈ [-23, +21], v ∈ [-16, +21]
    // Open gateways on West (u = -23, v ∈ [-3.2, +3.2]) and South (v = +21, u ∈ [-4.2, +4.2])
    const wallSpecs = [
      // North wall (continuous)
      { u0: -23, v0: -16, u1: 21, v1: -16 },
      // East wall (continuous)
      { u0: 21, v0: -16, u1: 21, v1: 21 },
      // West wall north half (leaves open gateway v ∈ [-3.2, +3.2])
      { u0: -23, v0: -16, u1: -23, v1: -3.2 },
      // West wall south half
      { u0: -23, v0: 3.2, u1: -23, v1: 21 },
      // South wall west half (leaves open gateway u ∈ [-4.2, +4.2])
      { u0: -23, v0: 21, u1: -4.2, v1: 21 },
      // South wall east half
      { u0: 4.2, v0: 21, u1: 21, v1: 21 },
    ];

    for (let wi = 0; wi < wallSpecs.length; wi++) {
      const ws = wallSpecs[wi];
      const du = ws.u1 - ws.u0, dv = ws.v1 - ws.v0;
      const totalL = Math.hypot(du, dv);
      const nSub = Math.max(2, Math.round(totalL / 5.5));
      const isAlongU = Math.abs(du) > Math.abs(dv);

      for (let k = 0; k < nSub; k++) {
        const t0 = k / nSub, t1 = (k + 1) / nSub;
        const um = lerp(ws.u0, ws.u1, (t0 + t1) * 0.5);
        const vm = lerp(ws.v0, ws.v1, (t0 + t1) * 0.5);
        const segL = totalL / nSub + 0.14;
        const [wx, wz] = toWorld(um, vm);
        const wy = hAt(wx, wz);
        const WM = M4.ch(M4.T(wx, wy, wz), M4.RY(ry));
        const sx = isAlongU ? segL : 0.88;
        const sz = isAlongU ? 0.88 : segL;
        g.box(M4.mul(WM, M4.T(0, 0.35, 0)), sx, 1.35, sz, (k % 2 === 0) ? stone : mossStone);
        g.box(M4.mul(WM, M4.T(0, 1.08, 0)), sx + 0.08, 0.18, sz + 0.08, stoneDark);
      }

      // Single clean OBB collider per continuous wall segment
      const um = (ws.u0 + ws.u1) * 0.5;
      const vm = (ws.v0 + ws.v1) * 0.5;
      const [wx, wz] = toWorld(um, vm);
      const hw = isAlongU ? (totalL * 0.5 + 0.35) : 0.85;
      const hd = isAlongU ? 0.85 : (totalL * 0.5 + 0.35);
      colliders.push(makeOBB(wx, wz, ry, hw, hd, 1.4));
    }

    // White plastered entrance gate pillars with dark slate caps flanking the 2 open gateways
    const gatePillars = [
      [-23, -3.2], [-23, 3.2], [-4.2, 21], [4.2, 21],
    ];
    for (let i = 0; i < gatePillars.length; i++) {
      const [gu, gv] = gatePillars[i];
      const [wx, wz] = toWorld(gu, gv);
      const wy = hAt(wx, wz);
      const GPM = M4.ch(M4.T(wx, wy, wz), M4.RY(ry));
      g.box(M4.mul(GPM, M4.T(0, 0.95, 0)), 1.05, 2.2, 1.05, plaster);
      g.cone(M4.ch(GPM, M4.T(0, 2.05, 0), M4.RY(PI / 4)), 0.86, 0.55, 4, slate);
    }

    // A few tasteful grey granite gravestones in the churchyard lawn (east & south-east)
    const stones = [
      [8, 12], [11.5, 11.8], [15, 12.2], [9.5, 15.5], [13.5, 15.8],
      [6, -11], [10, -11.2], [14, -10.8], [-4, -11.5], [0, -11.4],
    ];
    for (let i = 0; i < stones.length; i++) {
      const [su, sv] = stones[i];
      const [wx, wz] = toWorld(su, sv);
      const wy = hAt(wx, wz);
      const GSM = M4.ch(M4.T(wx, wy, wz), M4.RY(ry));
      g.box(M4.mul(GSM, M4.T(0, 0.52, 0)), 0.16, 1.08, 0.56, (i % 2 === 0) ? stoneDark : stone);
    }

    // 4F. Church building & belfry OBB colliders
    // Main nave + apse OBB
    const [ncX, ncZ] = toWorld(1.2, 0);
    colliders.push(makeOBB(ncX, ncZ, ry, 13.6, 6.2, 11.5));
    // West bell tower OBB
    const [tcX, tcZ] = toWorld(-13.35, 0);
    colliders.push(makeOBB(tcX, tcZ, ry, 3.4, 3.4, 22.0));
    // Wooden belfry (klockstapel) OBB
    colliders.push(makeOBB(bfX, bfZ, ry, 2.6, 2.6, 11.0));
  }

  // =========================================================================
  // PUBLIC ENTRYPOINT: ISLAND.build(ENG, WORLD, hAt)
  // =========================================================================
  function build(eng, WORLD, hAt) {
    const W = WORLD || {};
    const heightFn = typeof hAt === 'function' ? hAt : () => 1.5;

    const walkableDecks = [];
    const colliders = [];

    const landmarksGeo = new Geo();
    const bridgeInfo = buildBridge(landmarksGeo, W, heightFn, walkableDecks, colliders);
    const ferryInfo = buildFerry(landmarksGeo, W, heightFn, walkableDecks, colliders);
    // the mainland landing of Bolmsöleden (Sunnaryd side), straight across along the ferry route: where the water
    // first gets shallow on the far shore
    let ferry = null;
    {
      const fx = ferryInfo.x, fz = ferryInfo.z, dx = ferryInfo.dirX, dz = ferryInfo.dirZ;
      let tm = 0;
      for (let t = 300; t < 2500; t += 2) if (heightFn(fx + dx * t, fz + dz * t) > -1.0) { tm = t; break; }
      if (tm) {
        const mx = fx + dx * (tm - 1), mz = fz + dz * (tm - 1);
        const mInfo = buildFerry(landmarksGeo, { ferry: { x: mx, z: mz, dirX: -dx, dirZ: -dz } }, heightFn, walkableDecks, colliders, { mainland: true });
        ferry = { mesh: eng.mesh(ferryInfo.ferryGeo), ry: ferryInfo.ry, a: ferryInfo.dock, b: mInfo.dock, deckY: 1.24, landingA: [fx, fz], landingB: [mx, mz] };
      }
    }
    buildChurch(landmarksGeo, W, heightFn, colliders);

    // Real-data worlds bring their own surroundings (WORLD.far), so skip the stylised mainland
    const mainlandGeo = W.real ? new Geo() : buildMainlandGeo(W, bridgeInfo, ferryInfo);

    const mainlandMesh = eng.mesh(mainlandGeo);
    const landmarksMesh = eng.mesh(landmarksGeo);

    return {
      mainlandMesh,
      landmarksMesh,
      walkableDecks,
      colliders,
      ferry,
    };
  }

  return { build };
})();
