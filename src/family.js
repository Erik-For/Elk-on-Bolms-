// The family at Hjärtsvik / Hjärtstorp.
//   Urban & Lisa (grandparents) live in the big house down by the lake (house 2). Urban is handled in barn.js,
//   except his food-shopping trips in the Kia to ICA To Go in Tannåker, which are run here with the other cars.
//   Their children: Åsa (married to Oskar; sons Vidar and Jonathan) lives in the upper house by the barn (house 10);
//   Gösta (lives with Yvonne; children Elin, Alva and Erik) hangs around both houses.
//   Everyone bikes up and down between the houses and leaves the bikes lying on the ground in front of them.
//   Oskar rides his mountain bike through the terrain, Åsa runs all the way to Perstorp and back, Gösta takes the boat out
//   and sometimes swims with Yvonne, who swims around the small island. The kids fight with tree swords, drive a toy
//   tractor, shoot at the soft-air range, fish from the shore, play in the woods and bike around.
const FAMILY = (() => {
  function create(ENG, opts) {
    const { F, hAt, inBuilding, say, boat } = opts;
    const U = opts.urban || null;   // Urban's state from barn.js (for his shopping trips in the Kia)
    const deckY = opts.deckY || (() => null);
    const S = F.spots;
    let seed = 4242;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const pick = a => a[Math.floor(rnd() * a.length)];

    // ---------- meshes ----------
    const SKIN = [0.93, 0.77, 0.65];
    function bikeGeo(frame, fat) {
      const g = new Geo(), BLK = [0.07, 0.07, 0.08];
      const tw = fat ? 0.07 : 0.04;
      for (const z of [-0.52, 0.52]) {
        for (let k = 0; k < 12; k++) {
          const a0 = k / 12 * Math.PI * 2, a1 = (k + 1) / 12 * Math.PI * 2;
          const p0 = [0.34 + Math.sin(a0) * 0.33, z + Math.cos(a0) * 0.33], p1 = [0.34 + Math.sin(a1) * 0.33, z + Math.cos(a1) * 0.33];
          const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
          g.box(M4.ch(M4.T(0, (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2), M4.RX(-Math.atan2(p1[0] - p0[0], p1[1] - p0[1]))), tw, tw, L + 0.02, BLK);
        }
      }
      g.box(M4.ch(M4.T(0, 0.55, -0.05), M4.RX(0.25)), 0.045, 0.045, 0.95, frame);
      g.box(M4.ch(M4.T(0, 0.55, -0.28), M4.RX(-0.5)), 0.045, 0.5, 0.045, frame);
      g.box(M4.T(0, 0.86, -0.3), 0.16, 0.05, 0.24, BLK);
      g.box(M4.ch(M4.T(0, 0.62, 0.42), M4.RX(0.3)), 0.045, 0.6, 0.045, frame);
      g.box(M4.T(0, 0.95, 0.5), fat ? 0.66 : 0.52, 0.04, 0.04, BLK);
      return ENG.mesh(g);
    }
    const BIKES = [[0.75, 0.12, 0.12], [0.15, 0.35, 0.75], [0.12, 0.5, 0.3], [0.85, 0.75, 0.15], [0.6, 0.2, 0.6], [0.85, 0.85, 0.85]].map(c => bikeGeo(c, false));
    const kidBike = bikeGeo([0.95, 0.4, 0.6], false);
    const mtb = bikeGeo([0.95, 0.45, 0.08], true);
    const tt = new Geo();   // toy pedal tractor
    tt.box(M4.T(0, 0.38, 0.25), 0.36, 0.3, 0.6, [0.15, 0.55, 0.2]);
    tt.box(M4.T(0, 0.32, -0.25), 0.4, 0.14, 0.45, [0.15, 0.55, 0.2]);
    tt.box(M4.T(0, 0.46, -0.32), 0.26, 0.05, 0.24, [0.95, 0.8, 0.15]);
    for (const s of [-1, 1]) {
      tt.cyl(M4.ch(M4.T(s * 0.22, 0.25, -0.3), M4.RZ(-Math.PI / 2 * s)), 0.25, 0.25, 0.1, 10, [0.1, 0.1, 0.1]);
      tt.cyl(M4.ch(M4.T(s * 0.18, 0.14, 0.4), M4.RZ(-Math.PI / 2 * s)), 0.14, 0.14, 0.08, 8, [0.1, 0.1, 0.1]);
    }
    tt.cyl(M4.ch(M4.T(0, 0.5, 0.0), M4.RX(-0.6)), 0.02, 0.02, 0.3, 5, [0.1, 0.1, 0.1]);
    tt.cyl(M4.ch(M4.T(0, 0.72, 0.17), M4.RX(-0.6)), 0.12, 0.12, 0.02, 8, [0.1, 0.1, 0.1]);
    const toyTractor = ENG.mesh(tt);
    const sg = new Geo(); sg.box(M4.T(0, 0, 0.35), 0.05, 0.05, 0.8, [0.45, 0.32, 0.2]); sg.box(M4.T(0, 0, 0.05), 0.2, 0.04, 0.04, [0.45, 0.32, 0.2]);
    const sword = ENG.mesh(sg);
    const gg = new Geo(); gg.box(M4.T(0, 0, 0.25), 0.06, 0.1, 0.6, [0.12, 0.12, 0.13]); gg.box(M4.T(0, -0.08, 0.1), 0.05, 0.14, 0.06, [0.12, 0.12, 0.13]);
    const gun = ENG.mesh(gg);
    const rg = new Geo(); rg.box(M4.T(0, 0, 1.2), 0.03, 0.03, 2.4, [0.25, 0.2, 0.15]);
    const rod = ENG.mesh(rg);
    const lg = new Geo(); lg.box(M4.T(0, -0.5, 0), 0.01, 1, 0.01, [0.9, 0.9, 0.9]);
    const line = ENG.mesh(lg);
    const tg = new Geo();
    for (let k = 0; k < 3; k++) {
      const x = (k - 1) * 1.6;
      tg.box(M4.T(x, 0.5, 0), 0.06, 1.0, 0.06, [0.45, 0.32, 0.2]);
      tg.cyl(M4.ch(M4.T(x, 1.2, 0), M4.RX(Math.PI / 2)), 0.35, 0.35, 0.04, 12, [0.95, 0.95, 0.92]);
      tg.cyl(M4.ch(M4.T(x, 1.2, 0.01), M4.RX(Math.PI / 2)), 0.24, 0.24, 0.04, 12, [0.85, 0.15, 0.12]);
      tg.cyl(M4.ch(M4.T(x, 1.2, 0.02), M4.RX(Math.PI / 2)), 0.12, 0.12, 0.04, 12, [0.95, 0.95, 0.92]);
    }
    const targets = ENG.mesh(tg);

    // ---------- people ----------
    const C = (shirt, trousers, hair, extra) => Object.assign({ shirt, trousers, hair, hairStyle: 'short' }, extra || {});
    const P = [
      { name: 'Lisa', home: 'lower', s: 0.97, c: C([0.72, 0.07, 0.08], [0.2, 0.24, 0.36], [0.75, 0.74, 0.72], { female: true, hairStyle: 'long' }),
        lines: ['"Nämen, en älg i trädgården! Ät inte upp mina pelargoner nu."', '"Har du sett mina pelargoner? De har övervintrat i köksfönstret och blommar som aldrig förr."', '"Urban är väl ute och cyklar igen, tror jag."', '"Vill du ha en kopp kaffe? Nej, just det, älgar dricker ju inte kaffe."'] },
      { name: 'Gösta', home: 'lower', s: 1.02, c: C([0.16, 0.2, 0.35], [0.25, 0.25, 0.28], [0.35, 0.25, 0.18], { beard: [0.35, 0.25, 0.18] }),
        lines: ['"Tjena älgen! Jag ska nog ta ut båten en sväng sen."', '"Härligt i sjön idag. Yvonne är ute och simmar igen."', '"Har du sett ungarna? De är säkert med Vidar och Jonathan."', '"Har du sett Coronet 32:an som ligger vid bojen norr om Ängaberget? Simma ut och ta en tur, vettja!"'] },
      { name: 'Yvonne', home: 'lower', s: 0.95, c: C([0.15, 0.6, 0.65], [0.2, 0.25, 0.4], [0.55, 0.35, 0.2], { female: true, hairStyle: 'long' }),
        lines: ['"Hej! Jag simmar runt ön varje dag. Du borde testa!"', '"Vattnet är inte kallt, bara lite friskt."', '"Gösta! Det står en älg här!"'] },
      { name: 'Åsa', home: 'upper', s: 0.96, c: C([0.9, 0.35, 0.55], [0.12, 0.12, 0.14], [0.6, 0.42, 0.22], { female: true, hairStyle: 'pony', sleeves: 'short', shoes: [0.95, 0.95, 0.95] }),
        lines: ['"Hej! Jag ska ut och springa, upp till Perstorp och tillbaka."', '"Vidar! Jonathan! Ni skjuter inte på älgen!"', '"En mil idag. Hänger du med?"'] },
      { name: 'Oskar', home: 'upper', s: 1.03, c: C([0.95, 0.5, 0.1], [0.1, 0.1, 0.12], [0.3, 0.22, 0.15], { helmet: [0.95, 0.95, 0.95], sleeves: 'short', shoes: [0.15, 0.15, 0.17] }),
        lines: ['"Akta, här kommer jag på mountainbiken!"', '"Det finns en grym stig genom skogen bakom ladan."', '"Snygga horn du har, älgen."'] },
      { name: 'Vidar', home: 'upper', s: 0.99, kid: true, c: C([0.2, 0.45, 0.85], [0.25, 0.3, 0.45], [0.75, 0.6, 0.3], { sleeves: 'short' }),
        lines: ['"En älg! Jonathan, kolla!"', '"En garde! Ska vi fäktas med pinnsvärd?"', '"Jag träffade mitt i prick tre gånger!"'] },
      { name: 'Jonathan', home: 'upper', s: 0.97, kid: true, c: C([0.9, 0.25, 0.2], [0.25, 0.3, 0.45], [0.7, 0.55, 0.28]),
        lines: ['"Får jag rida på dig, älgen?"', '"Brum brum! Såg du min traktor?"', '"Vidar vinner alltid när vi fäktas."'] },
      { name: 'Elin', home: 'lower', s: 0.95, kid: true, c: C([0.7, 0.3, 0.75], [0.3, 0.3, 0.4], [0.5, 0.33, 0.18], { female: true, hairStyle: 'long', sleeves: 'short' }),
        lines: ['"Schh, du skrämmer fisken!"', '"Hej älgen! Gillar du abborre?"', '"Vi ska leka i skogen sen."'] },
      { name: 'Alva', home: 'lower', s: 0.94, kid: true, c: C([0.95, 0.75, 0.2], [0.2, 0.35, 0.3], [0.62, 0.45, 0.22], { female: true, hairStyle: 'pony', sleeves: 'short', shorts: true }),
        lines: ['"Titta, en älg! Pappa, en älg!"', '"Jag fick en så här stor fisk!"', '"Får jag klappa dig?"'] },
      { name: 'Erik', home: 'lower', s: 0.98, kid: true, c: C([0.3, 0.7, 0.4], [0.25, 0.3, 0.45], [0.8, 0.68, 0.35], { shorts: true, sleeves: 'short' }),
        lines: ['"Älg! Älg! ÄLG!"', '"Jag vill också köra traktorn!"', '"Vart ska du, älgen?"'] },
    ].map((p, i) => {
      const m = { hm: HUMAN.make(p.c) };
      const home = p.home === 'lower' ? S.lowerYard : S.upperYard;
      const a = Object.assign(p, m, { x: home[0] + (rnd() - 0.5) * 8, z: home[1] + (rnd() - 0.5) * 8, h: rnd() * 6.28, y: 0,
        q: [], act: 'stand', mode: 'walk', ph: rnd() * 6, talkCd: 0, bike: BIKES[i % BIKES.length], waitElk: 0 });
      if (a.name === 'Oskar') a.ownBike = mtb;
      return a;
    });
    const byName = n => P.find(p => p.name === n);
    const KIDS = P.filter(p => p.kid);

    // bikes lying about in front of the houses
    const dropped = [];
    function dropBike(mesh, x, z) { dropped.push({ mesh, x: x + (rnd() - 0.5) * 6, z: z + (rnd() - 0.5) * 5, h: rnd() * 6.28, side: rnd() < 0.5 ? 1 : -1 }); }
    function takeBike(x, z) {
      let bi = -1, bd = 25;
      dropped.forEach((b, i) => { const d = Math.hypot(b.x - x, b.z - z); if (d < bd) { bd = d; bi = i; } });
      if (bi >= 0) dropped.splice(bi, 1);
    }
    for (let k = 0; k < 3; k++) dropBike(BIKES[k], S.lowerYard[0], S.lowerYard[1]);
    for (let k = 3; k < 6; k++) dropBike(BIKES[k], S.upperYard[0], S.upperYard[1]);
    dropBike(kidBike, S.upperYard[0], S.upperYard[1]);
    const toy = { x: S.toyTractor[0], z: S.toyTractor[1], h: 0, driver: null };

    // ---------- movement helpers ----------
    const area = (x, z) => Math.hypot(x - S.lowerYard[0], z - S.lowerYard[1]) < Math.hypot(x - S.upperYard[0], z - S.upperYard[1]) ? 'lower' : 'upper';
    const BP = F.bikePath;
    function travel(a, x, z, mode) {
      const from = area(a.x, a.z), to = area(x, z);
      if (from !== to && Math.hypot(x - a.x, z - a.z) > 90) {
        const yard = from === 'lower' ? S.lowerYard : S.upperYard;
        const path = from === 'lower' ? BP.slice() : BP.slice().reverse();
        a.q.push({ t: 'walk', x: yard[0] + (rnd() - 0.5) * 4, z: yard[1] + (rnd() - 0.5) * 4, mode: a.kid ? 'run' : 'walk' });
        a.q.push({ t: 'fn', f: () => takeBike(a.x, a.z) });
        a.q.push({ t: 'path', road: true, pts: path, mode: 'bike', bike: a.ownBike && a.name !== 'Oskar' ? a.ownBike : a.bike });
        a.q.push({ t: 'fn', f: () => dropBike(a.kid ? kidBike : a.bike, a.x, a.z) });
      }
      a.q.push({ t: 'walk', x, z, mode: mode || (a.kid ? 'run' : 'walk') });
    }
    const SPEED = { walk: 1.3, run: 3.0, jog: 4.95, bike: 5.2, mtb: 6.5, swim: 1.2, toy: 2.2 };
    // Walk (or bike, jog…) towards a point. Everyone keeps right: on a road path (onRoad) they keep to the right-hand
    // side, and whenever they meet someone they step further right (and walkers wait on the verge for cars).
    function stepToward(a, x, z, sp, dt, onRoad) {
      const dx = x - a.x, dz = z - a.z, L = Math.hypot(dx, dz);
      const kind = a.mode === 'bike' || a.mode === 'mtb' ? 'bike' : 'ped';
      const hTo = Math.atan2(dx, dz);
      const adv = TRAFFIC.advise('p' + a.name, a.x, a.z, hTo, kind, !!onRoad);
      TRAFFIC.report('p' + a.name, a.x, a.z, a.h, L > 0.25 ? sp : 0, kind);
      // the lane is held as a sideways offset from the straight line to the target (road followers keep it from one
      // path point to the next; others drift back onto their line as they arrive)
      a.lane = TRAFFIC.ease(a.lane || 0, onRoad || L > 3 ? adv.off : 0, dt, 2.2);
      if (L < 0.25 + (onRoad ? Math.abs(a.lane) : 0)) return true;
      const rx = -dz / L, rz = dx / L;
      const tx = x + rx * a.lane - a.x, tz = z + rz * a.lane - a.z, TL = Math.hypot(tx, tz) || 1;
      const st = Math.min(L, sp * adv.slow * dt);
      a.x += tx / TL * st; a.z += tz / TL * st;
      let dh = Math.atan2(dx, dz) - a.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      a.h += dh * Math.min(1, dt * 8);
      return Math.hypot(x + rx * a.lane - a.x, z + rz * a.lane - a.z) < 0.25 || L - st < 0.25;
    }

    // ---------- what everyone does ----------
    function wander(a, c, r, dur, mode) {
      const n = Math.max(1, Math.round(dur / 9));
      for (let k = 0; k < n; k++) {
        for (let tries = 0; tries < 8; tries++) {
          const an = rnd() * 6.28, rr = r * (0.3 + rnd() * 0.7);
          const x = c[0] + Math.cos(an) * rr, z = c[1] + Math.sin(an) * rr;
          if (!inBuilding(x, z) && hAt(x, z) > 0.3) { a.q.push({ t: 'walk', x, z, mode: mode || 'walk' }); break; }
        }
        a.q.push({ t: 'do', act: 'stand', dur: 2 + rnd() * 6 });
      }
    }
    function adultPlan(a) {
      const lower = S.lowerYard, upper = S.upperYard;
      const yard = a.home === 'lower' ? lower : upper, other = a.home === 'lower' ? upper : lower;
      const r = rnd();
      if (a.name === 'Lisa') {
        if (r < 0.7) { travel(a, yard[0], yard[1]); wander(a, yard, 14, 50); }
        else { travel(a, other[0], other[1]); wander(a, other, 12, 40); }
      } else if (a.name === 'Yvonne') {
        const g = byName('Gösta');
        if (r < 0.55 && F.swim.length) { swimTrip(a); if (g.q.length === 0 && rnd() < 0.5) { g.q = []; swimTrip(g, true); } }
        else { travel(a, yard[0], yard[1]); wander(a, yard, 14, 45); }
      } else if (a.name === 'Gösta') {
        if (r < 0.35 && boat && boat.npcAvailable()) boatTrip(a);
        else if (r < 0.6) { travel(a, other[0], other[1]); wander(a, other, 14, 40); }
        else { travel(a, lower[0], lower[1]); wander(a, lower, 14, 45); }
      } else if (a.name === 'Åsa') {
        if (r < 0.6 && F.run.length > 2) {
          travel(a, F.run[0][0], F.run[0][1]);
          const out = F.run;   // all the way to Perstorp, then back
          a.q.push({ t: 'path', road: true, pts: out, mode: 'jog' });
          a.q.push({ t: 'path', road: true, pts: out.slice().reverse(), mode: 'jog' });
          a.q.push({ t: 'do', act: 'stretch', dur: 8 });
        } else { travel(a, upper[0], upper[1]); wander(a, upper, 14, 45); }
      } else if (a.name === 'Oskar') {
        if (r < 0.6 && F.mtb.length > 2) {
          travel(a, F.mtb[0][0], F.mtb[0][1]);
          a.q.push({ t: 'path', pts: rnd() < 0.5 ? F.mtb : F.mtb.slice().reverse(), mode: 'mtb' });
        } else { travel(a, upper[0], upper[1]); wander(a, upper, 14, 45); }
      }
    }
    function swimTrip(a, follow) {
      const R = F.swim;
      let k0 = 0, bd = 1e9;
      R.forEach((p, i) => { const d = Math.hypot(p[0] - S.fish[0], p[1] - S.fish[1]); if (d < bd) { bd = d; k0 = i; } });
      travel(a, S.fish[0] + (follow ? 2 : 0), S.fish[1]);
      const ring = [];
      const laps = 1 + (rnd() < 0.3 ? 1 : 0);
      for (let k = 0; k <= R.length * laps; k++) ring.push(R[(k0 + k) % R.length]);
      a.q.push({ t: 'path', pts: [S.fish].concat(ring, [S.fish]), mode: 'swim', off: follow ? -3 : 0 });
      a.q.push({ t: 'do', act: 'stand', dur: 10 });
    }
    function boatTrip(a) {
      travel(a, S.fish[0], S.fish[1]);
      a.q.push({ t: 'boat' });
    }
    // kids: a little director picks a game every minute or so
    let kidsT = 2;
    function kidsPlan() {
      const opts = ['sword', 'toy', 'range', 'fish', 'woods', 'bike'];
      const vj = [byName('Vidar'), byName('Jonathan')];
      const cous = [byName('Elin'), byName('Alva'), byName('Erik')];
      const actA = pick(opts);
      const together = rnd() < 0.55;
      const actB = together ? actA : pick(['fish', 'woods', 'bike', 'sword']);
      assign(vj, actA);
      assign(cous, actB);
    }
    function assign(group, act) {
      group.forEach((k, i) => {
        k.q = []; k.act = 'stand';
        if (toy.driver === k) toy.driver = null;
        if (act === 'sword') {
          const c = S.sword, side = i % 2 ? 1 : -1, row = Math.floor(i / 2) * 2.5;
          travel(k, c[0] + side * 0.9, c[1] + row);
          k.q.push({ t: 'do', act: 'sword', dur: 55, face: [c[0] - side * 3, c[1] + row] });
        } else if (act === 'toy') {
          const c = S.toyTractor;
          travel(k, c[0] + i * 1.5, c[1] + 2);
          if (i === 0) k.q.push({ t: 'toy', dur: 55 });
          else k.q.push({ t: 'chase', dur: 55, lag: i * 1.6 });
        } else if (act === 'range') {
          const c = S.range;
          travel(k, c[0] + (i - 1) * 1.2, c[1]);
          k.q.push({ t: 'do', act: 'aim', dur: 55, face: S.targets });
        } else if (act === 'fish') {
          const c = S.fish;
          travel(k, c[0] + (rnd() - 0.5) * 3, c[1] + (i - 1) * 2.2);
          k.q.push({ t: 'do', act: 'fish', dur: 60, face: [c[0] - 10, c[1] + (i - 1) * 2.2] });
        } else if (act === 'woods') {
          for (let n = 0; n < 4; n++) { const w = pick(S.woods); k.q.push({ t: 'walk', x: w[0] + (rnd() - 0.5) * 10, z: w[1] + (rnd() - 0.5) * 10, mode: 'run' }); k.q.push({ t: 'do', act: 'stand', dur: 3 + rnd() * 6 }); }
        } else {
          const other = area(k.x, k.z) === 'lower' ? S.upperYard : S.lowerYard;
          travel(k, other[0], other[1]);
          wander(k, other, 10, 20, 'run');
        }
      });
    }

    // ---------- the family's cars ----------
    // Ford (red, Åsa & Oskar), Volvo XC90 in ocean-race blue (Gösta), Kia EV6 in black (Urban & Lisa).
    function carMesh(kind) {
      const g = new Geo();
      const GLASS = [0.10, 0.13, 0.16], TYRE = [0.06, 0.06, 0.06], RIM = [0.62, 0.63, 0.65], CHROME = [0.75, 0.76, 0.78];
      const spec = {
        ford:  { col: [0.68, 0.07, 0.06], L: 4.6, W: 1.82, bodyH: 0.72, y0: 0.32, cab: [-1.7, 0.8], cabH: 0.62, slope: 0.25 },
        volvo: { col: [0.17, 0.31, 0.42], L: 4.95, W: 1.96, bodyH: 0.86, y0: 0.42, cab: [-2.15, 0.95], cabH: 0.72, slope: 0.12, rails: true },
        kia:   { col: [0.05, 0.05, 0.06], L: 4.68, W: 1.88, bodyH: 0.66, y0: 0.36, cab: [-1.55, 0.75], cabH: 0.58, slope: 0.55, strip: true },
      }[kind];
      const { col, L, W, bodyH, y0, cab, cabH, slope } = spec;
      g.box(M4.T(0, y0 + bodyH / 2, 0), W, bodyH, L, col);                               // body
      g.box(M4.T(0, y0 + 0.08, L / 2 - 0.05), W * 0.96, 0.18, 0.12, [0.12, 0.12, 0.13]);  // front bumper
      g.box(M4.T(0, y0 + 0.08, -L / 2 + 0.05), W * 0.96, 0.18, 0.12, [0.12, 0.12, 0.13]);
      const cl = cab[1] - cab[0], cz = (cab[0] + cab[1]) / 2, cy = y0 + bodyH + cabH / 2;
      g.box(M4.T(0, cy, cz), W * 0.9, cabH, cl, col);                                     // cabin
      g.box(M4.T(0, cy + 0.02, cz), W * 0.92, cabH * 0.7, cl * 0.96, GLASS);              // side windows band
      g.box(M4.ch(M4.T(0, cy, cab[1] + 0.25), M4.RX(0.9)), W * 0.86, 0.05, cabH * 1.25, GLASS);   // windscreen
      g.box(M4.ch(M4.T(0, cy - 0.02, cab[0] - 0.12 * (1 + slope * 3)), M4.RX(-0.4 - slope)), W * 0.84, 0.05, cabH * 1.1, GLASS); // rear window
      g.box(M4.T(0, y0 + bodyH + cabH + 0.01, cz), W * 0.86, 0.04, cl * 0.9, col);        // roof
      if (spec.rails) for (const sx of [-1, 1]) g.box(M4.T(sx * W * 0.38, y0 + bodyH + cabH + 0.07, cz), 0.05, 0.05, cl * 0.85, CHROME);
      for (const sx of [-1, 1]) {
        g.box(M4.T(sx * W * 0.33, y0 + bodyH - 0.12, L / 2 + 0.005), 0.36, 0.1, 0.02, [0.95, 0.95, 0.9]);      // headlights
        if (!spec.strip) g.box(M4.T(sx * W * 0.38, y0 + bodyH - 0.1, -L / 2 - 0.005), 0.26, 0.14, 0.02, [0.8, 0.08, 0.06]);
        for (const wz of [L * 0.32, -L * 0.32]) {
          g.cyl(M4.ch(M4.T(sx * (W / 2 - 0.1), 0.36, wz), M4.RZ(Math.PI / 2)), 0.36, 0.36, 0.24, 12, TYRE);
          g.cyl(M4.ch(M4.T(sx * (W / 2 - 0.09), 0.36, wz), M4.RZ(Math.PI / 2)), 0.22, 0.22, 0.26, 8, RIM);
        }
      }
      if (spec.strip) g.box(M4.T(0, y0 + bodyH - 0.1, -L / 2 - 0.005), W * 0.9, 0.06, 0.02, [0.85, 0.06, 0.06]);   // EV6 light bar
      if (kind === 'volvo') g.box(M4.T(0, y0 + bodyH - 0.25, L / 2 + 0.01), 0.9, 0.3, 0.02, [0.1, 0.1, 0.12]);   // big grille
      return ENG.mesh(g);
    }
    const sbg = new Geo();
    sbg.sph(M4.S(0.28, 0.04, 1.15), 1, 10, 4, [0.96, 0.94, 0.86]);
    sbg.box(M4.T(0, 0.04, 0), 0.03, 0.01, 2.1, [0.95, 0.55, 0.1]);
    const surfboard = ENG.mesh(sbg);
    const SURF_AT = F.surfStop || S.upperYard;
    const CARS = ['ford', 'volvo', 'kia'].map(k => {
      const c = F.cars[k];
      return { kind: k, mesh: carMesh(k), park: c, x: c.x, z: c.z, h: c.h, y: Math.max(0.2, hAt(c.x, c.z)), state: 'parked', t: 120 + rnd() * 400,
        drivers: { ford: ['Åsa', 'Oskar'], volvo: ['Gösta'], kia: ['Lisa'] }[k], board: false, label: { ford: 'den röda Forden', volvo: 'den blå Volvo XC90:n', kia: 'den svarta Kia EV6:an' }[k] };
    });
    let boardHome = true;   // the surfboard leans against house 10 unless it is out on a roof
    const routeLen = pts => { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return c; };
    function startTrip(car, errand) {
      const surf = !errand && boardHome && car.kind !== 'kia' && rnd() < 0.5;
      car.errand = errand || null;
      const pts = [[car.x, car.z]].concat(surf ? F.carRoutes.surf : F.carRoutes.out);
      car.path = pts; car.cum = routeLen(pts); car.d = 0; car.dir = 1; car.surf = surf; car.stopped = false;
      car.state = 'out'; car.v = 0;
      car.away = surf ? 900 + rnd() * 900 : errand === 'food' ? 200 + rnd() * 160 : 180 + rnd() * 240;    // surf in Halmstad: hours in real life, a long while here
      if (surf) {   // where along the route is the stop at house 10?
        let bi = 0, bd = 1e9;
        pts.forEach((p, i) => { const dd = Math.hypot(p[0] - SURF_AT[0], p[1] - SURF_AT[1]); if (dd < bd && i < pts.length / 2) { bd = dd; bi = i; } });
        car.stopD = car.cum[bi]; car.stopT = 18;
      }
    }
    function carAt(car, d) {
      const P2 = car.path, cum = car.cum;
      d = Math.max(0, Math.min(cum[cum.length - 1], d));
      let i = 1; while (i < P2.length - 1 && cum[i] < d) i++;
      const f = (d - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
      return [P2[i - 1][0] + (P2[i][0] - P2[i - 1][0]) * f, P2[i - 1][1] + (P2[i][1] - P2[i - 1][1]) * f, Math.atan2(P2[i][0] - P2[i - 1][0], P2[i][1] - P2[i - 1][1])];
    }
    function updateCars(dt, elk) {
      for (const car of CARS) {
        if (car.state === 'parked') {
          car.t -= dt;
          // Urban takes the Kia to ICA To Go in Tannåker to buy food (most of the Kia's trips)
          if (car.t <= 0 && car.kind === 'kia' && U && U.state === 'idle' && U.home === 0 && (U.wait || 0) <= 0 && rnd() < 0.7) {
            U.state = 'tocar'; U.atCar = false; U.tx = car.park.x + 2; U.tz = car.park.z + 1;
            car.state = 'waitUrban'; car.t = 150;
            continue;
          }
          if (car.t <= 0) {
            // the owner walks over and gets in
            const who = car.drivers.map(byName).filter(a => a && !a.inCar && a.mode !== 'swim' && a.act !== 'boat');
            if (!who.length) { car.t = 60; continue; }
            const a = pick(who);
            a.q = []; travel(a, car.park.x + 2, car.park.z + 1); a.q.push({ t: 'car', car });
            car.state = 'waiting'; car.driver = a; car.t = 120;
          }
        } else if (car.state === 'waitUrban') {
          car.t -= dt;
          if (U && U.atCar) {
            U.state = 'incar'; U.atCar = false;
            car.driver = { name: 'Urban', urban: true };
            startTrip(car, 'food');
            if (Math.hypot(elk.x - car.x, elk.z - car.z) < 30) say(pick(['Urban: "Jag kör bort till ICA i Tannåker och handlar lite mat. Lisa vill ha färsk potatis."', 'Urban: "Nu ska jag till Tannåker och handla. Behöver du något, älgen? Nej, du har ju äpplena."']), 3600);
          } else if (car.t <= 0) { if (U && U.state === 'tocar') U.state = 'idle'; car.state = 'parked'; car.t = 300; }
        } else if (car.state === 'waiting') {
          car.t -= dt;
          if (car.t <= 0) { car.state = 'parked'; car.t = 300; }
        } else if (car.state === 'out' || car.state === 'back') {
          const total = car.cum[car.cum.length - 1];
          if ((car.stun || 0) > 0) { car.stun -= dt; car.v = 0; }
          // stop at house 10 to load (or unload) the surfboard
          if (car.surf && !car.stopped && ((car.dir > 0 && car.d >= car.stopD) || (car.dir < 0 && car.d <= car.stopD))) {
            car.v = 0; car.stopT -= dt;
            if (car.stopT <= 0) { car.stopped = true; if (car.dir > 0) { car.board = true; boardHome = false; } else { car.board = false; boardHome = true; } }
            continue;
          }
          const [x0, z0] = carAt(car, car.d);
          // brake for the elk
          const ahead = Math.hypot(elk.x - (x0 + Math.sin(car.h) * 6 * car.dir), elk.z - (z0 + Math.cos(car.h) * 6 * car.dir));
          const nearEnds = Math.min(car.d, total - car.d) < 50;
          let target = nearEnds ? 6 : 16;
          if (ahead < 7) { target = 0; if (!car.honked) { car.honked = true; say((car.driver ? car.driver.name : 'Någon') + ' i ' + car.label + ': *tut tut* "Flytta på dig, älgen!"', 2600); } }
          else car.honked = false;
          // traffic: drive on the right, ease over and slow down to meet someone (lane fades out near the driveway)
          const hd = car.dir > 0 ? car.h - (car.oh || 0) : car.h - (car.oh || 0);
          const adv = TRAFFIC.advise('car' + car.kind, x0, z0, hd, 'car', true);
          target *= adv.slow;
          car.v += Math.max(-8 * dt, Math.min(3 * dt, target - car.v));
          car.d += car.dir * car.v * dt;
          const [x, z, h] = carAt(car, car.d);
          const hh = car.dir > 0 ? h : h + Math.PI;
          car.lane = TRAFFIC.ease(car.lane || 0, adv.off * Math.min(1, Math.min(car.d, total - car.d) / 25), dt, 1.4);
          TRAFFIC.report('car' + car.kind, x, z, hh, car.v, 'car');
          car.x = x - Math.cos(hh) * car.lane + (car.ox || 0); car.z = z + Math.sin(hh) * car.lane + (car.oz || 0); car.h = hh + (car.oh || 0);
          const g = Math.max(0.2, hAt(x, z)), dk = deckY(x, z, g + 3);
          car.y = dk !== null ? Math.max(dk, g) : g;
          if (car.dir > 0 && car.d >= total) {
            car.state = 'away'; car.t = car.away;
            // shopping: the Kia stands parked by ICA To Go while Urban is inside (other trips drive on, out of sight)
            // (as an offset, so on the way home it eases back onto the road instead of jumping)
            if (car.errand === 'food') { const px = -Math.cos(car.h) * 4, pz = Math.sin(car.h) * 4; car.ox = (car.ox || 0) + px; car.oz = (car.oz || 0) + pz; car.x += px; car.z += pz; car.y = Math.max(0.2, hAt(car.x, car.z)); }
          }
          if (car.dir < 0 && car.d <= 0) {
            car.state = 'parked'; car.ox = 0; car.oz = 0; car.oh = 0; car.x = car.park.x; car.z = car.park.z; car.h = car.park.h; car.y = Math.max(0.2, hAt(car.x, car.z));
            car.t = 400 + rnd() * 600;
            const a = car.driver;
            if (a && a.urban) {   // Urban is home with the shopping
              if (U) Object.assign(U, { state: 'idle', home: 0, x: car.park.x + 2.2, z: car.park.z + 1, tx: U.homes0 ? U.homes0[0] : car.park.x + 2.2, tz: U.homes0 ? U.homes0[1] : car.park.z + 1, t: 40 + rnd() * 40 });
              if (Math.hypot(elk.x - car.x, elk.z - car.z) < 30) say('Urban: "Hemma igen! Det blev mat för hela veckan från ICA i Tannåker."', 3200);
            } else if (a) { a.inCar = null; a.x = car.park.x + 2.2; a.z = car.park.z + 1; a.q = []; }
            car.driver = null; car.errand = null;
          }
        } else if (car.state === 'away') {
          car.t -= dt;
          if (car.t <= 0) { car.state = 'back'; car.dir = -1; car.stopped = false; car.stopT = 18; car.d = car.cum[car.cum.length - 1]; }
        }
      }
    }
    // ---------- the elk rams a family car ----------
    const OUCH = { ford: ['Åsa: "Men va i hela friden! Vår Ford!"', 'Oskar: "Neeej, älgen! Den var nytvättad!"'],
      volvo: ['Gösta: "Aj aj aj, min fina Volvo! Vad ska Yvonne säga?"', 'Gösta: "Nämen! Den gick ju precis igenom besiktningen!"'],
      kia: ['Lisa: "Men snälla älgen, det där är vår nya Kia!"', 'Urban: "Hörru! Elbilar är inte till för att stångas!"'] };
    function ramCars(ex, ez, eh, sp) {
      const fx = Math.sin(eh), fz = Math.cos(eh), ix = ex + fx * 2.6, iz = ez + fz * 2.6, nx = ex + fx * 1.1, nz = ez + fz * 1.1;
      let hit = null;
      for (const car of CARS) {
        if ((car.state === 'away' && car.errand !== 'food') || (car.ramCd || 0) > 0) continue;
        const r = 2.3 + 1.9;
        if (Math.hypot(car.x - ix, car.z - iz) > r && Math.hypot(car.x - nx, car.z - nz) > r - 0.3) continue;
        let dx = car.x - ex, dz = car.z - ez; const l = Math.hypot(dx, dz) || 1;
        dx = dx / l * 0.55 + fx * 0.45; dz = dz / l * 0.55 + fz * 0.45;
        const k = 1 / (Math.hypot(dx, dz) || 1); dx *= k; dz *= k;
        car.ramCd = 1.5; car.kvx = dx * 5.5; car.kvz = dz * 5.5; car.spin = (Math.random() - 0.5) * 1.2;
        car.dents = Math.min(4, (car.dents || 0) + 1); car.hazard = 12; car.wob = 0.12;
        if (car.state === 'out' || car.state === 'back') { car.stun = 2.5; car.v = 0; }
        ENG.particles.burst(car.x - dx * 1.1, car.y + 0.9, car.z - dz * 1.1, 14, [1.0, 0.85, 0.28], 7, 0.18, 0.55, 14);
        ENG.particles.burst(car.x - dx, car.y + 1.0, car.z - dz, 8, [0.7, 0.74, 0.78], 5.2, 0.22, 0.65, 15);
        say(OUCH[car.kind][(car.dents - 1) % 2], 3200);
        hit = car;
      }
      return hit;
    }
    function shoveCars(dt) {
      for (const car of CARS) {
        car.ramCd = Math.max(0, (car.ramCd || 0) - dt); car.hazard = Math.max(0, (car.hazard || 0) - dt); car.wob = Math.max(0, (car.wob || 0) - dt * 0.3);
        if (!car.kvx && !car.kvz && !car.spin) continue;
        const mx = car.kvx * dt, mz = car.kvz * dt;
        if (car.state === 'away') { car.ox = (car.ox || 0) + mx; car.oz = (car.oz || 0) + mz; car.oh = (car.oh || 0) + car.spin * dt; car.x += mx; car.z += mz; car.h += car.spin * dt; car.y = Math.max(0.2, hAt(car.x, car.z)); }
        else if (car.state === 'parked' || car.state === 'waiting' || car.state === 'waitUrban') { car.x += mx; car.z += mz; car.h += car.spin * dt; car.y = Math.max(0.2, hAt(car.x, car.z)); }
        else { car.ox = (car.ox || 0) + mx; car.oz = (car.oz || 0) + mz; car.oh = (car.oh || 0) + car.spin * dt; }
        const d = Math.exp(-dt * 3.2);
        car.kvx *= d; car.kvz *= d; car.spin *= d;
        if (Math.hypot(car.kvx, car.kvz) < 0.05) { car.kvx = 0; car.kvz = 0; }
        if (Math.abs(car.spin) < 0.01) car.spin = 0;
      }
      // a driving car eases back onto its road once it gets going again
      for (const car of CARS) if ((car.state === 'out' || car.state === 'back') && !car.stun && car.ox) {
        const e = Math.exp(-0.6 * dt); car.ox *= e; car.oz *= e; car.oh *= e;
        if (Math.abs(car.ox) + Math.abs(car.oz) < 0.02) { car.ox = 0; car.oz = 0; car.oh = 0; }
      }
    }
    const hazMs = (() => { const g = new Geo(); for (const sx of [-0.82, 0.82]) for (const sz of [-2.15, 2.15]) g.box(M4.T(sx, 0.78, sz), 0.16, 0.1, 0.06, [1, 0.6, 0.05]); return ENG.mesh(g); })();

    function drawCars(eye, far) {
      for (const car of CARS) {
        if (car.state === 'away' && car.errand !== 'food') continue;
        if (Math.hypot(eye[0] - car.x, eye[2] - car.z) > far) continue;
        const dn = car.dents || 0, wob = Math.sin(performance.now() / 60) * (car.wob || 0) * 0.4;
        const Mc = M4.ch(M4.T(car.x, car.y, car.z), M4.RY(car.h), M4.RZ(dn * 0.018 * (car.kind === 'kia' ? -1 : 1) + wob), M4.RX(dn * 0.01));
        ENG.draw(car.mesh, dn ? M4.ch(Mc, M4.S(1 + dn * 0.012, 1 - dn * 0.03, 1 - dn * 0.02)) : Mc);
        if (car.hazard > 0 && Math.floor(performance.now() / 420) % 2 === 0) ENG.draw(hazMs, Mc, 5, 1, [1, 0.6, 0.05]);
        if (car.board) ENG.draw(surfboard, M4.ch(Mc, M4.T(0, car.kind === 'volvo' ? 2.1 : 1.85, -0.2)));
      }
      if (boardHome && Math.hypot(eye[0] - SURF_AT[0], eye[2] - SURF_AT[1]) < far) {
        const bx = SURF_AT[0] + 3, bz = SURF_AT[1] + 2;
        ENG.draw(surfboard, M4.ch(M4.T(bx, Math.max(0.2, hAt(bx, bz)) + 1.1, bz), M4.RY(0.6), M4.RX(-1.35)));
      }
    }

    // ---------- per-frame ----------
    let gTalk = 0;
    let elkNow = null;
    function update(dt, elk, started) {
      elkNow = elk;
      gTalk = Math.max(0, gTalk - dt);
      kidsT -= dt;
      if (kidsT <= 0 || KIDS.every(k => k.q.length === 0)) { kidsT = 60 + rnd() * 40; kidsPlan(); }
      updateCars(dt, elk); shoveCars(dt);
      for (const a of P) {
        a.talkCd = Math.max(0, a.talkCd - dt);
        // greet the elk
        const ed = Math.hypot(elk.x - a.x, elk.z - a.z);
        if (started && ed < 6 && a.talkCd <= 0 && gTalk <= 0 && a.mode !== 'swim' && a.act !== 'boat') {
          a.talkCd = 30; gTalk = 5; a.waitElk = a.mode === 'bike' || a.mode === 'mtb' || a.mode === 'jog' ? 0 : 2.5;
          say(a.name + ': ' + pick(a.lines), 3600);
        }
        if (a.inCar) continue;
        if (a.waitElk > 0) { a.waitElk -= dt; a.h = Math.atan2(elk.x - a.x, elk.z - a.z); a.act = 'stand'; continue; }
        if (!a.q.length && !a.kid) adultPlan(a);
        if (!a.q.length) { a.act = 'stand'; continue; }
        const s = a.q[0];
        a.ph += dt;
        if (s.t === 'fn') { s.f(); a.q.shift(); continue; }
        if (s.t === 'car') {   // get in and drive off
          a.q.shift();
          if (s.car.state === 'waiting') { a.inCar = s.car; s.car.driver = a; startTrip(s.car); }
          continue;
        }
        if (s.t === 'walk') {
          a.mode = s.mode; a.act = 'move';
          if (stepToward(a, s.x, s.z, SPEED[s.mode], dt)) a.q.shift();
        } else if (s.t === 'path') {
          a.mode = s.mode; a.act = 'move'; a.ride = s.bike || (s.mode === 'mtb' ? mtb : a.bike);
          s.i = s.i || 0;
          const p = s.pts[Math.min(s.i, s.pts.length - 1)];
          if (stepToward(a, p[0] + (s.off || 0), p[1], SPEED[s.mode], dt, !!s.road)) { s.i++; if (s.i >= s.pts.length) { a.q.shift(); a.mode = 'walk'; } }
        } else if (s.t === 'do') {
          a.act = s.act; a.mode = 'walk';
          if (s.face) { let dh = Math.atan2(s.face[0] - a.x, s.face[1] - a.z) - a.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); a.h += dh * Math.min(1, dt * 4); }
          s.dur -= dt; if (s.dur <= 0) a.q.shift();
        } else if (s.t === 'toy') {
          // drive the toy tractor in circles
          a.act = 'toy'; toy.driver = a; s.dur -= dt;
          s.a = (s.a || 0) + dt * 0.35;
          const c = S.toyTractor;
          const tx = c[0] + Math.cos(s.a) * 6, tz = c[1] + Math.sin(s.a) * 6;
          stepToward(a, tx, tz, SPEED.toy, dt);
          toy.x = a.x; toy.z = a.z; toy.h = a.h;
          if (s.dur <= 0) { toy.driver = null; a.q.shift(); }
        } else if (s.t === 'chase') {
          a.mode = 'run'; a.act = 'move'; s.dur -= dt;
          const ang = Math.atan2(toy.z - S.toyTractor[1], toy.x - S.toyTractor[0]) - s.lag * 0.17;
          const tx = S.toyTractor[0] + Math.cos(ang) * 6, tz = S.toyTractor[1] + Math.sin(ang) * 6;
          if (stepToward(a, tx, tz, SPEED.run * 0.8, dt)) a.act = 'stand';
          if (s.dur <= 0) a.q.shift();
        } else if (s.t === 'boat') {
          // Gösta takes the boat out for a spin and brings it back
          if (!s.started) {
            if (!boat || !boat.npcAvailable()) { a.q.shift(); continue; }
            boat.npcBoard(); s.started = true; s.wp = 0; s.t0 = 0;
            const R = F.swim.length ? F.swim : [[S.fish[0] - 60, S.fish[1] - 60]];
            const k0 = Math.floor(rnd() * R.length);
            s.pts = [R[k0], R[(k0 + Math.floor(R.length / 3)) % R.length], R[(k0 + Math.floor(R.length * 2 / 3)) % R.length]].map(p => [p[0] + (rnd() - 0.5) * 20, p[1] + (rnd() - 0.5) * 20]);
            const hm = boat.npcHome(); s.pts.push([hm.x, hm.z]);
          }
          a.act = 'boat'; s.t0 += dt;
          const p = s.pts[s.wp];
          const d = boat.npcDrive(dt, p[0], p[1]);
          const st = boat.npcSeat(); a.x = st.x; a.z = st.z; a.h = st.h; a.y = st.y;
          if (d < (s.wp === s.pts.length - 1 ? 4 : 10) || (s.t0 > 45 && s.wp < s.pts.length - 1)) { s.wp++; s.t0 = 0; }
          if (s.wp >= s.pts.length || s.t0 > 90) {
            boat.npcLeave(s.wp < s.pts.length);
            a.x = S.fish[0]; a.z = S.fish[1]; a.y = 0; a.act = 'stand';
            a.q.shift();
          }
        }
      }
      if (!toy.driver) { /* parked */ }
    }

    // ---------- drawing ----------
    // Which clip each activity plays, at what rate, plus small joint tweaks (local x swings limbs forward)
    function animFor(a, t) {
      const rx = HUMAN.rx, f = a.c.female;
      const riding = a.act === 'move' && (a.mode === 'bike' || a.mode === 'mtb');
      const lifeOf = talk => HUMAN.life(a.hm, { x: a.x, z: a.z, h: a.h, ex: elkNow ? elkNow.x : undefined, ez: elkNow ? elkNow.z : undefined, now: t, seed: a.s * 37 + a.name.length, talk });
      if (a.waitElk > 0) { const lf = lifeOf(true); a.backOff = lf.back; return { clip: 'talk', fn: lf.fn }; }
      if (riding) return { clip: 'sit', fn: (P, J) => {
        const lean = a.mode === 'mtb' ? 0.45 : 0.25;
        rx(P, J.spine_01, lean);
        for (const [s, ph] of [['l', 0], ['r', Math.PI]]) {
          const c = Math.sin(t * 9 + ph);
          rx(P, J['thigh_' + s], -0.1 + c * 0.35); rx(P, J['calf_' + s], -0.15 - c * 0.35);
          rx(P, J['upperarm_' + s], 0.95 - lean * 0.3); rx(P, J['lowerarm_' + s], 0.15);
        }
      } };
      if (a.act === 'toy') return { clip: 'sit', fn: (P, J) => { for (const s of ['l', 'r']) { rx(P, J['thigh_' + s], -0.25); rx(P, J['calf_' + s], -0.6); rx(P, J['upperarm_' + s], 0.6); } } };
      if (a.act === 'boat') return { clip: 'sit' };
      if (a.mode === 'swim' && a.act === 'move') return { clip: 'swim', speed: 0.9 };
      if (a.act === 'move') {
        if (a.mode === 'jog') return { clip: 'run', speed: SPEED.jog / 4.6 };
        if (a.mode === 'run') return { clip: 'jog', speed: SPEED.run / 2.6 };
        return { clip: f ? 'walkF' : 'walk', speed: f ? 1.05 : 1.25 };
      }
      if (a.act === 'fish') return { clip: 'fish' };
      if (a.act === 'sword') return { clip: 'idle', fn: (P, J) => { rx(P, J.upperarm_r, 1.1 + Math.sin(t * 7 + a.s * 10) * 0.75); rx(P, J.lowerarm_r, 0.5); rx(P, J.spine_01, 0.1); } };
      if (a.act === 'aim') return { clip: 'idle', fn: (P, J) => { rx(P, J.upperarm_r, 1.45); rx(P, J.upperarm_l, 1.35); rx(P, J.lowerarm_l, 0.4); HUMAN.rz(P, J.upperarm_l, 0.35); } };
      if (a.act === 'stretch') return { clip: 'idle', fn: (P, J) => { rx(P, J.upperarm_r, 2.8); rx(P, J.upperarm_l, 2.8); } };
      // standing around: shift weight, look about, fidget, watch and wave at the elk, step back if it comes too close
      const lf = lifeOf(false);
      a.backOff = lf.back;
      return { clip: 'idle', fn: lf.fn };
    }
    function drawPerson(a, eye, shadow) {
      const swim = a.mode === 'swim' && a.act === 'move';
      const inBoat = a.act === 'boat';
      const riding = a.act === 'move' && (a.mode === 'bike' || a.mode === 'mtb');
      const toyDrive = a.act === 'toy';
      const gy = inBoat ? a.y : swim ? -1.02 * a.s : Math.max(0.2, hAt(a.x, a.z));
      const dist = Math.hypot(eye[0] - a.x, eye[2] - a.z);
      const now = performance.now() / 1000;
      if (!shadow) {
        const dt = Math.min(0.1, now - (a.lastAnim || now)); a.lastAnim = now;
        a.backOff = 0;
        HUMAN.update(a.hm, Object.assign({ dt }, animFor(a, now)));
        // the elk is right up close: take a step or two back from it
        if (a.backOff > 0 && elkNow) { const dx = a.x - elkNow.x, dz = a.z - elkNow.z, L = Math.hypot(dx, dz) || 1; a.x += dx / L * a.backOff * dt; a.z += dz / L * a.backOff * dt; }
      }
      let y = gy;
      if (riding) { ENG.draw(a.ride || a.bike, M4.ch(M4.T(a.x, gy, a.z), M4.RY(a.h))); y = gy + 0.86 - 0.5 * a.s; }
      else if (toyDrive) y = gy + 0.3 - 0.5 * a.s;
      else if (inBoat) y = gy + 0.3 - 0.5 * a.s;
      const M = M4.ch(M4.T(a.x, y, a.z), M4.RY(a.h), riding ? M4.T(0, 0, -0.22) : M4.id(), M4.S(a.s, a.s, a.s));
      HUMAN.draw(a.hm, M, dist, shadow);
      if (dist > 60 || !a.hm.inst.fresh) return;
      if (a.act === 'sword') ENG.draw(sword, HUMAN.handMat(a.hm, M, 'r'));
      if (a.act === 'aim') ENG.draw(gun, HUMAN.handMat(a.hm, M, 'r'));
      if (a.act === 'fish') {
        const R = M4.ch(HUMAN.handMat(a.hm, M, 'r'), M4.RX(-0.7));
        ENG.draw(rod, R);
        const tip = M4.ch(R, M4.T(0, 0, 2.4));
        ENG.draw(line, M4.ch(M4.T(tip[12], tip[13], tip[14]), M4.S(1, Math.max(0.2, tip[13] + 0.1), 1)));
      }
    }
    function draw(eye, shadow) {
      const far = shadow ? 90 : 260;
      for (const a of P) if (!a.inCar && !a.away && Math.hypot(eye[0] - a.x, eye[2] - a.z) < far) drawPerson(a, eye, shadow);
      drawCars(eye, shadow ? 120 : 400);
      for (const b of dropped) {
        if (Math.hypot(eye[0] - b.x, eye[2] - b.z) > far) continue;
        ENG.draw(b.mesh, M4.ch(M4.T(b.x, Math.max(0.2, hAt(b.x, b.z)) + 0.04, b.z), M4.RY(b.h), M4.RZ(b.side * 1.5), M4.T(0, -0.02, 0)));
      }
      if (Math.hypot(eye[0] - toy.x, eye[2] - toy.z) < far) ENG.draw(toyTractor, M4.ch(M4.T(toy.x, Math.max(0.2, hAt(toy.x, toy.z)), toy.z), M4.RY(toy.h)));
      const T = S.targets, R = S.range;
      if (Math.hypot(eye[0] - T[0], eye[2] - T[1]) < far) ENG.draw(targets, M4.ch(M4.T(T[0], Math.max(0.2, hAt(T[0], T[1])), T[1]), M4.RY(Math.atan2(R[0] - T[0], R[1] - T[1]))));
    }
    function minimap(P2, mx, big, k) {
      for (const a of P) {
        if (a.inCar || a.away) continue;
        const [x, y] = P2(a.x, a.z);
        mx.fillStyle = a.kid ? '#9fd0ff' : '#6aa8ff'; mx.strokeStyle = '#fff'; mx.lineWidth = 1;
        mx.beginPath(); mx.arc(x, y, (big ? 3 : 2.4) * Math.max(1, k * 0.5), 0, 7); mx.fill(); mx.stroke();
      }
    }
    function reset() {
      // The family just carries on, except Urban's shopping trip: barn.reset() puts Urban back in his yard,
      // so the Kia goes back to its parking spot too (otherwise it would drive home with nobody in it).
      for (const car of CARS) {
        if (car.state === 'waitUrban' || (car.driver && car.driver.urban)) {
          Object.assign(car, { state: 'parked', driver: null, errand: null, x: car.park.x, z: car.park.z, h: car.park.h, ox: 0, oz: 0, oh: 0, v: 0, t: 300 });
          car.y = Math.max(0.2, hAt(car.x, car.z));
        }
      }
      if (U) U.atCar = false;
    }
    return { people: P, cars: CARS, update, draw, minimap, reset, ramCars };
  }
  return { create };
})();
