// Tannåker on the mainland, at the end of the road from the Bolmsö bridges: the ICA To Go shop and the Qstar
// filling station, after the owner's street-level photos (Aug 2024). A long low building in dark-stained wood with an
// orange tiled roof and white window frames, the ICA To Go gable facing the road, Qstar's red canopy over a single
// pump island, the tall Qstar price sign with red flags, parcel lockers and pallets of soil bags out front, a yellow
// gable wing at the far end and a yellow house behind, and tables with parasols under string lights.
// ICA To Go also has fika: a kanelbulle for the elk now and then, and nobody calls the police about it.
const TANNAKER = (() => {
  // b: the shop's footprint from the map data { p: [x, z], r } (the frame: u along the front, +v towards the road)
  function build(ENG, hAt, b) {
    const [X, Z] = b.p, c = Math.cos(b.r), s = Math.sin(b.r);
    const W = (u, v) => [X + c * u - s * v, Z + s * u + c * v];
    const Y0 = Math.max(...[[-16, -5], [14, -5], [14, 5], [-16, 5], [-18, 7], [-8, 7]].map(([u, v]) => hAt(...W(u, v))));
    const F = M4.ch(M4.T(X, Y0, Z), M4.RY(-b.r));
    const L = (u, y, v) => M4.ch(F, M4.T(u, y, v));
    const g = new Geo();
    const DARK = [0.15, 0.13, 0.12], TILE = [0.76, 0.36, 0.2], WHITE = [0.95, 0.95, 0.93], GLASS = [0.12, 0.16, 0.2];
    const OCHRE = [0.84, 0.6, 0.2], OCHRE2 = [0.9, 0.76, 0.36], SLATE = [0.27, 0.28, 0.3], RED = [0.84, 0.1, 0.08], ASPH = [0.24, 0.24, 0.25];
    // a gable roof over a box: ridge along u (alongU) or along v
    function roof(u0, u1, v0, v1, y, rise, col, alongU) {
      const o = 0.5;
      if (alongU) {
        const vm = (v0 + v1) / 2, hw = (v1 - v0) / 2 + o;
        for (const sd of [-1, 1]) {
          const a = Math.atan2(rise, hw), len = Math.hypot(rise, hw);
          g.box(M4.ch(L((u0 + u1) / 2, y + rise / 2, vm + sd * hw / 2), M4.RX(sd * a)), u1 - u0 + o * 2, 0.18, len, col);
        }
        for (const uu of [u0, u1]) g.tri([...apply(L(uu, y, v0))], [...apply(L(uu, y, v1))], [...apply(L(uu, y + rise, vm))], DARK);
        for (const uu of [u0, u1]) g.tri([...apply(L(uu, y, v1))], [...apply(L(uu, y, v0))], [...apply(L(uu, y + rise, vm))], DARK);
      } else {
        const um = (u0 + u1) / 2, hw = (u1 - u0) / 2 + o;
        for (const sd of [-1, 1]) {
          const a = Math.atan2(rise, hw), len = Math.hypot(rise, hw);
          g.box(M4.ch(L(um + sd * hw / 2, y + rise / 2, (v0 + v1) / 2), M4.RZ(-sd * a)), len, 0.18, v1 - v0 + o * 2, col);
        }
      }
    }
    const apply = m => [m[12], m[13], m[14]];
    // gable triangles (walls) for a roof with its ridge along v
    function gableV(u0, u1, v, y, rise, col) {
      const um = (u0 + u1) / 2;
      g.tri(apply(L(u0, y, v)), apply(L(u1, y, v)), apply(L(um, y + rise, v)), col);
      g.tri(apply(L(u1, y, v)), apply(L(u0, y, v)), apply(L(um, y + rise, v)), col);
    }
    // the main shop building: dark-stained vertical boarding
    const box = (u0, u1, y0, y1, v0, v1, col) => g.box(L((u0 + u1) / 2, (y0 + y1) / 2, (v0 + v1) / 2), u1 - u0, y1 - y0, v1 - v0, col);
    box(-16, 14, -1.0, 0.3, -5.2, 5.2, [0.4, 0.4, 0.4]);                 // plinth
    box(-16, 14, 0.3, 3.4, -5, 5, DARK);
    for (let u = -15.6; u < 14; u += 0.6) { box(u, u + 0.08, 0.3, 3.4, 5.0, 5.04, [0.11, 0.1, 0.09]); box(u, u + 0.08, 0.3, 3.4, -5.04, -5.0, [0.11, 0.1, 0.09]); }
    roof(-16, 14, -5, 5, 3.4, 2.3, TILE, true);
    // the ICA To Go cross wing, its gable towards the road
    box(-18, -8, -1.0, 0.3, -5.2, 7.2, [0.4, 0.4, 0.4]);
    box(-18, -8, 0.3, 3.6, -5, 7, DARK);
    roof(-18, -8, -5, 7, 3.6, 2.4, TILE, false);
    gableV(-18, -8, 7.02, 3.6, 2.4, DARK);
    // windows with white frames
    const win = (u, v, w, h, y, face) => {
      const dv = face * 0.04;
      box(u - w / 2 - 0.1, u + w / 2 + 0.1, y - 0.1, y + h + 0.1, v + dv - 0.03, v + dv + 0.03, WHITE);
      box(u - w / 2, u + w / 2, y, y + h, v + dv * 2 - 0.03, v + dv * 2 + 0.03, GLASS);
    };
    win(-16.2, 7, 2.4, 1.3, 1.1, 1); win(-9.8, 7, 2.4, 1.3, 1.1, 1);
    for (const u of [5.5, 9.5, 12.5]) win(u, 5, 0.9, 1.0, 1.5, 1);
    for (const u of [-4, 2, 8]) win(u, -5, 0.9, 1.0, 1.5, -1);
    // entrance: door, wooden steps and deck, white X railing with flower pots
    box(-13.6, -12.2, 0.3, 2.4, 7.02, 7.08, [0.92, 0.92, 0.9]);
    box(-15, -8.5, 0.1, 0.55, 7, 9.2, [0.42, 0.33, 0.25]);
    for (let k = 0; k < 3; k++) box(-14.2 + k * 0, -11.6, 0.1 + k * 0.15, 0.25 + k * 0.15, 9.2 + (2 - k) * 0.3, 9.5 + (2 - k) * 0.3, [0.42, 0.33, 0.25]);
    for (const u0 of [-11.2, -9.8]) {
      box(u0, u0 + 0.08, 0.55, 1.45, 9.1, 9.2, WHITE); box(u0 + 1.3, u0 + 1.38, 0.55, 1.45, 9.1, 9.2, WHITE);
      g.box(M4.ch(L(u0 + 0.7, 1.0, 9.15), M4.RZ(0.6)), 1.6, 0.08, 0.06, WHITE); g.box(M4.ch(L(u0 + 0.7, 1.0, 9.15), M4.RZ(-0.6)), 1.6, 0.08, 0.06, WHITE);
      box(u0, u0 + 1.38, 1.4, 1.5, 9.1, 9.2, WHITE);
      g.cyl(L(u0 + 0.7, 0.55, 9.45), 0.18, 0.22, 0.32, 8, SLATE);
      g.sph(L(u0 + 0.7, 0.95, 9.45), 0.26, 6, 5, [0.75, 0.25, 0.55]);
    }
    // ramp along the front for prams and parcels
    box(-8, 2, 0.05, 0.3, 5, 6.3, [0.55, 0.55, 0.55]);
    // the Qstar canopy over the pump island, attached to the front
    box(3, 10, 3.5, 4.1, 5, 9, [0.92, 0.92, 0.9]);
    box(3, 10, 3.6, 4.2, 8.95, 9.05, RED);
    for (const u of [3.3, 9.7]) box(u - 0.12, u + 0.12, 0.3, 3.5, 8.6, 8.84, WHITE);
    box(4.5, 8.5, 0.05, 0.25, 7.2, 8.4, [0.6, 0.6, 0.6]);                  // pump island
    box(5.9, 7.1, 0.25, 1.9, 7.5, 8.1, WHITE); box(5.9, 7.1, 1.9, 2.15, 7.5, 8.1, RED); box(6.1, 6.9, 1.2, 1.7, 8.1, 8.12, GLASS);
    // parcel lockers and pallets of soil bags
    box(10.6, 13.2, 0.3, 2.1, 5.05, 5.75, [0.62, 0.68, 0.74]);
    for (let k = 0; k < 4; k++) box(10.7 + k * 0.62, 11.2 + k * 0.62, 0.6, 1.8, 5.76, 5.78, [0.2, 0.45, 0.85]);
    for (let k = 0; k < 3; k++) {
      const u0 = -6 + k * 1.4;
      box(u0, u0 + 1.2, 0.3, 0.45, 5.4, 6.2, [0.6, 0.48, 0.32]);
      box(u0 + 0.05, u0 + 1.15, 0.45, 1.0, 5.45, 6.15, k === 1 ? [0.55, 0.3, 0.65] : [0.85, 0.78, 0.35]);
    }
    // the yellow gable wing at the far end, and the yellow house behind
    box(14, 23, -0.8, 0.3, -6.2, 4.2, [0.4, 0.4, 0.4]);
    box(14, 23, 0.3, 4.6, -6, 4, OCHRE);
    for (let u = 14.2; u < 23; u += 0.5) box(u, u + 0.06, 0.3, 4.6, 4.0, 4.04, [0.74, 0.52, 0.16]);
    roof(14, 23, -6, 4, 4.6, 2.8, TILE, false);
    gableV(14, 23, 4.02, 4.6, 2.8, OCHRE); gableV(14, 23, -6.02, 4.6, 2.8, OCHRE);
    box(18, 19.4, 0.3, 2.4, 4.02, 4.08, [0.92, 0.92, 0.9]);
    win(21, 4, 1.0, 1.1, 1.5, 1);
    box(-9, 1, -0.6, 0.3, -17.2, -8.8, [0.4, 0.4, 0.4]);
    box(-9, 1, 0.3, 5.0, -17, -9, OCHRE2);
    roof(-9, 1, -17, -9, 5.0, 2.6, SLATE, true);
    for (const u of [-6.5, -3.5, -0.5]) { win(u, -9, 1.0, 1.2, 1.4, 1); }
    win(-4, -9, 0.8, 0.7, 4.1, 1);
    g.box(L(-2, 7.4, -13), 0.6, 1.6, 0.6, [0.2, 0.2, 0.2]);                   // chimney
    // forecourt tarmac and a strip of grass by the road
    g.box(L(1, -0.6, 9.5), 44, 1.3, 7.5, ASPH);   // thick, so it meets the ground where it falls away
    // the Qstar price sign by the road: post, red board (lettering is a texture), little roof
    g.box(L(13.5, 3.6, 10.8), 0.25, 7.2, 0.25, RED);
    g.box(L(13.5, 4.6, 10.8), 1.9, 4.2, 0.35, RED);
    g.box(L(13.5, 6.8, 10.8), 2.1, 0.12, 0.5, [0.9, 0.9, 0.9]);
    // flagpoles with Qstar flags
    const flags = [[16.5, 11.5], [18.5, 11.8], [20.5, 12.1]];
    for (const [u, v] of flags) g.cyl(L(u, 0, v), 0.07, 0.05, 9, 6, WHITE);
    // outdoor seating with parasols under string lights
    for (let k = 0; k < 3; k++) {
      const u = -26 + k * 3.2, v = 3 + (k % 2) * 1.6;
      g.box(L(u, 0.72, v), 1.8, 0.06, 0.8, [0.55, 0.4, 0.26]);
      for (const sv of [-1, 1]) g.box(L(u, 0.42, v + sv * 0.7), 1.8, 0.05, 0.28, [0.55, 0.4, 0.26]);
      g.cyl(L(u, 0, v), 0.04, 0.04, 2.3, 6, WHITE);
      g.cyl(L(u, 2.0, v), 1.5, 0.08, 0.45, 12, k % 2 ? [0.9, 0.9, 0.86] : [0.25, 0.45, 0.3]);
    }
    for (const u of [-29, -19]) g.cyl(L(u, 0, 1.5), 0.05, 0.05, 2.8, 6, [0.3, 0.3, 0.3]);
    // the fika table by the entrance, with a plate
    g.box(L(-7.2, 0.72, 8.6), 0.9, 0.05, 0.7, WHITE);
    for (const [a, bb] of [[-0.4, -0.3], [0.4, -0.3], [-0.4, 0.3], [0.4, 0.3]]) g.box(L(-7.2 + a, 0.36, 8.6 + bb), 0.04, 0.72, 0.04, WHITE);
    g.cyl(L(-7.2, 0.75, 8.6), 0.2, 0.2, 0.02, 12, [0.97, 0.97, 0.95]);
    const mesh = ENG.mesh(g);

    // ---------- signs: lettering as textures on quads ----------
    function texQuad(canvas, pts, back) {
      const G = new Geo();
      const P = pts.map(([u, y, v]) => apply(L(u, y, v)));
      G.quad(P[0], P[1], P[2], P[3], [1, 1, 1], [[0, 1], [1, 1], [1, 0], [0, 0]]);
      if (back) G.quad(P[1], P[0], P[3], P[2], [1, 1, 1], [[0, 1], [1, 1], [1, 0], [0, 0]]);
      return { ms: ENG.mesh(G), tex: ENG.modelTex(canvas) };
    }
    const cv = (w, h, fn) => { const c2 = document.createElement('canvas'); c2.width = w; c2.height = h; fn(c2.getContext('2d'), w, h); return c2; };
    const signs = [];
    // ICA To Go Tannåker on the gable
    signs.push(texQuad(cv(512, 128, (x, w, h) => {
      x.fillStyle = '#222'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#e3000b'; x.font = 'italic 900 92px Arial'; x.textBaseline = 'middle'; x.fillText('ICA', 18, h / 2 + 4);
      x.fillStyle = '#fff'; x.font = '700 40px Arial'; x.fillText('To Go', 205, h / 2 - 16); x.font = '600 34px Arial'; x.fillText('Tannåker', 205, h / 2 + 26);
    }), [[-16.8, 3.0, 7.08], [-9.2, 3.0, 7.08], [-9.2, 4.9, 7.08], [-16.8, 4.9, 7.08]]));
    // the two red posters on the front
    for (const [u, txt] of [[-3.5, ['Välkommen till', 'vår ToGo-butik']], [1.2, ['Här är det öppet', 'nästan jämt']]]) {
      signs.push(texQuad(cv(256, 128, (x, w, h) => {
        x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
        x.fillStyle = '#d2122e'; x.fillRect(8, 8, w - 16, h - 16);
        x.fillStyle = '#ffd6dc'; x.beginPath(); x.ellipse(w * 0.8, h * 0.5, 60, 52, 0, 0, 7); x.fill();
        x.fillStyle = '#fff'; x.font = '700 24px Arial'; x.textBaseline = 'middle'; x.fillText(txt[0], 20, h / 2 - 16); x.fillText(txt[1], 20, h / 2 + 16);
      }), [[u - 1.6, 1.2, 5.06], [u + 1.6, 1.2, 5.06], [u + 1.6, 2.8, 5.06], [u - 1.6, 2.8, 5.06]]));
    }
    // QSTAR on the canopy fascia
    const qstar = (x, w, h) => {
      x.fillStyle = '#e1251b'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#ffd200'; x.font = 'italic 900 ' + Math.round(h * 0.78) + 'px Arial'; x.textBaseline = 'middle'; x.textAlign = 'center';
      x.fillText('QSTAR', w / 2, h / 2 + 2);
    };
    signs.push(texQuad(cv(512, 64, qstar), [[3, 3.6, 9.06], [10, 3.6, 9.06], [10, 4.2, 9.06], [3, 4.2, 9.06]]));
    // the price sign, both sides
    const pylon = cv(256, 512, (x, w, h) => {
      x.fillStyle = '#e1251b'; x.fillRect(0, 0, w, h);
      x.strokeStyle = '#ffd200'; x.lineWidth = 26; x.beginPath(); x.arc(w / 2, 120, 72, 0, 7); x.stroke();
      x.beginPath(); x.moveTo(w / 2 + 20, 150); x.lineTo(w / 2 + 82, 214); x.stroke();
      x.fillStyle = '#ffd200'; x.font = 'italic 900 70px Arial'; x.textAlign = 'center'; x.fillText('STAR', w / 2, 278);
      x.fillStyle = '#2a63c9'; x.fillRect(22, 300, 98, 40); x.fillRect(136, 300, 98, 40);
      x.fillStyle = '#fff'; x.font = '700 24px Arial'; x.fillText('pump', 71, 328); x.fillText('Bilisten', 185, 328);
      x.fillStyle = '#111'; x.fillRect(18, 380, w - 36, 100);
      x.fillStyle = '#ff7a1a'; x.font = '700 76px monospace'; x.fillText('17.09', w / 2, 456);
    });
    signs.push(texQuad(pylon, [[12.6, 2.55, 11.0], [14.4, 2.55, 11.0], [14.4, 6.65, 11.0], [12.6, 6.65, 11.0]]));
    signs.push(texQuad(pylon, [[14.4, 2.55, 10.6], [12.6, 2.55, 10.6], [12.6, 6.65, 10.6], [14.4, 6.65, 10.6]]));

    // flags: red cloth, waving a little (drawn unlit-free as simple boxes each frame)
    const flagMs = (() => { const G = new Geo(); G.box(M4.T(0.75, 0, 0), 1.5, 2.2, 0.03, [0.86, 0.12, 0.1]); G.box(M4.T(0.75, 0.3, 0.02), 0.6, 0.6, 0.01, [1, 0.82, 0.1]); return ENG.mesh(G); })();
    // string lights between the poles over the seating
    const bulbs = [];
    for (let k = 0; k <= 16; k++) { const t = k / 16; bulbs.push(apply(L(-29 + t * 10, 2.75 - Math.sin(t * Math.PI) * 0.5, 1.5))); }

    const colliders = [];
    const col = (u0, u1, v0, v1, h, type) => {
      const [cx, cz] = W((u0 + u1) / 2, (v0 + v1) / 2);
      colliders.push({ x: cx, z: cz, c, s, hw: (u1 - u0) / 2 + 0.75, hd: (v1 - v0) / 2 + 0.75, type: type || 'shop', w: u1 - u0, d: v1 - v0, h });
    };
    col(-16, 14, -5, 5, 5.7); col(-18, -8, -5, 7, 6); col(14, 23, -6, 4, 7.4); col(-9, 1, -17, -9, 7.6, 'house');

    const FIKA = W(-7.2, 8.6);
    const st = { fikaCd: 0 };
    function update(dt, elk, say, AUD) {
      st.fikaCd = Math.max(0, st.fikaCd - dt);
      if (st.fikaCd <= 0 && Math.hypot(elk.x - FIKA[0], elk.z - FIKA[1]) < 2.6) {
        st.fikaCd = 75;
        elk.fikaT = 14;
        AUD && AUD.fika && AUD.fika();
        say('Fika från ICA To Go i Tannåker! En nybakad kanelbulle: 14 s turbogalopp och obegränsad ork. (Ingen ringer polisen för det här.)', 3600);
      }
    }
    function draw(eye, shadow, bun) {
      if (Math.hypot(eye[0] - X, eye[2] - Z) > 1100) return;
      ENG.draw(mesh, M4.id(), 0);
      const tt = performance.now() / 1000;
      for (let i = 0; i < flags.length; i++) {
        const [u, v] = flags[i];
        ENG.draw(flagMs, M4.ch(L(u, 7.6, v), M4.RY(0.3 + Math.sin(tt * 1.7 + i) * 0.25)), 0);
      }
      if (shadow) return;
      for (const sg of signs) { ENG.bindModelTex(sg.tex); ENG.draw(sg.ms, M4.id(), 6); }
      if (bun && st.fikaCd <= 0) ENG.draw(bun, M4.ch(L(-7.2, 0.8, 8.6), M4.RY(tt * 0.6), M4.S(0.6, 0.6, 0.6)), 0);
      if (Math.hypot(eye[0] - X, eye[2] - Z) < 300) for (const p of bulbs) ENG.glow(p[0], p[1], p[2], ENG.xmas ? 0.22 : 0.12, 1, 0.8, 0.45);
    }
    return { draw, update, colliders, at: [X, Z], fika: FIKA };
  }
  return { build };
})();
