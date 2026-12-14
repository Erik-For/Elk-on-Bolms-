// Viking Line cruise ferries for the Coronet race: Viking Glory (and her sister Viking Grace), 1:1 scale:
// 222.6 m long, 35.6 m beam, twelve decks of white superstructure with dark window bands, the red Viking Line
// livery and lettering, orange lifeboats, a bridge with wings and the big rounded aft housing.
// In Christmas mode they are dressed up as Santa Claus: a red hull with white fur trim, a black belt with a gold
// buckle, a huge Santa hat on top, a white beard on the bow and strings of lights everywhere.
// Local frame: bow towards +z, starboard -x... (port +x), waterline y = 0.
const FERRY = (() => {
  const L = 222.6, BM = 35.6, HL = L / 2, HB = BM / 2;
  // hull outline seen from above: square stern, straight sides, a long rounded bow
  const OUT = (() => {
    const p = [[HB, -HL], [HB, 40], [HB - 0.6, 62], [HB - 2.2, 78], [HB - 5, 90], [HB - 9, 100], [HB - 13.5, 107], [0, HL]];
    const r = p.map(([x, z]) => [x, z]);
    const l = p.slice(0, -1).reverse().map(([x, z]) => [-x, z]);
    return r.concat(l);   // counter-clockwise seen from below = clockwise from above
  })();
  const inset = (pts, d, zMin, zMax) => pts.map(([x, z]) => [Math.sign(x) * Math.max(0, Math.abs(x) - d), Math.max(zMin, Math.min(zMax, z))]);

  function build(ENG) {
    // extrude an outline between y0 and y1: walls with outward normals, and a top cap
    function extrude(g, pts, y0, y1, col, cap = true, capCol) {
      let cx = 0, cz = 0;
      for (const [x, z] of pts) { cx += x; cz += z; }
      cx /= pts.length; cz /= pts.length;
      for (let i = 0; i < pts.length; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length];
        if (Math.hypot(bx - ax, bz - az) < 0.01) continue;
        let a = [ax, y0, az], b = [bx, y0, bz], c = [bx, y1, bz], d = [ax, y1, az];
        // outward: (b - a) × (d - a) must point away from the middle
        const nx = (b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]), nz = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
        if (nx * ((ax + bx) / 2 - cx) + nz * ((az + bz) / 2 - cz) < 0) { [a, b, c, d] = [b, a, d, c]; }
        g.quad(a, b, c, d, col);
      }
      if (cap) for (let i = 0; i < pts.length; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length];
        let p = [cx, y1, cz], q = [ax, y1, az], r = [bx, y1, bz];
        const ny = (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]);
        if (ny < 0) [q, r] = [r, q];
        g.tri(p, q, r, capCol || col);
      }
    }
    const WHITE = [0.95, 0.95, 0.94], GLASS = [0.07, 0.1, 0.15], RED = [0.78, 0.07, 0.09], DARK = [0.16, 0.17, 0.19], DECK = [0.62, 0.6, 0.56], ORANGE = [0.98, 0.45, 0.05];
    function ship(santa) {
      const g = new Geo();
      const hullCol = santa ? [0.76, 0.05, 0.06] : WHITE;
      // hull: dark antifouling below the waterline, red boot-top, then the hull sides up to the first decks
      extrude(g, OUT, -6.8, 0.8, DARK, false);
      extrude(g, inset(OUT, 0.05, -HL, HL), 0.8, 2.4, RED, false);
      extrude(g, inset(OUT, 0.1, -HL, HL), 2.4, 15.5, hullCol, true, DECK);
      if (santa) {
        // black belt with a gold buckle, white fur trim along the top of the hull (and round the stern)
        extrude(g, inset(OUT, -0.25, -HL - 0.25, HL), 6.2, 9.0, [0.05, 0.05, 0.05], false);
        for (const s of [1, -1]) {
          g.box(M4.T(s * (HB + 0.5), 7.6, -10), 0.6, 4.4, 7.5, [0.95, 0.75, 0.15]);
          g.box(M4.T(s * (HB + 0.6), 7.6, -10), 0.6, 2.4, 4.6, [0.05, 0.05, 0.05]);
        }
        extrude(g, inset(OUT, -0.7, -HL - 0.7, HL + 0.4), 14.3, 17.2, [0.98, 0.98, 0.97], true, [0.98, 0.98, 0.97]);
        for (let z = -HL + 3; z < 95; z += 4.5) for (const s of [1, -1]) g.sph(M4.T(s * (HB + 0.4), 15.8, z), 1.9, 6, 4, [0.97, 0.97, 0.96]);
        // a white beard round the bow
        for (let k = 0; k < 7; k++) {
          const a = (k - 3) * 0.16, zz = 100 + Math.cos(a * 3) * 6;
          g.sph(M4.ch(M4.T(Math.sin(a) * 12, 10 - Math.abs(k - 3) * 0.6, zz), M4.S(4, 7.5, 3.5)), 1, 8, 6, [0.98, 0.98, 0.97]);
        }
      }
      // superstructure: decks stepping back, window bands, open promenade decks
      const decks = [[15.5, 24.5, 0.4, -106, 92], [24.5, 31.5, 0.9, -100, 82], [31.5, 37.5, 1.6, -86, 72], [37.5, 41.5, 3.5, -40, 64]];
      for (const [y0, y1, ins, z0, z1] of decks) {
        const o = inset(OUT, ins, z0, z1).map(([x, z]) => [x, z]);
        extrude(g, o, y0, y1, WHITE, true, DECK);
        // window bands on both sides
        for (let y = y0 + 1.2; y < y1 - 1.2; y += 3.0) for (const s of [1, -1]) g.box(M4.T(s * (HB - ins + 0.08), y + 0.75, (z0 + Math.min(z1, 60)) / 2), 0.2, 1.5, Math.min(z1, 60) - z0 - 6, GLASS);
      }
      // the panorama lounge at the bow and the glass-fronted bridge with wings
      extrude(g, [[HB - 3.5, 72], [HB - 7, 84], [0, 90], [-(HB - 7), 84], [-(HB - 3.5), 72]], 31.6, 37.4, GLASS, false);
      g.box(M4.T(0, 39.5, 66), BM + 3, 4, 7, WHITE);
      g.box(M4.T(0, 39.8, 69.6), BM + 2.6, 1.8, 0.3, GLASS);
      g.box(M4.T(0, 41.6, 66), BM + 3.2, 0.3, 7.4, DECK);
      // mast with radar
      g.cyl(M4.T(0, 41.5, 58), 0.4, 0.3, 10, 8, WHITE);
      g.box(M4.T(0, 50.5, 58), 7, 0.3, 0.6, DARK);
      g.box(M4.T(0, 48, 58), 4, 0.4, 0.4, WHITE);
      // the big rounded aft housing that replaces a funnel, with the red Viking Line flash
      extrude(g, [[11, -72], [12.5, -58], [10, -42], [-10, -42], [-12.5, -58], [-11, -72]], 37.5, 47, WHITE, true, DARK);
      if (!santa) for (const s of [1, -1]) g.box(M4.T(s * 12.1, 44, -58), 0.4, 3.5, 12, RED);
      // lifeboats, orange and enclosed, hanging along both sides
      for (let k = 0; k < 6; k++) for (const s of [1, -1]) {
        const z = -48 + k * 13;
        g.sph(M4.ch(M4.T(s * (HB + 0.6), 22.5, z), M4.S(2.0, 1.5, 5.4)), 1, 10, 6, ORANGE);
        g.box(M4.T(s * (HB + 0.6), 23.6, z), 2.2, 0.6, 8, WHITE);
      }
      // stern: car deck door and the name band
      g.box(M4.T(0, 7, -HL - 0.05), 18, 9, 0.2, [0.85, 0.85, 0.83]);
      if (santa) {
        // the Santa hat on top of the aft housing: red cone, white fur brim, a bobble at the tip, flopped over
        const hm = M4.ch(M4.T(0, 47, -57), M4.RX(-0.2));
        g.cyl(hm, 14, 2.5, 16, 24, [0.8, 0.05, 0.06]);
        g.cyl(M4.ch(hm, M4.T(0, 15.5, 0), M4.RX(-0.9)), 2.5, 0.8, 9, 12, [0.8, 0.05, 0.06]);
        for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; g.sph(M4.ch(hm, M4.T(Math.cos(a) * 14, 0.5, Math.sin(a) * 14)), 2.6, 6, 4, [0.98, 0.98, 0.97]); }
        g.sph(M4.ch(hm, M4.T(0, 15.5, 0), M4.RX(-0.9), M4.T(0, 9.5, 0)), 3.2, 10, 8, [0.98, 0.98, 0.97]);
      }
      return ENG.mesh(g);
    }
    // the hull lettering as a texture (VIKING LINE in red on white, or white on the Santa red)
    function letters(santa) {
      const c = document.createElement('canvas');
      c.width = 2048; c.height = 160;
      const x = c.getContext('2d');
      x.fillStyle = santa ? 'rgb(194,13,15)' : 'rgb(242,242,240)';
      x.fillRect(0, 0, c.width, c.height);
      x.fillStyle = santa ? '#fff' : 'rgb(200,18,22)';
      x.font = 'italic 900 132px Arial, Helvetica, sans-serif';
      x.textBaseline = 'middle'; x.textAlign = 'center';
      x.fillText(santa ? 'GOD JUL  ·  VIKING LINE' : 'VIKING LINE', c.width / 2, c.height / 2 + 6);
      return ENG.modelTex(c);
    }
    const sideMs = (() => {
      // two quads on the hull sides, text reading from bow to stern on both sides is fine: like on the real ship
      const g = new Geo(), y0 = 4.0, y1 = 13.2, zA = -66, zB = 34, x = HB + 0.12;
      g.quad([x, y0, zB], [x, y0, zA], [x, y1, zA], [x, y1, zB], [1, 1, 1], [[0, 1], [1, 1], [1, 0], [0, 0]]);
      g.quad([-x, y0, zA], [-x, y0, zB], [-x, y1, zB], [-x, y1, zA], [1, 1, 1], [[0, 1], [1, 1], [1, 0], [0, 0]]);
      return ENG.mesh(g);
    })();
    const M = { plain: ship(false), santa: ship(true) };
    const TX = { plain: null, santa: null };
    // the lights: windows at night and, at Christmas, strings of coloured bulbs along the decks
    const LIGHTS = (() => {
      const pts = [];
      for (let z = -100; z < 60; z += 3.2) for (const s of [1, -1]) for (const y of [17.6, 20.6, 26.6, 29.6, 33.6]) {
        const ins = y < 24.5 ? 0.4 : y < 31.5 ? 0.9 : 1.6;
        if (z < (y < 24.5 ? -104 : y < 31.5 ? -98 : -84)) continue;
        pts.push([s * (HB - ins + 0.35), y, z, 0]);
      }
      const string = [];
      for (let z = -HL + 2; z < 104; z += 2.4) for (const s of [1, -1]) string.push([s * (HB + 1.2), 17.6, z, 1 + (Math.floor(z / 2.4) & 3)]);
      for (let k = 0; k < 60; k++) { const t = k / 60; string.push([0, 41.6 + t * 8.5 * (1 - t) * 4, 66 - t * 120, 1 + (k & 3)]); }   // dressed overall, bow to stern
      return { win: pts, string };
    })();
    const COLS = [[1, 0.78, 0.45], [1, 0.2, 0.15], [0.25, 0.9, 0.3], [1, 0.85, 0.25], [0.35, 0.55, 1]];
    function draw(Mx, shadow, eyeDist) {
      const santa = ENG.xmas;
      // at night the ferry is floodlit, so it is drawn in a much softer night than the sea around it
      if (santa && !shadow) ENG.xmasNow(0.3);
      ENG.draw(santa ? M.santa : M.plain, Mx, 0);
      if (shadow) return;
      const k = santa ? 'santa' : 'plain';
      if (!TX[k]) TX[k] = letters(santa);
      ENG.bindModelTex(TX[k]);
      ENG.draw(sideMs, Mx, 6);
      if (santa) ENG.xmasNow(null);
      if (!santa || eyeDist > 2600) return;
      // night: lit windows and the Christmas lights
      const step = eyeDist > 900 ? 3 : 1;
      for (let i = 0; i < LIGHTS.win.length; i += step) {
        const p = LIGHTS.win[i];
        ENG.glow(Mx[0] * p[0] + Mx[4] * p[1] + Mx[8] * p[2] + Mx[12], Mx[1] * p[0] + Mx[5] * p[1] + Mx[9] * p[2] + Mx[13], Mx[2] * p[0] + Mx[6] * p[1] + Mx[10] * p[2] + Mx[14], 1.5 * step, 0.6, 0.45, 0.25);
      }
      for (let i = 0; i < LIGHTS.string.length; i += step) {
        const p = LIGHTS.string[i], c = COLS[p[3]];
        ENG.glow(Mx[0] * p[0] + Mx[4] * p[1] + Mx[8] * p[2] + Mx[12], Mx[1] * p[0] + Mx[5] * p[1] + Mx[9] * p[2] + Mx[13], Mx[2] * p[0] + Mx[6] * p[1] + Mx[10] * p[2] + Mx[14], 1.3 * Math.sqrt(step), c[0], c[1], c[2]);
      }
    }
    return { draw, L, BM };
  }
  return { build, L, BM };
})();
