// Minigame: the Coronet 32 Oceanfarer race in the Stockholm archipelago.
// Board the Coronet moored in the bay north of Hjärtsvik and you are taken to the outer archipelago: granite islands
// with pines and red cottages, a buoyed race course around the islands, and other boats whose crews call out nice
// things as you pass. Drive with the twin throttles (one per engine) and the steering wheel.
const RACE = (() => {
  function create(ENG, o) {
    const { skyMesh, waterMesh, models, say, K, audioIdle, drawElkSeated } = o;
    const B = CORONET.build(ENG);
    const S = 0.7;   // course scale

    // ---------- the traffic separation scheme (trafiksepareringssystem) across the open fjärd ----------
    // Two one-way lanes running east-west with a separation zone between them, used by the big Viking Line ferries
    // between Stockholm and Åbo. Eastbound ships keep to the southern lane, westbound to the northern (keep right).
    // In course units (× S for metres): centre line z, half width of the whole scheme, lane centres.
    const TSS = { z: -1080, half: 150, sep: 30, lanes: [-990, -1170] };
    // the ferries in the lanes: Viking Glory eastbound in the southern lane, Viking Grace westbound in the northern
    const FERRIES = [
      { name: 'Viking Glory', dir: 1, z: TSS.lanes[0] * S, x: -900, v: 11.5, hornCd: 0, arranged: false },
      { name: 'Viking Grace', dir: -1, z: TSS.lanes[1] * S, x: 1400, v: 11.0, hornCd: 0, arranged: false },
    ];
    const FERRY_RANGE = 2600;           // they sail from beyond the horizon to beyond the horizon, then come round again

    // ---------- noise ----------
    const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
    function vnoise(x, y) {
      const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
      return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
    }
    const fbm = (x, y) => vnoise(x, y) * 0.55 + vnoise(x * 2.1 + 5, y * 2.1 + 9) * 0.3 + vnoise(x * 4.3 + 1, y * 4.3 + 3) * 0.15;

    // ---------- islands (x, z, radius, height, name) ----------
    const ISL = [
      [0, -600, 180, 14, 'Storholmen'], [500, -150, 120, 9, 'Lilla Kalvö'], [-400, -250, 115, 11, 'Granskär'],
      [230, -730, 150, 12, 'Furuö'], [-350, -700, 110, 8, 'Tallholmen'], [900, -600, 200, 16, 'Älgö'],
      [-900, -700, 160, 10, 'Ramsö'], [80, -1780, 260, 18, 'Stora Möja'], [-200, 380, 220, 13, 'Svinö'],
      [-1250, -250, 230, 15, 'Lökaö'], [1300, -100, 210, 14, 'Ekholmen'],
    ].map(([x, z, r, h, n], k) => ({ x: x * S, z: z * S, r: r * S, h, n, seed: k * 13.7 + 2 }));
    // gate centres: start / finish first; the course runs clockwise around the inner islands
    // (the north leg crosses the shipping lanes of the traffic separation scheme twice: out on the east side, back on the west)
    const GATES = [[0, -80], [330, -420], [620, -760], [480, -1380], [-300, -1420], [-640, -880], [-700, -420], [-560, -60]].map(([x, z]) => [x * S, z * S]);
    const segDist = (px, pz, a, b) => {
      const dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / L));
      return Math.hypot(px - a[0] - t * dx, pz - a[1] - t * dz);
    };
    const courseDist = (x, z) => { let d = 1e9; for (let i = 0; i < GATES.length; i++) d = Math.min(d, segDist(x, z, GATES[i], GATES[(i + 1) % GATES.length])); return d; };
    // skerries: little bare rocks dotted about, kept off the racing line
    for (let k = 0; k < 70; k++) {
      const x = (hash(k, 1) - 0.5) * 2600 * S, z = (hash(k, 2) - 0.75) * 2600 * S;
      if (courseDist(x, z) < 55 || ISL.some(i => Math.hypot(i.x - x, i.z - z) < i.r + 25) || Math.abs(z / S - TSS.z) < TSS.half + 40) continue;
      ISL.push({ x, z, r: (8 + hash(k, 3) * 22), h: 1.2 + hash(k, 4) * 2.5, n: '', seed: k * 3.1 + 100, skerry: true });
    }
    function edgeR(I, a) { return I.r * (0.86 + 0.32 * fbm(Math.cos(a) * 1.7 + I.seed, Math.sin(a) * 1.7 + I.seed)); }
    function islandH(I, x, z) {
      const dx = x - I.x, dz = z - I.z, d = Math.hypot(dx, dz);
      if (d > I.r * 1.6) return -6;
      const re = edgeR(I, Math.atan2(dz, dx)), f = d / re;
      const bump = (fbm(x * 0.03 + I.seed, z * 0.03) - 0.5) * (I.skerry ? 0.8 : 5.5);
      if (f < 1) return 0.4 + (I.h - 0.4) * Math.pow(1 - f * f, 0.6) + bump * (1 - f) - 0.2;
      return 0.2 - (f - 1) * 14;
    }
    function heightAt(x, z) { let h = -6; for (const I of ISL) if (Math.abs(x - I.x) < I.r * 1.6 && Math.abs(z - I.z) < I.r * 1.6) h = Math.max(h, islandH(I, x, z)); return h; }

    const GRAN = [0.62, 0.54, 0.5], GRAN2 = [0.52, 0.49, 0.47], WET = [0.34, 0.31, 0.29], MOSS = [0.36, 0.42, 0.24], HEATH = [0.44, 0.4, 0.26], GRASS = [0.42, 0.52, 0.27];
    const islandMs = (() => {
      const g = new Geo();
      for (const I of ISL) {
        const NA = I.skerry ? 18 : 64, NR = I.skerry ? 5 : 14, P = [];
        for (let r = 0; r <= NR; r++) {
          const row = [];
          for (let a = 0; a < NA; a++) {
            const ang = a / NA * Math.PI * 2, re = edgeR(I, ang) * (r / NR) * 1.22;
            const x = I.x + Math.cos(ang) * re, z = I.z + Math.sin(ang) * re;
            row.push([x, Math.max(-4, islandH(I, x, z)), z]);
          }
          P.push(row);
        }
        for (let r = 0; r < NR; r++) for (let a = 0; a < NA; a++) {
          const p00 = P[r][a], p01 = P[r][(a + 1) % NA], p10 = P[r + 1][a], p11 = P[r + 1][(a + 1) % NA];
          const ym = (p00[1] + p11[1]) / 2, steep = Math.abs(p10[1] - p00[1]) / Math.max(0.5, Math.hypot(p10[0] - p00[0], p10[2] - p00[2]));
          const n = fbm(p00[0] * 0.05, p00[2] * 0.05);
          let col, mat = ENG.MAT.ROCK;
          if (ym < 0.5) col = WET;
          else if (!I.skerry && ym > I.h * 0.5 && steep < 0.5 && fbm(p00[0] * 0.02 + 7, p00[2] * 0.02) > 0.42) { col = n > 0.55 ? HEATH : n > 0.45 ? MOSS : GRASS; mat = ENG.MAT.MOSS; }
          else col = n > 0.5 ? GRAN : GRAN2;
          g.mat = mat;
          g.quad(p00, p01, p11, p10, col.map(c => c * (0.78 + hash(r, a) * 0.16 + fbm(p00[0] * 0.15, p00[2] * 0.15) * 0.25)));
        }
      }
      g.mat = -1;
      return ENG.mesh(g);
    })();
    // trees (pines and spruces on the tops), red cottages with white trim, jetties and flagpoles
    const treeInst = [[], []];
    for (const I of ISL) {
      if (I.skerry) continue;
      const n = Math.round(I.r * I.r / 120);
      for (let k = 0; k < n; k++) {
        const a = hash(k, I.seed) * Math.PI * 2, d = Math.sqrt(hash(I.seed, k)) * I.r * 0.85;
        const x = I.x + Math.cos(a) * d, z = I.z + Math.sin(a) * d, y = islandH(I, x, z);
        if (y < I.h * 0.45 || fbm(x * 0.02 + 7, z * 0.02) < 0.4) continue;
        const v = 0.85 + hash(z, x) * 0.25;
        treeInst[hash(k, 9) < 0.7 ? 0 : 1].push([x, y - 0.2, z, 0.75 + hash(x, k) * 0.7, v, v, v, hash(k, x) * 6.28]);
      }
    }
    const trees = [ENG.buildInstanced(models.trees.pine, treeInst[0], 60), ENG.buildInstanced(models.trees.spruce, treeInst[1], 60)];
    const propsMs = (() => {
      const g = new Geo(), RED = [0.55, 0.1, 0.08], WH = [0.94, 0.94, 0.92], ROOFC = [0.16, 0.16, 0.17], WOOD = [0.5, 0.42, 0.32];
      [[1, 0.6], [3, 2.1], [5, 4.0], [7, 5.4], [9, 1.2], [8, 3.3]].forEach(([k, ang]) => {
        const I = ISL[k]; if (!I) return;
        const re = edgeR(I, ang) * 0.62, x = I.x + Math.cos(ang) * re, z = I.z + Math.sin(ang) * re, y = islandH(I, x, z), r = -ang + Math.PI / 2;
        const M = M4.ch(M4.T(x, y - 0.3, z), M4.RY(r));
        g.box(M4.ch(M, M4.T(0, 1.6, 0)), 7, 3.2, 5, RED);
        g.roof(M4.ch(M, M4.T(0, 3.2, 0)), 7.6, 5.6, 2.0, ROOFC);
        for (const sx of [-3.5, 3.5]) for (const sz of [-2.5, 2.5]) g.box(M4.ch(M, M4.T(sx, 1.6, sz)), 0.18, 3.2, 0.18, WH);
        for (const sx of [-1.8, 1.8]) { g.box(M4.ch(M, M4.T(sx, 1.8, 2.52)), 1.0, 1.1, 0.06, WH); g.box(M4.ch(M, M4.T(sx, 1.8, 2.55)), 0.8, 0.9, 0.04, [0.2, 0.25, 0.3]); }
        g.box(M4.ch(M, M4.T(0, 1.2, 2.52)), 0.9, 2.1, 0.06, WH);
        // jetty out from the shore and a flagpole with the Swedish flag
        const jx = I.x + Math.cos(ang) * edgeR(I, ang) * 0.98, jz = I.z + Math.sin(ang) * edgeR(I, ang) * 0.98;
        g.box(M4.ch(M4.T(jx, 0.55, jz), M4.RY(r + Math.PI / 2), M4.T(0, 0, 5)), 2.2, 0.2, 12, WOOD);
        for (const s of [-1, 1]) for (let q = 0; q < 4; q++) g.box(M4.ch(M4.T(jx, 0, jz), M4.RY(r + Math.PI / 2), M4.T(s * 1.0, 0, q * 3.6)), 0.25, 1.5, 0.25, [0.3, 0.26, 0.22]);
        const fx = x + Math.cos(ang) * 6, fz = z + Math.sin(ang) * 6, fy = islandH(I, fx, fz);
        g.cyl(M4.T(fx, fy + 4.5, fz), 0.07, 0.05, 9, 6, WH);
        g.box(M4.T(fx + 0.8, fy + 8.3, fz), 1.6, 1.0, 0.03, [0.0, 0.32, 0.62]);
        g.box(M4.T(fx + 0.8, fy + 8.3, fz + 0.01), 1.6, 0.2, 0.03, [0.98, 0.8, 0.0]);
        g.box(M4.T(fx + 0.55, fy + 8.3, fz + 0.015), 0.2, 1.0, 0.03, [0.98, 0.8, 0.0]);
      });
      // far archipelago on the horizon
      for (let k = 0; k < 46; k++) {
        const a = k / 46 * Math.PI * 2 + hash(k, 7) * 0.1, d = (1700 + hash(k, 8) * 900), x = Math.cos(a) * d, z = -600 * S + Math.sin(a) * d;
        const w = 120 + hash(k, 9) * 380, hh = 8 + hash(k, 10) * 22;
        if (Math.abs(z - TSS.z * S) < 260) continue;   // keep the shipping lanes open out to the horizon
        g.box(M4.ch(M4.T(x, hh * 0.25 - 2, z), M4.RY(a)), w, hh * 0.5, w * 0.35, [0.32, 0.38, 0.3]);
        g.box(M4.ch(M4.T(x, hh * 0.65 - 2, z), M4.RY(a)), w * 0.75, hh * 0.5, w * 0.25, [0.2, 0.3, 0.2]);
      }
      return ENG.mesh(g);
    })();

    // ---------- gates: red (port) and green (starboard) buoys; checkered banner at start / finish ----------
    const gateDir = GATES.map((p, i) => {
      const a = GATES[(i - 1 + GATES.length) % GATES.length], b = GATES[(i + 1) % GATES.length];
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
      return [dx / l, dz / l];
    });
    const GW = 22;   // half width
    const buoyMs = (() => {
      const mk = col => {
        const g = new Geo();
        g.cyl(M4.T(0, 0.6, 0), 0.55, 0.45, 2.2, 14, col);
        g.cyl(M4.T(0, 1.9, 0), 0.1, 0.1, 0.8, 6, [0.2, 0.2, 0.2]);
        g.cone(M4.T(0, 2.3, 0), 0.32, 0.5, 10, col);
        g.cyl(M4.T(0, 1.25, 0), 0.47, 0.47, 0.25, 14, [0.95, 0.95, 0.95]);
        return ENG.mesh(g);
      };
      return { red: mk([0.8, 0.1, 0.1]), green: mk([0.1, 0.55, 0.2]) };
    })();
    const beamMs = (() => { const g = new Geo(); g.box(M4.T(0, 9, 0), 0.35, 18, 0.35, [1, 0.85, 0.2]); return ENG.mesh(g); })();
    const finishMs = (() => {
      const g = new Geo();
      for (const s of [-1, 1]) g.cyl(M4.T(s * GW, 3.5, 0), 0.15, 0.15, 7, 8, [0.9, 0.9, 0.9]);
      const n = 22;
      for (let i = 0; i < n; i++) for (let r = 0; r < 2; r++) g.box(M4.T(-GW + (i + 0.5) * GW * 2 / n, 6.2 + r * 0.9, 0), GW * 2 / n, 0.9, 0.06, (i + r) % 2 ? [0.05, 0.05, 0.05] : [0.97, 0.97, 0.97]);
      return ENG.mesh(g);
    })();

    // ---------- other boats ----------
    function npcGeo(kind) {
      const g = new Geo(), W = [0.95, 0.95, 0.93];
      const hull = (L, Bm, F, col, stripe) => {
        const zs = [-L / 2, -L / 4, 0, L / 4, L / 2];
        const bw = [0.9, 1, 1, 0.8, 0.05].map(v => v * Bm / 2), fy = [F, F, F * 1.03, F * 1.1, F * 1.18];
        for (const s of [1, -1]) for (let i = 0; i < 4; i++) {
          const a = [s * bw[i], fy[i], zs[i]], b = [s * bw[i + 1], fy[i + 1], zs[i + 1]], c = [0, -0.5, zs[i + 1]], d = [0, -0.5, zs[i]];
          const q = (p, k) => [p[0] * k, p[1] * k + 0, p[2]];
          if (s > 0) { g.quad(d, c, b, a, col); g.quad([a[0], a[1] - 0.15, a[2]], [b[0], b[1] - 0.15, b[2]], b, a, stripe); }
          else { g.quad(a, b, c, d, col); g.quad(a, b, [b[0], b[1] - 0.15, b[2]], [a[0], a[1] - 0.15, a[2]], stripe); }
          // deck
          if (s > 0) g.quad([0, fy[i], zs[i]], [0, fy[i + 1], zs[i + 1]], b, a, [0.8, 0.76, 0.66]);
          else g.quad(a, b, [0, fy[i + 1], zs[i + 1]], [0, fy[i], zs[i]], [0.8, 0.76, 0.66]);
        }
        g.quad([-bw[0], fy[0], zs[0]], [bw[0], fy[0], zs[0]], [0, -0.5, zs[0]], [0, -0.5, zs[0]], col);
      };
      if (kind === 'sail') {
        hull(10, 3.2, 0.9, W, [0.1, 0.2, 0.45]);
        g.box(M4.T(0, 1.25, -0.5), 2.0, 0.7, 3.4, W);
        g.cyl(M4.T(0, 7.5, 0.8), 0.07, 0.05, 13, 6, [0.8, 0.8, 0.82]);
        g.box(M4.T(0, 2.2, -1.3), 0.1, 0.1, 4.2, [0.8, 0.8, 0.82]);
        const SAIL = [0.97, 0.97, 0.95];
        for (const s of [1, -1]) {
          const t = (a, b, c) => s > 0 ? g.tri(a, b, c, SAIL) : g.tri(a, c, b, SAIL);
          t([0.02 * s, 2.3, 0.75], [0.02 * s, 13.6, 0.75], [0.02 * s, 2.3, -3.3]);
          t([0.02 * s, 1.3, 4.6], [0.02 * s, 12.5, 0.95], [0.02 * s, 1.6, 1.2]);
        }
      } else if (kind === 'motor') {
        hull(7.5, 2.6, 0.85, W, [0.08, 0.3, 0.65]);
        g.box(M4.T(0, 1.15, 0.6), 2.0, 0.6, 2.6, W);
        g.box(M4.ch(M4.T(0, 1.6, 0.1), M4.RX(-0.5)), 1.9, 0.5, 0.06, [0.35, 0.45, 0.5]);
        g.box(M4.T(0, 2.0, -1.2), 2.2, 0.08, 2.0, [0.08, 0.2, 0.45]);
        g.box(M4.T(0, 0.3, -3.9), 0.5, 0.9, 0.5, [0.15, 0.15, 0.16]);
      } else if (kind === 'steamer') {
        hull(24, 5.6, 1.6, W, [0.12, 0.12, 0.13]);
        g.box(M4.T(0, 2.8, -1), 4.6, 2.4, 14, W);
        g.box(M4.T(0, 4.6, 1.5), 3.8, 1.4, 6, W);
        for (let k = 0; k < 9; k++) for (const s of [1, -1]) g.box(M4.T(s * 2.31, 3.0, -7 + k * 1.6), 0.02, 0.8, 1.0, [0.2, 0.25, 0.3]);
        g.cyl(M4.T(0, 6.8, -0.5), 0.7, 0.7, 3.2, 12, [0.1, 0.1, 0.11]);
        g.cyl(M4.T(0, 6.5, -0.5), 0.72, 0.72, 0.5, 12, [0.95, 0.95, 0.95]);
      } else {   // kayak
        g.sph(M4.ch(M4.T(0, 0.12, 0), M4.S(0.32, 0.18, 2.6)), 1, 12, 6, [0.85, 0.2, 0.1]);
        g.box(M4.ch(M4.T(0, 0.75, 0.2), M4.RZ(0.5)), 2.3, 0.04, 0.04, [0.2, 0.2, 0.2]);
      }
      return ENG.mesh(g);
    }
    const NPC_MS = { sail: npcGeo('sail'), motor: npcGeo('motor'), steamer: npcGeo('steamer'), kayak: npcGeo('kayak') };
    const loopAround = (I, k) => { const pts = []; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2 * (k > 0 ? 1 : -1); pts.push([I.x + Math.cos(a) * (I.r + 55), I.z + Math.sin(a) * (I.r + 55)]); } return pts; };
    const NPCS = [
      { name: 'Segelbåten Solvind', kind: 'sail', sp: 4.5, path: loopAround(ISL[0], 1), lines: ['Vilken snygg Coronet! Sånt hantverk gör man inte längre.', 'Härligt väder för en tur, va?', 'Snyggt kört! Hälsa till Bolmen!'] },
      { name: 'Måsen', kind: 'motor', sp: 9, path: loopAround(ISL[3], -1), lines: ['Fin båt! Är det en Oceanfarer?', 'Heja, heja! Kör så det ryker!', 'Den är ju i toppskick, grattis!'] },
      { name: 'Skärgårdsbåten', kind: 'steamer', sp: 6, path: [[-900 * S, 200 * S], [900 * S, 150 * S], [1200 * S, -900 * S], [-300 * S, -1750 * S], [-1300 * S, -900 * S]], lines: ['Kaptenen här: vilken klassiker du har där!', 'Passagerarna vinkar, ha en fin dag på sjön!', 'Lycka till i racet!'] },
      { name: 'Kajakpaddlaren', kind: 'kayak', sp: 1.6, path: loopAround(ISL[2], 1), lines: ['Oj, en älg som kör båt! Snyggt!', 'Tack för att du saktar in!', 'Vilken fin båt du har!'] },
      { name: 'Segelbåten Kajsa', kind: 'sail', sp: 4, path: loopAround(ISL[5], -1), lines: ['Ahoj! Fina linjer på den där!', 'Snyggt manövrerat!', 'Kör försiktigt vid grynnorna nu!'] },
      { name: 'Utflyktsbåten', kind: 'motor', sp: 7, path: loopAround(ISL[6], 1), lines: ['Vinka vinka! Vilken pärla till båt!', 'Coronet ja, det är kvalitet det!', 'Ha det gött därute!'] },
      { name: 'Segelbåten Albatross', kind: 'sail', sp: 5, path: loopAround(ISL[1], -1), lines: ['Hej hej! Sicken fin båt!', 'Vilken härlig vind idag, va?', 'Snygg bogvåg du drar!'] },
      { name: 'Fiskebåten', kind: 'motor', sp: 3, path: loopAround(ISL[4], 1), lines: ['Tjenare! Nappar det hos dig också?', 'Fin båt du har, den har hängt med ett tag!', 'Kör lugnt förbi näten nu!'] },
      { name: 'Seglarlägret', kind: 'sail', sp: 3.5, path: [[-200 * S, 150 * S], [300 * S, 100 * S], [250 * S, -250 * S], [-250 * S, -150 * S]], lines: ['Wow, vilken båt! Får vi åka med nån gång?', 'Heja! Heja! Heja!', 'Ni är snabbast idag!'] },
      { name: 'Taxibåten', kind: 'motor', sp: 12, path: [[-1100 * S, -500 * S], [0, -1250 * S], [1100 * S, -400 * S], [0, 250 * S]], lines: ['Snygg Coronet! Den är ju som ny!', 'Vi ses vid bryggan!', 'Bra kört, kapten!'] },
      { name: 'Kajakgänget', kind: 'kayak', sp: 1.8, path: loopAround(ISL[7], 1), lines: ['Hej! Fin dag att vara ute!', 'Tack för att du saktar in vid oss!', 'Vilken klassiker!'] },
      { name: 'Segelbåten Vindil', kind: 'sail', sp: 4.8, path: loopAround(ISL[8], 1), lines: ['Ahoj! Härligt med en gammal Coronet!', 'Snyggt lagt i kurvan!', 'Lycka till med tiden!'] },
      { name: 'Skärgårdsbåten Norrskär', kind: 'steamer', sp: 6.5, path: [[1300 * S, -900 * S], [-200 * S, -1900 * S], [-1500 * S, -600 * S], [-300 * S, 500 * S], [1100 * S, 350 * S]], lines: ['Passagerarna vill veta: vad är det för fin båt?', 'God tur på sjön!', 'Vinka till passagerarna!'] },
      { name: 'Motorseglaren', kind: 'motor', sp: 6, path: loopAround(ISL[9], -1), lines: ['Coronet! Min pappa hade en sån!', 'Fint underhållen, det syns!', 'Ha en riktigt fin dag!'] },
    ];
    // ...and as many again: weekend traffic all over the archipelago
    {
      const names = { sail: ['Segelbåten Bris', 'Segelbåten Tärnan', 'Segelbåten Ellen', 'Segelbåten Havsörn', 'Segelbåten Sjöbusen', 'Segelbåten Lilla My',
          'Segelbåten Skärgårdsros', 'Segelbåten Vågspel', 'Segelbåten Ejdern', 'Segelbåten Solgång', 'Segelbåten Frida', 'Segelbåten Blåklint', 'Segelbåten Karin',
          'Segelbåten Stormfågel', 'Segelbåten Linnea', 'Segelbåten Svalan', 'Segelbåten Ingrid', 'Segelbåten Kobben', 'Segelbåten Viken', 'Segelbåten Fyren', 'Segelbåten Sälen'],
        motor: ['Snipan', 'Daycruisern', 'Ribben', 'Sommarbåten', 'Familjen Holm', 'Bryggbåten', 'Familjen Lind', 'Utterbåten', 'Glada Gäddan', 'Hemmahamn',
          'Skärgårdstaxin', 'Familjen Berg', 'Morfars snipa', 'Kvällsdoppet', 'Pigge', 'Sjöstjärnan', 'Familjen Ek', 'Lotsen', 'Fikabåten', 'Strömmingen', 'Måsungen'],
        kayak: ['Paddlarna', 'Kanotisten', 'Kajakklubben', 'Turpaddlarna', 'Kanotparet', 'Paddelgänget'], steamer: ['Skärgårdsbåten Vaxö', 'Skärgårdsbåten Sandö', 'Skärgårdsbåten Ljusterö', 'Skärgårdsbåten Utö'] };
      const pool = ['Snygg båt! En riktig klassiker!', 'Heja kaptenen!', 'Härligt väder för en tur, va?', 'Vilken fin Coronet!', 'Snyggt kört!', 'Ha en fin dag på sjön!',
        'Vinka vinka!', 'Den där har ni tagit hand om, det syns!', 'Lycka till i racet!', 'Kör så det ryker!', 'Vilka fina linjer!', 'Ahoj där!'];
      const round = ['sail', 'motor', 'sail', 'motor', 'kayak', 'sail', 'motor', 'sail', 'motor', 'steamer', 'sail', 'motor', 'kayak', 'sail', 'motor'];
      const kinds = round.concat(round, round, round);
      const used = {};
      kinds.forEach((kind, k) => {
        const I = ISL[(k * 3 + Math.floor(k / 15)) % 11], name = names[kind][(used[kind] = (used[kind] || 0) + 1) - 1] || names[kind][0];
        const big = kind === 'steamer';
        const big2 = [[[1500 * S, 200 * S], [400 * S, -2100 * S], [-1600 * S, -1300 * S], [-1400 * S, 400 * S]], [[-1500 * S, 300 * S], [1400 * S, 300 * S], [1500 * S, -1500 * S], [-900 * S, -2000 * S]]];
        const path = big ? big2[Math.floor(k / 15) % 2] : loopAround({ x: I.x, z: I.z, r: I.r + 20 + ((k * 7) % 5) * 22 }, k % 2 ? 1 : -1);
        const lines = [0, 1, 2].map(q => pool[(k * 5 + q * 7) % pool.length]);
        NPCS.push({ name, kind, sp: kind === 'kayak' ? 1.7 : kind === 'sail' ? 3.8 + (k % 3) * 0.6 : kind === 'steamer' ? 6 : 5 + (k % 4) * 2.5, path, lines });
      });
    }
    for (const n of NPCS) { n.i = Math.floor(Math.random() * n.path.length); if (n.i) { n.path = n.path.slice(n.i).concat(n.path.slice(0, n.i)); n.i = 0; } n.x = n.path[0][0]; n.z = n.path[0][1]; n.h = 0; n.cd = 0; n.li = Math.floor(Math.random() * 3);
      n.crewI = -1; }
    // crews: a pool of people handed to the boats nearest the Coronet (60 boats would be too many skinned people for a phone)
    const CREW = [0, 1, 2, 3, 4, 5, 6, 7].map(k => HUMAN.make({ shirt: [[0.15, 0.3, 0.6], [0.8, 0.2, 0.2], [0.95, 0.75, 0.2], [0.2, 0.55, 0.3], [0.9, 0.9, 0.88], [0.4, 0.2, 0.5], [0.1, 0.45, 0.5], [0.85, 0.45, 0.15]][k],
      trousers: [[0.25, 0.26, 0.3], [0.2, 0.24, 0.36], [0.85, 0.83, 0.75], [0.15, 0.15, 0.16]][k % 4], hair: [[0.4, 0.3, 0.2], [0.75, 0.62, 0.35], [0.15, 0.12, 0.1], [0.6, 0.58, 0.55]][k % 4],
      hairStyle: k % 2 ? (k % 4 === 1 ? 'long' : 'pony') : 'short', female: k % 2 === 1, cap: k === 2 ? [0.1, 0.12, 0.2] : k === 4 ? [0.9, 0.2, 0.15] : null, sleeves: k % 3 ? 'short' : 'long' }));

    // ---------- rough water on the open fjärd: the middle of the course (the far side, beyond Furuö and Tallholmen)
    // is exposed to the open sea, so the wind freshens and the chop builds there; the start and finish are sheltered ----------
    function rough(x, z) {
      const n = -z / S;                     // metres north of the start, in course units
      const k = Math.max(0, Math.min(1, (n - 520) / 380));
      return k * k * (3 - 2 * k);
    }
    // ---------- chop: a few crossing wave trains (metres), much bigger out on the open fjärd ----------
    function waveH(x, z, t) {
      const r = rough(x, z);
      return ferryWake(x, z, t) + (1 + 2.0 * r) * waveBase(x, z, t) + r * (0.6 * Math.sin(x * 0.11 - z * 0.13 + t * 0.95) + 0.33 * Math.sin(z * 0.17 + x * 0.04 - t * 1.15));
    }
    // the big ferries push a bow wave and leave a broad V of wake behind them
    function ferryWake(x, z, t) {
      let h = 0;
      for (const f of FERRIES) {
        const along = (x - f.x) * f.dir, lat = Math.abs(z - f.z);
        if (along > 130 || along < -700 || lat > 260) continue;
        if (along > 0) { h += 0.9 * Math.exp(-((along - 112) ** 2) / 120) * Math.max(0, 1 - lat / 30); continue; }   // bow wave
        const behind = -along, edge = 18 + behind * 0.34;                               // Kelvin wedge
        const k = Math.max(0, 1 - Math.abs(lat - edge) / 22) * Math.max(0, 1 - behind / 700);
        h += 1.1 * k * Math.sin(behind * 0.16 - t * 2.4) + 0.35 * Math.max(0, 1 - lat / edge) * Math.max(0, 1 - behind / 300) * Math.sin(lat * 0.5 + t * 3);
      }
      return h;
    }
    function waveBase(x, z, t) {
      return 0.26 * Math.sin(x * 0.21 + z * 0.05 + t * 1.25) + 0.2 * Math.sin(z * 0.27 - x * 0.08 - t * 1.6)
        + 0.12 * Math.sin((x + z) * 0.43 + t * 2.3) + 0.08 * Math.sin((x - z) * 0.71 - t * 2.9) + 0.05 * Math.sin(x * 0.93 + z * 0.61 + t * 3.4);
    }

    // ---------- ducks and swans: friendly things to steer around ----------
    const duckMs = (() => {
      const mk = (body, head, beak, kind) => {
        const g = new Geo();
        if (kind === 'swan') {
          g.sph(M4.ch(M4.T(0, 0.18, 0), M4.S(0.36, 0.24, 0.62)), 1, 12, 8, body);
          g.sph(M4.ch(M4.T(0, 0.3, -0.42), M4.S(0.2, 0.18, 0.2)), 1, 8, 6, body);
          for (let k = 0; k < 6; k++) { const a = k / 5; g.sph(M4.T(0, 0.3 + a * 0.55, 0.3 + Math.sin(a * 2.6) * 0.16), 0.07, 6, 5, body); }
          g.sph(M4.T(0, 0.88, 0.42), 0.085, 8, 6, body);
          g.box(M4.ch(M4.T(0, 0.86, 0.55), M4.RX(0.35)), 0.05, 0.04, 0.12, beak);
          g.box(M4.T(0, 0.88, 0.47), 0.06, 0.05, 0.04, [0.05, 0.05, 0.05]);
          return ENG.mesh(g);
        }
        const S = kind === 'chick' ? 0.42 : 1;
        g.sph(M4.ch(M4.T(0, 0.1 * S, 0), M4.S(0.2 * S, 0.13 * S, 0.3 * S)), 1, 10, 7, body);
        g.sph(M4.ch(M4.T(0, 0.12 * S, -0.27 * S), M4.S(0.1 * S, 0.08 * S, 0.12 * S)), 1, 6, 5, kind === 'male' ? [0.2, 0.2, 0.22] : body);
        if (kind === 'male') g.sph(M4.ch(M4.T(0, 0.15, 0.2), M4.S(0.15, 0.11, 0.12)), 1, 8, 6, [0.42, 0.24, 0.16]);
        g.sph(M4.T(0, 0.27 * S, 0.24 * S), 0.085 * S, 8, 6, head);
        if (kind === 'male') g.cyl(M4.T(0, 0.2, 0.24), 0.07, 0.07, 0.025, 10, [0.95, 0.95, 0.95]);
        g.box(M4.T(0, 0.26 * S, 0.34 * S), 0.05 * S, 0.025 * S, 0.1 * S, beak);
        for (const sx of [-1, 1]) g.sph(M4.T(sx * 0.05 * S, 0.3 * S, 0.29 * S), 0.012 * S + 0.006, 5, 4, [0.03, 0.03, 0.03]);
        return ENG.mesh(g);
      };
      return {
        female: mk([0.5, 0.38, 0.25], [0.45, 0.34, 0.22], [0.9, 0.5, 0.1], 'female'),
        male: mk([0.62, 0.6, 0.56], [0.05, 0.36, 0.16], [0.95, 0.8, 0.2], 'male'),
        chick: mk([0.62, 0.52, 0.24], [0.7, 0.6, 0.3], [0.3, 0.25, 0.2], 'chick'),
        swan: mk([0.97, 0.97, 0.95], [0.97, 0.97, 0.95], [0.95, 0.45, 0.1], 'swan'),
        wing: (() => { const g = new Geo(); g.box(M4.T(0.22, 0, 0), 0.42, 0.02, 0.22, [0.48, 0.38, 0.27]); g.box(M4.T(0.4, 0.005, 0.02), 0.08, 0.02, 0.18, [0.25, 0.3, 0.7]); return ENG.mesh(g); })(),
      };
    })();
    const FLOCKS = [];
    for (let i = 0; i < GATES.length; i++) {
      const a = GATES[i], c = GATES[(i + 1) % GATES.length], dx = c[0] - a[0], dz = c[1] - a[1], L = Math.hypot(dx, dz), n = [-dz / L, dx / L];
      for (const t of [0.32, 0.68]) {
        const k = FLOCKS.length, off = (hash(k, 31) - 0.5) * 26;
        const swan = hash(k, 32) < 0.25;
        const fl = { cx: a[0] + dx * t + n[0] * off, cz: a[1] + dz * t + n[1] * off, n, dir: hash(k, 33) < 0.5 ? 1 : -1, sp: 0.45 + hash(k, 34) * 0.3,
          base: [a[0] + dx * t, a[1] + dz * t], members: [], scared: 0, cd: 0, quackCd: 0 };
        const kinds = swan ? ['swan', 'swan'] : [hash(k, 35) < 0.5 ? 'female' : 'male', 'chick', 'chick', 'chick', 'chick', hash(k, 36) < 0.5 ? 'chick' : null].filter(Boolean);
        kinds.forEach((kind, j) => fl.members.push({ kind, x: fl.cx, z: fl.cz, h: 0, fly: 0, fx: 0, fz: 0, fy: 0, flap: Math.random() * 6, lag: j }));
        FLOCKS.push(fl);
      }
    }
    function resetFlocks() {
      for (const f of FLOCKS) {
        f.cx = f.base[0] + f.n[0] * (Math.random() - 0.5) * 26; f.cz = f.base[1] + f.n[1] * (Math.random() - 0.5) * 26; f.scared = 0;
        f.members.forEach((m, j) => { m.x = f.cx - f.n[0] * j * 0.6 * f.dir; m.z = f.cz - f.n[1] * j * 0.6 * f.dir; m.fly = 0; m.fy = 0; });
      }
    }
    resetFlocks();
    function flocks(dt) {
      const f0 = [Math.sin(b.h), Math.cos(b.h)];
      const A = [b.x + f0[0] * 4.6, b.z + f0[1] * 4.6], Bp = [b.x - f0[0] * 4.4, b.z - f0[1] * 4.4];
      for (const f of FLOCKS) {
        f.cd -= dt; f.quackCd -= dt;
        // the leader paddles slowly across the lane and back; the others follow in a line
        const rel = (f.cx - f.base[0]) * f.n[0] + (f.cz - f.base[1]) * f.n[1];
        if (Math.abs(rel) > 17) f.dir = -Math.sign(rel);
        if (f.scared <= 0) { f.cx += f.n[0] * f.dir * f.sp * dt; f.cz += f.n[1] * f.dir * f.sp * dt; }
        f.scared -= dt;
        let px = f.cx, pz = f.cz;
        for (const m of f.members) {
          if (m.fly > 0) {
            m.fly -= dt; m.x += m.fx * dt; m.z += m.fz * dt; m.fy = Math.max(0, m.fy + (m.fly > 1.2 ? 1.6 : -2.2) * dt * 2);
            m.flap += dt * 22;
            if (m.fly <= 0) { m.fy = 0; }
            continue;
          }
          const dx = px - m.x, dz = pz - m.z, d = Math.hypot(dx, dz), want = m === f.members[0] ? 0 : (m.kind === 'swan' ? 1.6 : 0.55);
          if (d > want + 0.01) { const k = Math.min(1, (d - want) / Math.max(d, 0.001) * dt * 3); m.x += dx * k; m.z += dz * k; }
          if (d > 0.05) m.h = Math.atan2(dx, dz);
          if (m === f.members[0]) m.h = Math.atan2(f.n[0] * f.dir, f.n[1] * f.dir);
          px = m.x; pz = m.z;
        }
        // nearly or actually hit by the Coronet?
        let near = 1e9;
        for (const m of f.members) if (m.fly <= 0) near = Math.min(near, segDist(m.x, m.z, A, Bp));
        if (near < 9 && f.quackCd <= 0 && Math.abs(b.v) > 2) { AUDIO.quack(0.08); f.quackCd = 1.5 + Math.random(); }
        if (near < 1.9 && f.cd <= 0) {
          f.cd = 8; f.scared = 6;
          for (const m of f.members) {
            const ax = m.x - b.x, az = m.z - b.z, l = Math.hypot(ax, az) || 1, sp = m.kind === 'swan' ? 6 : 8;
            m.fly = 2.6 + Math.random() * 0.8; m.fx = ax / l * sp + (Math.random() - 0.5) * 3; m.fz = az / l * sp + (Math.random() - 0.5) * 3;
            ENG.particles.burst(m.x, 0.1, m.z, 4, [0.95, 0.97, 1], 2, 0.12, 0.6, 7);
          }
          f.cx = f.members[0].x + f.members[0].fx * 3; f.cz = f.members[0].z + f.members[0].fz * 3;
          for (let q = 0; q < 3; q++) setTimeout(() => AUDIO.quack(0.14), q * 140);
          b.v *= 0.65; st.ducks++;
          if (st.started && !st.finished) st.time += 3;
          const swan = f.members[0].kind === 'swan';
          say(swan ? 'Svanarna fräser och lyfter (+3 s). Ge dem lite plats nästa gång!' : 'Kvack kvack! Ankfamiljen fick flaxa undan (+3 s). Kör runt dem nästa gång!', 2600);
        }
      }
    }
    function drawFlocks(eye) {
      for (const f of FLOCKS) {
        if (Math.hypot(f.cx - eye[0], f.cz - eye[2]) > 260) continue;
        for (const m of f.members) {
          const y = waveH(m.x, m.z, b.t) * 0.12 + m.fy + (m.kind === 'chick' ? 0.04 : 0.02);
          const M = M4.ch(M4.T(m.x, y - 0.02, m.z), M4.RY(m.h), m.fly > 0 ? M4.RX(-0.25) : M4.id(), m.kind === 'swan' ? M4.S(1.4, 1.4, 1.4) : M4.S(1.8, 1.8, 1.8));
          ENG.draw(duckMs[m.kind], M);
          if (m.fly > 0 && m.kind !== 'chick') {
            const s = m.kind === 'swan' ? 2 : 1, fl = Math.sin(m.flap) * 0.8;
            for (const sx of [-1, 1]) ENG.draw(duckMs.wing, M4.ch(M, M4.T(sx * 0.15 * s, 0.18 * s, 0), M4.RY(sx < 0 ? Math.PI : 0), M4.RZ(fl), M4.S(s, s, s)));
          }
        }
      }
    }

    // ---------- state ----------
    const b = { x: 0, z: 0, h: 0, v: 0, vs: 0, yr: 0, thrL: 0, thrR: 0, rpmL: 0, rpmR: 0, wheel: 0, pitch: 0, roll: 0, t: 0, hitCd: 0 };
    const st = { active: false, ducks: 0, gate: 0, started: false, t0: 0, time: 0, finished: false, count: 0, onExit: null, sayCd: 0, spray: 0, best: +(localStorage.getItem('elk_coronet_best') || 0) || 0 };
    let cam = null;
    const wake = [];
    const WAKE_MAX = 70 * 3 * 6;
    const wakeMs = ENG.dynMesh(WAKE_MAX), wakeBuf = new Float32Array(WAKE_MAX * 11);
    // three foam bands: two spreading arms of the V and the churned water straight behind the drives
    function wakeMesh() {
      let n = 0;
      const put = (p, c) => { const o = n * 11; wakeBuf[o] = p[0]; wakeBuf[o + 1] = 0.04; wakeBuf[o + 2] = p[1]; wakeBuf[o + 3] = 0; wakeBuf[o + 4] = 1; wakeBuf[o + 5] = 0; wakeBuf[o + 6] = c; wakeBuf[o + 7] = c; wakeBuf[o + 8] = c; wakeBuf[o + 9] = 0; wakeBuf[o + 10] = 0; n++; };
      const band = (k0, k1, off, wid) => {
        for (let i = 0; i < wake.length - 1; i++) {
          const a = wake[i], c = wake[i + 1];
          if (a.v < 1 && c.v < 1) continue;
          const pa = (w, side) => { const r = [Math.cos(w.h), -Math.sin(w.h)], spread = off(w), half = wid(w); return [[w.x + r[0] * (spread - half), w.z + r[1] * (spread - half)], [w.x + r[0] * (spread + half), w.z + r[1] * (spread + half)]]; };
          const [a0, a1] = pa(a), [c0, c1] = pa(c);
          const fa = Math.max(0, 1 - a.t / 7) * Math.min(1, a.v / 6), fc = Math.max(0, 1 - c.t / 7) * Math.min(1, c.v / 6);
          const ca = 0.75 + 0.25 * fa, cc = 0.75 + 0.25 * fc;
          if (fa <= 0.01 && fc <= 0.01) continue;
          if (n + 6 > WAKE_MAX) return;
          put(a0, ca); put(c0, cc); put(c1, cc); put(a0, ca); put(c1, cc); put(a1, ca);
        }
      };
      for (const s of [-1, 1]) band(0, 0, w => s * (1.3 + w.t * Math.min(1, w.v / 8) * 2.4), w => 0.35 + w.t * 0.25);
      band(0, 0, () => 0, w => 0.8 + w.t * 0.35 * Math.min(1, w.v / 8));
      ENG.updateMesh(wakeMs, wakeBuf, n);
    }

    // ---------- HUD (DOM) ----------
    const hud = document.createElement('div');
    hud.id = 'race-hud';
    hud.innerHTML = `
<style>
#race-hud{position:fixed;inset:0;pointer-events:none;z-index:40;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#fff;display:none}
#race-hud .top{position:absolute;top:10px;left:50%;transform:translateX(-50%);background:rgba(10,25,40,.72);padding:8px 16px;border-radius:12px;font-weight:700;font-size:16px;text-align:center;white-space:nowrap}
#race-hud .top small{display:block;font-weight:500;font-size:12px;opacity:.85}
#race-hud .arrow{position:absolute;top:74px;left:50%;width:46px;height:46px;margin-left:-23px;transition:transform .08s}
#race-hud .spd{position:absolute;right:16px;top:10px;background:rgba(10,25,40,.72);padding:8px 12px;border-radius:12px;font-size:22px;font-weight:800}
#race-hud .spd small{font-size:11px;font-weight:600;opacity:.8;display:block}
#race-hud .home{position:absolute;left:12px;top:10px;pointer-events:auto;background:#2f4d2a;color:#fff;border:0;border-radius:10px;padding:9px 12px;font-weight:700;font-size:13px}
#race-hud .wheel{position:absolute;left:22px;bottom:22px;width:150px;height:150px;pointer-events:auto;touch-action:none}
#race-hud .levers{position:absolute;right:22px;bottom:22px;width:150px;height:190px;pointer-events:auto;touch-action:none;background:rgba(10,25,40,.55);border-radius:14px}
#race-hud .lev{position:absolute;bottom:22px;width:44px;height:150px}
#race-hud .lev .slot{position:absolute;left:19px;top:0;bottom:0;width:6px;border-radius:3px;background:#0a1420;box-shadow:inset 0 0 0 1px #456}
#race-hud .lev .zero{position:absolute;left:4px;right:4px;height:2px;background:#ffd23a}
#race-hud .lev .knob{position:absolute;left:2px;width:40px;height:26px;border-radius:8px;background:linear-gradient(#333,#111);border:2px solid #bbb}
#race-hud .lev b{position:absolute;bottom:-18px;left:0;right:0;text-align:center;font-size:11px}
#race-hud .keys{position:absolute;left:50%;bottom:8px;transform:translateX(-50%);background:rgba(10,25,40,.6);padding:5px 10px;border-radius:9px;font-size:12px;white-space:nowrap}
#race-hud .big{position:absolute;top:38%;left:50%;transform:translate(-50%,-50%);font-size:64px;font-weight:900;text-shadow:0 4px 18px rgba(0,0,0,.6)}
#race-hud .panel{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);background:rgba(10,25,40,.9);padding:22px 26px;border-radius:16px;text-align:center;pointer-events:auto;display:none;min-width:260px}
#race-hud .panel button{margin:8px 6px 0;border:0;border-radius:10px;padding:10px 14px;font-weight:700;font-size:14px;background:#ffd23a;color:#222}
#race-hud .panel button.sec{background:#2f4d2a;color:#fff}
#race-fade{position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity .6s;z-index:60}
@media (hover:hover) and (pointer:fine){#race-hud .wheel,#race-hud .levers{opacity:.85}}
</style>
<button class="home" id="rh-home">⟵ Tillbaka till Bolmsö</button>
<div class="top"><span id="rh-gate">Start</span> · <span id="rh-time">0:00.0</span><small id="rh-best"></small></div>
<svg class="arrow" id="rh-arrow" viewBox="0 0 46 46"><path d="M23 3 L40 40 L23 31 L6 40 Z" fill="#ffd23a" stroke="#000" stroke-width="2"/></svg>
<div class="spd"><span id="rh-kn">0</span> knop<small id="rh-rpm">0 / 0 v/min</small><small style="margin-top:4px">Vind <span id="rh-wind">0</span> m/s <svg id="rh-warrow" width="16" height="16" viewBox="-8 -8 16 16" style="vertical-align:-3px"><path d="M0 -7 L5 4 L0 1 L-5 4 Z" fill="#9fd3ff"/></svg></small></div>
<svg class="wheel" id="rh-wheel" viewBox="-80 -80 160 160"><g id="rh-wheel-g"><circle r="62" fill="none" stroke="#1b1b1b" stroke-width="13"/><circle r="62" fill="none" stroke="#666" stroke-width="2"/><circle r="11" fill="#bbb"/><path d="M0 -10 L0 -58 M9 5 L50 30 M-9 5 L-50 30" stroke="#ccc" stroke-width="7"/><circle cy="-62" r="7" fill="#ffd23a"/></g></svg>
<div class="levers" id="rh-levers">
  <div class="lev" id="rh-levL" style="left:20px"><div class="slot"></div><div class="zero"></div><div class="knob"></div><b>Babord</b></div>
  <div class="lev" id="rh-levR" style="left:86px"><div class="slot"></div><div class="zero"></div><div class="knob"></div><b>Styrbord</b></div>
</div>
<div class="keys">W/S båda gasreglagen · Q/Z babord · E/C styrbord · A/D ratten · X neutral · akta änderna!</div>
<div class="big" id="rh-big"></div>
<div class="panel" id="rh-panel"><h2 style="margin:0 0 6px">Målgång!</h2><div id="rh-res"></div><button id="rh-again">Kör igen</button><button class="sec" id="rh-home2">Tillbaka till Bolmsö</button></div>`;
    document.body.appendChild(hud);
    const fade = document.createElement('div'); fade.id = 'race-fade'; document.body.appendChild(fade);
    const $ = id => document.getElementById(id);
    const LMIN = -0.4, LMAX = 1;
    function knobY(v) { return (1 - (v - LMIN) / (LMAX - LMIN)) * 124; }
    function placeKnobs() {
      $('rh-levL').querySelector('.knob').style.top = knobY(b.thrL) + 'px';
      $('rh-levR').querySelector('.knob').style.top = knobY(b.thrR) + 'px';
      for (const id of ['rh-levL', 'rh-levR']) $(id).querySelector('.zero').style.top = (knobY(0) + 12) + 'px';
    }
    // touch: levers (each finger drags the lever under it; drag in the middle to move both)
    const levDrag = new Map();
    $('rh-levers').addEventListener('pointerdown', e => {
      const r = $('rh-levers').getBoundingClientRect(), x = e.clientX - r.left;
      levDrag.set(e.pointerId, x < 60 ? 'L' : x > 90 ? 'R' : 'B');
      $('rh-levers').setPointerCapture(e.pointerId); levMove(e); e.preventDefault();
    });
    function levMove(e) {
      const w = levDrag.get(e.pointerId); if (!w) return;
      const r = $('rh-levL').getBoundingClientRect();
      const f = 1 - Math.max(0, Math.min(1, (e.clientY - r.top - 12) / 124));
      let v = LMIN + f * (LMAX - LMIN); if (Math.abs(v) < 0.06) v = 0;
      if (w !== 'R') b.thrL = v; if (w !== 'L') b.thrR = v;
    }
    $('rh-levers').addEventListener('pointermove', levMove);
    const levUp = e => levDrag.delete(e.pointerId);
    $('rh-levers').addEventListener('pointerup', levUp); $('rh-levers').addEventListener('pointercancel', levUp);
    let wheelDrag = null;
    $('rh-wheel').addEventListener('pointerdown', e => {
      const r = $('rh-wheel').getBoundingClientRect();
      wheelDrag = { id: e.pointerId, cx: r.left + r.width / 2, cy: r.top + r.height / 2, a: null, w0: b.wheel };
      $('rh-wheel').setPointerCapture(e.pointerId); e.preventDefault();
    });
    $('rh-wheel').addEventListener('pointermove', e => {
      if (!wheelDrag || e.pointerId !== wheelDrag.id) return;
      const a = Math.atan2(e.clientX - wheelDrag.cx, -(e.clientY - wheelDrag.cy));
      if (wheelDrag.a === null) { wheelDrag.a = a; return; }
      let d = a - wheelDrag.a; d = Math.atan2(Math.sin(d), Math.cos(d)); wheelDrag.a = a;
      b.wheel = Math.max(-1, Math.min(1, b.wheel + d / 2.4));
    });
    const wUp = () => { wheelDrag = null; };
    $('rh-wheel').addEventListener('pointerup', wUp); $('rh-wheel').addEventListener('pointercancel', wUp);
    $('rh-home').onclick = () => exit(); $('rh-home2').onclick = () => exit(); $('rh-again').onclick = () => reset();

    const fmt = t => Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0');
    function reset() {
      const g0 = GATES[0], d = gateDir[0];
      b.x = g0[0] - d[0] * 70; b.z = g0[1] - d[1] * 70; b.h = Math.atan2(d[0], d[1]);
      Object.assign(b, { v: 0, vs: 0, yr: 0, thrL: 0, thrR: 0, rpmL: 0, rpmR: 0, wheel: 0, hitCd: 0 });
      Object.assign(st, { gate: 0, started: false, time: 0, finished: false, count: 3.2 });
      wake.length = 0; st.ducks = 0; resetFlocks();
      $('rh-panel').style.display = 'none';
      cam = null;
    }
    function start(onExit) {
      st.onExit = onExit;
      fade.style.opacity = 1;
      setTimeout(() => {
        st.active = true; reset();
        hud.style.display = 'block';
        for (const id of ['mm', 'touch-ui', 'keys-bar', 'stars', 'chase-status']) { const el = $(id); if (el) { el.dataset.raceHide = el.style.display; el.style.display = 'none'; } }
        document.querySelectorAll('.hud-left, #stop').forEach(el => { el.dataset.raceHide = el.style.display; el.style.display = 'none'; });
        fade.style.opacity = 0;
        say('Stockholms skärgård! Följ bojarna runt öarna, genom varje port och tillbaka över mållinjen. Styr runt ankfamiljerna!', 6000);
      }, 650);
    }
    function exit() {
      fade.style.opacity = 1;
      setTimeout(() => {
        st.active = false; hud.style.display = 'none';
        AUDIO.boat({ on: false }); ENG.setChop(0, true);
        for (const id of ['mm', 'touch-ui', 'keys-bar', 'stars', 'chase-status']) { const el = $(id); if (el && el.dataset.raceHide !== undefined) el.style.display = el.dataset.raceHide; }
        document.querySelectorAll('.hud-left, #stop').forEach(el => { if (el.dataset.raceHide !== undefined) el.style.display = el.dataset.raceHide; });
        if (st.onExit) st.onExit();
        fade.style.opacity = 0;
      }, 650);
    }

    // ---------- physics ----------
    const hump = v => 1.4 * Math.exp(-((v - 6) * (v - 6)) / 7);
    function collide() {
      const f = [Math.sin(b.h), Math.cos(b.h)], r = [Math.cos(b.h), -Math.sin(b.h)];
      for (const [lz, lx] of [[4.9, 0], [3.5, 1.1], [3.5, -1.1], [0, 1.5], [0, -1.5], [-4.3, 1.4], [-4.3, -1.4]]) {
        const px = b.x + f[0] * lz + r[0] * lx, pz = b.z + f[1] * lz + r[1] * lx;
        if (heightAt(px, pz) > -0.7) {
          // push away along the slope
          const e = 1.5, gx = heightAt(px + e, pz) - heightAt(px - e, pz), gz = heightAt(px, pz + e) - heightAt(px, pz - e), gl = Math.hypot(gx, gz) || 1;
          b.x -= gx / gl * 0.6; b.z -= gz / gl * 0.6;
          if (b.hitCd <= 0 && Math.abs(b.v) > 2.5) { say('Pang! Grundstötning! Backa loss från stenarna och kör vidare.', 2600); b.hitCd = 3; ENG.particles.burst(px, 0.3, pz, 14, [0.95, 0.97, 1], 4, 0.4, 0.8, 9); }
          b.v *= lz > 0 === b.v > 0 ? -0.25 : 0.5;
          return;
        }
      }
      for (const f of FERRIES) {
        // the ferry as a box (with a rounded bow): push the Coronet out sideways, and it hurts
        const lx = (b.x - f.x) * f.dir, lz = b.z - f.z;
        const hl = FB.L / 2 + 4, hb = FB.BM / 2 + 3 - (lx > FB.L / 2 - 40 ? (lx - (FB.L / 2 - 40)) * 0.38 : 0);
        if (lx > -hl && lx < hl && Math.abs(lz) < hb) {
          const outZ = hb - Math.abs(lz), outX = hl - Math.abs(lx);
          if (outZ < outX) b.z += Math.sign(lz || 1) * outZ; else b.x += Math.sign(lx) * f.dir * outX;
          if (b.hitCd <= 0) {
            b.hitCd = 3; AUDIO.slam(1); ENG.particles.burst(b.x, 0.6, b.z, 20, [0.95, 0.97, 1], 5, 0.5, 1, 10);
            say(`Bom! Du krockade med ${f.name}! Den rubbas inte en millimeter, men din Coronet fick sig en smäll.`, 3200);
          }
          b.v *= -0.25; b.vs = Math.sign(lz || 1) * 2;
        }
      }
      for (const n of NPCS) {
        const d = Math.hypot(n.x - b.x, n.z - b.z), R = n.kind === 'steamer' ? 13 : n.kind === 'kayak' ? 4 : 7;
        if (d < R + 3) { const k = (R + 3 - d) / Math.max(0.1, d); b.x -= (n.x - b.x) * k; b.z -= (n.z - b.z) * k; b.v *= 0.5; }
      }
    }
    // ---------- the shipping lanes: ferries, their horns, and the buoys that mark the separation zone ----------
    const FB = FERRY.build(ENG);
    const tssBuoyMs = (() => {
      // yellow special marks with an X topmark along both edges of the separation zone
      const g = new Geo(), Y = [0.98, 0.8, 0.1];
      g.cyl(M4.T(0, -0.6, 0), 0.9, 0.7, 2.4, 14, Y);
      g.cyl(M4.T(0, 1.8, 0), 0.12, 0.12, 2.6, 6, Y);
      g.box(M4.ch(M4.T(0, 4.4, 0), M4.RZ(0.785)), 0.2, 1.3, 0.2, Y);
      g.box(M4.ch(M4.T(0, 4.4, 0), M4.RZ(-0.785)), 0.2, 1.3, 0.2, Y);
      return ENG.mesh(g);
    })();
    const TSS_BUOYS = [];
    for (let x = -2200; x <= 2200; x += 260) for (const zz of [TSS.z - TSS.sep, TSS.z + TSS.sep]) TSS_BUOYS.push([x + (zz > TSS.z ? 130 : 0), zz * S]);
    function ferryMatrix(f) {
      const roll = Math.sin(b.t * 0.35 + f.dir) * 0.006;
      return M4.ch(M4.T(f.x, -0.2 + Math.sin(b.t * 0.5 + f.dir * 2) * 0.12, f.z), M4.RY(f.dir > 0 ? Math.PI / 2 : -Math.PI / 2), M4.RZ(roll));
    }
    function ferries(dt) {
      const inTss = Math.abs(b.z - TSS.z * S) < (TSS.half + 10) * S;
      if (inTss && !st.tssSaid) {
        st.tssSaid = true;
        say('Trafikseparering! Här går Viking Line-färjorna mellan Stockholm och Åbo. Korsa farlederna rakt, och väj för färjorna, de är enorma!', 5200);
      }
      if (Math.abs(b.z - TSS.z * S) > (TSS.half + 120) * S) st.tssSaid = false;
      for (const f of FERRIES) {
        f.x += f.dir * f.v * dt;
        if (f.x * f.dir > FERRY_RANGE) f.x = -f.dir * FERRY_RANGE;
        // Make sure a ferry is coming when the Coronet crosses its lane: when the boat heads for the lane, move the
        // ferry (while it is still far out of sight) so that it reaches the crossing at about the same time.
        const toLane = Math.abs(b.z - f.z);
        if (toLane > 650) f.arranged = false;
        else if (!f.arranged && toLane < 520) {
          f.arranged = true;
          const eta = toLane / Math.max(7, Math.abs(b.v)) + 4 + Math.random() * 8;
          const nx = b.x - f.dir * (f.v * eta + FB.L * 0.3);
          if (Math.abs(f.x - b.x) > 1400 && Math.abs(nx - b.x) > 300) f.x = nx;
        }
        // the horn when the Coronet is in her way
        f.hornCd = Math.max(0, f.hornCd - dt);
        const ahead = (b.x - f.x) * f.dir, lat = Math.abs(b.z - f.z);
        if (f.hornCd <= 0 && ahead > 60 && ahead < 650 && lat < 60) {
          f.hornCd = 14;
          AUDIO.horn && AUDIO.horn(Math.max(0.25, 0.9 - ahead / 900));
          say(`${f.name}: TUUUUUT! TUUUUUT! (${ENG.xmas ? 'Tomtefärjan' : 'Färjan'} tutar åt dig att hålla undan!)`, 3200);
        }
      }
    }

    function physics(dt) {
      // keyboard: W/S both levers, Q/Z port, E/C starboard, A/D wheel, X neutral
      const lev = (key, d) => K[key] ? d * dt * 0.7 : 0;
      const both = lev('KeyW', 1) + lev('ArrowUp', 1) + lev('KeyS', -1) + lev('ArrowDown', -1);
      b.thrL = Math.max(LMIN, Math.min(LMAX, b.thrL + both + lev('KeyQ', 1) + lev('KeyZ', -1)));
      b.thrR = Math.max(LMIN, Math.min(LMAX, b.thrR + both + lev('KeyE', 1) + lev('KeyC', -1)));
      if (K.KeyX) { b.thrL = 0; b.thrR = 0; }
      const steer = (K.KeyA || K.ArrowLeft ? -1 : 0) + (K.KeyD || K.ArrowRight ? 1 : 0);
      if (steer) b.wheel = Math.max(-1, Math.min(1, b.wheel + steer * dt * 1.6));
      else if (!wheelDrag) b.wheel *= Math.max(0, 1 - dt * 0.9);
      // engines spool up and down
      b.rpmL += (b.thrL - b.rpmL) * Math.min(1, dt * 1.8);
      b.rpmR += (b.thrR - b.rpmR) * Math.min(1, dt * 1.8);
      const thrust = (b.rpmL + b.rpmR) * 3.2;
      const drag = 0.0148 * b.v * Math.abs(b.v) + 0.107 * b.v + hump(Math.abs(b.v)) * Math.sign(b.v);   // both engines flat out (3900 rpm): 34 kn
      b.v += (thrust - drag) * dt;
      // outdrives steer (more bite with speed); the engines' difference twists the boat, best at low speed
      const steerYaw = b.wheel * Math.min(0.42, 0.05 + 0.032 * Math.abs(b.v)) * (b.v >= -0.3 ? 1 : -1) * Math.min(1, (Math.abs(b.rpmL) + Math.abs(b.rpmR)) * 2 + Math.abs(b.v) * 0.2);
      const twist = (b.rpmL - b.rpmR) * 0.24 / (1 + Math.abs(b.v) * 0.1);
      // wind: a fresh breeze from the south-west with gusts, slowly veering; it pushes the boat sideways,
      // blows the bow off downwind (most at low speed) and heels her to leeward
      st.windT = (st.windT || 0) + dt;
      const wt = st.windT, wdir = 0.75 + Math.sin(wt * 0.021) * 0.45;               // direction the wind blows toward
      const gust = 1 + 0.4 * Math.sin(wt * 0.37) * Math.sin(wt * 0.113 + 1) + 0.35 * Math.max(0, Math.sin(wt * 0.71 + Math.sin(wt * 0.23) * 2));
      const rB = rough(b.x, b.z);
      st.wind = 6.5 * gust * (1 + 1.3 * rB) + rB * 3.5 * Math.max(0, Math.sin(wt * 1.3) * Math.sin(wt * 0.47));   // strong gusty wind out on the fjärd
      st.windDir = wdir;
      if (rB > 0.5 && !st.roughSaid) { st.roughSaid = true; say('Ut på öppna fjärden! Det blåser upp och sjön går grov. Håll i ratten!', 3200); }
      if (rB < 0.2) st.roughSaid = false;
      ENG.setChop(rB);
      const Wx = Math.sin(wdir) * st.wind, Wz = Math.cos(wdir) * st.wind;
      const wl = Wx * Math.cos(b.h) - Wz * Math.sin(b.h);                            // wind across the boat, toward port positive
      const lowSp = 1 / (1 + Math.abs(b.v) * 0.09);
      b.vs += wl * 0.24 * lowSp * dt;
      const windYaw = wl * 0.022 * lowSp;
      b.windHeel = wl * 0.011;
      b.yr += (-steerYaw - twist + windYaw - b.yr) * Math.min(1, dt * 2.2);   // +yaw turns to port (local +x), so starboard helm / more port thrust = -yaw
      b.h += b.yr * dt;
      b.vs += (-b.yr * b.v * 0.12 - b.vs * 1.8) * dt;
      b.x += (Math.sin(b.h) * b.v + Math.cos(b.h) * b.vs) * dt;
      b.z += (Math.cos(b.h) * b.v - Math.sin(b.h) * b.vs) * dt;
      // attitude: bow lifts over the hump, settles on the plane; heels into turns
      b.t += dt;
      // ride the chop: sample the waves at bow, stern and both sides; at speed the bow slams through the crests
      {
        const f = [Math.sin(b.h), Math.cos(b.h)], r = [Math.cos(b.h), -Math.sin(b.h)], pl = Math.min(1, Math.max(0, b.v) / 12);
        const hb = waveH(b.x + f[0] * 4, b.z + f[1] * 4, b.t), hs = waveH(b.x - f[0] * 4, b.z - f[1] * 4, b.t);
        const hp = waveH(b.x + r[0] * 1.4, b.z + r[1] * 1.4, b.t), hq = waveH(b.x - r[0] * 1.4, b.z - r[1] * 1.4, b.t);
        const wp = Math.atan2(hb - hs, 8) * (1 - 0.35 * pl), wr = Math.atan2(hp - hq, 2.8) * 0.7;
        b.heave = (hb + hs + hp + hq) / 4 * 0.5 * (1 - 0.3 * pl);
        const dBow = (hb - (b.prevBow === undefined ? hb : b.prevBow)) / Math.max(dt, 0.001);
        b.prevBow = hb; b.slamCd = (b.slamCd || 0) - dt;
        const closing = dBow * 1 + b.v * (hb - hs) / 8;   // how fast the bow meets rising water
        if (b.v > 6 && closing > 0.9 && b.slamCd <= 0) {
          b.slamCd = 0.55;
          const k = Math.min(1, (closing - 0.9) * 0.8 + b.v / 30);
          AUDIO.slam(k); b.v *= 0.992; b.pitch += 0.03 * k;
          for (const sd of [-1, 1]) ENG.particles.burst(b.x + f[0] * 3.2 + r[0] * sd * 1.6, 0.3, b.z + f[1] * 3.2 + r[1] * sd * 1.6, 3, [0.95, 0.97, 1], 3.2, 0.16, 0.6, 9);
        }
        b.pitch += (0.11 * Math.exp(-((b.v - 6.5) * (b.v - 6.5)) / 9) + 0.035 * pl + wp - b.pitch) * Math.min(1, dt * 3);
        // a planing hull banks INTO the turn (port turn, +yr: port side down)
        b.roll += (b.yr * Math.max(0, b.v) * 0.035 + wr - (b.windHeel || 0) - b.roll) * Math.min(1, dt * 3);
      }
      b.hitCd -= dt;
      collide();
      // wake trail (stern points) and a little bow spray when planing
      st.spray -= dt;
      if (st.spray <= 0) {
        st.spray = 0.12;
        if (wake.length && Math.hypot(wake[0].x - b.x, wake[0].z - b.z) > 30) wake.length = 0;
        wake.unshift({ x: b.x - Math.sin(b.h) * 4.7, z: b.z - Math.cos(b.h) * 4.7, h: b.h, v: Math.max(0, Math.abs(b.v)), t: 0 });
        if (wake.length > 70) wake.pop();
        if (b.v > 8) {
          const f = [Math.sin(b.h), Math.cos(b.h)], r = [Math.cos(b.h), -Math.sin(b.h)];
          for (const s of [-1, 1]) ENG.particles.burst(b.x + f[0] * 2.8 + r[0] * s * 1.7, 0.15, b.z + f[1] * 2.8 + r[1] * s * 1.7, 2, [0.95, 0.97, 1], 2.2, 0.14, 0.5, 9);
        }
      }
      for (const w of wake) w.t += dt;
    }

    // ---------- NPC boats ----------
    function npcs(dt) {
      st.sayCd -= dt;
      for (const n of NPCS) {
        const p = n.path[n.i], dx = p[0] - n.x, dz = p[1] - n.z, d = Math.hypot(dx, dz);
        if (d < 12) n.i = (n.i + 1) % n.path.length;
        let dh = Math.atan2(dx, dz) - n.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        n.h += dh * Math.min(1, dt * 0.6);
        n.x += Math.sin(n.h) * n.sp * dt; n.z += Math.cos(n.h) * n.sp * dt;
        n.cd -= dt;
        const db = Math.hypot(n.x - b.x, n.z - b.z);
        if (db < 48 && n.cd <= 0 && st.sayCd <= 0) {
          n.cd = 35; st.sayCd = 6;
          say(n.name + ': "' + n.lines[n.li++ % n.lines.length] + '"', 4200);
          n.wave = 3;
        }
        n.wave = Math.max(0, (n.wave || 0) - dt);
        const t = performance.now() / 1000;
        n.db = db;
      }
    }

    function assignCrews(dt) {
      const near = NPCS.filter(n => n.db < 170).sort((a, c) => a.db - c.db).slice(0, CREW.length);
      for (const n of NPCS) n.crewI = -1;
      const t = performance.now() / 1000;
      near.forEach((n, i) => {
        n.crewI = i;
        HUMAN.update(CREW[i], { dt, clip: n.kind === 'kayak' ? 'sit' : 'idle', fn: n.wave > 0 ? (P, J) => { HUMAN.rz(P, J.upperarm_r, -2.2 + Math.sin(t * 9) * 0.3); HUMAN.rx(P, J.lowerarm_r, 0.4); } : null });
      });
    }

    // ---------- gates ----------
    function gates(dt) {
      if (st.count > 0) {
        st.count -= dt;
        const n = Math.ceil(st.count);
        $('rh-big').textContent = st.count > 0.2 ? (n > 0 ? n : 'Kör!') : '';
        if (st.count <= 0) { $('rh-big').textContent = 'Kör!'; setTimeout(() => { if ($('rh-big').textContent === 'Kör!') $('rh-big').textContent = ''; }, 900); }
      }
      if (st.finished) return;
      const g = GATES[st.gate], d = Math.hypot(b.x - g[0], b.z - g[1]);
      if (d < GW + 4) {
        if (st.gate === 0 && !st.started) { st.started = true; st.time = 0; st.gate = 1; say('Start! Sikta på de gula fyrbåkarna.', 2000); }
        else if (st.gate === 0 && st.started) {
          st.finished = true;
          const best = st.best ? Math.min(st.best, st.time) : st.time, rec = !st.best || st.time < st.best;
          st.best = best; try { localStorage.setItem('elk_coronet_best', String(best)); } catch (e) {}
          $('rh-res').innerHTML = `Tid <b>${fmt(st.time)}</b><br>${rec ? 'Nytt personligt rekord!' : 'Bästa tid ' + fmt(best)}<br><small>${st.ducks ? 'Störda fåglar: ' + st.ducks + ' (+' + st.ducks * 3 + ' s)' : 'Inga störda fåglar. Snällt kört!'}</small>`;
          $('rh-panel').style.display = 'block';
          say('Målgång! Snyggt kört, kapten älg!', 3000);
        } else {
          st.gate = (st.gate + 1) % GATES.length;
          say(st.gate === 0 ? 'Sista porten klar, nu mot mål!' : 'Port ' + (st.gate - 1) + ' av ' + (GATES.length - 1) + '!', 1400);
        }
      }
      if (st.started) st.time += dt;
    }

    // twin diesels: 700 rpm idle, 3900 rpm flat out (astern tops out lower)
    const rpm = x => 700 + Math.min(1, Math.abs(x) / (x < 0 ? 0.4 : 1)) * (x < 0 ? 1300 : 3200);
    function hudUpdate() {
      $('rh-gate').textContent = !st.started ? 'Kör över startlinjen' : st.finished ? 'I mål' : st.gate === 0 ? 'Mållinjen' : 'Port ' + st.gate + ' / ' + (GATES.length - 1);
      $('rh-time').textContent = fmt(st.time);
      $('rh-best').textContent = st.best ? 'Bästa tid ' + fmt(st.best) : 'Två gasreglage och ratt';
      $('rh-kn').textContent = Math.round(Math.abs(b.v) * 1.944);
      $('rh-rpm').textContent = Math.round(rpm(b.rpmL) / 10) * 10 + ' / ' + Math.round(rpm(b.rpmR) / 10) * 10 + ' v/min';
      const g = GATES[st.gate];
      let a = Math.atan2(g[0] - b.x, g[1] - b.z) - b.h; a = Math.atan2(Math.sin(a), Math.cos(a));
      $('rh-arrow').style.transform = `rotate(${-a}rad)`;   // +a = gate to port (left on screen)
      $('rh-wheel-g').setAttribute('transform', `rotate(${b.wheel * 240})`);
      $('rh-wind').textContent = (st.wind || 0).toFixed(0);
      { let wa = (st.windDir || 0) - b.h; wa = Math.atan2(Math.sin(wa), Math.cos(wa)); $('rh-warrow').style.transform = `rotate(${-wa}rad)`; }
      placeKnobs();
    }

    function boatMatrix() {
      const y = 0.05 * Math.min(1, Math.max(0, b.v) / 12) + (b.heave || 0);
      return M4.ch(M4.T(b.x, y, b.z), M4.RY(b.h), M4.RZ(-b.roll), M4.RX(-b.pitch), M4.T(0, 0, -0.5));
    }

    // ---------- draw ----------
    function drawScene(eye, shadow) {
      if (!shadow) ENG.draw(propsMs, M4.id(), 0);
      ENG.draw(islandMs, M4.id(), 0);
      if (!shadow) drawFlocks(eye);
      const M = boatMatrix();
      CORONET.draw(ENG, B, M, b.wheel, b.rpmL, b.rpmR);
      drawElkSeated(M4.ch(M, M4.T(...B.helm.seat)), b.wheel);
      for (const n of NPCS) {
        const dist = Math.hypot(n.x - eye[0], n.z - eye[2]);
        if (dist > 1400) continue;
        const Mn = M4.ch(M4.T(n.x, waveH(n.x, n.z, b.t) * (n.kind === 'steamer' ? 0.15 : n.kind === 'kayak' ? 0.15 : 0.4), n.z), M4.RY(n.h), M4.RZ((n.kind === 'sail' ? 0.05 + (st.wind || 6) * 0.018 : 0) + (waveH(n.x + 1, n.z, b.t) - waveH(n.x - 1, n.z, b.t)) * 0.2));
        ENG.draw(NPC_MS[n.kind], Mn, 0);
        if (dist < 160) {
          const off = n.kind === 'steamer' ? [1.5, 3.9, 5] : n.kind === 'sail' ? [0.6, 0.9, -3] : n.kind === 'motor' ? [0.5, 0.75, -1.8] : [0, -0.2, -0.2];
          if (n.crewI >= 0) HUMAN.draw(CREW[n.crewI], M4.ch(Mn, M4.T(...off)), dist, shadow);
        }
      }
      for (const f of FERRIES) {
        const d = Math.hypot(f.x - eye[0], f.z - eye[2]);
        if (d < 3200) FB.draw(ferryMatrix(f), shadow, d);
      }
      if (shadow) return;
      for (const [x, z] of TSS_BUOYS) if (Math.abs(x - eye[0]) < 1500 && Math.abs(z - eye[2]) < 1500) ENG.draw(tssBuoyMs, M4.T(x, Math.sin(b.t * 1.3 + x) * 0.12 + waveH(x, z, b.t) * 0.3, z), 0);
      GATES.forEach((g, i) => {
        if (Math.hypot(g[0] - eye[0], g[1] - eye[2]) > 1500) return;
        const d = gateDir[i], r = [d[1], -d[0]];   // right of the course direction
        const bob = Math.sin(b.t * 1.5 + i) * 0.08;
        ENG.draw(buoyMs.red, M4.T(g[0] - r[0] * GW, bob - 0.3, g[1] - r[1] * GW));
        ENG.draw(buoyMs.green, M4.T(g[0] + r[0] * GW, bob - 0.3, g[1] + r[1] * GW));
        if (i === 0) ENG.draw(finishMs, M4.ch(M4.T(g[0], 0, g[1]), M4.RY(Math.atan2(d[0], d[1]))));
        if (i === st.gate && !st.finished) for (const s of [-1, 1]) ENG.draw(beamMs, M4.T(g[0] + s * r[0] * GW, 0, g[1] + s * r[1] * GW), 5, 1, [1, 0.85 + Math.sin(b.t * 5) * 0.15, 0.2]);
      });
    }

    function frame(dt, w, h, T) {
      physics(dt); npcs(dt); assignCrews(dt); flocks(dt); gates(dt); ferries(dt);
      AUDIO.boat({ on: true, rpmL: rpm(b.rpmL), rpmR: rpm(b.rpmR), loadL: Math.abs(b.thrL), loadR: Math.abs(b.thrR), speed: Math.abs(b.v) });
      ENG.particles.update(dt);
      if (audioIdle) audioIdle(dt);
      // chase camera
      const f = [Math.sin(b.h), Math.cos(b.h)];
      const want = [b.x - f[0] * 18, 8.5, b.z - f[1] * 18];
      if (!cam) cam = want.slice();
      const k = Math.min(1, dt * 3);
      for (let i = 0; i < 3; i++) cam[i] += (want[i] - cam[i]) * k;
      const eye = cam.slice(), tgt = [b.x + f[0] * 10, 2.0, b.z + f[1] * 10];
      if (window.__raceCam) { eye.splice(0, 3, ...window.__raceCam.eye); tgt.splice(0, 3, ...window.__raceCam.tgt); }   // test hook
      if (ENG.shadowsEnabled() && ENG.beginShadow([b.x, 1, b.z])) { drawScene(eye, true); ENG.endShadow(); }
      ENG.beginFrame(w, h, eye, tgt, T, { elkPos: [b.x, 2, b.z], spotPos: [0, -100, 0], spotDir: [0, -1, 0], spotOn: 0, fogNear: 400, fogFar: 2900 });
      ENG.setBlend(false, false, false); ENG.setCull(false);
      ENG.draw(skyMesh, M4.T(eye[0], 0, eye[2]), 3);
      ENG.setCull(true); ENG.setBlend(false, false, true);
      drawScene(eye, false);
      for (const tb of trees) ENG.drawInstanced(tb, eye, f[0], f[1], 900, 0.6, false);
      ENG.particles.draw();
      ENG.setBlend(true, false, false);
      ENG.draw(waterMesh, M4.T(Math.round(eye[0] / 100) * 100, 0, Math.round(eye[2] / 100) * 100), 2);
      wakeMesh();
      ENG.setCull(false);
      ENG.draw(wakeMs, M4.id(), 5, 0.3);
      ENG.setCull(true);
      ENG.setBlend(false, false, true);
      if (ENG.xmas && window.__drawSnow) window.__drawSnow(eye);
      ENG.flushGlow();
      hudUpdate();
    }

    return { start, exit, frame, get active() { return st.active; }, state: b, race: st, heightAt, GATES, FLOCKS, FERRIES, TSS };
  }
  return { create };
})();
