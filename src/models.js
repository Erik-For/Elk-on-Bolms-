// Procedural 3D models & world static geometry for "The Elk of Bolmsö"
// Depends on globals from src/engine.js: M4, tp, Geo

const MODELS = (() => {
  'use strict';

  const TAU = Math.PI * 2;
  const PI = Math.PI;

  // Deterministic local PRNG for organic variation without relying on external globals
  let _seed = 7331;
  function srnd() {
    _seed = (_seed * 16807) % 2147483647;
    return (_seed - 1) / 2147483646;
  }

  function shade(col, f) {
    return [
      Math.max(0, Math.min(1, col[0] * f)),
      Math.max(0, Math.min(1, col[1] * f)),
      Math.max(0, Math.min(1, col[2] * f))
    ];
  }

  function mixCol(a, b, t) {
    return [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t
    ];
  }

  // =========================================================================
  // 1. DETAILED TREES (Geo instances — instanced in game.js)
  // =========================================================================

  function buildSpruceGeo() {
    const g = new Geo();
    const barkDark = [0.26, 0.19, 0.14];
    const barkMid = [0.34, 0.24, 0.17];
    const outerA = [0.14, 0.30, 0.16];
    const outerB = [0.16, 0.33, 0.17];
    const innerDark = [0.09, 0.20, 0.12];
    const tipGreen = [0.19, 0.37, 0.19];

    // Flared root base + 3 subtle buttress roots
    g.mat = ENG.MAT.BARK;
    g.cyl(M4.id(), 0.44, 0.27, 0.7, 6, barkDark, false);
    for (let i = 0; i < 3; i++) {
      const a = i * (TAU / 3) + 0.35;
      const rm = M4.ch(M4.RY(a), M4.T(0.24, 0.22, 0), M4.RZ(-0.55));
      g.box(rm, 0.18, 0.55, 0.16, barkDark);
    }
    // Tapered main trunk
    g.cyl(M4.T(0, 0.6, 0), 0.27, 0.11, 4.2, 6, barkMid, false);
    g.mat = -1;

    // 6 stacked, slightly offset/rotated scalloped bough layers
    // Alternating dark inner shadow skirts & brighter outer scalloped cones
    const layers = [
      { y: 1.55, r: 2.55, h: 2.75, seg: 8, rot: 0.10, ox: 0.04, oz: -0.03, col: outerA, inCol: innerDark },
      { y: 3.15, r: 2.25, h: 2.55, seg: 8, rot: 0.48, ox: -0.05, oz: 0.04, col: outerB, inCol: innerDark },
      { y: 4.70, r: 1.92, h: 2.35, seg: 7, rot: 0.92, ox: 0.03, oz: 0.05, col: outerA, inCol: innerDark },
      { y: 6.15, r: 1.58, h: 2.15, seg: 7, rot: 1.35, ox: -0.04, oz: -0.04, col: outerB, inCol: innerDark },
      { y: 7.50, r: 1.22, h: 1.95, seg: 7, rot: 1.78, ox: 0.03, oz: -0.02, col: outerA, inCol: innerDark },
      { y: 8.75, r: 0.88, h: 1.70, seg: 6, rot: 2.20, ox: -0.02, oz: 0.03, col: outerB, inCol: innerDark }
    ];

    g.mat = ENG.MAT.NEEDLES;
    for (const L of layers) {
      // Inner slightly wider dark-needled shadow layer underneath
      const mIn = M4.ch(M4.T(L.ox, L.y - 0.16, L.oz), M4.RY(L.rot + PI / L.seg));
      g.cone(mIn, L.r * 0.94, L.h * 0.82, L.seg, L.inCol);

      // Scalloped outer bough skirt: build with subtle undulating radius per segment
      const mOut = M4.ch(M4.T(L.ox, L.y, L.oz), M4.RY(L.rot));
      const apex = tp(mOut, [0, L.h, 0]);
      const baseMid = tp(mOut, [0, 0.22, 0]);
      const nSub = L.seg * 2;
      for (let i = 0; i < nSub; i++) {
        const a0 = (i / nSub) * TAU;
        const a1 = ((i + 1) / nSub) * TAU;
        const r0 = L.r * (i % 2 === 0 ? 1.06 : 0.82);
        const r1 = L.r * ((i + 1) % 2 === 0 ? 1.06 : 0.82);
        const y0 = i % 2 === 0 ? -0.10 : 0.14;
        const y1 = (i + 1) % 2 === 0 ? -0.10 : 0.14;
        const p0 = tp(mOut, [Math.cos(a0) * r0, y0, Math.sin(a0) * r0]);
        const p1 = tp(mOut, [Math.cos(a1) * r1, y1, Math.sin(a1) * r1]);
        const fCol = i % 2 === 0 ? L.col : shade(L.col, 0.86);
        g.tri(p0, apex, p1, fCol);
        // Subtle dark underside so looking up under boughs feels solid
        g.tri(p1, baseMid, p0, L.inCol);
      }
    }

    // Slender spire tip (~11.8m total height)
    g.cone(M4.T(0, 9.75, 0), 0.56, 2.05, 6, tipGreen);
    g.mat = -1;
    return g;
  }

  function buildBirchGeo() {
    const g = new Geo();
    const darkBase = [0.22, 0.20, 0.19];
    const whiteBark = [0.91, 0.89, 0.85];
    const creamBark = [0.86, 0.84, 0.79];
    const lenticel = [0.19, 0.18, 0.17];

    // Rough dark root base
    g.cyl(M4.id(), 0.27, 0.20, 0.75, 6, darkBase, false);

    // Slightly curved segmented white trunk up to y ~ 5.3m
    const seg1 = M4.ch(M4.T(0, 0.68, 0), M4.RZ(0.05), M4.RX(-0.03));
    g.cyl(seg1, 0.20, 0.17, 1.85, 6, whiteBark, false);
    const seg2 = M4.ch(M4.T(-0.09, 2.45, -0.05), M4.RZ(-0.04), M4.RX(0.04));
    g.cyl(seg2, 0.17, 0.13, 1.75, 6, creamBark, false);
    const seg3 = M4.ch(M4.T(-0.03, 4.12, 0.02), M4.RZ(0.03), M4.RX(-0.02));
    g.cyl(seg3, 0.13, 0.08, 1.45, 5, whiteBark, false);

    // Iconic horizontal dark birch lenticel bands along trunk
    const bands = [
      [seg1, 0.35, 0.198, 0.09],
      [seg1, 0.92, 0.190, 0.06],
      [seg1, 1.48, 0.180, 0.08],
      [seg2, 0.42, 0.165, 0.07],
      [seg2, 1.05, 0.152, 0.06],
      [seg2, 1.52, 0.142, 0.08],
      [seg3, 0.55, 0.118, 0.06]
    ];
    for (const [m, y, r, h] of bands) {
      g.cyl(M4.mul(m, M4.T(0, y, 0)), r, r * 0.98, h, 6, lenticel, false);
    }

    // 3 forked upper white branches
    const br1 = M4.ch(M4.T(-0.04, 3.85, 0.0), M4.RY(0.4), M4.RZ(-0.58));
    g.cyl(br1, 0.085, 0.045, 2.05, 5, whiteBark, false);
    const br2 = M4.ch(M4.T(-0.04, 4.35, 0.02), M4.RY(2.5), M4.RZ(-0.52));
    g.cyl(br2, 0.078, 0.042, 1.95, 5, whiteBark, false);
    const br3 = M4.ch(M4.T(-0.02, 4.85, 0.0), M4.RY(4.5), M4.RZ(-0.48));
    g.cyl(br3, 0.072, 0.038, 1.75, 5, whiteBark, false);

    // 7 airy, multi-toned light-green / yellow-green foliage clusters (total height ~9.1m)
    const clusters = [
      { p: [0.0, 6.2, 0.0], r: 1.95, sy: 0.80, col: [0.30, 0.53, 0.19] },
      { p: [1.15, 5.4, 0.55], r: 1.55, sy: 0.78, col: [0.38, 0.60, 0.22] },
      { p: [-1.15, 5.7, 0.65], r: 1.50, sy: 0.76, col: [0.26, 0.49, 0.17] },
      { p: [-0.35, 5.5, -1.15], r: 1.48, sy: 0.80, col: [0.34, 0.56, 0.20] },
      { p: [0.75, 7.1, -0.55], r: 1.45, sy: 0.82, col: [0.42, 0.62, 0.24] },
      { p: [-0.65, 7.3, 0.25], r: 1.38, sy: 0.80, col: [0.29, 0.52, 0.18] },
      { p: [0.05, 8.1, -0.05], r: 1.25, sy: 0.84, col: [0.40, 0.61, 0.23] }
    ];
    g.mat = ENG.MAT.LEAVES;
    for (let idx = 0; idx < clusters.length; idx++) {
      const c = clusters[idx];
      g.sph(M4.ch(M4.T(c.p[0], c.p[1], c.p[2]), M4.S(1, c.sy, 1)), c.r, idx === 0 ? 7 : 6, 4, c.col);
    }
    g.mat = -1;
    return g;
  }

  function buildBroadleafGeo() {
    // Broad-leaved tree (oak / maple / aspen type): sturdy grey-brown trunk, a few limbs, a wide rounded dark-green crown
    const g = new Geo();
    const bark = [0.30, 0.26, 0.22], barkLt = [0.38, 0.33, 0.28];
    g.mat = ENG.MAT.BARK;
    g.cyl(M4.id(), 0.42, 0.32, 0.6, 7, bark, false);
    const t1 = M4.ch(M4.T(0, 0.55, 0), M4.RZ(0.04), M4.RX(0.03));
    g.cyl(t1, 0.32, 0.25, 2.6, 7, bark, false);
    const limbs = [[0.3, -0.62, 3.0, 2.3], [2.4, -0.55, 3.1, 2.1], [4.4, -0.66, 2.9, 2.2], [1.3, -0.25, 3.2, 2.0]];
    for (const [ry, rz, y, L] of limbs) {
      g.cyl(M4.ch(M4.T(0, y, 0), M4.RY(ry), M4.RZ(rz)), 0.17, 0.08, L, 5, barkLt, false);
    }
    const clusters = [
      { p: [0.0, 5.3, 0.0], r: 2.6, sy: 0.78, col: [0.20, 0.40, 0.14] },
      { p: [1.7, 4.6, 0.5], r: 1.9, sy: 0.75, col: [0.24, 0.44, 0.15] },
      { p: [-1.6, 4.7, 0.7], r: 1.9, sy: 0.74, col: [0.18, 0.37, 0.12] },
      { p: [-0.4, 4.5, -1.7], r: 1.85, sy: 0.76, col: [0.22, 0.42, 0.14] },
      { p: [0.9, 4.3, -1.3], r: 1.6, sy: 0.75, col: [0.26, 0.46, 0.16] },
      { p: [0.6, 6.4, 0.6], r: 1.8, sy: 0.8, col: [0.25, 0.45, 0.16] },
      { p: [-0.7, 6.5, -0.5], r: 1.7, sy: 0.8, col: [0.21, 0.41, 0.13] }
    ];
    g.mat = ENG.MAT.LEAVES;
    for (let i = 0; i < clusters.length; i++) {
      const c = clusters[i];
      g.sph(M4.ch(M4.T(c.p[0], c.p[1], c.p[2]), M4.S(1, c.sy, 1)), c.r, i === 0 ? 7 : 6, 4, c.col);
    }
    g.mat = -1;
    return g;
  }

  function buildPineGeo() {
    // Iconic Småland Scots pine (tall): grey-brown lower bark -> warm reddish-orange upper bark + flat umbrella crowns
    const g = new Geo();
    const lowBark = [0.29, 0.24, 0.20];
    const midBark = [0.42, 0.28, 0.20];
    const redBark = [0.68, 0.35, 0.19];
    const redBarkLt = [0.74, 0.40, 0.22];

    // Flared base
    g.mat = ENG.MAT.BARK;
    g.cyl(M4.id(), 0.42, 0.29, 0.75, 6, lowBark, false);
    // Lower gnarled dark-grey/brown trunk
    const s1 = M4.ch(M4.T(0, 0.68, 0), M4.RZ(0.05), M4.RX(-0.02));
    g.cyl(s1, 0.29, 0.24, 2.6, 6, lowBark, false);
    const s2 = M4.ch(M4.T(-0.13, 3.22, -0.05), M4.RZ(-0.04), M4.RX(0.04));
    g.cyl(s2, 0.24, 0.20, 2.2, 6, midBark, false);
    // Upper iconic reddish-orange Scots pine bark
    const s3 = M4.ch(M4.T(-0.04, 5.36, 0.04), M4.RZ(0.04), M4.RX(-0.03));
    g.cyl(s3, 0.20, 0.15, 2.5, 6, redBark, false);
    const s4 = M4.ch(M4.T(-0.14, 7.80, -0.03), M4.RZ(-0.03), M4.RX(0.02));
    g.cyl(s4, 0.15, 0.09, 2.1, 6, redBarkLt, false);

    // 4 angled gnarled reddish-orange upper limbs
    const limbs = [
      { y: 7.3, yaw: 0.3, tilt: -0.92, len: 2.15, r: 0.095 },
      { y: 7.9, yaw: 2.1, tilt: -0.85, len: 2.05, r: 0.09 },
      { y: 8.4, yaw: 3.9, tilt: -0.88, len: 1.95, r: 0.085 },
      { y: 9.0, yaw: 5.3, tilt: -0.78, len: 1.65, r: 0.075 }
    ];
    for (const lb of limbs) {
      const lm = M4.ch(M4.T(-0.10, lb.y, 0.0), M4.RY(lb.yaw), M4.RZ(lb.tilt));
      g.cyl(lm, lb.r, lb.r * 0.45, lb.len, 5, redBarkLt, false);
    }
    g.mat = -1;

    // 5 broad flat-topped umbrella pine needle crowns (deep blue-green; total height ~11.6m)
    const crowns = [
      { p: [1.55, 8.65, 0.55], rx: 1.85, ry: 0.72, rz: 1.65, col: [0.13, 0.27, 0.20] },
      { p: [-1.10, 9.10, 1.35], rx: 1.75, ry: 0.68, rz: 1.60, col: [0.16, 0.31, 0.22] },
      { p: [-1.35, 9.55, -1.10], rx: 1.80, ry: 0.70, rz: 1.70, col: [0.11, 0.24, 0.18] },
      { p: [0.85, 10.05, -1.15], rx: 1.60, ry: 0.66, rz: 1.55, col: [0.15, 0.30, 0.21] },
      { p: [-0.05, 10.85, 0.05], rx: 2.25, ry: 0.78, rz: 2.10, col: [0.17, 0.33, 0.23] }
    ];
    g.mat = ENG.MAT.NEEDLES;
    for (const c of crowns) {
      g.sph(M4.ch(M4.T(c.p[0], c.p[1], c.p[2]), M4.S(c.rx, c.ry, c.rz)), 1.0, 8, 5, c.col);
    }
    g.mat = -1;
    return g;
  }

  // =========================================================================
  // 2. DETAILED FOLIAGE (Geo instances — instanced in game.js)
  // =========================================================================

  function buildGrassGeo() {
    const g = new Geo();
    const greens = [
      [0.24, 0.47, 0.16],
      [0.29, 0.52, 0.18],
      [0.20, 0.42, 0.14],
      [0.33, 0.56, 0.20],
      [0.25, 0.48, 0.17],
      [0.22, 0.44, 0.15]
    ];
    const blades = [
      { yaw: 0.0, lean: 0.24, h: 0.62, w: 0.11, ox: 0.04, oz: 0.02 },
      { yaw: 1.05, lean: 0.28, h: 0.54, w: 0.10, ox: -0.05, oz: 0.04 },
      { yaw: 2.15, lean: 0.22, h: 0.65, w: 0.11, ox: 0.03, oz: -0.06 },
      { yaw: 3.20, lean: 0.30, h: 0.48, w: 0.10, ox: -0.04, oz: -0.03 },
      { yaw: 4.30, lean: 0.26, h: 0.58, w: 0.11, ox: 0.06, oz: 0.05 },
      { yaw: 5.35, lean: 0.20, h: 0.50, w: 0.09, ox: -0.02, oz: 0.06 }
    ];
    blades.forEach((b, i) => {
      const m = M4.ch(M4.T(b.ox, 0, b.oz), M4.RY(b.yaw));
      const p0 = tp(m, [-b.w * 0.5, 0, 0]);
      const p1 = tp(m, [b.w * 0.5, 0, 0]);
      const tip = tp(m, [0, b.h, b.lean]);
      g.triDouble(p0, p1, tip, greens[i]);
    });
    return g;
  }

  function buildFlowerGeo() {
    const g = new Geo();
    const leafCol = [0.22, 0.46, 0.16];
    const stemCol = [0.26, 0.50, 0.18];

    // Small green leaf tuft at base
    for (let i = 0; i < 4; i++) {
      const m = M4.RY(i * (TAU / 4) + 0.3);
      g.triDouble(tp(m, [-0.06, 0, 0]), tp(m, [0.06, 0, 0]), tp(m, [0, 0.20, 0.22]), leafCol);
    }

    // 5 colorful wildflower stems & blossoms (buttercup gold, oxeye daisy white, violet lupine hints)
    const blooms = [
      { x: 0.0, z: 0.0, h: 0.48, r: 0.10, col: [0.98, 0.85, 0.18], ctr: [0.92, 0.62, 0.08] },
      { x: 0.18, z: 0.12, h: 0.42, r: 0.11, col: [0.98, 0.98, 0.95], ctr: [0.96, 0.78, 0.14] },
      { x: -0.17, z: 0.10, h: 0.45, r: 0.09, col: [0.76, 0.62, 0.96], ctr: [0.95, 0.88, 0.40] },
      { x: -0.10, z: -0.18, h: 0.38, r: 0.10, col: [0.98, 0.86, 0.20], ctr: [0.88, 0.56, 0.08] },
      { x: 0.15, z: -0.15, h: 0.44, r: 0.10, col: [0.97, 0.96, 0.92], ctr: [0.95, 0.76, 0.15] }
    ];
    for (const fl of blooms) {
      // Slender stem
      g.triDouble([fl.x * 0.3 - 0.015, 0, fl.z * 0.3], [fl.x * 0.3 + 0.015, 0, fl.z * 0.3], [fl.x, fl.h, fl.z], stemCol);
      // Petal rosette (crossed tilted quads) + center
      const m1 = M4.ch(M4.T(fl.x, fl.h, fl.z), M4.RX(0.15));
      const r = fl.r;
      g.quadDouble(
        tp(m1, [-r, 0, -r * 0.45]), tp(m1, [r, 0, -r * 0.45]),
        tp(m1, [r, 0.02, r * 0.45]), tp(m1, [-r, 0.02, r * 0.45]), fl.col
      );
      g.quadDouble(
        tp(m1, [-r * 0.45, 0.01, -r]), tp(m1, [r * 0.45, 0.01, -r]),
        tp(m1, [r * 0.45, 0.01, r]), tp(m1, [-r * 0.45, 0.01, r]), fl.col
      );
      g.box(M4.T(fl.x, fl.h + 0.025, fl.z), r * 0.55, 0.035, r * 0.55, fl.ctr);
    }
    return g;
  }

  function buildFernGeo() {
    const g = new Geo();
    const baseGreen = [0.16, 0.40, 0.14];
    const tipGreen = [0.24, 0.52, 0.18];
    const nFronds = 6;
    for (let i = 0; i < nFronds; i++) {
      const yaw = (i / nFronds) * TAU + (i % 2) * 0.14;
      const len = 0.62 + (i % 2) * 0.08;
      const hMid = 0.28 + (i % 3) * 0.04;
      const hTip = 0.18 + (i % 2) * 0.05;
      const m = M4.RY(yaw);
      // Inner frond segment
      const a0 = tp(m, [-0.04, 0.02, 0.04]);
      const a1 = tp(m, [0.04, 0.02, 0.04]);
      const b0 = tp(m, [-0.15, hMid, len * 0.52]);
      const b1 = tp(m, [0.15, hMid, len * 0.52]);
      const tip = tp(m, [0, hTip, len]);
      g.quadDouble(a0, a1, b1, b0, baseGreen);
      g.triDouble(b0, b1, tip, tipGreen);
    }
    return g;
  }

  function buildBushGeo() {
    // Low spreading Småland bilberry / heather shrub (blåbärsris)
    const g = new Geo();
    const mounds = [
      { p: [0.0, 0.24, 0.0], s: [0.42, 0.28, 0.38], col: [0.16, 0.36, 0.14] },
      { p: [0.24, 0.19, 0.14], s: [0.30, 0.22, 0.28], col: [0.21, 0.42, 0.16] },
      { p: [-0.24, 0.20, 0.12], s: [0.31, 0.23, 0.27], col: [0.18, 0.39, 0.15] },
      { p: [0.02, 0.18, -0.22], s: [0.32, 0.21, 0.26], col: [0.20, 0.35, 0.17] }
    ];
    for (const m of mounds) {
      g.sph(M4.ch(M4.T(m.p[0], m.p[1], m.p[2]), M4.S(m.s[0], m.s[1], m.s[2])), 1.0, 5, 3, m.col);
    }
    // Tiny dark blue bilberries peeking out of the leaves
    const berryCol = [0.13, 0.17, 0.38];
    const berries = [
      [0.14, 0.42, 0.10],
      [-0.16, 0.40, 0.14],
      [0.32, 0.33, 0.18],
      [-0.30, 0.34, -0.02],
      [0.08, 0.36, -0.22],
      [-0.06, 0.48, -0.05]
    ];
    for (const bp of berries) {
      g.box(M4.T(bp[0], bp[1], bp[2]), 0.065, 0.065, 0.065, berryCol);
    }
    return g;
  }

  function buildRockGeo() {
    // Faceted mossy Småland granite boulder
    const g = new Geo();
    const granA = [0.45, 0.46, 0.47];
    const granB = [0.38, 0.39, 0.41];
    const granC = [0.51, 0.51, 0.50];
    const mossA = [0.22, 0.41, 0.17];
    const mossB = [0.27, 0.46, 0.19];

    g.mat = ENG.MAT.ROCK;
    g.sph(M4.ch(M4.T(0, 0.28, 0), M4.RY(0.4), M4.S(0.68, 0.46, 0.58)), 1.0, 6, 4, granA);
    g.box(M4.ch(M4.T(0.32, 0.20, 0.18), M4.RY(0.7), M4.RZ(-0.22)), 0.62, 0.46, 0.54, granB);
    g.box(M4.ch(M4.T(-0.28, 0.24, -0.15), M4.RY(-0.5), M4.RX(0.18)), 0.58, 0.52, 0.52, granC);
    // Green moss caps clinging to upper granite faces
    g.mat = ENG.MAT.MOSS;
    g.sph(M4.ch(M4.T(0.02, 0.62, 0.02), M4.S(0.48, 0.14, 0.40)), 1.0, 6, 3, mossA);
    g.sph(M4.ch(M4.T(-0.24, 0.46, -0.14), M4.S(0.28, 0.10, 0.26)), 1.0, 5, 3, mossB);
    g.mat = -1;
    return g;
  }

  function buildReedGeo() {
    // Cluster of 6 tall lakeside sedge/reed blades + 2 cattail seed heads (~1.5m tall)
    const g = new Geo();
    const reedA = [0.24, 0.42, 0.17];
    const reedB = [0.30, 0.47, 0.19];
    const catCol = [0.32, 0.18, 0.10];

    const blades = [
      { yaw: 0.1, h: 1.52, lean: 0.28, ox: 0.05, oz: 0.02 },
      { yaw: 1.15, h: 1.38, lean: 0.32, ox: -0.06, oz: 0.05 },
      { yaw: 2.25, h: 1.62, lean: 0.25, ox: 0.02, oz: -0.07 },
      { yaw: 3.30, h: 1.44, lean: 0.30, ox: -0.05, oz: -0.04 },
      { yaw: 4.40, h: 1.56, lean: 0.26, ox: 0.07, oz: 0.06 },
      { yaw: 5.45, h: 1.34, lean: 0.24, ox: -0.03, oz: 0.07 }
    ];
    blades.forEach((b, i) => {
      const m = M4.ch(M4.T(b.ox, 0, b.oz), M4.RY(b.yaw));
      g.triDouble(tp(m, [-0.038, 0, 0]), tp(m, [0.038, 0, 0]), tp(m, [0, b.h, b.lean]), i % 2 ? reedA : reedB);
    });

    // 2 cattail stalks with velvety brown seed heads
    const tails = [
      { ox: 0.08, oz: -0.03, rz: -0.07, rx: 0.05, h: 1.46 },
      { ox: -0.09, oz: 0.06, rz: 0.08, rx: -0.06, h: 1.32 }
    ];
    for (const ct of tails) {
      const m = M4.ch(M4.T(ct.ox, 0, ct.oz), M4.RZ(ct.rz), M4.RX(ct.rx));
      g.cyl(m, 0.018, 0.014, ct.h, 5, reedA, false);
      g.cyl(M4.mul(m, M4.T(0, ct.h - 0.32, 0)), 0.046, 0.044, 0.24, 6, catCol, true);
    }
    return g;
  }

  // =========================================================================
  // 3. DETAILED SWEDISH BUILDINGS
  // =========================================================================

  function inferBuildingType(b) {
    if (b.type) return b.type;
    if (b.h >= 4.0) return 'barn';
    if (b.h <= 2.8 || (b.w <= 6.2 && b.d <= 6.2)) return 'shed';
    if (b.p[1] > 320 && b.p[0] > 40 && b.w >= 11) return 'shop';
    return 'house';
  }

  // Detailed paned Swedish window (spröjs) placed on a wall facing +Z in local frame M
  function addWindow(g, M, ww, wh, trimCol) {
    const glassCol = [0.14, 0.22, 0.29];
    const glassRef = [0.22, 0.33, 0.42];
    const mullionW = 0.055;
    // Outer white trim frame
    g.box(M4.mul(M, M4.T(0, 0, 0.03)), ww, wh, 0.07, trimCol);
    // Dark recessed reflective glass pane
    g.box(M4.mul(M, M4.T(0, 0, 0.048)), ww - 0.20, wh - 0.20, 0.05, glassCol);
    // Subtle upper sky reflection glint
    g.box(M4.mul(M, M4.T(-ww * 0.14, wh * 0.16, 0.074)), ww * 0.28, wh * 0.24, 0.01, glassRef);
    // Cross mullions (spröjs)
    g.box(M4.mul(M, M4.T(0, 0, 0.068)), mullionW, wh - 0.16, 0.04, trimCol);
    g.box(M4.mul(M, M4.T(0, wh * 0.06, 0.068)), ww - 0.16, mullionW, 0.04, trimCol);
    // Bottom windowsill & top lintel drip cap
    g.box(M4.mul(M, M4.T(0, -wh / 2 - 0.035, 0.07)), ww + 0.14, 0.075, 0.14, trimCol);
    g.box(M4.mul(M, M4.T(0, wh / 2 + 0.04, 0.065)), ww + 0.12, 0.085, 0.12, trimCol);
  }

  // Detailed overhanging gabled roof with gable walls, dark eave underside, white bargeboards (vindskivor) & metal ridge cap
  function addGabledRoof(g, B, w, d, baseY, rh, roofCol, wallCol, trimCol) {
    const ovX = 0.48;
    const ovZ = 0.48;
    const hw = w / 2;
    const hd = d / 2;
    const rw = w + ovX * 2;
    const halfD = hd + ovZ;
    const slopeLen = Math.hypot(halfD, rh);
    const slopeAngle = Math.atan2(rh, halfD);
    const roofThick = 0.15;
    const eaveUnder = shade(roofCol, 0.48);
    const ridgeCol = [0.20, 0.21, 0.23];

    // Gable end triangles in wall color (at x = ±w/2)
    const M0 = M4.mul(B, M4.T(0, baseY, 0));
    const gL0 = tp(M0, [-hw, 0, -hd]), gL1 = tp(M0, [-hw, 0, hd]), gL2 = tp(M0, [-hw, rh, 0]);
    const gR0 = tp(M0, [hw, 0, hd]), gR1 = tp(M0, [hw, 0, -hd]), gR2 = tp(M0, [hw, rh, 0]);
    g.mat = ENG.MAT.WOOD;
    g.tri(gL0, gL1, gL2, wallCol);
    g.tri(gR0, gR1, gR2, wallCol);
    g.mat = -1;

    // Two overhanging sloped roof planes (front +Z slope and back -Z slope)
    for (const sd of [-1, 1]) {
      const midZ = sd * halfD * 0.5;
      const midY = baseY + rh * 0.5 + 0.05;
      const tilt = sd * slopeAngle;
      const sm = M4.ch(B, M4.T(0, midY, midZ), M4.RX(tilt));
      // Main colored roof deck
      g.mat = ENG.MAT.ROOF;
      g.box(sm, rw, roofThick, slopeLen + 0.12, roofCol);
      g.mat = -1;
      // Darker underside eave soffit
      g.box(M4.mul(sm, M4.T(0, -roofThick * 0.55, 0)), rw - 0.08, 0.04, slopeLen + 0.06, eaveUnder);
      // White/trim gable bargeboards (vindskivor) on both gable ends
      for (const gx of [-1, 1]) {
        const bm = M4.mul(sm, M4.T(gx * (rw / 2 + 0.02), 0.02, 0));
        g.box(bm, 0.09, roofThick + 0.10, slopeLen + 0.16, trimCol);
      }
      // Subtle eave gutter along bottom edge
      g.box(M4.mul(B, M4.T(0, baseY - 0.04, sd * (halfD + 0.04))), rw + 0.04, 0.09, 0.10, ridgeCol);
    }

    // Dark metal ridge cap (nockplåt) running along the peak
    g.box(M4.mul(B, M4.T(0, baseY + rh + 0.12, 0)), rw + 0.10, 0.14, 0.24, ridgeCol);
  }

  function buildBuildings(WORLD, hAt) {
    const g = new Geo();
    const colliders = [];

    const stoneMain = [0.43, 0.43, 0.41];
    const stoneDark = [0.34, 0.35, 0.34];
    const brickCol = [0.54, 0.22, 0.17];
    const capCol = [0.24, 0.25, 0.26];
    const woodStep = [0.46, 0.35, 0.25];
    const porchFloor = [0.50, 0.39, 0.28];

    (WORLD.bld || []).forEach((b) => {
      const [x, z] = b.p;
      const c = Math.cos(b.r);
      const s = Math.sin(b.r);
      const type = inferBuildingType(b);

      const hs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) =>
        hAt(x + c * u * (b.w / 2) - s * v * (b.d / 2), z + s * u * (b.w / 2) + c * v * (b.d / 2))
      );
      const y0 = Math.min(...hs);
      const y1 = Math.max(...hs);
      const ry = -b.r;
      const B = M4.ch(M4.T(x, y1, z), M4.RY(ry));

      const plinthH = y1 - y0 + 0.95;
      const plinthTop = 0.34;
      const wallBaseY = plinthTop;
      const rh = b.rh != null ? b.rh : Math.max(1.65, b.d * 0.44);   // b.rh: measured from Lantmäteriet's laser data

      // Trim color: crisp Swedish white unless walls are already bright white
      const isWhiteWall = b.wall[0] > 0.85 && b.wall[1] > 0.85 && b.wall[2] > 0.80;
      const trim = isWhiteWall ? [0.32, 0.25, 0.20] : [0.95, 0.94, 0.91];

      // 1. Stone plinth foundation (stenfot) + corner granite quoins
      g.mat = ENG.MAT.ROCK;
      g.box(M4.mul(B, M4.T(0, plinthTop - plinthH / 2, 0)), b.w + 0.24, plinthH, b.d + 0.24, stoneMain);
      g.mat = -1;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        g.box(
          M4.mul(B, M4.T(u * (b.w / 2 + 0.08), plinthTop - plinthH / 2 + 0.04, v * (b.d / 2 + 0.08))),
          0.34, plinthH - 0.06, 0.34, stoneDark
        );
      }

      // 2. Main walls + corner trim boards (knutbrädor) + eave fascia & drip board
      g.mat = ENG.MAT.WOOD;
      g.box(M4.mul(B, M4.T(0, wallBaseY + b.h / 2, 0)), b.w, b.h, b.d, b.wall);
      g.mat = -1;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        g.box(
          M4.mul(B, M4.T(u * (b.w / 2 + 0.01), wallBaseY + b.h / 2, v * (b.d / 2 + 0.01))),
          0.24, b.h + 0.04, 0.24, trim
        );
      }
      // Horizontal eave fascia & base trim
      for (const sd of [-1, 1]) {
        g.box(M4.mul(B, M4.T(0, wallBaseY + b.h - 0.07, sd * (b.d / 2 + 0.04))), b.w + 0.14, 0.16, 0.08, trim);
        g.box(M4.mul(B, M4.T(0, wallBaseY + 0.06, sd * (b.d / 2 + 0.04))), b.w + 0.10, 0.10, 0.07, trim);
      }

      // 3. Overhanging gabled roof
      addGabledRoof(g, B, b.w, b.d, wallBaseY + b.h, rh, b.roof, b.wall, trim);

      // 4. Type-specific entrances, windows & features
      if (type === 'shop') {
        // Bolmsö Lanthandel: striped red-and-white awning, display windows, shop signboard & chimney
        const doorW = 1.25;
        const doorH = 2.25;
        // Front door recessed with glass pane
        g.box(M4.mul(B, M4.T(0, wallBaseY + doorH / 2, b.d / 2 + 0.03)), doorW + 0.18, doorH + 0.10, 0.10, trim);
        g.box(M4.mul(B, M4.T(0, wallBaseY + doorH / 2, b.d / 2 + 0.06)), doorW, doorH, 0.08, [0.16, 0.34, 0.22]);
        g.box(M4.mul(B, M4.T(0, wallBaseY + 1.48, b.d / 2 + 0.095)), 0.72, 0.85, 0.04, [0.16, 0.25, 0.32]);
        // Shop step
        g.box(M4.mul(B, M4.T(0, wallBaseY - 0.12, b.d / 2 + 0.55)), 2.2, 0.24, 0.95, stoneDark);

        // Large display storefront windows flanking the entrance
        const dispOff = Math.min(b.w * 0.28, b.w / 2 - 1.55);
        for (const sx of [-1, 1]) {
          const wm = M4.mul(B, M4.T(sx * dispOff, wallBaseY + 1.55, b.d / 2));
          addWindow(g, wm, 2.25, 1.55, trim);
        }

        // Striped red-and-white storefront awning across front
        const awnW = Math.min(b.w - 0.8, 9.6);
        const stripes = 9;
        const sw = awnW / stripes;
        const awnM = M4.ch(B, M4.T(0, wallBaseY + 2.58, b.d / 2 + 0.78), M4.RX(0.32));
        for (let k = 0; k < stripes; k++) {
          const sx = -awnW / 2 + (k + 0.5) * sw;
          const sc = k % 2 === 0 ? [0.86, 0.15, 0.14] : [0.97, 0.96, 0.93];
          g.box(M4.mul(awnM, M4.T(sx, 0, 0)), sw + 0.01, 0.08, 1.65, sc);
          // Front hanging valance strip
          g.box(
            M4.mul(B, M4.T(sx, wallBaseY + 2.18, b.d / 2 + 1.54)),
            sw + 0.01, 0.28, 0.06, sc
          );
        }

        // Wooden shop signboard ("BOLMSÖ LANTHANDEL") mounted above awning
        const signY = wallBaseY + Math.min(b.h - 0.32, 3.02);
        g.box(M4.mul(B, M4.T(0, signY, b.d / 2 + 0.10)), 4.6, 0.68, 0.10, [0.14, 0.30, 0.19]);
        g.box(M4.mul(B, M4.T(0, signY, b.d / 2 + 0.13)), 4.35, 0.48, 0.07, [0.96, 0.93, 0.84]);
        // Stylized lettering bars on sign
        g.box(M4.mul(B, M4.T(0, signY + 0.08, b.d / 2 + 0.17)), 3.2, 0.11, 0.02, [0.68, 0.14, 0.12]);
        g.box(M4.mul(B, M4.T(0, signY - 0.10, b.d / 2 + 0.17)), 2.2, 0.08, 0.02, [0.18, 0.28, 0.22]);

        // Back wall windows
        const nb = Math.max(2, Math.floor(b.w / 3.4));
        for (let k = 0; k < nb; k++) {
          const u = ((k + 0.5) / nb) * b.w - b.w / 2;
          addWindow(g, M4.ch(B, M4.T(u, wallBaseY + b.h * 0.56, -b.d / 2), M4.RY(PI)), 1.15, 1.25, trim);
        }
        // Gable attic windows
        for (const gx of [-1, 1]) {
          addWindow(
            g,
            M4.ch(B, M4.T(gx * (b.w / 2), wallBaseY + b.h + rh * 0.42, 0), M4.RY(gx > 0 ? PI / 2 : -PI / 2)),
            0.95, 0.95, trim
          );
        }
        // Brick chimney
        g.box(M4.mul(B, M4.T(b.w * 0.25, wallBaseY + b.h + rh * 0.65, -0.4)), 0.68, 1.75, 0.68, brickCol);
        g.box(M4.mul(B, M4.T(b.w * 0.25, wallBaseY + b.h + rh * 0.65 + 0.92, -0.4)), 0.80, 0.12, 0.80, capCol);
      } else if (type === 'barn') {
        // Large Swedish barn: double red-with-white-X barn doors + upper hayloft hatch
        const dw = Math.min(3.4, b.w * 0.28);
        const dh = Math.min(3.15, b.h * 0.72);
        const doorCol = shade(b.wall, 0.86);
        const dm = M4.mul(B, M4.T(0, wallBaseY + dh / 2, b.d / 2 + 0.05));
        // Outer white frame & double door panels
        g.box(dm, dw + 0.24, dh + 0.16, 0.09, trim);
        g.box(M4.mul(dm, M4.T(0, 0, 0.025)), dw, dh, 0.08, doorCol);
        // Center seam & horizontal top/mid/bottom trim
        g.box(M4.mul(dm, M4.T(0, 0, 0.06)), 0.08, dh, 0.05, trim);
        g.box(M4.mul(dm, M4.T(0, 0, 0.06)), dw, 0.10, 0.05, trim);
        // Diagonal white X cross-braces on each leaf
        const leafW = dw * 0.48;
        const diagLen = Math.hypot(leafW * 0.86, dh * 0.88);
        const diagAng = Math.atan2(leafW * 0.86, dh * 0.88);
        for (const sx of [-1, 1]) {
          for (const dSign of [-1, 1]) {
            g.box(
              M4.ch(dm, M4.T(sx * dw * 0.25, 0, 0.065), M4.RZ(dSign * diagAng)),
              0.10, diagLen, 0.04, trim
            );
          }
        }
        // Small upper barn windows flanking door & on back wall
        const nw = Math.max(2, Math.floor(b.w / 3.8));
        for (let k = 0; k < nw; k++) {
          const u = ((k + 0.5) / nw) * b.w - b.w / 2;
          if (Math.abs(u) > dw * 0.65) {
            addWindow(g, M4.mul(B, M4.T(u, wallBaseY + b.h * 0.64, b.d / 2)), 0.95, 0.90, trim);
          }
          addWindow(g, M4.ch(B, M4.T(u, wallBaseY + b.h * 0.64, -b.d / 2), M4.RY(PI)), 0.95, 0.90, trim);
        }
        // Upper hayloft hatch & projecting hoist beam on gable ends
        for (const gx of [-1, 1]) {
          const hm = M4.ch(B, M4.T(gx * (b.w / 2), wallBaseY + b.h + rh * 0.36, 0), M4.RY(gx > 0 ? PI / 2 : -PI / 2));
          g.box(M4.mul(hm, M4.T(0, 0, 0.04)), 1.45, 1.45, 0.09, trim);
          g.box(M4.mul(hm, M4.T(0, 0, 0.07)), 1.22, 1.22, 0.07, shade(b.wall, 0.78));
          g.box(M4.mul(hm, M4.T(0, 0, 0.10)), 0.07, 1.22, 0.04, trim);
          // Projecting timber hoist beam above loft
          g.box(M4.mul(hm, M4.T(0, 0.95, 0.45)), 0.16, 0.16, 1.0, [0.34, 0.25, 0.18]);
        }
      } else if (type === 'house') {
        // Classic Swedish house: paned windows, attic gable windows, brick chimney & covered porch (farstukvist)
        const nw = Math.max(1, Math.floor(b.w / 3.2));
        const midIdx = Math.floor(nw / 2);
        const hasPorch = b.w > 6.0;
        // a tall house (two storeys, from the laser heights) gets a row of windows on each floor
        const rows = b.h >= 4.6 ? [1.45, b.h - 1.35] : [b.h * 0.54];

        for (let k = 0; k < nw; k++) {
          const u = ((k + 0.5) / nw) * b.w - b.w / 2;
          // Back wall windows
          for (const wy of rows) addWindow(g, M4.ch(B, M4.T(u, wallBaseY + wy, -b.d / 2), M4.RY(PI)), 1.12, 1.26, trim);

          if (hasPorch && k === midIdx) {
            // Covered Swedish front porch (farstukvist)
            const pw = 2.35;
            const pd = 1.45;
            const pm = M4.mul(B, M4.T(u, wallBaseY, b.d / 2));
            // Door in wall
            const doorCol = isWhiteWall ? [0.18, 0.34, 0.22] : [0.30, 0.20, 0.14];
            g.box(M4.mul(pm, M4.T(0, 1.08, 0.03)), 1.18, 2.20, 0.08, trim);
            g.box(M4.mul(pm, M4.T(0, 1.06, 0.06)), 0.98, 2.04, 0.07, doorCol);
            g.box(M4.mul(pm, M4.T(0, 1.52, 0.095)), 0.46, 0.48, 0.03, [0.16, 0.24, 0.30]);
            // Porch floor deck & steps
            g.box(M4.mul(pm, M4.T(0, -0.06, pd / 2)), pw, 0.18, pd, porchFloor);
            g.box(M4.mul(pm, M4.T(0, -0.22, pd + 0.26)), 1.55, 0.16, 0.42, woodStep);
            g.box(M4.mul(pm, M4.T(0, -0.38, pd + 0.56)), 1.55, 0.16, 0.40, woodStep);
            // 2 white porch posts + side railings
            for (const sx of [-1, 1]) {
              g.box(M4.mul(pm, M4.T(sx * (pw / 2 - 0.12), 1.12, pd - 0.12)), 0.14, 2.26, 0.14, trim);
              // Side rail top & balusters
              g.box(M4.mul(pm, M4.T(sx * (pw / 2 - 0.12), 0.78, pd / 2)), 0.09, 0.08, pd - 0.14, trim);
              g.box(M4.mul(pm, M4.T(sx * (pw / 2 - 0.12), 0.38, pd * 0.35)), 0.07, 0.76, 0.07, trim);
              g.box(M4.mul(pm, M4.T(sx * (pw / 2 - 0.12), 0.38, pd * 0.68)), 0.07, 0.76, 0.07, trim);
            }
            // Small pitched porch roof overhanging steps (ridge along Z)
            const prm = M4.ch(pm, M4.T(0, 2.25, pd / 2 + 0.08), M4.RY(PI / 2));
            g.mat = ENG.MAT.ROOF;
            g.roof(prm, pd + 0.45, pw + 0.48, 0.72, b.roof);
            g.mat = -1;
            g.box(M4.mul(pm, M4.T(0, 2.24, pd + 0.22)), pw + 0.46, 0.10, 0.08, trim);
            if (rows.length > 1) addWindow(g, M4.mul(B, M4.T(u, wallBaseY + rows[1], b.d / 2)), 1.12, 1.26, trim);
          } else {
            for (const wy of rows) addWindow(g, M4.mul(B, M4.T(u, wallBaseY + wy, b.d / 2)), 1.12, 1.26, trim);
          }
        }

        // Side ground-floor windows & attic gable windows on the ends of houses
        for (const gx of [-1, 1]) {
          const gm = M4.ch(B, M4.T(gx * (b.w / 2), wallBaseY, 0), M4.RY(gx > 0 ? PI / 2 : -PI / 2));
          for (const wy of rows) {
            if (b.d >= 7.0) {
              addWindow(g, M4.mul(gm, M4.T(-b.d * 0.20, wy, 0)), 1.05, 1.20, trim);
              addWindow(g, M4.mul(gm, M4.T(b.d * 0.20, wy, 0)), 1.05, 1.20, trim);
            } else {
              addWindow(g, M4.mul(gm, M4.T(0, wy, 0)), 1.05, 1.20, trim);
            }
          }
          // Small attic gable window (when the roof is steep enough to have an attic)
          if (rh >= 1.4) addWindow(g, M4.mul(gm, M4.T(0, b.h + rh * 0.42, 0)), 0.86, 0.92, trim);
        }

        // Brick chimney with concrete/metal cap
        g.box(M4.mul(B, M4.T(b.w * 0.24, wallBaseY + b.h + rh * 0.66, -0.35)), 0.64, 1.75, 0.64, brickCol);
        g.box(M4.mul(B, M4.T(b.w * 0.24, wallBaseY + b.h + rh * 0.66 + 0.92, -0.35)), 0.76, 0.12, 0.76, capCol);
      } else {
        // Shed / outbuilding (uthus): wooden plank door + 1-2 small paned windows
        const dm = M4.mul(B, M4.T(0, wallBaseY + 0.98, b.d / 2 + 0.04));
        g.box(dm, 1.08, 2.02, 0.08, trim);
        g.box(M4.mul(dm, M4.T(0, 0, 0.025)), 0.92, 1.90, 0.06, [0.34, 0.24, 0.16]);
        if (b.w >= 4.2) {
          addWindow(
            g,
            M4.ch(B, M4.T(b.w / 2, wallBaseY + b.h * 0.55, 0), M4.RY(PI / 2)),
            0.85, 0.88, trim
          );
          addWindow(
            g,
            M4.ch(B, M4.T(-b.w / 2, wallBaseY + b.h * 0.55, 0), M4.RY(-PI / 2)),
            0.85, 0.88, trim
          );
        }
      }

      colliders.push({
        x, z, c, s,
        hw: b.w / 2 + 0.75,
        hd: b.d / 2 + 0.75,
        type,
        w: b.w,
        d: b.d,
        h: b.h
      });
    });

    return { geo: g, colliders };
  }

  // =========================================================================
  // 4. ROADS & LANDMARKS (Walkable Jetty, Moored Rowboat, 4 Log Piles)
  // =========================================================================

  function addUpQuad(g, p0L, p0R, p1R, p1L, col) {
    // Guaranteed CCW +Y upward normal winding for road ribbons
    // Check cross product to pick upward winding regardless of ribbon direction
    const ux = p1R[0] - p0L[0], uz = p1R[2] - p0L[2];
    const vx = p0R[0] - p0L[0], vz = p0R[2] - p0L[2];
    const crossY = uz * vx - ux * vz;
    const up = [[0, 1, 0], [0, 1, 0], [0, 1, 0]];
    if (crossY >= 0) {
      g.tri(p0L, p1R, p0R, col, up);
      g.tri(p0L, p1L, p1R, col, up);
    } else {
      g.tri(p0L, p0R, p1R, col, up);
      g.tri(p0L, p1R, p1L, col, up);
    }
  }

  function buildRoadsGeo(WORLD, hAt) {
    const g = new Geo();
    const asphaltCol = [0.31, 0.32, 0.34];
    const shoulderCol = [0.24, 0.25, 0.26];
    const dashCol = [0.87, 0.87, 0.83];
    const gravelCrown = [0.60, 0.55, 0.46];
    const gravelEdge = [0.50, 0.46, 0.39];

    (WORLD.roads || []).forEach((r) => {
      const isMain = r.n === 'main' || r.n === 'paved'; // paved = asphalt without centre line
      const hasDash = r.n === 'main';
      const pts = [];
      for (let k = 0; k < r.p.length - 1; k++) {
        const a = r.p[k], b = r.p[k + 1];
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const n = Math.max(1, Math.ceil(L / 2.0));
        for (let t = 0; t < n; t++) {
          pts.push([a[0] + (b[0] - a[0]) * (t / n), a[1] + (b[1] - a[1]) * (t / n)]);
        }
      }
      pts.push(r.p[r.p.length - 1]);

      const hw = r.w / 2;
      let prev = null;

      for (let k = 0; k < pts.length; k++) {
        const a = pts[Math.max(0, k - 1)];
        const b = pts[Math.min(pts.length - 1, k + 1)];
        const dx = b[0] - a[0], dz = b[1] - a[1];
        const l = Math.hypot(dx, dz) || 1;
        const ux = -dz / l, uz = dx / l;
        const p = pts[k];

        const yBase = Math.max(
          hAt(p[0] + ux * hw, p[1] + uz * hw),
          hAt(p[0] - ux * hw, p[1] - uz * hw),
          hAt(p[0], p[1])
        ) + 0.08;

        if (isMain) {
          const shW = 0.42;
          const oL = [p[0] + ux * (hw + shW), yBase - 0.03, p[1] + uz * (hw + shW)];
          const iL = [p[0] + ux * hw, yBase, p[1] + uz * hw];
          const iR = [p[0] - ux * hw, yBase, p[1] - uz * hw];
          const oR = [p[0] - ux * (hw + shW), yBase - 0.03, p[1] - uz * (hw + shW)];
          const mL = [p[0] + ux * 0.08, yBase + 0.018, p[1] + uz * 0.08];
          const mR = [p[0] - ux * 0.08, yBase + 0.018, p[1] - uz * 0.08];

          if (prev) {
            g.mat = ENG.MAT.ASPHALT;
            addUpQuad(g, prev.oL, prev.iL, iL, oL, shoulderCol);
            g.mat = ENG.MAT.ASPHALT;
            addUpQuad(g, prev.iL, prev.iR, iR, iL, asphaltCol);
            g.mat = ENG.MAT.ASPHALT;
            addUpQuad(g, prev.iR, prev.oR, oR, iR, shoulderCol);
            // Dashed pale center line (2 segments on, 3 segments off)
            if (hasDash && (k % 5 === 1 || k % 5 === 2)) {
              g.mat = -1;
              addUpQuad(g, prev.mL, prev.mR, mR, mL, dashCol);
            }
          }
          prev = { oL, iL, iR, oR, mL, mR };
        } else {
          // Gravel lane with raised sandy-gravel crown & slightly darker edges
          const eL = [p[0] + ux * hw, yBase - 0.02, p[1] + uz * hw];
          const cL = [p[0] + ux * (hw * 0.45), yBase + 0.03, p[1] + uz * (hw * 0.45)];
          const cR = [p[0] - ux * (hw * 0.45), yBase + 0.03, p[1] - uz * (hw * 0.45)];
          const eR = [p[0] - ux * hw, yBase - 0.02, p[1] - uz * hw];

          if (prev) {
            g.mat = ENG.MAT.GRAVEL;
            addUpQuad(g, prev.eL, prev.cL, cL, eL, gravelEdge);
            g.mat = ENG.MAT.GRAVEL;
            addUpQuad(g, prev.cL, prev.cR, cR, cL, gravelCrown);
            g.mat = ENG.MAT.GRAVEL;
            addUpQuad(g, prev.cR, prev.eR, eR, cR, gravelEdge);
          }
          prev = { eL, cL, cR, eR };
        }
      }
    });

    return g;
  }

  function buildStaticLandmarks(WORLD, hAt) {
    const g = new Geo();
    const logColliders = [];

    // --- Walkable wooden jetties and piers (bryggor), where Lantmäteriet's map has them ---
    // Each is laid out in its own frame: local +x runs from the shore end out into the lake, z across.
    const deckY = 0.52;
    const jettyDecks = [];
    const JETTIES = (WORLD.jetties && WORLD.jetties.length) ? WORLD.jetties
      : [{ p: [((WORLD.jetty && WORLD.jetty.p) ? WORLD.jetty.p[0] : -72) + 0.9, (WORLD.jetty && WORLD.jetty.p) ? WORLD.jetty.p[1] : 29], r: PI, len: 15.2, w: 2.6, main: 1 }];

    const plankCols = [
      [0.54, 0.42, 0.31],
      [0.49, 0.38, 0.28],
      [0.57, 0.45, 0.33],
      [0.46, 0.36, 0.27]
    ];
    const stringerCol = [0.36, 0.28, 0.21];
    const pilingCol = [0.27, 0.21, 0.16];
    const bollardTop = [0.44, 0.35, 0.26];
    const cleatCol = [0.20, 0.22, 0.24];

    let mainJ = null;
    for (const J of JETTIES) {
      const jc = Math.cos(J.r), js = Math.sin(J.r);
      const F = M4.ch(M4.T(J.p[0], 0, J.p[1]), M4.RY(-J.r));
      const L = J.len, jettyW = J.w;
      if (J.main && !mainJ) mainJ = { J, F, jc, js };

      // Longitudinal timber stringers beneath the planks
      for (const sz of [-0.37, 0, 0.37]) {
        g.box(M4.mul(F, M4.T(L / 2, deckY - 0.18, sz * jettyW)), L, 0.16, 0.16, stringerCol);
      }
      // Individual weathered timber planks (top surface at y = deckY)
      const nPlanks = Math.max(4, Math.round(L / 0.54));
      const pStep = L / nPlanks;
      for (let k = 0; k < nPlanks; k++) {
        const col = plankCols[(k * 3 + Math.floor(srnd() * 2)) % plankCols.length];
        g.box(M4.mul(F, M4.T((k + 0.5) * pStep, deckY - 0.05, 0)), pStep - 0.045, 0.10, jettyW, col);
      }
      // Short access ramp plank from the bank up onto the shore end
      const bankY = hAt(J.p[0] - jc * 0.8, J.p[1] - js * 0.8);
      if (bankY > -0.4 && bankY < deckY + 0.9) {
        const rampMidY = (deckY + bankY) * 0.5 - 0.04;
        const rampTilt = Math.atan2(deckY - bankY, 1.3);
        g.box(M4.ch(F, M4.T(-0.55, rampMidY, 0), M4.RZ(-rampTilt)), 1.35, 0.10, jettyW - 0.15, plankCols[0]);
      }
      // Sturdy wooden pilings, mooring bollards and iron cleats
      const nPile = Math.max(2, Math.floor((L - 0.6) / 2.75) + 1);
      for (let k = 0; k < nPile; k++) {
        const px = Math.min(L - 0.3, 0.6 + k * 2.75);
        for (const sd of [-1, 1]) {
          const pz = sd * (jettyW / 2 - 0.06);
          g.cyl(M4.mul(F, M4.T(px, -2.2, pz)), 0.14, 0.13, 2.95, 7, pilingCol, true);
          if (k % 3 === 2 || k === nPile - 1) {
            g.cyl(M4.mul(F, M4.T(px, 0.52, pz)), 0.13, 0.12, 0.36, 7, bollardTop, true);
            g.box(M4.mul(F, M4.T(px - 0.35, deckY + 0.04, sd * (jettyW / 2 - 0.16))), 0.32, 0.06, 0.08, cleatCol);
            g.box(M4.mul(F, M4.T(px - 0.35, deckY + 0.08, sd * (jettyW / 2 - 0.16))), 0.42, 0.04, 0.09, cleatCol);
          }
        }
        // Crossbeam tie between pilings
        g.box(M4.mul(F, M4.T(px, deckY - 0.32, 0)), 0.16, 0.16, jettyW + 0.15, pilingCol);
      }
      jettyDecks.push({ startX: J.p[0], startZ: J.p[1], dirX: jc, dirZ: js, len: L, halfW: jettyW / 2,
        yStart: deckY, yEnd: deckY, surface: 'wood' });
    }

    // --- White-and-Blue Wooden Swedish Rowboat (eka) moored alongside jetty ---
    // moored alongside the main jetty, off the start house, about 12 m out
    const mj = mainJ || { J: JETTIES[0], F: M4.ch(M4.T(JETTIES[0].p[0], 0, JETTIES[0].p[1]), M4.RY(-JETTIES[0].r)), jc: Math.cos(JETTIES[0].r), js: Math.sin(JETTIES[0].r) };
    const bOut = Math.min(12.3, mj.J.len - 2.0), bSide = mj.J.w / 2 + 1.35;
    const bx = mj.J.p[0] + mj.jc * bOut - mj.js * bSide;
    const bz = mj.J.p[1] + mj.js * bOut + mj.jc * bSide;
    const BM = M4.ch(mj.F, M4.T(bOut, 0.08, bSide), M4.RY(0.32));
    const hullW = [0.94, 0.94, 0.91];
    const hullBlue = [0.14, 0.38, 0.70];
    const boatWood = [0.64, 0.48, 0.32];
    const floorWood = [0.54, 0.42, 0.30];

    // Hull bottom & tapered bow/stern
    g.box(M4.mul(BM, M4.T(0, 0.0, 0)), 1.38, 0.14, 2.75, hullW);
    g.box(M4.ch(BM, M4.T(0, 0.14, 1.65), M4.RY(PI / 4)), 0.96, 0.46, 0.96, hullW);
    g.box(M4.ch(BM, M4.T(0, 0.14, -1.55)), 1.18, 0.48, 0.20, hullW);
    // Hull sides (white lower + blue gunwale stripe)
    for (const sx of [-1, 1]) {
      g.box(M4.ch(BM, M4.T(sx * 0.72, 0.22, 0), M4.RZ(sx * -0.14)), 0.12, 0.46, 3.05, hullW);
      g.box(M4.ch(BM, M4.T(sx * 0.76, 0.44, 0), M4.RZ(sx * -0.14)), 0.14, 0.12, 3.15, hullBlue);
    }
    // Blue bow trim
    g.box(M4.ch(BM, M4.T(0, 0.40, 1.72), M4.RY(PI / 4)), 0.92, 0.11, 0.92, hullBlue);
    // Inner floor grating + 2 wooden rowing thwarts (benches)
    g.box(M4.mul(BM, M4.T(0, 0.09, 0)), 1.15, 0.05, 2.5, floorWood);
    g.box(M4.mul(BM, M4.T(0, 0.34, 0.25)), 1.42, 0.07, 0.36, boatWood);
    g.box(M4.mul(BM, M4.T(0, 0.34, -0.95)), 1.32, 0.07, 0.34, boatWood);
    // Pair of wooden oars resting across thwarts
    for (const ox of [-0.26, 0.26]) {
      g.cyl(M4.ch(BM, M4.T(ox, 0.42, -1.1), M4.RX(PI / 2)), 0.025, 0.022, 2.2, 5, [0.76, 0.62, 0.42], true);
      g.box(M4.mul(BM, M4.T(ox, 0.42, -1.15)), 0.14, 0.03, 0.55, [0.78, 0.64, 0.44]);
    }
    // Mooring rope from bow toward jetty bollard
    g.cyl(M4.ch(mj.F, M4.T(bOut - 0.5, 0.50, bSide - 1.35), M4.RX(1.22), M4.RZ(-0.35)), 0.02, 0.02, 1.55, 5, [0.72, 0.66, 0.54], false);

    logColliders.push({ x: bx, z: bz, r: 2.2 });

    // --- 4 Timber Log Piles (timmervälta) near (1..28, 267.5) ---
    const logBarkA = [0.44, 0.31, 0.20];
    const logBarkB = [0.38, 0.26, 0.17];
    const cutEnd = [0.83, 0.71, 0.51];
    const skidCol = [0.34, 0.25, 0.17];

    for (let k = 0; k < 4; k++) {
      const lx = 1 + k * 9;
      const lz = 267.5 + k * 0.4;
      const ly = hAt(lx, lz);

      // 2 ground cross-skids under each log pile
      for (const sx of [-1.7, 1.7]) {
        g.box(M4.T(lx + sx, ly + 0.08, lz - 0.1), 0.20, 0.16, 2.6, skidCol);
      }
      // 3 stacked pyramid rows of logs (4 + 3 + 2)
      for (let row = 0; row < 3; row++) {
        const count = 4 - row;
        for (let q = 0; q < count; q++) {
          const pz = lz - 1.05 + q * 0.52 + row * 0.26;
          const py = ly + 0.34 + row * 0.44;
          const lCol = (row + q) % 2 === 0 ? logBarkA : logBarkB;
          // Log cylinder laid along X axis from lx-2.55 to lx+2.55
          const lm = M4.ch(M4.T(lx - 2.55, py, pz), M4.RZ(-PI / 2));
          g.cyl(lm, 0.23, 0.22, 5.1, 7, lCol, false);
          // Pale cut-wood ends on both sides
          g.cyl(M4.ch(M4.T(lx + 2.52, py, pz), M4.RZ(-PI / 2)), 0.215, 0.215, 0.05, 7, cutEnd, true);
          g.cyl(M4.ch(M4.T(lx - 2.52, py, pz), M4.RZ(PI / 2)), 0.225, 0.225, 0.05, 7, cutEnd, true);
        }
      }
      logColliders.push({ x: lx, z: lz, r: 3.0 });
    }

    return { geo: g, jettyDecks, logColliders };
  }

  // =========================================================================
  // 5. UPGRADED ELK (exact pivot alignment with original game.js!)
  // =========================================================================

  function buildElk(ENG) {
    const BR = [0.27, 0.18, 0.11]; // Rich chestnut-umber coat
    const BR_LT = [0.33, 0.23, 0.15]; // Warm flank highlight
    const DK = [0.17, 0.12, 0.08]; // Dark chocolate hump/neck/chest
    const DK_SN = [0.14, 0.10, 0.07]; // Dark muzzle
    const LG = [0.64, 0.59, 0.50]; // Pale moose lower leg
    const HV = [0.11, 0.10, 0.09]; // Cloven hoof
    const AN = [0.87, 0.80, 0.63]; // Bone-ivory palmate antler
    const AN_TIP = [0.95, 0.90, 0.77]; // Polished antler tine tips
    const EAR_IN = [0.46, 0.34, 0.24];

    // --- Body (origin at ground center; legs attach at y=1.45, z=±0.82; head at (0, 2.35, 1.62)) ---
    const eb = new Geo();
    // Main sculpted ribcage/torso
    eb.box(M4.T(0, 1.62, 0.04), 0.96, 0.96, 2.05, BR);
    // Slightly rounded flanks for natural barrel volume
    for (const sx of [-1, 1]) {
      eb.box(M4.T(sx * 0.44, 1.60, 0.05), 0.18, 0.76, 1.75, BR_LT);
    }
    // Lower dark belly taper
    eb.box(M4.ch(M4.T(0, 1.15, -0.05), M4.RX(-0.08)), 0.72, 0.24, 1.75, DK);
    // Deep muscular chest front
    eb.box(M4.ch(M4.T(0, 1.60, 1.02), M4.RX(-0.18)), 0.84, 0.86, 0.48, DK);
    eb.box(M4.ch(M4.T(0, 1.32, 1.10), M4.RX(-0.35)), 0.52, 0.42, 0.35, DK);
    // Iconic prominent moose shoulder hump
    eb.box(M4.ch(M4.T(0, 2.08, 0.56), M4.RX(0.10)), 0.80, 0.56, 1.06, DK);
    eb.box(M4.ch(M4.T(0, 2.26, 0.62), M4.RX(0.14)), 0.58, 0.28, 0.76, DK);
    // Sloped muscular rump & haunches
    eb.box(M4.ch(M4.T(0, 1.58, -0.96), M4.RX(0.24)), 0.88, 0.84, 0.62, BR);
    eb.box(M4.ch(M4.T(0, 1.78, -0.78), M4.RX(0.18)), 0.74, 0.36, 0.70, BR_LT);
    // Short moose tail
    eb.box(M4.ch(M4.T(0, 1.68, -1.28), M4.RX(0.48)), 0.15, 0.34, 0.13, DK);
    // Thick sculpted neck bridging hump/chest to head pivot (0, 2.35, 1.62)
    eb.box(M4.ch(M4.T(0, 2.02, 1.24), M4.RX(-0.72)), 0.56, 0.72, 0.96, DK);
    eb.box(M4.ch(M4.T(0, 2.22, 1.48), M4.RX(-0.52)), 0.46, 0.54, 0.56, BR);
    // Subtle dark neck mane ridge
    eb.box(M4.ch(M4.T(0, 2.32, 1.14), M4.RX(-0.62)), 0.22, 0.26, 0.75, DK);

    // --- Head (attached at (0, 2.35, 1.62) relative to body) ---
    const eh = new Geo();
    // Cranium / forehead
    eh.box(M4.ch(M4.T(0, 0.08, 0.18), M4.RX(0.10)), 0.44, 0.44, 0.52, BR);
    // Long sloping nasal bridge
    eh.box(M4.ch(M4.T(0, -0.02, 0.58), M4.RX(0.20)), 0.36, 0.40, 0.62, BR_LT);
    // Iconic overhanging bulbous moose muzzle / snout
    eh.box(M4.ch(M4.T(0, -0.10, 0.96), M4.RX(0.18)), 0.42, 0.42, 0.40, DK_SN);
    eh.sph(M4.ch(M4.T(0, -0.08, 1.08), M4.S(0.22, 0.21, 0.20)), 1.0, 7, 5, DK_SN);
    // Slightly tucked lower jaw
    eh.box(M4.ch(M4.T(0, -0.24, 0.72), M4.RX(0.12)), 0.26, 0.18, 0.58, DK);
    // Flared dark nostrils
    for (const sx of [-1, 1]) {
      eh.box(M4.T(sx * 0.15, -0.06, 1.14), 0.08, 0.09, 0.08, [0.05, 0.04, 0.04]);
    }
    // Expressive dark eyes + subtle brow ridges
    for (const sx of [-1, 1]) {
      eh.box(M4.T(sx * 0.19, 0.10, 0.48), 0.08, 0.09, 0.10, [0.04, 0.04, 0.04]);
      eh.box(M4.T(sx * 0.21, 0.12, 0.50), 0.025, 0.03, 0.03, [0.85, 0.85, 0.88]);
      eh.box(M4.T(sx * 0.19, 0.17, 0.46), 0.09, 0.06, 0.16, DK);
    }
    // Iconic dangling moose throat bell (skägg / dewlap)
    eh.box(M4.ch(M4.T(0, -0.36, 0.16), M4.RX(0.08)), 0.13, 0.42, 0.22, DK);
    eh.box(M4.ch(M4.T(0, -0.58, 0.14), M4.RX(0.04)), 0.09, 0.22, 0.14, DK);
    // Alert large angled moose ears with lighter inner ear
    for (const sx of [-1, 1]) {
      const em = M4.ch(M4.T(sx * 0.27, 0.26, 0.0), M4.RZ(sx * -0.62), M4.RY(sx * 0.22));
      eh.box(em, 0.12, 0.40, 0.14, BR);
      eh.box(M4.mul(em, M4.T(0, 0.02, 0.055)), 0.07, 0.28, 0.05, EAR_IN);
    }

    // Impressive wide palmate antlers (skovelhorn) with sweeping beams, broad palms & 5 tines per side!
    for (const sx of [-1, 1]) {
      // Base pedicle & sweeping main beam angling outward & slightly upward
      const A = M4.ch(M4.T(sx * 0.18, 0.26, 0.14), M4.RZ(sx * -1.08), M4.RX(-0.18));
      eh.cyl(A, 0.075, 0.062, 0.46, 6, AN, true);

      // Sweeping secondary beam curving upward into the broad shovel palm
      const P = M4.ch(A, M4.T(0, 0.44, 0), M4.RZ(sx * 0.34), M4.RX(0.14));
      eh.cyl(P, 0.062, 0.072, 0.28, 6, AN, true);

      // Broad sculpted palm (3 overlapping angled bone plates creating concave shovel silhouette)
      eh.box(M4.ch(P, M4.T(0, 0.56, -0.02), M4.RX(0.06)), 0.09, 0.66, 0.68, AN);
      eh.box(M4.ch(P, M4.T(sx * -0.04, 0.64, 0.28), M4.RY(sx * 0.26)), 0.08, 0.50, 0.38, AN);
      eh.box(M4.ch(P, M4.T(sx * -0.03, 0.58, -0.34), M4.RY(sx * -0.22)), 0.08, 0.48, 0.34, AN);

      // Forward brow tine
      const bt = M4.ch(A, M4.T(0, 0.32, 0.05), M4.RX(0.95), M4.RZ(sx * 0.25));
      eh.cyl(bt, 0.038, 0.012, 0.34, 5, AN_TIP, true);

      // 5 dramatic fanning tines along the outer/upper rim of the palm
      const tines = [
        { z: -0.44, y: 0.78, rx: -0.52, rz: sx * 0.12, h: 0.36 },
        { z: -0.22, y: 0.88, rx: -0.24, rz: sx * 0.22, h: 0.44 },
        { z: 0.02, y: 0.90, rx: 0.02, rz: sx * 0.28, h: 0.48 },
        { z: 0.24, y: 0.88, rx: 0.26, rz: sx * 0.32, h: 0.44 },
        { z: 0.44, y: 0.78, rx: 0.50, rz: sx * 0.38, h: 0.38 }
      ];
      for (const tn of tines) {
        const tm = M4.ch(P, M4.T(sx * -0.02, tn.y, tn.z), M4.RX(tn.rx), M4.RZ(tn.rz));
        eh.cyl(tm, 0.036, 0.010, tn.h, 5, AN_TIP, true);
      }
    }

    // --- Upper Leg (hangs from hip/shoulder 0 down to -0.72) ---
    const lu = new Geo();
    lu.sph(M4.ch(M4.T(0, -0.04, 0), M4.S(0.15, 0.16, 0.18)), 1.0, 6, 4, BR);
    lu.box(M4.T(0, -0.26, 0), 0.25, 0.48, 0.32, BR);
    lu.box(M4.T(0, -0.56, 0), 0.19, 0.34, 0.23, BR_LT);

    // --- Lower Leg (hangs from knee 0 down to -0.80, with cloven dark hooves) ---
    const ll = new Geo();
    ll.sph(M4.ch(M4.T(0, -0.02, 0), M4.S(0.095, 0.09, 0.105)), 1.0, 6, 4, LG);
    ll.box(M4.T(0, -0.36, 0), 0.125, 0.68, 0.145, LG);
    // Fetlock joint & dewclaw bulge
    ll.box(M4.T(0, -0.66, -0.02), 0.135, 0.11, 0.17, shade(LG, 0.82));
    // Cloven dark hooves (2 distinct toes touching ground around y=-0.78)
    for (const sx of [-1, 1]) {
      ll.box(M4.ch(M4.T(sx * 0.045, -0.76, 0.04), M4.RX(0.12)), 0.072, 0.14, 0.20, HV);
    }

    return {
      body: ENG.mesh(eb),
      head: ENG.mesh(eh),
      legU: ENG.mesh(lu),
      legL: ENG.mesh(ll)
    };
  }

  // =========================================================================
  // 6. DESTRUCTIBLE PROPS (mailbox, fence, trash, table, car, carDamaged, sign, crate)
  // =========================================================================

  function buildProps(ENG) {
    // --- Mailbox: wooden post + yellow/blue Swedish postbox with tilted lid ---
    const mb = new Geo();
    mb.box(M4.T(0, 0.62, 0), 0.12, 1.24, 0.12, [0.36, 0.27, 0.19]);
    mb.box(M4.T(0, 1.18, 0.04), 0.24, 0.08, 0.36, [0.32, 0.24, 0.17]);
    // Swedish yellow box body + royal blue accent band + dark mail slot
    mb.box(M4.T(0, 1.44, 0.04), 0.34, 0.44, 0.28, [0.95, 0.80, 0.12]);
    mb.box(M4.T(0, 1.42, 0.04), 0.355, 0.11, 0.295, [0.10, 0.35, 0.72]);
    mb.box(M4.T(0, 1.54, 0.185), 0.24, 0.04, 0.03, [0.16, 0.16, 0.18]);
    // Tilted overhanging hinged lid
    mb.box(M4.ch(M4.T(0, 1.69, 0.05), M4.RX(0.16)), 0.38, 0.06, 0.34, [0.98, 0.84, 0.16]);

    // --- Fence: Classic Småland weathered wooden rail fence (~3.4m wide along X, ~1.1m tall) ---
    const fn = new Geo();
    const wPost = [0.42, 0.34, 0.25];
    const wRail = [0.54, 0.45, 0.34];
    const wBrace = [0.48, 0.39, 0.29];
    for (const px of [-1.55, 0.0, 1.55]) {
      fn.box(M4.ch(M4.T(px, 0.56, 0), M4.RZ(px * 0.02)), 0.13, 1.14, 0.13, wPost);
    }
    fn.box(M4.T(0, 0.92, 0.05), 3.42, 0.11, 0.07, wRail);
    fn.box(M4.T(0, 0.48, 0.05), 3.42, 0.11, 0.07, wRail);
    // Diagonal Småland gärdesgård-style brace rails
    fn.box(M4.ch(M4.T(-0.78, 0.70, -0.04), M4.RZ(0.32)), 1.65, 0.08, 0.06, wBrace);
    fn.box(M4.ch(M4.T(0.78, 0.70, -0.04), M4.RZ(-0.32)), 1.65, 0.08, 0.06, wBrace);

    // --- Trash: Dark green Swedish wheelie bin (soptunna) ---
    const tr = new Geo();
    const binG = [0.14, 0.33, 0.19];
    const binDk = [0.10, 0.25, 0.14];
    const wheelC = [0.14, 0.14, 0.15];
    // Slightly tapered bin body
    tr.box(M4.T(0, 0.50, 0), 0.56, 0.88, 0.60, binG);
    tr.box(M4.T(0, 0.94, 0), 0.62, 0.08, 0.66, binDk);
    // Hinged lid + rear push handle
    tr.box(M4.ch(M4.T(0, 1.02, 0.01), M4.RX(0.05)), 0.64, 0.09, 0.68, binG);
    tr.box(M4.T(0, 0.98, -0.36), 0.52, 0.06, 0.08, wheelC);
    // Rear wheels
    for (const sx of [-1, 1]) {
      tr.cyl(M4.ch(M4.T(sx * 0.28 - 0.04, 0.13, -0.24), M4.RZ(-PI / 2)), 0.13, 0.13, 0.08, 8, wheelC, true);
    }

    // --- Picnic Table: wooden garden table with flanking benches ---
    const tb = new Geo();
    const tTop = [0.62, 0.46, 0.30];
    const tLeg = [0.46, 0.34, 0.22];
    // 4 slatted tabletop planks
    for (let i = 0; i < 4; i++) {
      tb.box(M4.T(0, 0.76, -0.30 + i * 0.20), 1.85, 0.06, 0.17, i % 2 ? tTop : shade(tTop, 0.93));
    }
    // 2 A-frame crossed legs + crossbeams
    for (const sx of [-0.66, 0.66]) {
      tb.box(M4.ch(M4.T(sx, 0.38, -0.18), M4.RX(0.42)), 0.09, 0.84, 0.09, tLeg);
      tb.box(M4.ch(M4.T(sx, 0.38, 0.18), M4.RX(-0.42)), 0.09, 0.84, 0.09, tLeg);
      tb.box(M4.T(sx, 0.42, 0), 0.09, 0.08, 1.48, tLeg);
    }
    // 2 flanking bench seats
    for (const sz of [-0.66, 0.66]) {
      tb.box(M4.T(0, 0.47, sz), 1.85, 0.06, 0.28, tTop);
    }

    // --- Car: Classic boxy Swedish station wagon (Volvo 240 Estate vibes), neutral white for tinting! ---
    function buildVolvoGeo(damaged) {
      const g = new Geo();
      const bodyW = [0.95, 0.95, 0.94];
      const bodySh = [0.86, 0.86, 0.85];
      const glass = [0.14, 0.19, 0.24];
      const bumper = [0.18, 0.18, 0.20];
      const grille = [0.16, 0.16, 0.18];
      const chrome = [0.80, 0.82, 0.85];
      const headLt = [0.98, 0.96, 0.84];
      const tailRed = [0.85, 0.13, 0.12];
      const tailAmb = [0.94, 0.62, 0.12];
      const tire = [0.13, 0.13, 0.14];
      const rim = [0.76, 0.78, 0.82];

      const tiltBody = damaged ? M4.ch(M4.T(0, 0.02, 0), M4.RZ(0.06), M4.RX(-0.03)) : M4.id();

      // Main boxy lower wagon chassis
      g.box(M4.mul(tiltBody, M4.T(0, 0.66, -0.05)), 1.88, 0.62, 4.35, bodyW);
      // Hood (popped up and crumpled when damaged!)
      if (damaged) {
        g.box(M4.ch(tiltBody, M4.T(0.05, 1.18, 1.38), M4.RX(-0.34), M4.RZ(-0.08)), 1.72, 0.12, 1.32, bodySh);
        // Dark engine bay underneath popped hood
        g.box(M4.mul(tiltBody, M4.T(0, 0.86, 1.48)), 1.45, 0.24, 1.05, [0.18, 0.18, 0.20]);
      } else {
        g.box(M4.mul(tiltBody, M4.T(0, 0.96, 1.46)), 1.78, 0.10, 1.28, bodySh);
      }
      // Classic boxy Volvo estate cabin & long wagon roof
      const cabM = damaged ? M4.ch(tiltBody, M4.T(-0.04, 1.24, -0.52), M4.RZ(-0.04)) : M4.mul(tiltBody, M4.T(0, 1.26, -0.52));
      g.box(cabM, 1.72, 0.60, 2.72, bodyW);
      // Windshield (slightly angled)
      g.box(M4.ch(cabM, M4.T(0, -0.02, 1.37), M4.RX(-0.22)), 1.54, 0.50, 0.08, glass);
      // Rear vertical estate tailgate window
      g.box(M4.mul(cabM, M4.T(0, 0.0, -1.36)), 1.50, 0.48, 0.08, glass);
      // Side estate windows (front, rear door, cargo bay)
      for (const sx of [-1, 1]) {
        g.box(M4.mul(cabM, M4.T(sx * 0.86, 0.0, 0.02)), 0.05, 0.44, 2.38, glass);
        // Window pillars
        g.box(M4.mul(cabM, M4.T(sx * 0.87, 0.0, 0.35)), 0.07, 0.50, 0.12, bodyW);
        g.box(M4.mul(cabM, M4.T(sx * 0.87, 0.0, -0.52)), 0.07, 0.50, 0.12, bodyW);
      }
      // Roof rack rails
      for (const sx of [-0.66, 0.66]) {
        g.box(M4.mul(cabM, M4.T(sx, 0.34, -0.10)), 0.06, 0.06, 2.15, bumper);
      }
      // Front black grille with diagonal Volvo silver slash + headlights
      g.box(M4.mul(tiltBody, M4.T(0, 0.72, 2.14)), 0.88, 0.32, 0.06, grille);
      g.box(M4.ch(tiltBody, M4.T(0, 0.72, 2.17), M4.RZ(-0.65)), 0.05, 0.42, 0.03, chrome);
      for (const sx of [-1, 1]) {
        const hlM = damaged && sx < 0
          ? M4.ch(tiltBody, M4.T(sx * 0.68, 0.66, 2.12), M4.RZ(0.28))
          : M4.mul(tiltBody, M4.T(sx * 0.68, 0.74, 2.14));
        g.box(hlM, 0.34, 0.24, 0.07, headLt);
        // Rear stacked taillights
        g.box(M4.mul(tiltBody, M4.T(sx * 0.76, 0.78, -2.23)), 0.24, 0.24, 0.07, tailRed);
        g.box(M4.mul(tiltBody, M4.T(sx * 0.76, 0.60, -2.23)), 0.24, 0.12, 0.07, tailAmb);
      }
      // Thick Volvo rubber bumpers (front bumper crooked when damaged!)
      const fbM = damaged
        ? M4.ch(tiltBody, M4.T(0.08, 0.38, 2.24), M4.RZ(0.16), M4.RY(-0.08))
        : M4.mul(tiltBody, M4.T(0, 0.44, 2.20));
      g.box(fbM, 1.98, 0.20, 0.22, bumper);
      g.box(M4.mul(tiltBody, M4.T(0, 0.44, -2.26)), 1.98, 0.20, 0.22, bumper);

      // 4 wheels
      const wheels = [
        [-0.92, 0.35, 1.32],
        [0.92, 0.35, 1.32],
        [-0.92, 0.35, -1.32],
        [0.92, 0.35, -1.32]
      ];
      wheels.forEach(([wx, wy, wz], idx) => {
        const wm = (damaged && idx === 0)
          ? M4.ch(M4.T(wx - 0.06, wy - 0.02, wz + 0.05), M4.RY(0.32), M4.RZ(-PI / 2 + 0.18))
          : M4.ch(M4.T(wx, wy, wz), M4.RZ(-PI / 2));
        g.cyl(M4.mul(wm, M4.T(0, -0.11, 0)), 0.35, 0.35, 0.22, 10, tire, true);
        g.cyl(M4.mul(wm, M4.T(0, -0.12, 0)), 0.20, 0.20, 0.24, 8, rim, true);
      });

      return g;
    }

    // --- Road Sign: Swedish "Varning för älg!" triangular warning sign ---
    const sg = new Geo();
    const poleCol = [0.66, 0.68, 0.71];
    const redBdr = [0.88, 0.12, 0.12];
    const yelFace = [0.98, 0.83, 0.10];
    const backGrey = [0.58, 0.60, 0.62];
    const elkSil = [0.10, 0.10, 0.11];

    sg.cyl(M4.id(), 0.045, 0.042, 2.35, 6, poleCol, true);
    // Triangular sign plate at y = 1.95..2.80, facing +Z
    const sY = 2.02;
    const triOuter = [[-0.50, sY, 0.055], [0.50, sY, 0.055], [0.0, sY + 0.86, 0.055]];
    const triInner = [[-0.35, sY + 0.085, 0.062], [0.35, sY + 0.085, 0.062], [0.0, sY + 0.69, 0.062]];
    const triBack = [[0.50, sY, 0.035], [-0.50, sY, 0.035], [0.0, sY + 0.86, 0.035]];
    sg.tri(triOuter[0], triOuter[1], triOuter[2], redBdr);
    sg.tri(triInner[0], triInner[1], triInner[2], yelFace);
    sg.tri(triBack[0], triBack[1], triBack[2], backGrey);
    // Thin side rim connecting front & back
    sg.box(M4.T(0, sY + 0.01, 0.045), 1.0, 0.03, 0.025, redBdr);
    // Tiny dark elk silhouette icon on the yellow face!
    sg.box(M4.T(-0.02, sY + 0.28, 0.068), 0.20, 0.10, 0.012, elkSil); // body
    sg.box(M4.T(0.10, sY + 0.36, 0.068), 0.11, 0.08, 0.012, elkSil); // head
    sg.box(M4.T(0.08, sY + 0.44, 0.068), 0.09, 0.06, 0.012, elkSil); // antlers
    sg.box(M4.T(-0.09, sY + 0.18, 0.068), 0.035, 0.14, 0.012, elkSil); // rear legs
    sg.box(M4.T(0.04, sY + 0.18, 0.068), 0.035, 0.14, 0.012, elkSil); // front legs

    // --- Crate: Wooden orchard apple crate overflowing with red apples ---
    const cr = new Geo();
    const crateW = [0.68, 0.52, 0.34];
    const crateDk = [0.54, 0.40, 0.26];
    // Corner posts
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      cr.box(M4.T(sx * 0.38, 0.28, sz * 0.28), 0.08, 0.56, 0.08, crateDk);
    }
    // Bottom & slatted sides
    cr.box(M4.T(0, 0.05, 0), 0.84, 0.06, 0.64, crateDk);
    for (const sy of [0.16, 0.34, 0.50]) {
      for (const sz of [-0.31, 0.31]) cr.box(M4.T(0, sy, sz), 0.86, 0.11, 0.04, crateW);
      for (const sx of [-0.41, 0.41]) cr.box(M4.T(sx, sy, 0), 0.04, 0.11, 0.64, crateW);
    }
    // Overflowing mound of shiny red apples inside crate
    const crateApples = [
      [-0.22, 0.46, -0.12, [0.88, 0.12, 0.10]],
      [0.02, 0.48, -0.14, [0.82, 0.14, 0.09]],
      [0.24, 0.46, -0.10, [0.92, 0.18, 0.10]],
      [-0.24, 0.47, 0.12, [0.85, 0.11, 0.09]],
      [0.0, 0.50, 0.13, [0.90, 0.16, 0.10]],
      [0.22, 0.47, 0.12, [0.84, 0.13, 0.09]],
      [-0.10, 0.59, 0.0, [0.92, 0.14, 0.10]],
      [0.12, 0.58, 0.02, [0.86, 0.20, 0.10]],
      [0.01, 0.64, -0.02, [0.90, 0.12, 0.09]]
    ];
    for (const [ax, ay, az, ac] of crateApples) {
      cr.sph(M4.T(ax, ay, az), 0.13, 6, 4, ac);
    }

    // --- Barrier: Swedish red-and-yellow striped roadblock / closed-bridge wooden gate (~5.5m wide x 1.3m tall) ---
    const br = new Geo();
    const postW = [0.34, 0.26, 0.19];
    const barRed = [0.88, 0.13, 0.12];
    const barYel = [0.97, 0.82, 0.10];
    const barSteel = [0.24, 0.26, 0.28];
    // 2 heavy timber posts + angled base feet
    for (const sx of [-2.55, 2.55]) {
      br.box(M4.T(sx, 0.68, 0), 0.18, 1.36, 0.18, postW);
      br.box(M4.T(sx, 0.08, 0), 0.26, 0.16, 0.86, postW);
      br.box(M4.T(sx, 1.38, 0), 0.20, 0.06, 0.20, barSteel);
      // Small orange/red top post reflector
      br.box(M4.T(sx, 1.44, 0), 0.10, 0.08, 0.10, barRed);
    }
    // Lower weathered support rail
    br.box(M4.T(0, 0.48, 0), 5.30, 0.12, 0.09, [0.46, 0.36, 0.26]);
    // Main striped Swedish road-closed barrier beam (10 alternating red & yellow segments across 5.5m)
    const segsBar = 10;
    const bw = 5.50 / segsBar;
    for (let k = 0; k < segsBar; k++) {
      const bx = -2.75 + (k + 0.5) * bw;
      br.box(M4.T(bx, 0.98, 0.04), bw + 0.005, 0.24, 0.09, k % 2 === 0 ? barRed : barYel);
    }
    // Center Swedish road-closed circular warning sign (yellow disk with red rim & horizontal red bar)
    br.cyl(M4.ch(M4.T(0, 1.12, 0.10), M4.RX(PI / 2)), 0.34, 0.34, 0.04, 12, barRed, true);
    br.cyl(M4.ch(M4.T(0, 1.12, 0.125), M4.RX(PI / 2)), 0.24, 0.24, 0.03, 12, barYel, true);
    br.box(M4.T(0, 1.12, 0.15), 0.42, 0.09, 0.02, barRed);
    // Back side of center sign
    br.cyl(M4.ch(M4.T(0, 1.12, -0.06), M4.RX(-PI / 2)), 0.34, 0.34, 0.04, 12, [0.58, 0.60, 0.62], true);

    // --- Buoy: Floating red-and-white Lake Bolmen deep-water warning buoy ---
    const by = new Geo();
    const buoyRed = [0.88, 0.14, 0.12];
    const buoyWhite = [0.96, 0.96, 0.95];
    const buoyDark = [0.22, 0.24, 0.26];
    // Lower submerged ballast skirt + red/white striped float hull
    by.cyl(M4.T(0, -0.35, 0), 0.38, 0.52, 0.38, 10, buoyDark, false);
    by.cyl(M4.T(0, 0.02, 0), 0.52, 0.50, 0.30, 10, buoyRed, false);
    by.cyl(M4.T(0, 0.32, 0), 0.50, 0.44, 0.28, 10, buoyWhite, false);
    by.cyl(M4.T(0, 0.60, 0), 0.44, 0.32, 0.26, 10, buoyRed, true);
    // Tripod steel lattice mast
    for (let i = 0; i < 3; i++) {
      const a = i * (TAU / 3);
      const lm = M4.ch(M4.RY(a), M4.T(0.18, 0.82, 0), M4.RZ(0.14));
      by.cyl(lm, 0.028, 0.022, 1.05, 5, buoyWhite, false);
    }
    // Top lantern collar, glowing beacon dome & red nautical topmark sphere
    by.cyl(M4.T(0, 1.82, 0), 0.16, 0.16, 0.08, 8, buoyRed, true);
    by.cyl(M4.T(0, 1.90, 0), 0.11, 0.10, 0.22, 8, [0.99, 0.92, 0.28], true);
    by.cyl(M4.T(0, 2.12, 0), 0.13, 0.04, 0.08, 8, buoyRed, true);
    by.sph(M4.T(0, 2.34, 0), 0.14, 7, 5, buoyRed);

    // --- Stone Wall: Low mossy Småland dry-stone wall segment (stenmur, ~4m wide x 1.1m tall x 0.8m deep) ---
    const sw = new Geo();
    const stCols = [
      [0.44, 0.45, 0.46],
      [0.38, 0.39, 0.40],
      [0.50, 0.49, 0.47],
      [0.41, 0.42, 0.41],
      [0.47, 0.47, 0.46]
    ];
    const wallMossA = [0.22, 0.41, 0.17];
    const wallMossB = [0.27, 0.46, 0.19];
    // Lower course of heavy Småland fieldstones
    const botStones = [
      [-1.68, 0.30, 0.04, 0.72, 0.60, 0.84, 0.08],
      [-1.02, 0.32, -0.05, 0.68, 0.64, 0.80, -0.10],
      [-0.34, 0.29, 0.03, 0.74, 0.58, 0.86, 0.05],
      [0.36, 0.31, -0.03, 0.72, 0.62, 0.82, -0.07],
      [1.04, 0.30, 0.04, 0.70, 0.60, 0.84, 0.09],
      [1.68, 0.28, -0.02, 0.68, 0.56, 0.80, -0.06]
    ];
    botStones.forEach(([x, y, z, sx, sy, sz, rot], i) => {
      sw.box(M4.ch(M4.T(x, y, z), M4.RY(rot), M4.RZ(rot * 0.4)), sx, sy, sz, stCols[i % stCols.length]);
    });
    // Middle interlocking boulder course
    const midStones = [
      [-1.42, 0.68, -0.03, 0.64, 0.44, 0.72, -0.08],
      [-0.74, 0.72, 0.04, 0.68, 0.46, 0.74, 0.10],
      [0.0, 0.69, -0.02, 0.72, 0.44, 0.72, -0.05],
      [0.72, 0.71, 0.03, 0.66, 0.46, 0.74, 0.08],
      [1.40, 0.66, -0.02, 0.68, 0.42, 0.70, -0.09]
    ];
    midStones.forEach(([x, y, z, sx, sy, sz, rot], i) => {
      sw.box(M4.ch(M4.T(x, y, z), M4.RY(rot), M4.RX(rot * 0.3)), sx, sy, sz, stCols[(i + 2) % stCols.length]);
    });
    // Rounded capstones along the crest (~1.05-1.14m tall)
    const capStones = [
      [-1.55, 0.96, 0.02, 0.44, 0.22, 0.34],
      [-0.95, 1.00, -0.02, 0.48, 0.24, 0.36],
      [-0.25, 0.98, 0.03, 0.50, 0.22, 0.35],
      [0.45, 1.01, -0.02, 0.46, 0.24, 0.36],
      [1.10, 0.97, 0.02, 0.48, 0.22, 0.34],
      [1.65, 0.94, -0.01, 0.40, 0.20, 0.32]
    ];
    capStones.forEach(([x, y, z, rx, ry, rz], i) => {
      sw.sph(M4.ch(M4.T(x, y, z), M4.S(rx, ry, rz)), 1.0, 6, 4, stCols[(i + 1) % stCols.length]);
    });
    // Lush Småland moss cushions clinging along the top stones
    sw.sph(M4.ch(M4.T(-1.18, 1.10, 0.02), M4.S(0.46, 0.10, 0.30)), 1.0, 6, 3, wallMossA);
    sw.sph(M4.ch(M4.T(-0.18, 1.11, -0.02), M4.S(0.52, 0.11, 0.32)), 1.0, 6, 3, wallMossB);
    sw.sph(M4.ch(M4.T(0.88, 1.09, 0.03), M4.S(0.48, 0.10, 0.29)), 1.0, 6, 3, wallMossA);
    sw.sph(M4.ch(M4.T(1.56, 1.05, -0.02), M4.S(0.34, 0.09, 0.26)), 1.0, 5, 3, wallMossB);

    const barrierMesh = ENG.mesh(br);
    const buoyMesh = ENG.mesh(by);
    const stoneWallMesh = ENG.mesh(sw);

    return {
      mailbox: ENG.mesh(mb),
      fence: ENG.mesh(fn),
      trash: ENG.mesh(tr),
      table: ENG.mesh(tb),
      car: ENG.mesh(buildVolvoGeo(false)),
      carDamaged: ENG.mesh(buildVolvoGeo(true)),
      sign: ENG.mesh(sg),
      crate: ENG.mesh(cr),
      barrier: barrierMesh,
      buoy: buoyMesh,
      stoneWall: stoneWallMesh
    };
  }

  // =========================================================================
  // 6B. NORDIC GREY WOLF (Varg) & DISTANT LAKE BOLMEN HORIZON RING
  // =========================================================================

  function buildWolf(ENG) {
    // Sleek Nordic grey wolf (Varg): origin ground y=0, facing +Z
    // Exact rig alignment with src/wolves.js:
    //   head at (0, 0.78, 0.62), tail at (0, 0.68, -0.62), legs at (±0.18, 0.56, ±0.42)
    const coatMid = [0.38, 0.39, 0.41];
    const coatDark = [0.22, 0.23, 0.25];
    const coatPale = [0.66, 0.65, 0.61];
    const coatFlank = [0.46, 0.46, 0.47];
    const noseBlack = [0.07, 0.07, 0.08];
    const eyeAmber = [0.99, 0.72, 0.08];
    const earInner = [0.58, 0.50, 0.46];

    // --- Wolf Body ---
    const wb = new Geo();
    // Deep muscular chest & ribcage
    wb.box(M4.T(0, 0.66, 0.24), 0.42, 0.40, 0.66, coatMid);
    // Dark dorsal saddle / shoulder ruff
    wb.box(M4.T(0, 0.82, 0.18), 0.44, 0.15, 0.74, coatDark);
    // Pale furry chest front & underbelly
    wb.box(M4.ch(M4.T(0, 0.62, 0.54), M4.RX(-0.22)), 0.34, 0.34, 0.24, coatPale);
    wb.box(M4.T(0, 0.48, 0.04), 0.28, 0.12, 0.84, coatPale);
    // Lean tucked waist & muscular hindquarters meeting tail at (0, 0.68, -0.62)
    wb.box(M4.T(0, 0.66, -0.34), 0.36, 0.34, 0.60, coatFlank);
    wb.box(M4.ch(M4.T(0, 0.77, -0.32), M4.RX(0.10)), 0.34, 0.13, 0.56, coatDark);
    // Sleek angled neck bridging shoulders into head pivot (0, 0.78, 0.62)
    wb.box(M4.ch(M4.T(0, 0.76, 0.52), M4.RX(-0.48)), 0.28, 0.30, 0.36, coatMid);
    wb.box(M4.ch(M4.T(0, 0.68, 0.54), M4.RX(-0.42)), 0.24, 0.20, 0.26, coatPale);

    // --- Wolf Head (pivot at neck 0, attached at (0, 0.78, 0.62), facing +Z) ---
    const wh = new Geo();
    // Broad sculpted wolf cranium & cheek ruff
    wh.box(M4.T(0, 0.05, 0.12), 0.29, 0.25, 0.30, coatMid);
    wh.box(M4.T(0, 0.01, 0.09), 0.35, 0.17, 0.19, coatPale); // cheek ruffs
    wh.box(M4.T(0, 0.14, 0.13), 0.23, 0.08, 0.26, coatDark); // dark forehead ridge
    // Tapered wolf muzzle / snout & lower jaw
    wh.box(M4.ch(M4.T(0, 0.00, 0.35), M4.RX(0.08)), 0.16, 0.13, 0.26, coatMid);
    wh.box(M4.T(0, -0.06, 0.33), 0.13, 0.065, 0.22, coatPale);
    // Black wet nose tip
    wh.box(M4.T(0, 0.01, 0.49), 0.085, 0.065, 0.06, noseBlack);
    // Glowing amber wolf eyes + dark brow outline
    for (const sx of [-1, 1]) {
      wh.box(M4.T(sx * 0.105, 0.08, 0.25), 0.058, 0.052, 0.05, [0.06, 0.06, 0.06]);
      wh.box(M4.T(sx * 0.11, 0.08, 0.27), 0.044, 0.038, 0.03, eyeAmber);
    }
    // Alert pointed triangular wolf ears with lighter inner ear
    for (const sx of [-1, 1]) {
      const em = M4.ch(M4.T(sx * 0.11, 0.16, 0.05), M4.RZ(sx * -0.18), M4.RX(-0.12));
      wh.cone(em, 0.062, 0.19, 4, coatDark);
      wh.box(M4.mul(em, M4.T(0, 0.065, 0.022)), 0.048, 0.10, 0.024, earInner);
    }

    // --- Wolf Articulated Leg (hangs from hip/shoulder 0 down to -0.56) ---
    const wl = new Geo();
    wl.sph(M4.ch(M4.T(0, -0.03, 0), M4.S(0.08, 0.085, 0.095)), 1.0, 6, 4, coatMid);
    wl.box(M4.T(0, -0.16, 0), 0.12, 0.27, 0.14, coatMid);
    wl.box(M4.T(0, -0.38, 0), 0.085, 0.24, 0.095, coatPale);
    // Neat wolf paw resting at y=-0.56
    wl.box(M4.T(0, -0.525, 0.03), 0.10, 0.075, 0.15, coatDark);

    // --- Wolf Bushy Tail (pivot at tail base 0, attached at (0, 0.68, -0.62), extending along -Z) ---
    const wt = new Geo();
    wt.box(M4.ch(M4.T(0, -0.04, -0.13), M4.RX(-0.30)), 0.125, 0.125, 0.28, coatMid);
    wt.box(M4.ch(M4.T(0, -0.14, -0.36), M4.RX(-0.36)), 0.165, 0.175, 0.32, coatFlank);
    wt.box(M4.ch(M4.T(0, -0.19, -0.34), M4.RX(-0.36)), 0.125, 0.075, 0.28, coatPale); // lighter underside
    wt.cone(M4.ch(M4.T(0, -0.21, -0.47), M4.RX(-PI / 2 - 0.34)), 0.088, 0.22, 6, coatDark); // black-tipped brush

    return {
      body: ENG.mesh(wb),
      head: ENG.mesh(wh),
      leg: ENG.mesh(wl),
      tail: ENG.mesh(wt)
    };
  }

  function buildHorizonGeo() {
    // Distant panoramic ring (radius ~600-850m) of rolling dark blue-green forested Lake Bolmen islands & Småland ridges
    // Centered at local origin (0,0,0) because game.js translates horizonMesh to map center (ox + WM*0.5, 0, oz + HM*0.5)!
    const g = new Geo();
    const cx = 0;
    const cz = 0;

    // 1. Outer continuous distant Småland forested ridge ring (radius ~760-850m)
    const segs = 72;
    const baseY = -4.0;
    const outerMidCol = [0.22, 0.34, 0.36];
    const outerPeakCol = [0.29, 0.41, 0.45];

    const outerPts = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      // Lower gentle shoreline across western Lake Bolmen (ca < 0), taller rolling Småland hills east/south
      const lakeBias = 0.65 + 0.35 * Math.max(0, ca * 0.7 + sa * 0.4);
      const hWave =
        28 +
        14 * Math.sin(a * 3 + 0.4) +
        10 * Math.cos(a * 7 - 1.1) +
        6 * Math.sin(a * 13 + 2.2) +
        4 * Math.cos(a * 19 + 0.8);
      const h = Math.max(12, hWave * lakeBias);
      const rBot = 755 + 35 * Math.sin(a * 5 + 0.7);
      const rMid = rBot + 36;
      const rCrest = rBot + 82;
      outerPts.push({
        bot: [cx + ca * rBot, baseY, cz + sa * rBot],
        mid: [cx + ca * rMid, h * 0.58, cz + sa * rMid],
        top: [cx + ca * rCrest, h, cz + sa * rCrest]
      });
    }
    for (let i = 0; i < segs; i++) {
      const A = outerPts[i], B = outerPts[i + 1];
      const shadeMod = 0.94 + 0.08 * Math.sin(i * 0.65);
      // Inward-facing CCW sloped hill bands
      g.quad(A.bot, B.bot, B.mid, A.mid, shade(outerMidCol, shadeMod));
      g.quad(A.mid, B.mid, B.top, A.top, shade(outerPeakCol, shadeMod));
    }

    // 2. Inner ring of 10 scenic forested Lake Bolmen islands (radius ~590-670m)
    const islandColLow = [0.15, 0.27, 0.23];
    const islandColTop = [0.20, 0.33, 0.26];
    const islands = [
      { ang: 0.20, span: 0.32, r: 625, h: 24 },
      { ang: 0.88, span: 0.26, r: 645, h: 20 },
      { ang: 1.55, span: 0.38, r: 610, h: 28 },
      { ang: 2.32, span: 0.28, r: 650, h: 22 },
      { ang: 2.95, span: 0.34, r: 605, h: 26 },
      { ang: 3.58, span: 0.24, r: 660, h: 17 },
      { ang: 4.18, span: 0.30, r: 618, h: 21 },
      { ang: 4.82, span: 0.26, r: 642, h: 19 },
      { ang: 5.42, span: 0.34, r: 615, h: 25 },
      { ang: 5.98, span: 0.22, r: 655, h: 18 }
    ];
    for (const isl of islands) {
      const steps = 8;
      const pts = [];
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const a = isl.ang + (t - 0.5) * isl.span;
        const env = Math.sin(t * PI); // tapers cleanly to waterline at island ends
        const bump = 0.78 + 0.22 * Math.sin(t * PI * 3 + isl.ang * 2);
        const h = env * isl.h * bump;
        const ca = Math.cos(a), sa = Math.sin(a);
        const rIn = isl.r - env * 18;
        const rMid = isl.r + env * 12;
        const rOut = isl.r + env * 42;
        pts.push({
          bot: [cx + ca * rIn, -2.5, cz + sa * rIn],
          mid: [cx + ca * rMid, Math.max(-2.0, h * 0.62), cz + sa * rMid],
          top: [cx + ca * rOut, Math.max(-2.0, h), cz + sa * rOut]
        });
      }
      for (let k = 0; k < steps; k++) {
        const A = pts[k], B = pts[k + 1];
        g.quad(A.bot, B.bot, B.mid, A.mid, islandColLow);
        g.quad(A.mid, B.mid, B.top, A.top, islandColTop);
      }
    }

    return g;
  }

  // =========================================================================
  // 7. POLICE, RANGERS, HELICOPTER & VILLAGERS
  // =========================================================================

  function buildPolice(ENG) {
    const pWhite = [0.96, 0.97, 0.98];
    const pBlue = [0.08, 0.34, 0.78];
    const pYellow = [0.95, 0.96, 0.12];
    const glass = [0.11, 0.16, 0.22];
    const darkTrim = [0.16, 0.17, 0.19];
    const headLt = [0.98, 0.98, 0.90];
    const tailRed = [0.90, 0.14, 0.12];

    // --- Swedish POLIS Cruiser Body (origin ground y=0, facing +Z, ~2.0m x 4.6m) ---
    const pc = new Geo();
    // Main lower crisp white chassis
    pc.box(M4.T(0, 0.66, 0.0), 1.98, 0.62, 4.56, pWhite);
    // Bright royal blue Swedish police hood & tailgate lower panel
    pc.box(M4.T(0, 0.98, 1.50), 1.84, 0.09, 1.36, pBlue);
    pc.box(M4.T(0, 0.74, 2.27), 1.88, 0.30, 0.06, pBlue);
    // High-vis Swedish Battenburg blue & neon-yellow alternating chequered panels along both sides!
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 7; k++) {
        const bz = -1.65 + k * 0.55;
        const cTop = k % 2 === 0 ? pBlue : pYellow;
        const cBot = k % 2 === 0 ? pYellow : pBlue;
        pc.box(M4.T(sx * 0.995, 0.76, bz), 0.04, 0.18, 0.53, cTop);
        pc.box(M4.T(sx * 0.995, 0.56, bz), 0.04, 0.18, 0.53, cBot);
      }
      // Subtle blue door-sill stripe
      pc.box(M4.T(sx * 0.98, 0.38, 0), 0.06, 0.12, 2.35, darkTrim);
    }
    // Rear high-vis yellow & blue chevron stripes
    pc.box(M4.T(0, 0.64, -2.29), 1.84, 0.34, 0.05, pYellow);
    pc.box(M4.T(-0.46, 0.64, -2.31), 0.36, 0.34, 0.04, pBlue);
    pc.box(M4.T(0.46, 0.64, -2.31), 0.36, 0.34, 0.04, pBlue);

    // Cruiser estate cabin
    pc.box(M4.T(0, 1.28, -0.44), 1.78, 0.62, 2.74, pWhite);
    // Blue roof center panel & lightbar mounting base rack
    pc.box(M4.T(0, 1.60, -0.44), 1.56, 0.05, 2.50, pBlue);
    pc.box(M4.T(0, 1.65, 0.10), 1.30, 0.07, 0.28, darkTrim);
    // Dark tinted windows
    pc.box(M4.ch(M4.T(0, 1.26, 0.95), M4.RX(-0.28)), 1.60, 0.52, 0.08, glass);
    pc.box(M4.mul(M4.T(0, 1.28, -1.82), M4.RX(0.14)), 1.56, 0.48, 0.08, glass);
    for (const sx of [-1, 1]) {
      pc.box(M4.T(sx * 0.895, 1.28, -0.42), 0.05, 0.46, 2.36, glass);
    }
    // Front grille, bullbar-style bumper, headlights & taillights
    pc.box(M4.T(0, 0.72, 2.30), 0.92, 0.28, 0.06, darkTrim);
    pc.box(M4.T(0, 0.44, 2.32), 2.02, 0.22, 0.22, darkTrim);
    pc.box(M4.T(0, 0.44, -2.32), 2.02, 0.22, 0.20, darkTrim);
    for (const sx of [-1, 1]) {
      pc.box(M4.T(sx * 0.72, 0.74, 2.30), 0.38, 0.20, 0.06, headLt);
      pc.box(M4.T(sx * 0.76, 0.84, -2.29), 0.28, 0.20, 0.06, tailRed);
    }

    // --- Police Wheel (centered at origin, axle along X) ---
    const wh = new Geo();
    wh.cyl(M4.ch(M4.T(-0.12, 0, 0), M4.RZ(-PI / 2)), 0.36, 0.36, 0.24, 12, [0.12, 0.12, 0.13], true);
    wh.cyl(M4.ch(M4.T(-0.13, 0, 0), M4.RZ(-PI / 2)), 0.22, 0.22, 0.26, 10, [0.78, 0.80, 0.84], true);
    wh.cyl(M4.ch(M4.T(-0.14, 0, 0), M4.RZ(-PI / 2)), 0.075, 0.075, 0.28, 6, [0.22, 0.24, 0.26], true);

    // --- Flashing Lightbar Domes (centered at origin, 0.36 x 0.16 x 0.24) ---
    const lRed = new Geo();
    lRed.box(M4.T(0, -0.055, 0), 0.36, 0.05, 0.24, darkTrim);
    lRed.box(M4.T(0, 0.025, 0), 0.34, 0.11, 0.22, [1.0, 0.14, 0.12]);

    const lBlue = new Geo();
    lBlue.box(M4.T(0, -0.055, 0), 0.36, 0.05, 0.24, darkTrim);
    lBlue.box(M4.T(0, 0.025, 0), 0.34, 0.11, 0.22, [0.12, 0.48, 1.0]);

    // --- Swedish Police Officer (body y=0.9..1.55, head at neck 0, limb 0..-0.75) ---
    const navy = [0.09, 0.14, 0.26];
    const navyDk = [0.06, 0.09, 0.18];
    const beltC = [0.14, 0.14, 0.15];
    const goldC = [0.94, 0.78, 0.22];
    const skin = [0.92, 0.74, 0.62];

    const ob = new Geo();
    // Pelvis / hips meeting leg sockets at y=0.78 + duty belt around y=0.96
    ob.box(M4.T(0, 0.87, 0), 0.42, 0.22, 0.24, navyDk);
    ob.box(M4.T(0, 0.98, 0), 0.45, 0.07, 0.27, beltC);
    ob.box(M4.T(0, 0.98, 0.14), 0.09, 0.07, 0.03, goldC); // belt buckle
    // Navy uniform torso up to y=1.55
    ob.box(M4.T(0, 1.28, 0), 0.46, 0.54, 0.26, navy);
    // Hi-vis yellow police vest stripes & shoulder tabs
    ob.box(M4.T(0, 1.22, 0), 0.48, 0.11, 0.28, pYellow);
    ob.box(M4.T(0, 1.38, 0), 0.48, 0.07, 0.28, pYellow);
    for (const sx of [-1, 1]) {
      ob.box(M4.T(sx * 0.16, 1.54, 0), 0.14, 0.05, 0.12, pYellow);
    }
    ob.box(M4.T(0.11, 1.44, 0.145), 0.08, 0.09, 0.02, goldC); // chest badge

    const oh = new Geo();
    // Neck & head
    oh.cyl(M4.T(0, -0.02, 0), 0.07, 0.07, 0.10, 6, skin, false);
    oh.sph(M4.ch(M4.T(0, 0.18, 0), M4.S(0.15, 0.17, 0.16)), 1.0, 8, 6, skin);
    // Eyes
    for (const sx of [-1, 1]) {
      oh.box(M4.T(sx * 0.055, 0.19, 0.145), 0.03, 0.03, 0.02, [0.06, 0.06, 0.08]);
    }
    // Dark navy Swedish police peaked cap with gold badge
    oh.cyl(M4.T(0, 0.27, 0), 0.155, 0.175, 0.11, 8, navy, true);
    oh.box(M4.T(0, 0.28, 0.01), 0.31, 0.045, 0.31, navyDk);
    oh.box(M4.ch(M4.T(0, 0.26, 0.17), M4.RX(0.16)), 0.22, 0.028, 0.13, [0.06, 0.07, 0.10]); // cap visor
    oh.box(M4.T(0, 0.34, 0.165), 0.065, 0.075, 0.03, goldC); // gold police badge

    const ol = new Geo();
    ol.box(M4.T(0, -0.34, 0), 0.14, 0.68, 0.15, navyDk);
    ol.box(M4.T(0, -0.70, 0.02), 0.14, 0.10, 0.20, [0.10, 0.10, 0.11]); // boot / glove end

    // --- Forest Ranger (forest-green jacket + bright orange hunter/ranger vest) ---
    const fGreen = [0.16, 0.33, 0.18];
    const fGreenDk = [0.12, 0.24, 0.14];
    const hOrange = [0.96, 0.42, 0.08];
    const hatBrn = [0.30, 0.25, 0.17];

    const rb = new Geo();
    rb.box(M4.T(0, 0.87, 0), 0.42, 0.22, 0.24, fGreenDk);
    rb.box(M4.T(0, 0.98, 0), 0.45, 0.07, 0.27, [0.28, 0.20, 0.13]);
    rb.box(M4.T(0, 1.28, 0), 0.46, 0.54, 0.26, fGreen);
    // Bright orange hunter/ranger vest
    rb.box(M4.T(0, 1.28, 0), 0.48, 0.42, 0.28, hOrange);
    rb.box(M4.T(0, 1.32, 0.145), 0.06, 0.40, 0.02, fGreenDk); // front zipper opening

    const rh = new Geo();
    rh.cyl(M4.T(0, -0.02, 0), 0.07, 0.07, 0.10, 6, skin, false);
    rh.sph(M4.ch(M4.T(0, 0.18, 0), M4.S(0.15, 0.17, 0.16)), 1.0, 8, 6, skin);
    for (const sx of [-1, 1]) {
      rh.box(M4.T(sx * 0.055, 0.19, 0.145), 0.03, 0.03, 0.02, [0.06, 0.06, 0.08]);
    }
    // Wide-brim forest ranger hat with high-vis orange band
    rh.cyl(M4.T(0, 0.27, 0), 0.28, 0.27, 0.032, 10, hatBrn, true);
    rh.cyl(M4.T(0, 0.295, 0), 0.16, 0.14, 0.14, 8, hatBrn, true);
    rh.cyl(M4.T(0, 0.30, 0), 0.166, 0.162, 0.05, 8, hOrange, false);

    // --- Swedish Police Helicopter (Polisflyget, ~6m long, facing +Z, centered at origin) ---
    const hb = new Geo();
    // Main fuselage cabin
    hb.box(M4.T(0, 0.05, 0.35), 1.62, 1.24, 2.75, pWhite);
    // Tapered nose & dark wrap-around cockpit canopy
    hb.box(M4.ch(M4.T(0, -0.06, 1.98), M4.RX(0.24)), 1.36, 0.92, 0.95, pWhite);
    hb.box(M4.ch(M4.T(0, 0.24, 1.72), M4.RX(0.36)), 1.46, 0.68, 1.05, glass);
    for (const sx of [-1, 1]) {
      hb.box(M4.T(sx * 0.82, 0.24, 0.72), 0.05, 0.56, 1.45, glass);
      // Blue & neon-yellow Swedish police fuselage stripes
      hb.box(M4.T(sx * 0.82, -0.30, 0.35), 0.06, 0.32, 2.68, pBlue);
      hb.box(M4.T(sx * 0.83, -0.10, 0.45), 0.05, 0.16, 2.55, pYellow);
    }
    // Lower blue belly
    hb.box(M4.T(0, -0.56, 0.40), 1.42, 0.18, 2.55, pBlue);
    // Upper turbine engine cowling + rotor mast
    hb.box(M4.T(0, 0.82, 0.05), 0.92, 0.42, 1.75, pWhite);
    hb.box(M4.T(0, 0.84, 0.05), 0.95, 0.14, 1.60, pBlue);
    hb.cyl(M4.T(0, 0.98, 0.12), 0.10, 0.09, 0.42, 8, darkTrim, true);
    // Tail boom extending rearward to z ~ -3.5
    hb.box(M4.ch(M4.T(0, 0.18, -2.15), M4.RX(-0.04)), 0.44, 0.46, 2.65, pWhite);
    hb.box(M4.T(0, 0.06, -2.15), 0.47, 0.16, 2.55, pBlue);
    hb.box(M4.T(0, 0.22, -2.80), 0.48, 0.12, 0.85, pYellow);
    // Vertical tail stabilizer fin & horizontal stabilizers
    hb.box(M4.ch(M4.T(0, 0.52, -3.38), M4.RX(-0.34)), 0.14, 1.38, 0.68, pBlue);
    hb.box(M4.ch(M4.T(0, 0.96, -3.52), M4.RX(-0.34)), 0.16, 0.28, 0.56, pYellow);
    hb.box(M4.T(0, 0.18, -2.75), 1.48, 0.08, 0.36, pWhite);
    // Twin landing skids & 4 struts
    for (const sx of [-0.88, 0.88]) {
      hb.cyl(M4.ch(M4.T(sx, -1.04, -0.95), M4.RX(PI / 2)), 0.055, 0.055, 2.95, 6, darkTrim, true);
      hb.box(M4.ch(M4.T(sx, -0.95, 2.08), M4.RX(-0.48)), 0.10, 0.10, 0.34, darkTrim);
      hb.box(M4.ch(M4.T(sx * 0.82, -0.78, 1.05), M4.RZ(sx * 0.26)), 0.08, 0.60, 0.09, darkTrim);
      hb.box(M4.ch(M4.T(sx * 0.82, -0.78, -0.45), M4.RZ(sx * 0.26)), 0.08, 0.60, 0.09, darkTrim);
    }
    // Under-nose searchlight / FLIR gimbal pod
    hb.sph(M4.T(0, -0.60, 1.65), 0.22, 8, 5, darkTrim);
    hb.sph(M4.T(0, -0.66, 1.76), 0.11, 6, 4, [1.0, 0.98, 0.85]);

    // --- 4-blade Main Rotor (centered at (0,0,0) in XZ plane, radius ~4.5m) ---
    const hr = new Geo();
    hr.cyl(M4.T(0, -0.06, 0), 0.22, 0.18, 0.14, 8, darkTrim, true);
    for (let i = 0; i < 4; i++) {
      const bm = M4.RY(i * (PI / 2));
      hr.box(M4.mul(bm, M4.T(0, 0.02, 2.15)), 0.24, 0.04, 4.10, [0.18, 0.19, 0.21]);
      hr.box(M4.mul(bm, M4.T(0, 0.022, 4.25)), 0.25, 0.042, 0.38, pYellow);
    }

    // --- 2-blade Tail Rotor (centered at (0,0,0) in YZ plane) ---
    const htr = new Geo();
    htr.cyl(M4.ch(M4.T(-0.06, 0, 0), M4.RZ(-PI / 2)), 0.09, 0.08, 0.12, 6, darkTrim, true);
    for (const sy of [-1, 1]) {
      htr.box(M4.T(0, sy * 0.38, 0), 0.04, 0.68, 0.11, [0.18, 0.19, 0.21]);
      htr.box(M4.T(0, sy * 0.72, 0), 0.044, 0.14, 0.115, pYellow);
    }

    // --- Searchlight Cone (open apex at (0,0,0) widening down to y=-1, radius 0.35, double-sided) ---
    const sc = new Geo();
    const scCol = [1.0, 0.98, 0.85];
    const segs = 16;
    const apex = [0, 0, 0];
    const rad = 0.35;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * TAU;
      const a1 = ((i + 1) / segs) * TAU;
      const p0 = [Math.cos(a0) * rad, -1.0, Math.sin(a0) * rad];
      const p1 = [Math.cos(a1) * rad, -1.0, Math.sin(a1) * rad];
      sc.triDouble(apex, p1, p0, scCol);
    }

    // --- Tranquilizer Dart (~0.52m long along +Z) ---
    const dt = new Geo();
    const dartRed = [0.96, 0.14, 0.12];
    const silver = [0.84, 0.86, 0.90];
    const barrel = [0.94, 0.94, 0.92];
    // Syringe barrel along Z
    dt.cyl(M4.ch(M4.T(0, 0, -0.10), M4.RX(PI / 2)), 0.032, 0.028, 0.28, 7, barrel, true);
    // Silver needle tip pointing +Z
    dt.cyl(M4.ch(M4.T(0, 0, 0.18), M4.RX(PI / 2)), 0.014, 0.003, 0.16, 6, silver, false);
    // Red tail cap & 4 bright red fletching fins
    dt.cyl(M4.ch(M4.T(0, 0, -0.22), M4.RX(PI / 2)), 0.024, 0.032, 0.13, 6, dartRed, true);
    for (let i = 0; i < 4; i++) {
      const fm = M4.ch(M4.T(0, 0, -0.17), M4.RZ(i * (PI / 2)));
      dt.quadDouble(
        tp(fm, [0, 0.015, 0.06]), tp(fm, [0, 0.095, -0.07]),
        tp(fm, [0, 0.075, -0.10]), tp(fm, [0, 0.015, -0.08]), dartRed
      );
    }

    return {
      carBody: ENG.mesh(pc),
      wheel: ENG.mesh(wh),
      lightRed: ENG.mesh(lRed),
      lightBlue: ENG.mesh(lBlue),
      officerBody: ENG.mesh(ob),
      officerHead: ENG.mesh(oh),
      officerLimb: ENG.mesh(ol),
      rangerBody: ENG.mesh(rb),
      rangerHead: ENG.mesh(rh),
      heliBody: ENG.mesh(hb),
      heliRotor: ENG.mesh(hr),
      heliTailRotor: ENG.mesh(htr),
      searchCone: ENG.mesh(sc),
      dart: ENG.mesh(dt)
    };
  }

  function buildVillager(ENG) {
    // Neutral-tinted sweater/jacket so instance/draw tint gives varied outfits!
    const vb = new Geo();
    vb.box(M4.T(0, 0.87, 0), 0.40, 0.22, 0.23, [0.46, 0.48, 0.52]); // hips / trousers top meeting legs at y=0.78
    vb.box(M4.T(0, 1.27, 0), 0.44, 0.54, 0.25, [0.92, 0.91, 0.89]); // tintable sweater/jacket
    vb.box(M4.T(0, 1.53, 0), 0.28, 0.07, 0.24, [0.80, 0.80, 0.78]); // collar/scarf

    const vh = new Geo();
    const skin = [0.94, 0.78, 0.66];
    const hair = [0.52, 0.42, 0.32];
    vh.cyl(M4.T(0, -0.02, 0), 0.065, 0.065, 0.09, 6, skin, false);
    vh.sph(M4.ch(M4.T(0, 0.18, 0), M4.S(0.145, 0.165, 0.155)), 1.0, 8, 6, skin);
    for (const sx of [-1, 1]) {
      vh.box(M4.T(sx * 0.052, 0.19, 0.14), 0.028, 0.028, 0.02, [0.07, 0.07, 0.08]);
    }
    // Hair cap / cozy Nordic knit beanie
    vh.sph(M4.ch(M4.T(0, 0.25, -0.02), M4.S(0.158, 0.135, 0.165)), 1.0, 8, 5, hair);

    const vl = new Geo();
    vl.box(M4.T(0, -0.34, 0), 0.135, 0.68, 0.145, [0.76, 0.76, 0.78]);
    vl.box(M4.T(0, -0.70, 0.02), 0.135, 0.10, 0.19, [0.22, 0.20, 0.18]);

    return {
      body: ENG.mesh(vb),
      head: ENG.mesh(vh),
      limb: ENG.mesh(vl)
    };
  }

  // =========================================================================
  // 8. APPLES, PIN & SHADOW BLOB
  // =========================================================================

  function buildAppleAndPin(ENG) {
    // Plump shiny red Swedish orchard apple with subtle dimple, stem & bright leaf
    const ag = new Geo();
    ag.sph(M4.ch(M4.T(0, -0.02, 0), M4.S(0.40, 0.36, 0.40)), 1.0, 10, 7, [0.88, 0.11, 0.09]);
    // Sun-kissed cheek highlight lobe & subtle top dimple
    ag.sph(M4.ch(M4.T(0.10, 0.06, 0.09), M4.S(0.24, 0.22, 0.24)), 1.0, 7, 5, [0.95, 0.26, 0.11]);
    ag.cyl(M4.T(0, 0.30, 0), 0.09, 0.04, 0.04, 6, [0.48, 0.12, 0.06], true);
    // Curved brown stem
    ag.cyl(M4.ch(M4.T(0, 0.31, 0), M4.RZ(-0.18)), 0.032, 0.024, 0.26, 5, [0.34, 0.22, 0.11], true);
    // 2 bright tilted orchard leaves
    ag.box(M4.ch(M4.T(0.16, 0.50, 0.02), M4.RZ(-0.55), M4.RY(0.25)), 0.28, 0.04, 0.15, [0.22, 0.64, 0.16]);
    ag.box(M4.ch(M4.T(-0.11, 0.48, -0.05), M4.RZ(0.65), M4.RY(-0.4)), 0.18, 0.035, 0.11, [0.28, 0.68, 0.18]);

    // Leafy orchard bush/sapling with little white-pink apple blossoms
    const bg = new Geo();
    bg.cyl(M4.T(0, 0, 0), 0.10, 0.07, 0.45, 5, [0.38, 0.27, 0.18], false);
    const bMounds = [
      { p: [0.0, 0.48, 0.0], s: [0.78, 0.54, 0.78], col: [0.20, 0.43, 0.15] },
      { p: [0.42, 0.36, 0.24], s: [0.48, 0.36, 0.46], col: [0.25, 0.49, 0.17] },
      { p: [-0.42, 0.38, 0.18], s: [0.46, 0.38, 0.44], col: [0.18, 0.40, 0.14] },
      { p: [0.04, 0.38, -0.44], s: [0.48, 0.36, 0.44], col: [0.23, 0.46, 0.16] }
    ];
    for (const m of bMounds) {
      bg.sph(M4.ch(M4.T(m.p[0], m.p[1], m.p[2]), M4.S(m.s[0], m.s[1], m.s[2])), 1.0, 7, 5, m.col);
    }
    const blossomCols = [[0.99, 0.94, 0.95], [0.98, 0.84, 0.88]];
    const blossoms = [
      [0.36, 0.82, 0.34],
      [-0.42, 0.76, 0.32],
      [0.14, 0.94, -0.24],
      [-0.22, 0.86, -0.44],
      [0.54, 0.62, -0.10]
    ];
    blossoms.forEach((bp, i) => {
      bg.box(M4.ch(M4.T(bp[0], bp[1], bp[2]), M4.RY(i * 0.9)), 0.13, 0.08, 0.13, blossomCols[i % 2]);
    });

    // Crisp red Bollstad map pin
    const pg = new Geo();
    const pinRed = [0.88, 0.19, 0.16];
    const pinDk = [0.55, 0.08, 0.06];
    const pinWhite = [0.98, 0.97, 0.95];
    pg.cyl(M4.T(0, 0, 0), 0.0, 1.08, 2.65, 12, pinRed, false);
    pg.sph(M4.T(0, 3.12, 0), 1.26, 12, 8, pinRed);
    // Crisp white & dark-red center dot detail on front & back
    for (const sz of [-1, 1]) {
      pg.sph(M4.ch(M4.T(0, 3.14, sz * 1.08), M4.S(0.56, 0.56, 0.24)), 1.0, 10, 6, pinWhite);
      pg.sph(M4.ch(M4.T(0, 3.14, sz * 1.24), M4.S(0.32, 0.32, 0.14)), 1.0, 8, 5, pinDk);
    }

    // Unit shadow quad on XZ (-1..1) with UVs 0..1 and +Y CCW winding
    const qg = new Geo();
    const upN = [[0, 1, 0], [0, 1, 0], [0, 1, 0]];
    const blk = [0, 0, 0];
    qg.tri([-1, 0, 1], [1, 0, 1], [1, 0, -1], blk, upN, [[0, 1], [1, 1], [1, 0]]);
    qg.tri([-1, 0, 1], [1, 0, -1], [-1, 0, -1], blk, upN, [[0, 1], [1, 0], [0, 0]]);

    return {
      apple: { apple: ENG.mesh(ag), bush: ENG.mesh(bg) },
      pin: ENG.mesh(pg),
      blob: ENG.mesh(qg),
      kanelbulle: (() => {
        // Swedish Fika cinnamon bun (Kanelbulle) with golden dough, cinnamon swirl & white pearl sugar!
        const kb = new Geo();
        const dough = [0.78, 0.48, 0.20];
        const glaze = [0.64, 0.34, 0.12];
        const cinn = [0.36, 0.16, 0.06];
        const pearl = [0.98, 0.97, 0.94];
        kb.cyl(M4.T(0, -0.14, 0), 0.44, 0.42, 0.24, 10, dough, true);
        kb.cyl(M4.T(0, 0.06, 0), 0.38, 0.30, 0.14, 10, glaze, true);
        kb.cyl(M4.T(0, 0.15, 0), 0.22, 0.14, 0.08, 8, cinn, true);
        // Pearl sugar sprinkles on top
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * TAU;
          const r = i % 2 === 0 ? 0.26 : 0.14;
          kb.box(M4.T(Math.cos(a) * r, 0.22, Math.sin(a) * r), 0.075, 0.06, 0.075, pearl);
        }
        return ENG.mesh(kb);
      })(),
      sanctuary: (() => {
        // Bollstad Skeppsättning — ancient Viking standing-stone ship sanctuary!
        const sk = new Geo();
        const granA = [0.46, 0.47, 0.48];
        const granB = [0.39, 0.40, 0.42];
        const moss = [0.22, 0.46, 0.18];
        const rune = [0.26, 0.72, 0.48];
        const N = 12;
        for (let i = 0; i < N; i++) {
          const a = (i / N) * TAU;
          // Ship-shaped oval: longer along Z (~7.2m), narrower along X (~4.2m)
          const sx = Math.sin(a) * 4.2;
          const sz = Math.cos(a) * 6.8;
          const isStem = i === 0 || i === N / 2; // Tall prow & stern stones!
          const sh = isStem ? 3.4 : 1.9 + (i % 3) * 0.35;
          const sw = isStem ? 1.15 : 0.85;
          const sd = isStem ? 0.75 : 0.58;
          const sm = M4.ch(M4.T(sx, sh * 0.46, sz), M4.RY(a + 0.15), M4.RZ((i % 2 ? 1 : -1) * 0.06));
          sk.box(sm, sw, sh, sd, i % 2 ? granA : granB);
          // Moss cap on top of each standing stone
          sk.box(M4.mul(sm, M4.T(0, sh * 0.52, 0)), sw * 0.88, 0.18, sd * 0.88, moss);
          // Subtle glowing carved rune line on prow & stern stones
          if (isStem) {
            sk.box(M4.mul(sm, M4.T(0, 0.2, (i === 0 ? -1 : 1) * (sd * 0.52))), 0.16, 1.4, 0.05, rune);
            sk.box(M4.mul(sm, M4.T(0, 0.55, (i === 0 ? -1 : 1) * (sd * 0.52))), 0.55, 0.14, 0.05, rune);
          }
        }
        // Soft mossy flat central hearth stone
        sk.cyl(M4.T(0, 0.02, 0), 1.6, 1.4, 0.32, 8, granB, true);
        sk.cyl(M4.T(0, 0.32, 0), 1.25, 1.1, 0.12, 8, moss, true);
        return ENG.mesh(sk);
      })(),
    };
  }

  // =========================================================================
  // PUBLIC API
  // =========================================================================

  function buildAll(ENG, WORLD, hAt) {
    _seed = 7331; // Reset PRNG for deterministic rebuilds

    const trees = {
      spruce: buildSpruceGeo(),
      birch: buildBirchGeo(),
      pine: buildPineGeo(),
      broadleaf: buildBroadleafGeo()
    };

    const foliage = {
      grass: buildGrassGeo(),
      flower: buildFlowerGeo(),
      fern: buildFernGeo(),
      bush: buildBushGeo(),
      rock: buildRockGeo(),
      reed: buildReedGeo()
    };

    const bldRes = buildBuildings(WORLD, hAt);
    const buildingsMesh = ENG.mesh(bldRes.geo);
    const buildingColliders = bldRes.colliders;

    const roadsMesh = ENG.mesh(buildRoadsGeo(WORLD, hAt));

    const lmRes = buildStaticLandmarks(WORLD, hAt);
    const staticLandmarksMesh = ENG.mesh(lmRes.geo);
    const jettyDecks = lmRes.jettyDecks;
    const logColliders = lmRes.logColliders;

    const elk = buildElk(ENG);
    const wolf = buildWolf(ENG);
    const props = buildProps(ENG);
    const border = {
      barrier: props.barrier,
      buoy: props.buoy,
      stoneWall: props.stoneWall
    };
    const horizonMesh = ENG.mesh(buildHorizonGeo());
    const police = buildPolice(ENG);
    const villager = buildVillager(ENG);
    const ap = buildAppleAndPin(ENG);

    return {
      trees,
      foliage,
      buildingsMesh,
      buildingColliders,
      roadsMesh,
      staticLandmarksMesh,
      jettyDecks,
      logColliders,
      horizonMesh,
      elk,
      wolf,
      apple: ap.apple,
      kanelbulle: ap.kanelbulle,
      sanctuary: ap.sanctuary,
      pin: ap.pin,
      props,
      border,
      police,
      villager,
      blob: ap.blob
    };
  }

  return { buildAll, buildBuildings, buildRoadsGeo };
})();
