// Urbans fågelrum: a small 3D room behind the terrace door, rendered with the game engine. You can't walk, but you can
// drag to look around, pinch or scroll to zoom, and tap things: the three pieces of gear you can take out on the
// terrace (binoculars, spotting scope, camera with a 600 mm lens) and Urban's treasures, which he tells you about.
const BIRDROOM = (() => {
  function create(ENG) {
    const O = [4000, 0, 4000];                         // the room is drawn on its own, away from the island
    const W = 5.0, D = 4.4, H = 2.55;                  // room size (x, z, height); the window wall is at z = -D/2
    const SUN = (() => { const v = [0.32, 0.5, -0.8], l = Math.hypot(...v); return v.map(x => x / l); })();
    const LAMP = [O[0] + 0.1, 2.22, O[2] - 0.2];
    const T = (x, y, z) => M4.T(O[0] + x, O[1] + y, O[2] + z);

    // ---------- helpers ----------
    // run fn adding geometry to g, then mark what it added as polished metal (studio gloss shader reads uv.x)
    const metal = (g, fn) => { const s = g.d.length; fn(); for (let i = s; i < g.d.length; i += 11) { g.d[i + 9] = 1; g.d[i + 10] = 0; } };
    const plain = (g, fn) => { const s = g.d.length; fn(); for (let i = s; i < g.d.length; i += 11) { g.d[i + 9] = 0; g.d[i + 10] = 0; } };
    const RX = M4.RX, RY = M4.RY, RZ = M4.RZ, S = M4.S;
    const ch = (...a) => M4.ch(...a);
    // a cylinder lying along local +z (cyl() grows along +y), base at the matrix origin
    const tube = (g, m, r1, r2, len, seg, col, cap = true) => g.cyl(ch(m, RX(Math.PI / 2)), r1, r2, len, seg, col, cap);

    // ---------- the room shell: pine panelling, oak floor, white ceiling, window to Bolmen ----------
    const shell = (() => {
      const g = new Geo();
      const pine = [0.78, 0.6, 0.4], pine2 = [0.72, 0.55, 0.36], oak = [0.42, 0.28, 0.17], white = [0.93, 0.92, 0.88], trim = [0.95, 0.94, 0.9];
      g.mat = ENG.MAT.WOOD;
      // floor boards
      for (let k = 0; k < 18; k++) { const x = -W / 2 + (k + 0.5) * W / 18; g.box(T(x, -0.02, 0), W / 18 - 0.006, 0.04, D, k % 3 ? oak : [0.38, 0.25, 0.15]); }
      // vertical wall panels (the window wall has a hole)
      const panel = (m, w, h, col) => g.box(m, w, h, 0.03, col);
      const nP = 20;
      for (let k = 0; k < nP; k++) {
        const x = -W / 2 + (k + 0.5) * W / nP, col = k % 2 ? pine : pine2;
        panel(T(x, H / 2, D / 2), W / nP - 0.004, H, col);                                // back wall
        if (Math.abs(x) > 1.0) panel(T(x, H / 2, -D / 2), W / nP - 0.004, H, col);           // window wall
        else { panel(T(x, 0.45, -D / 2), W / nP - 0.004, 0.9, col); panel(T(x, 2.33, -D / 2), W / nP - 0.004, 0.44, col); }
      }
      for (let k = 0; k < 18; k++) {
        const z = -D / 2 + (k + 0.5) * D / 18, col = k % 2 ? pine : pine2;
        g.box(T(-W / 2, H / 2, z), 0.03, H, D / 18 - 0.004, col);
        g.box(T(W / 2, H / 2, z), 0.03, H, D / 18 - 0.004, col);
      }
      g.mat = -1;
      g.box(T(0, H + 0.02, 0), W, 0.04, D, white);                                         // ceiling
      for (const z of [-1.2, 0, 1.2]) g.box(T(0, H - 0.05, z), W, 0.08, 0.12, [0.6, 0.45, 0.3]);   // beams
      // skirting
      g.box(T(0, 0.06, D / 2 - 0.03), W, 0.12, 0.03, trim); g.box(T(0, 0.06, -D / 2 + 0.03), W, 0.12, 0.03, trim);
      g.box(T(-W / 2 + 0.03, 0.06, 0), 0.03, 0.12, D, trim); g.box(T(W / 2 - 0.03, 0.06, 0), 0.03, 0.12, D, trim);
      // window frame, mullions and sill
      const wz = -D / 2 + 0.02;
      g.box(T(0, 0.9, wz + 0.02), 2.1, 0.08, 0.1, trim); g.box(T(0, 2.11, wz + 0.02), 2.1, 0.08, 0.1, trim);
      for (const x of [-1.0, 0, 1.0]) g.box(T(x, 1.5, wz + 0.02), 0.08, 1.3, 0.1, trim);
      g.box(T(0, 1.5, wz + 0.02), 2.0, 0.05, 0.06, trim);
      g.box(T(0, 0.88, wz + 0.12), 2.2, 0.04, 0.24, trim);
      // the door you came in through (back wall)
      g.box(T(-1.4, 1.03, D / 2 - 0.04), 1.0, 2.06, 0.05, [0.9, 0.89, 0.85]);
      g.box(T(-1.4, 1.03, D / 2 - 0.02), 1.12, 2.14, 0.03, trim);
      // rug
      g.box(T(0.1, 0.005, 0.4), 2.4, 0.012, 1.7, [0.55, 0.16, 0.12]);
      g.box(T(0.1, 0.008, 0.4), 2.1, 0.012, 1.4, [0.72, 0.6, 0.42]);
      g.box(T(0.1, 0.011, 0.4), 1.7, 0.012, 1.0, [0.3, 0.36, 0.3]);
      // desk under the window
      g.mat = ENG.MAT.WOOD;
      g.box(T(0, 0.74, -D / 2 + 0.36), 2.2, 0.05, 0.62, [0.5, 0.34, 0.2]);
      for (const x of [-1.02, 1.02]) g.box(T(x, 0.36, -D / 2 + 0.36), 0.06, 0.72, 0.56, [0.45, 0.3, 0.18]);
      // shelves on the left wall, and a low sideboard on the right
      for (const y of [1.05, 1.45, 1.85]) g.box(T(-W / 2 + 0.17, y, -0.1), 0.3, 0.04, 2.2, [0.55, 0.38, 0.22]);
      g.box(T(W / 2 - 0.25, 0.42, 0.9), 0.46, 0.84, 1.6, [0.4, 0.27, 0.16]);
      g.mat = -1;
      for (let k = 0; k < 3; k++) g.box(T(W / 2 - 0.48, 0.42, 0.9 - 0.55 + k * 0.55), 0.02, 0.7, 0.5, [0.36, 0.24, 0.14]);
      // armchair
      const ac = [0.24, 0.32, 0.26];
      g.box(T(-1.6, 0.25, 1.35), 0.85, 0.5, 0.8, ac); g.box(T(-1.6, 0.7, 1.68), 0.85, 0.6, 0.16, ac);
      for (const x of [-2.0, -1.2]) g.box(T(x, 0.55, 1.35), 0.14, 0.32, 0.8, ac);
      // pendant lamp: cord, brass shade
      g.box(T(0.1, 2.38, -0.2), 0.015, 0.34, 0.015, [0.1, 0.1, 0.1]);
      return ENG.mesh(g);
    })();

    // ---------- shiny things (studio gloss shader) ----------
    const gear = {};
    // Binoculars 8×42, lying on the desk: rubber-armoured roof-prism barrels, bright objective glass, metal hinge
    gear.kikare = (() => {
      const g = new Geo();
      const rub = [0.08, 0.1, 0.09], glass = [0.06, 0.1, 0.16];
      for (const s of [-1, 1]) {
        const m = M4.T(s * 0.045, 0.04, 0);
        plain(g, () => { tube(g, ch(m, M4.T(0, 0, -0.08)), 0.038, 0.036, 0.15, 20, rub); tube(g, ch(m, M4.T(0, 0, 0.07)), 0.03, 0.03, 0.04, 16, [0.12, 0.12, 0.12]); });
        plain(g, () => tube(g, ch(m, M4.T(0, 0, -0.085)), 0.033, 0.033, 0.006, 20, glass));
        metal(g, () => { tube(g, ch(m, M4.T(0, 0, -0.088)), 0.039, 0.039, 0.008, 20, [0.7, 0.7, 0.72], false); tube(g, ch(m, M4.T(0, 0, 0.068)), 0.032, 0.032, 0.006, 16, [0.65, 0.66, 0.68], false); });
      }
      metal(g, () => { tube(g, M4.T(0, 0.045, -0.04), 0.012, 0.012, 0.1, 12, [0.55, 0.56, 0.58]); tube(g, M4.T(0, 0.045, 0.02), 0.016, 0.016, 0.025, 16, [0.3, 0.3, 0.32]); });
      plain(g, () => g.box(M4.T(0, 0.04, -0.02), 0.06, 0.035, 0.08, rub));
      return ENG.mesh(g);
    })();
    // Spotting scope on an aluminium tripod: olive armoured body, angled eyepiece, chrome rings, big objective
    gear.tub = (() => {
      const g = new Geo();
      const alu = [0.72, 0.73, 0.75], black = [0.06, 0.06, 0.065], olive = [0.3, 0.34, 0.26];
      for (let k = 0; k < 3; k++) {
        const a = k * 2.094 + 0.3;
        metal(g, () => g.cyl(ch(M4.T(Math.sin(a) * 0.42, 0, Math.cos(a) * 0.42), RX(-Math.cos(a) * 0.33), RZ(Math.sin(a) * 0.33)), 0.011, 0.014, 1.22, 8, alu));
        plain(g, () => g.box(M4.T(Math.sin(a) * 0.42, 0.02, Math.cos(a) * 0.42), 0.035, 0.04, 0.035, black));
      }
      plain(g, () => { g.cyl(M4.T(0, 1.13, 0), 0.04, 0.04, 0.1, 14, black); g.box(M4.T(0, 1.25, 0), 0.07, 0.05, 0.09, black); });
      metal(g, () => g.box(M4.ch(M4.T(0.05, 1.22, 0.12), RX(-0.7)), 0.015, 0.015, 0.3, alu));             // pan handle
      const top = ch(M4.T(0, 1.3, 0), RX(0.06));
      plain(g, () => { tube(g, ch(top, M4.T(0, 0, -0.26)), 0.05, 0.05, 0.3, 24, olive); tube(g, ch(top, M4.T(0, 0, -0.4)), 0.058, 0.052, 0.14, 24, olive); tube(g, ch(top, M4.T(0, 0, 0.04)), 0.032, 0.045, 0.06, 20, black); });
      plain(g, () => tube(g, ch(top, M4.T(0, 0, -0.405)), 0.05, 0.05, 0.004, 24, [0.05, 0.09, 0.15]));
      metal(g, () => { tube(g, ch(top, M4.T(0, 0, -0.27)), 0.052, 0.052, 0.012, 24, [0.75, 0.76, 0.78], false); tube(g, ch(top, M4.T(0, 0, -0.41)), 0.06, 0.06, 0.012, 24, [0.74, 0.74, 0.76], false); });
      // the angled eyepiece
      plain(g, () => { g.cyl(ch(top, M4.T(0, 0.02, 0.08), RX(-0.75)), 0.028, 0.026, 0.13, 18, black); g.cyl(ch(top, M4.T(0, 0.1, 0.17), RX(-0.75)), 0.03, 0.03, 0.03, 18, [0.1, 0.1, 0.1]); });
      metal(g, () => g.cyl(ch(top, M4.T(0, 0.075, 0.14), RX(-0.75)), 0.03, 0.03, 0.01, 18, [0.8, 0.8, 0.82], false));
      return ENG.mesh(g);
    })();
    // Camera with a white 600 mm telephoto lens on a gimbal head and carbon tripod, aimed out of the window
    gear.kamera = (() => {
      const g = new Geo();
      const carbon = [0.1, 0.1, 0.11], black = [0.035, 0.035, 0.04], white = [0.93, 0.92, 0.88];
      for (let k = 0; k < 3; k++) {
        const a = k * 2.094;
        plain(g, () => g.cyl(ch(M4.T(Math.sin(a) * 0.4, 0, Math.cos(a) * 0.4), RX(-Math.cos(a) * 0.32), RZ(Math.sin(a) * 0.32)), 0.014, 0.018, 1.18, 10, carbon));
        metal(g, () => g.cyl(ch(M4.T(Math.sin(a) * 0.27, 0.42, Math.cos(a) * 0.27), RX(-Math.cos(a) * 0.32), RZ(Math.sin(a) * 0.32)), 0.02, 0.02, 0.04, 10, [0.35, 0.36, 0.38]));
      }
      metal(g, () => { g.cyl(M4.T(0, 1.08, 0), 0.05, 0.05, 0.06, 18, [0.12, 0.12, 0.13]); g.box(M4.T(0.11, 1.25, 0), 0.03, 0.32, 0.05, [0.12, 0.12, 0.13]); g.box(M4.T(0.05, 1.12, 0), 0.15, 0.03, 0.05, [0.12, 0.12, 0.13]); });
      const lm = M4.T(0, 1.3, 0);
      // lens barrel: white with a red ring, black hood, rotating collar and foot, glass front element
      plain(g, () => {
        tube(g, ch(lm, M4.T(0, 0, -0.18)), 0.07, 0.07, 0.3, 32, white);
        tube(g, ch(lm, M4.T(0, 0, -0.33)), 0.085, 0.07, 0.15, 32, white);
        tube(g, ch(lm, M4.T(0, 0, -0.5)), 0.088, 0.088, 0.17, 32, black);
        tube(g, ch(lm, M4.T(0, 0, 0.12)), 0.05, 0.06, 0.06, 28, black);
        tube(g, ch(lm, M4.T(0, 0, -0.06)), 0.074, 0.074, 0.06, 32, [0.15, 0.15, 0.16]);
        g.box(M4.ch(lm, M4.T(0, -0.08, -0.03)), 0.04, 0.05, 0.08, [0.15, 0.15, 0.16]);
        tube(g, ch(lm, M4.T(0, 0, -0.331)), 0.082, 0.082, 0.004, 32, [0.04, 0.08, 0.14]);
        tube(g, ch(lm, M4.T(0, 0, -0.24)), 0.0705, 0.0705, 0.012, 32, [0.8, 0.08, 0.06]);
      });
      // camera body: black, glossy, with a grip, prism hump and a little chrome
      const cb = ch(lm, M4.T(0, 0.03, 0.19));
      plain(g, () => {
        g.box(cb, 0.15, 0.11, 0.08, black);
        g.box(ch(cb, M4.T(-0.06, -0.005, -0.02)), 0.05, 0.12, 0.1, black);
        g.box(ch(cb, M4.T(0, 0.07, 0.005)), 0.06, 0.05, 0.07, black);
        g.box(ch(cb, M4.T(0, 0.0, 0.045)), 0.09, 0.06, 0.01, [0.05, 0.08, 0.1]);
      });
      metal(g, () => { g.cyl(ch(cb, M4.T(0.05, 0.055, 0)), 0.012, 0.012, 0.012, 12, [0.75, 0.75, 0.77]); g.cyl(ch(cb, M4.T(-0.05, 0.055, 0)), 0.01, 0.01, 0.01, 12, [0.75, 0.75, 0.77]); tube(g, ch(lm, M4.T(0, 0, 0.155)), 0.058, 0.058, 0.006, 28, [0.8, 0.8, 0.82], false); });
      return ENG.mesh(g);
    })();
    // Urban's treasures
    const deco = (() => {
      const g = new Geo();
      // old Hasselblad: chrome box with black leather sides and a waist-level finder
      const hb = M4.T(-W / 2 + 0.18, 1.07, -0.75);
      metal(g, () => { g.box(ch(hb, M4.T(0, 0.055, 0)), 0.1, 0.1, 0.002, [0.82, 0.82, 0.84]); g.box(ch(hb, M4.T(0, 0.055, 0.09)), 0.1, 0.1, 0.004, [0.82, 0.82, 0.84]); g.box(ch(hb, M4.T(0, 0.12, 0.04)), 0.09, 0.03, 0.09, [0.78, 0.78, 0.8]); });
      plain(g, () => { g.box(ch(hb, M4.T(0, 0.055, 0.045)), 0.104, 0.1, 0.086, [0.05, 0.05, 0.05]); tube(g, ch(hb, M4.T(0, 0.055, -0.07)), 0.035, 0.035, 0.07, 20, [0.06, 0.06, 0.06]); tube(g, ch(hb, M4.T(0, 0.055, -0.075)), 0.025, 0.025, 0.003, 20, [0.05, 0.08, 0.14]); });
      metal(g, () => tube(g, ch(hb, M4.T(0, 0.055, -0.04)), 0.037, 0.037, 0.012, 20, [0.8, 0.8, 0.82], false));
      // brass telescope from the 1950s on a little wooden stand
      const bs = M4.T(-W / 2 + 0.2, 1.47, 0.2);
      metal(g, () => { tube(g, ch(bs, M4.T(0, 0.12, -0.25), RX(-0.12)), 0.035, 0.032, 0.26, 20, [0.85, 0.62, 0.28]); tube(g, ch(bs, M4.T(0, 0.155, 0.0), RX(-0.12)), 0.028, 0.026, 0.18, 20, [0.85, 0.62, 0.28]); tube(g, ch(bs, M4.T(0, 0.175, 0.17), RX(-0.12)), 0.02, 0.018, 0.1, 18, [0.85, 0.62, 0.28]); });
      plain(g, () => { for (const s of [-1, 1]) g.box(ch(bs, M4.T(0, 0.05, s * 0.06), RX(s * 0.3)), 0.02, 0.12, 0.02, [0.45, 0.28, 0.14]); });
      // books: a row on the middle shelf, the bird book open on the desk
      const cols = [[0.55, 0.12, 0.1], [0.12, 0.25, 0.45], [0.2, 0.4, 0.25], [0.75, 0.6, 0.2], [0.35, 0.2, 0.4], [0.15, 0.15, 0.15], [0.6, 0.3, 0.12]];
      plain(g, () => { for (let k = 0; k < 14; k++) { const h = 0.2 + (k * 37 % 7) * 0.012; g.box(M4.T(-W / 2 + 0.17, 1.47 + h / 2, -1.05 + k * 0.045), 0.18, h, 0.04, cols[k % 7]); } });
      plain(g, () => { g.box(ch(M4.T(-0.45, 0.78, -D / 2 + 0.4), RY(0.15)), 0.36, 0.015, 0.25, [0.96, 0.95, 0.9]); g.box(ch(M4.T(-0.45, 0.772, -D / 2 + 0.4), RY(0.15)), 0.37, 0.012, 0.26, [0.2, 0.35, 0.2]); g.box(ch(M4.T(-0.45, 0.787, -D / 2 + 0.4), RY(0.15)), 0.004, 0.003, 0.24, [0.7, 0.7, 0.68]); });
      // slide boxes on the top shelf
      plain(g, () => { for (let k = 0; k < 8; k++) g.box(M4.T(-W / 2 + 0.17, 1.92, -0.95 + k * 0.13), 0.2, 0.1, 0.11, k % 2 ? [0.82, 0.8, 0.74] : [0.7, 0.68, 0.62]); });
      // the feather collection in a glass frame on the back wall
      const ff = M4.T(0.9, 1.5, D / 2 - 0.05);
      plain(g, () => { g.box(ff, 0.8, 0.55, 0.03, [0.35, 0.22, 0.12]); g.box(ch(ff, M4.T(0, 0, -0.02)), 0.72, 0.47, 0.01, [0.95, 0.94, 0.9]); });
      plain(g, () => {
        const fc = [[0.3, 0.25, 0.2], [0.15, 0.15, 0.2], [0.75, 0.5, 0.2], [0.2, 0.3, 0.5], [0.5, 0.45, 0.4], [0.1, 0.1, 0.1]];
        for (let k = 0; k < 6; k++) g.box(ch(ff, M4.T(-0.28 + k * 0.11, 0, -0.03), RZ(0.25 - k * 0.1), S(1, 1, 1)), 0.03, 0.34, 0.005, fc[k]);
      });
      // a clean lens cloth and a lens cap on the desk, a mug of coffee
      plain(g, () => { g.box(M4.T(0.1, 0.77, -D / 2 + 0.55), 0.18, 0.004, 0.16, [0.25, 0.4, 0.6]); g.cyl(M4.T(-0.95, 0.765, -D / 2 + 0.55), 0.04, 0.04, 0.09, 16, [0.92, 0.9, 0.86]); g.cyl(M4.T(-0.95, 0.85, -D / 2 + 0.55), 0.034, 0.034, 0.002, 16, [0.25, 0.14, 0.08]); });
      // lamp shade (brass)
      metal(g, () => g.cyl(M4.T(0.1, 2.0, -0.2), 0.26, 0.06, 0.22, 28, [0.85, 0.65, 0.35], false));
      return ENG.mesh(g);
    })();
    // the bulb (unlit) and the view out of the window (unlit): sky, the far shore's forest, Bolmen
    const glowMs = (() => {
      const g = new Geo();
      g.sph(M4.T(O[0] + 0.1, 2.04, O[2] - 0.2), 0.06, 12, 8, [1, 0.92, 0.75]);
      const z = O[2] - D / 2 - 0.4, x0 = O[0] - 1.3, x1 = O[0] + 1.3;
      const band = (y0, y1, c0, c1) => g.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], c0);
      band(1.62, 2.4, [0.62, 0.78, 0.95]); band(1.42, 1.62, [0.78, 0.86, 0.94]);
      for (let k = 0; k < 26; k++) { const x = x0 + k * 0.1, h = 0.06 + ((k * 7) % 5) * 0.02; g.tri([x, 1.36, z + 0.01], [x + 0.1, 1.36, z + 0.01], [x + 0.05, 1.36 + h, z + 0.01], [0.16, 0.26, 0.16]); }
      band(1.3, 1.37, [0.18, 0.28, 0.18]); band(0.8, 1.3, [0.3, 0.46, 0.6]);
      for (let k = 0; k < 9; k++) band(0.85 + k * 0.05, 0.86 + k * 0.05, [0.5, 0.64, 0.76]);
      return ENG.mesh(g);
    })();
    // framed bird posters (real photographs) on the right wall and beside the door
    const posters = [];
    const POSTER = [['havsorn', [W / 2 - 0.035, 1.55, -0.85], -Math.PI / 2, 0.75], ['storlom', [W / 2 - 0.035, 1.55, 0.55], -Math.PI / 2, 0.75], ['knolsvan', [-0.25, 1.55, D / 2 - 0.035], Math.PI, 0.55], ['tofsvipa', [-W / 2 + 0.035, 1.3, 1.45], Math.PI / 2, 0.5]];
    const frameMs = (() => {
      const g = new Geo();
      for (const [, p, ry, w] of POSTER) {
        const m = ch(T(p[0], p[1], p[2]), RY(ry));
        g.box(ch(m, M4.T(0, 0, 0.0)), w + 0.08, w * 0.7 + 0.08, 0.03, [0.12, 0.1, 0.08]);
        g.box(ch(m, M4.T(0, 0, 0.012)), w + 0.02, w * 0.7 + 0.02, 0.012, [0.95, 0.94, 0.9]);
      }
      return ENG.mesh(g);
    })();
    for (const [name, p, ry, w] of POSTER) {
      const img = new Image();
      const rec = { tex: null, ms: null };
      img.onload = () => {
        rec.tex = ENG.modelTex(img);
        const asp = img.naturalWidth / img.naturalHeight, h = w * 0.7, ww = Math.min(w, h * asp), hh = ww / asp;
        const m = ch(T(p[0], p[1], p[2]), RY(ry), M4.T(0, 0, 0.022));
        const P = (x, y) => { return [m[0] * x + m[4] * y + m[12], m[1] * x + m[5] * y + m[13], m[2] * x + m[6] * y + m[14]]; };
        const g = new Geo();
        g.quad(P(-ww / 2, -hh / 2), P(ww / 2, -hh / 2), P(ww / 2, hh / 2), P(-ww / 2, hh / 2), [1, 1, 1], [[0, 1], [1, 1], [1, 0], [0, 0]]);
        rec.ms = ENG.mesh(g);
      };
      img.src = 'assets/birds/' + name + '.jpg';
      posters.push(rec);
    }

    // where things stand (room coordinates) and what they are
    const ITEMS = [
      { id: 'kikare', gear: true, p: [0.45, 0.765, -D / 2 + 0.38], ry: -0.5, r: 0.14, label: 'Kikare 8×42' },
      { id: 'tub', gear: true, p: [-1.55, 0, -D / 2 + 0.75], ry: -0.25, r: 0.3, at: 1.3, label: 'Tubkikare' },
      { id: 'kamera', gear: true, p: [1.55, 0, -D / 2 + 0.8], ry: 0.3, r: 0.32, at: 1.3, label: 'Kamera 600 mm' },
      { id: 'hassel', p: [-W / 2 + 0.18, 1.12, -0.75], r: 0.1, label: 'Hasselblad', say: 'Urban: "Min gamla Hasselblad 500C/M. Med den tog jag bilden på fiskgjusen 1979. Den fungerar fortfarande!"' },
      { id: 'brass', p: [-W / 2 + 0.2, 1.6, 0.2], r: 0.18, label: 'Mässingstuben', say: 'Urban: "Pappas mässingstub från 1950-talet. Skärpan är inte mycket att hänga i granen, men den är vacker."' },
      { id: 'book', p: [-0.45, 0.79, -D / 2 + 0.4], r: 0.16, label: 'Fågelboken', say: 'Urban: "Fågelboken. Den är så sliten att den håller ihop av gammal tejp och vana."' },
      { id: 'slides', p: [-W / 2 + 0.17, 1.92, -0.5], r: 0.28, label: 'Diabilder', say: 'Urban: "Fyrtio år av diabilder. Lisa säger att vi ska scanna in dem. Någon gång."' },
      { id: 'feathers', p: [0.9, 1.5, D / 2 - 0.05], r: 0.3, label: 'Fjädrar', say: 'Urban: "Fjädrar som jag hittat på Bolmsö. Den blå är från en nötskrika, den randiga från en ormvråk."' },
    ];
    ITEMS.forEach(it => { it.w = [O[0] + it.p[0], O[1] + it.p[1] + (it.at || 0.04), O[2] + it.p[2]]; });
    // the binoculars are drawn a little larger than life so they read from across the room
    const gs = id => id === 'kikare' ? S(1.5, 1.5, 1.5) : M4.id();
    const gearM = id => { const it = ITEMS.find(i => i.id === id); return ch(T(...it.p), RY(it.ry || 0), gs(id)); };

    // ---------- the view and the controls ----------
    const st = { active: false, yaw: 0.15, pitch: -0.12, fov: 1.0, sel: null, hover: null, t: 0, cb: null };
    const EYE = [O[0] + 0.15, 1.5, O[2] + 1.15];
    const ui = document.createElement('div');
    ui.id = 'birdroom';
    ui.style.cssText = 'position:fixed;inset:0;z-index:56;display:none;touch-action:none;user-select:none;-webkit-user-select:none;font-family:system-ui,sans-serif;color:#fff';
    ui.innerHTML = `
      <div id="br-labels" style="position:absolute;inset:0;pointer-events:none"></div>
      <div style="position:absolute;top:calc(env(safe-area-inset-top,0px) + 10px);left:12px;right:12px;pointer-events:none;text-shadow:0 1px 3px rgba(0,0,0,.7)">
        <div style="font:700 20px system-ui">Urbans fågelrum</div>
        <div style="font:13px system-ui;opacity:.85">Dra för att titta runt · nyp eller scrolla för att zooma · tryck på sakerna</div></div>
      <div id="br-card" style="position:absolute;left:10px;right:10px;bottom:calc(env(safe-area-inset-bottom,0px) + 10px);max-width:520px;margin:0 auto;background:rgba(28,20,12,.86);border-radius:16px;padding:12px 14px;box-shadow:0 6px 20px rgba(0,0,0,.4)">
        <div id="br-text" style="font:14px system-ui;line-height:1.4;margin-bottom:10px"></div>
        <div style="display:flex;gap:8px">
          <button id="br-go" style="flex:2;font:700 15px system-ui;padding:12px 8px;border-radius:12px;border:0;background:#3f7a4a;color:#fff">Ta med ut på altanen</button>
          <button id="br-leave" style="flex:1;font:600 14px system-ui;padding:12px 8px;border-radius:12px;border:0;background:rgba(255,255,255,.14);color:#fff">Gå ut igen</button></div></div>`;
    document.body.appendChild(ui);
    // the game's HUD is hidden while you are in the room
    const css = document.createElement('style');
    css.textContent = '.br-hide #mm,.br-hide #touch-ui,.br-hide #keys-bar,.br-hide #stars,.br-hide #chase-status,.br-hide .hud-left,.br-hide #stop,.br-hide #msg{visibility:hidden!important}';
    document.head.appendChild(css);
    const $ = id => ui.querySelector('#' + id);
    const GEARTXT = {
      kikare: '<b>Kikare 8×42</b> · brett synfält, lätt att hitta fågeln, men handen darrar lite.',
      tub: '<b>Tubkikare på stativ</b> · stor förstoring och stadig, men smalt synfält.',
      kamera: '<b>Kamera med 600 mm tele</b> · bra förstoring och skärpa i sökaren.'
    };
    function cardText(extra) {
      $('br-text').innerHTML = (extra ? extra + '<br>' : '') + `Vald utrustning: ${GEARTXT[st.sel]}`;
      $('br-go').textContent = 'Ta med ut på altanen';
    }
    $('br-go').addEventListener('click', e => { e.stopPropagation(); close(); st.cb && st.cb.onGo && st.cb.onGo(); });
    $('br-leave').addEventListener('click', e => { e.stopPropagation(); close(); st.cb && st.cb.onLeave && st.cb.onLeave(); });
    $('br-card').addEventListener('pointerdown', e => e.stopPropagation());

    // drag to look, pinch / wheel to zoom, tap to pick
    const ptrs = new Map();
    let downAt = null, pinch0 = 0, fov0 = 1;
    ui.addEventListener('pointerdown', e => {
      ui.setPointerCapture && ui.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (ptrs.size === 1) downAt = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 };
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]); fov0 = st.fov; }
      e.preventDefault(); e.stopPropagation();
    });
    ui.addEventListener('pointermove', e => {
      if (!ptrs.has(e.pointerId)) return;
      const prev = ptrs.get(e.pointerId);
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch0 > 0) st.fov = Math.max(0.35, Math.min(1.25, fov0 * pinch0 / d));
        if (downAt) downAt.moved = 99;
      } else {
        const dx = e.clientX - prev[0], dy = e.clientY - prev[1];
        const k = 0.0048 * st.fov;
        st.yaw += dx * k; st.pitch = Math.max(-0.85, Math.min(0.75, st.pitch + dy * k));
        if (downAt) downAt.moved += Math.abs(dx) + Math.abs(dy);
      }
      e.preventDefault(); e.stopPropagation();
    });
    const up = e => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.delete(e.pointerId);
      if (downAt && ptrs.size === 0 && downAt.moved < 8 && performance.now() - downAt.t < 500) pick(e.clientX, e.clientY);
      if (ptrs.size === 0) downAt = null;
      e.stopPropagation();
    };
    ui.addEventListener('pointerup', up);
    ui.addEventListener('pointercancel', up);
    ui.addEventListener('wheel', e => { st.fov = Math.max(0.35, Math.min(1.25, st.fov * Math.exp(e.deltaY * 0.0012))); e.preventDefault(); e.stopPropagation(); }, { passive: false });
    for (const ev of ['mousedown', 'touchstart', 'click']) ui.addEventListener(ev, e => e.stopPropagation(), { passive: true });

    function view() {
      const cp = Math.cos(st.pitch);
      const f = [-Math.sin(st.yaw) * cp, Math.sin(st.pitch), -Math.cos(st.yaw) * cp];
      return { eye: EYE, tgt: [EYE[0] + f[0], EYE[1] + f[1], EYE[2] + f[2]] };
    }
    let VP = null, VW = 1, VH = 1;
    function project(p) {
      const m = VP, x = p[0], y = p[1], z = p[2];
      const cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13], cw = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (cw <= 0.05) return null;
      return [(cx / cw * 0.5 + 0.5) * VW, (1 - (cy / cw * 0.5 + 0.5)) * VH, cw];
    }
    function pick(sx, sy) {
      if (!VP) return;
      let best = null, bd = 1e9;
      for (const it of ITEMS) {
        const q = project(it.w);
        if (!q) continue;
        const rpx = Math.max(34, it.r / (q[2] * Math.tan(st.fov / 2)) * VH * 0.5 * 1.3);
        const d = Math.hypot(q[0] - sx, q[1] - sy);
        if (d < rpx && d < bd) { bd = d; best = it; }
      }
      if (!best) return;
      if (best.gear) { st.sel = best.id; cardText(); if (st.cb && st.cb.onSelect) st.cb.onSelect(best.id); }
      else cardText(best.say);
      st.flash = { id: best.id, t: 0 };
    }

    function open(cb) {
      st.cb = cb; st.sel = cb.gear || 'kikare'; st.active = true; st.t = 0;
      st.fov = innerWidth < innerHeight ? 1.2 : 1.0;   // a wider view on a phone held upright
      ui.style.display = 'block'; document.body.classList.add('br-hide');
      cardText('Urban: "Kom in, kom in! Ta vad du vill ha, så tävlar vi ute på altanen om vem som känner igen flest fåglar."');
      if (document.pointerLockElement) document.exitPointerLock();
    }
    function close() { st.active = false; ui.style.display = 'none'; ptrs.clear(); document.body.classList.remove('br-hide'); }

    // ---------- draw ----------
    function frame(dt, w, h, Tm) {
      st.t += dt;
      const { eye, tgt } = view();
      const wasX = ENG.xmas;
      ENG.setXmas(false); ENG.setRoom(true);
      const opts = { fov: st.fov, sunDir: SUN, fogNear: 400, fogFar: 900, fogColor: [0.2, 0.16, 0.12], spotPos: LAMP, spotDir: [0, -1, 0], spotOn: 1, elkPos: eye };
      if (ENG.shadowsEnabled() && ENG.beginShadow([O[0], 1.0, O[2] - 0.5], SUN)) {
        ENG.draw(shell, M4.id(), 0); ENG.draw(deco, T(0, 0, 0), 10);
        for (const id of ['kikare', 'tub', 'kamera']) ENG.draw(gear[id], gearM(id), 10);
        ENG.endShadow && ENG.endShadow();
      }
      ENG.beginFrame(w, h, eye, tgt, Tm, opts);
      ENG.draw(shell, M4.id(), 0);
      ENG.draw(frameMs, M4.id(), 0);
      for (const p of posters) if (p.ms) { ENG.bindModelTex(p.tex); ENG.draw(p.ms, M4.id(), 6); }
      ENG.draw(deco, T(0, 0, 0), 10);   // Urban's treasures are built in room coordinates
      ENG.draw(glowMs, M4.id(), 5, 1, [1, 1, 1]);
      for (const id of ['kikare', 'tub', 'kamera']) {
        // the chosen gear turns slowly on the spot so it catches the light
        const sel = st.sel === id, it = ITEMS.find(i => i.id === id);
        const M = sel ? ch(T(...it.p), RY((it.ry || 0) + Math.sin(st.t * 0.8) * 0.25), gs(id)) : gearM(id);
        ENG.draw(gear[id], M, 10);
      }
      // a warm glow round the bulb, and a soft marker under the chosen gear
      ENG.glow(LAMP[0], 2.04, LAMP[2], 0.5, 0.55, 0.42, 0.25);
      const si = ITEMS.find(i => i.id === st.sel);
      if (si) ENG.glow(si.w[0], si.w[1] + 0.05, si.w[2], 0.22 + Math.sin(st.t * 3) * 0.03, 0.25, 0.3, 0.12);
      ENG.flushGlow();
      ENG.setRoom(false); ENG.setXmas(wasX);
      // labels over the things you can tap
      const aspect = w / h;
      VP = M4.mul(M4.persp(st.fov, aspect, 0.3, 3600), M4.look(eye, tgt, [0, 1, 0]));
      VW = ui.clientWidth || innerWidth; VH = ui.clientHeight || innerHeight;
      let html = '';
      for (const it of ITEMS) {
        const q = project([it.w[0], it.w[1] + (it.gear ? 0.12 : 0.08), it.w[2]]);
        if (!q || q[0] < -40 || q[0] > VW + 40 || q[1] < -20 || q[1] > VH + 20) continue;
        const sel = st.sel === it.id;
        html += `<div style="position:absolute;left:${q[0].toFixed(0)}px;top:${q[1].toFixed(0)}px;transform:translate(-50%,-100%);white-space:nowrap;font:${it.gear ? 700 : 500} ${it.gear ? 13 : 11}px system-ui;padding:3px 8px;border-radius:9px;background:${sel ? 'rgba(232,176,74,.95)' : it.gear ? 'rgba(20,30,20,.72)' : 'rgba(0,0,0,.45)'};color:${sel ? '#2a1a0a' : '#fff'}">${it.label}${sel ? ' ✓' : ''}</div>`;
      }
      $('br-labels').innerHTML = html;
    }
    return { open, close, frame, get active() { return st.active; }, st };
  }
  return { create };
})();
