// Fågelskådning med Urban: through the terrace door of the start house is Urban's bird room, full of cameras,
// binoculars and spotting scopes. Pick your gear, take it out on the terrace, and race Urban to name the birds that
// turn up over Bolmen. First to name a bird correctly gets the point.
const BIRDS = (() => {
  // ---------- species: drawn from parameters as a side-view SVG ----------
  // t: swim / stand / fly; c: colours; diff: 1 easy .. 3 hard (Urban is slower and less sure on hard ones)
  const SP = [
    { n: 'Knölsvan', w: 'Mute swan', t: 'swim', s: 1.25, body: '#f4f4f0', back: '#e8e8e2', head: '#f4f4f0', neck: 1.5, curve: 1, beak: '#e8742a', knob: '#111', bl: 1.0, diff: 1 },
    { n: 'Sångsvan', w: 'Whooper swan', t: 'swim', s: 1.25, body: '#f6f6f2', back: '#ececE6', head: '#f6f6f2', neck: 1.55, curve: 0, beak: '#f2d21c', beakTip: '#111', bl: 1.15, diff: 3 },
    { n: 'Gräsand', w: 'Mallard', t: 'swim', s: 0.8, body: '#b9b6ad', back: '#8a8070', head: '#1f6b3a', breast: '#7a4a32', collar: '#fff', beak: '#e8c430', bl: 0.8, tail: '#222', diff: 1 },
    { n: 'Knipa', w: 'Common goldeneye', t: 'swim', s: 0.72, body: '#f2f2f0', back: '#1a1a1a', head: '#16301f', cheek: '#fff', beak: '#222', bl: 0.5, headBig: 1.25, eye: '#f2d21c', diff: 2 },
    { n: 'Storskrake', w: 'Common merganser', t: 'swim', s: 0.9, body: '#f4ece4', back: '#1a1a1a', head: '#173426', beak: '#c8281e', bl: 1.0, thin: 1, diff: 2 },
    { n: 'Storlom', w: 'Black-throated loon', t: 'swim', s: 1.05, body: '#1f1f1f', back: '#141414', head: '#6d7177', throat: '#111', stripes: 1, checks: 1, beak: '#1a1a1a', bl: 1.1, low: 1, eye: '#b01010', diff: 2 },
    { n: 'Skäggdopping', w: 'Great crested grebe', t: 'swim', s: 0.75, body: '#b5a690', back: '#5d5248', head: '#fff', frill: '#d06a1e', crest: '#1a1a1a', beak: '#d89a9a', bl: 0.85, neck: 1.2, eye: '#d01010', diff: 2 },
    { n: 'Sothöna', w: 'Eurasian coot', t: 'swim', s: 0.62, body: '#1c1c1e', back: '#151517', head: '#121214', beak: '#f2f2f0', shield: '#fff', bl: 0.5, eye: '#c01010', diff: 1 },
    { n: 'Kanadagås', w: 'Canada goose', t: 'swim', s: 1.05, body: '#8a7560', back: '#6a5848', head: '#111', neckCol: '#111', chin: '#fff', breast: '#c9bba5', beak: '#111', bl: 0.75, neck: 1.35, diff: 1 },
    { n: 'Gråhäger', w: 'Grey heron', t: 'stand', s: 1.2, body: '#9ea4aa', back: '#7d838a', head: '#f2f2f2', crest: '#111', beak: '#e6c22c', bl: 1.5, neck: 1.6, legs: '#c9a24a', legLen: 1.6, diff: 1 },
    { n: 'Strandskata', w: 'Eurasian oystercatcher', t: 'stand', s: 0.8, body: '#fafafa', back: '#111', head: '#111', breast: '#111', beak: '#ea5a1a', bl: 1.35, legs: '#e89aa0', legLen: 0.8, eye: '#c01010', diff: 1 },
    { n: 'Tofsvipa', w: 'Northern lapwing', t: 'stand', s: 0.75, body: '#fafafa', back: '#244a3a', head: '#111', breast: '#111', cheek: '#fff', crest: '#111', wisp: 1, beak: '#111', bl: 0.55, legs: '#c06a6a', legLen: 0.8, diff: 2 },
    { n: 'Trana', w: 'Common crane', t: 'stand', s: 1.35, body: '#9ca0a4', back: '#80858a', head: '#111', neckCol: '#111', cheek: '#fff', crown: '#c8181e', beak: '#4a4a40', bl: 1.0, neck: 1.6, legs: '#2a2a2a', legLen: 1.8, bustle: 1, diff: 2 },
    { n: 'Fiskgjuse', w: 'Osprey', t: 'fly', s: 1.15, body: '#fafafa', back: '#4a3a2c', head: '#fafafa', mask: '#3a2c20', beak: '#222', hook: 1, bl: 0.55, wing: '#4a3a2c', under: '#f0ece4', tail: '#e8e2d8', bars: 1, diff: 2 },
    { n: 'Havsörn', w: 'White-tailed eagle', t: 'fly', s: 1.5, body: '#5a4330', back: '#4a3626', head: '#c2ad8a', beak: '#e8c430', hook: 1, bl: 0.85, wing: '#4a3626', under: '#4a3626', tail: '#fafafa', diff: 2 },
    { n: 'Fiskmås', w: 'Common gull', t: 'fly', s: 0.85, body: '#fafafa', back: '#a8b2bc', head: '#fafafa', beak: '#e8d23a', bl: 0.6, wing: '#a8b2bc', under: '#f0f2f4', tips: '#111', tail: '#fafafa', diff: 1 },
    { n: 'Ladusvala', w: 'Barn swallow', t: 'fly', s: 0.5, body: '#f2e6d8', back: '#1a2a5a', head: '#1a2a5a', throat: '#b5381e', beak: '#111', bl: 0.3, wing: '#1a2a5a', under: '#1a2a5a', tail: '#1a2a5a', fork: 1, diff: 1 },
  ];

  // returns an SVG <g> drawing the bird facing right, centred around (0,0), about 100 units long at s = 1
  function draw(sp, ph) {
    const s = sp.s, out = [];
    const E = (cx, cy, rx, ry, f, rot) => out.push(`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${f}"${rot ? ` transform="rotate(${rot} ${cx} ${cy})"` : ''}/>`);
    const P = (d, f, extra) => out.push(`<path d="${d}" fill="${f}" ${extra || ''}/>`);
    const L = (x1, y1, x2, y2, c, w) => out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`);
    const head = (hx, hy, r) => {
      const bl = 26 * sp.bl * (sp.t === 'fly' ? 0.8 : 1);
      if (sp.crest && !sp.wisp) P(`M${hx - r * 0.9} ${hy - r * 0.2} Q${hx - r * 1.6} ${hy - r * 1.6} ${hx - r * 2.2} ${hy - r * 0.9} Q${hx - r} ${hy - r * 0.5} ${hx} ${hy - r}`, sp.crest);
      if (sp.frill) P(`M${hx - r * 0.5} ${hy} Q${hx - r * 1.9} ${hy + r * 1.1} ${hx - r * 0.6} ${hy + r * 1.9} Q${hx + r * 0.3} ${hy + r * 1.3} ${hx + r * 0.2} ${hy + r * 0.5}Z`, sp.frill);
      E(hx, hy, r * (sp.headBig || 1), r * (sp.headBig || 1) * 0.92, sp.head);
      if (sp.wisp) P(`M${hx - r * 0.2} ${hy - r * 0.8} Q${hx - r * 1.5} ${hy - r * 2.6} ${hx - r * 2.6} ${hy - r * 1.9}`, 'none', `stroke="${sp.crest}" stroke-width="2.2"`);
      if (sp.crown) E(hx, hy - r * 0.6, r * 0.55, r * 0.3, sp.crown);
      if (sp.mask) P(`M${hx - r * 1.4} ${hy + r * 0.1} L${hx + r * 0.9} ${hy - r * 0.15} L${hx + r * 0.9} ${hy + r * 0.25} L${hx - r * 1.4} ${hy + r * 0.5}Z`, sp.mask);
      if (sp.cheek) E(hx + r * (sp.headBig ? 0.35 : -0.2), hy + r * 0.35, r * 0.32, r * 0.26, sp.cheek);
      if (sp.chin) P(`M${hx - r * 0.6} ${hy + r * 0.2} Q${hx} ${hy + r * 1.1} ${hx + r * 0.5} ${hy + r * 0.3} L${hx + r * 0.2} ${hy - r * 0.1}Z`, sp.chin);
      if (sp.throat) E(hx + r * 0.2, hy + r * 0.75, r * 0.6, r * 0.35, sp.throat);
      // beak
      const by = hy + r * 0.12, bx = hx + r * 0.85;
      if (sp.shield) E(hx + r * 0.75, hy - r * 0.35, r * 0.3, r * 0.45, sp.shield);
      if (sp.hook) P(`M${bx - 2} ${by - r * 0.35} Q${bx + bl * 0.9} ${by - r * 0.4} ${bx + bl} ${by + r * 0.3} Q${bx + bl * 0.6} ${by} ${bx - 2} ${by + r * 0.3}Z`, sp.beak);
      else if (sp.knob) { P(`M${bx - 3} ${by - r * 0.3} L${bx + bl} ${by + r * 0.05} L${bx - 3} ${by + r * 0.32}Z`, sp.beak); E(bx, by - r * 0.38, r * 0.28, r * 0.24, sp.knob); }
      else P(`M${bx - 3} ${by - r * (sp.thin ? 0.16 : 0.3)} L${bx + bl} ${by + (sp.thin ? 1 : 0)} L${bx - 3} ${by + r * (sp.thin ? 0.2 : 0.3)}Z`, sp.beak);
      if (sp.beakTip) P(`M${bx + bl * 0.55} ${by - r * 0.15} L${bx + bl} ${by} L${bx + bl * 0.55} ${by + r * 0.15}Z`, sp.beakTip);
      E(hx + r * 0.35, hy - r * 0.18, r * 0.13, r * 0.13, sp.eye || '#111');
    };
    if (sp.t === 'fly') {
      // gliding / flapping, seen from the side and a little below
      const fl = Math.sin(ph * 6) * (sp.n === 'Havsörn' || sp.n === 'Fiskgjuse' ? 0.35 : 1);
      const span = 70 * s;
      P(`M${-8 * s} ${-2 * s} Q${-14 * s} ${-span * (0.5 + 0.4 * fl)} ${-40 * s} ${-span * (0.55 + 0.5 * fl)} L${-34 * s} ${-span * (0.5 + 0.45 * fl) + 10 * s} Q${-22 * s} ${-12 * s} ${8 * s} ${-4 * s}Z`, sp.wing);
      if (sp.tips) P(`M${-30 * s} ${-span * (0.5 + 0.4 * fl)} L${-40 * s} ${-span * (0.55 + 0.5 * fl)} L${-34 * s} ${-span * (0.5 + 0.45 * fl) + 10 * s}Z`, sp.tips);
      // tail
      if (sp.fork) P(`M${-30 * s} 0 L${-58 * s} ${-8 * s} L${-44 * s} ${2 * s} L${-58 * s} ${10 * s}Z`, sp.tail);
      else P(`M${-26 * s} ${-5 * s} L${-48 * s} ${-7 * s} L${-48 * s} ${7 * s} L${-26 * s} ${5 * s}Z`, sp.tail);
      E(0, 0, 32 * s, 10 * s, sp.body);
      P(`M${-30 * s} ${-2 * s} Q0 ${-12 * s} ${28 * s} ${-3 * s} L${20 * s} ${2 * s}Z`, sp.back);
      P(`M${6 * s} ${4 * s} Q${10 * s} ${span * (0.45 - 0.35 * fl)} ${-22 * s} ${span * (0.55 - 0.45 * fl)} L${-18 * s} ${span * (0.5 - 0.4 * fl) - 10 * s} Q${-8 * s} ${10 * s} ${-14 * s} ${4 * s}Z`, sp.under);
      if (sp.bars) for (let k = 1; k <= 3; k++) L(-k * 7 * s + 2 * s, 8 * s + k * 7 * s * (0.6 - 0.5 * fl), -k * 7 * s - 6 * s, 10 * s + k * 7 * s * (0.6 - 0.5 * fl), '#6a5a4a', 1.5);
      if (sp.tips) P(`M${-14 * s} ${span * (0.5 - 0.4 * fl)} L${-22 * s} ${span * (0.55 - 0.45 * fl)} L${-18 * s} ${span * (0.5 - 0.4 * fl) - 10 * s}Z`, sp.tips);
      head(34 * s, -4 * s, 9 * s);
    } else {
      const swim = sp.t === 'swim';
      const by = swim ? (sp.low ? 6 : 0) : -(sp.legLen || 1) * 34 * s;   // body centre (water line / ground at 0 + 14)
      if (!swim) {
        const lg = (sp.legLen || 1) * 34 * s;
        L(-4 * s, by + 8 * s, -6 * s, by + lg + 8 * s, sp.legs, 2.2);
        L(6 * s, by + 8 * s, 10 * s, by + lg + 8 * s, sp.legs, 2.2);
      }
      if (sp.tail && swim) P(`M${-40 * s} ${by - 6 * s} L${-52 * s} ${by - 12 * s} L${-46 * s} ${by + 2 * s}Z`, sp.tail);
      if (sp.bustle) P(`M${-28 * s} ${by - 6 * s} Q${-52 * s} ${by + 4 * s} ${-44 * s} ${by + 16 * s} Q${-30 * s} ${by + 6 * s} ${-18 * s} ${by + 4 * s}Z`, '#3a3a3a');
      E(0, by, 42 * s * (swim ? 1 : 0.75), 15 * s, sp.body);
      if (sp.breast) E(26 * s * (swim ? 1 : 0.6), by + 2 * s, 16 * s, 12 * s, sp.breast);
      P(`M${-42 * s * (swim ? 1 : 0.75)} ${by} Q${-10 * s} ${by - 20 * s} ${30 * s * (swim ? 1 : 0.7)} ${by - 6 * s} Q0 ${by - 4 * s} ${-42 * s * (swim ? 1 : 0.75)} ${by + 3 * s}Z`, sp.back);
      if (sp.checks) for (let k = 0; k < 9; k++) E(-28 * s + k * 6 * s, by - 8 * s + (k % 2) * 3 * s, 1.6 * s, 1.4 * s, '#f4f4f4');
      // neck and head
      const nl = (sp.neck || 0.9) * 22 * s, hx = (swim ? 34 : 24) * s + (sp.curve ? -6 * s : 0), hy = by - 10 * s - nl;
      const nc = sp.neckCol || sp.head;
      if (sp.curve) P(`M${24 * s} ${by - 4 * s} Q${44 * s} ${by - nl * 0.6} ${hx - 4 * s} ${hy + 4 * s}`, 'none', `stroke="${sp.body}" stroke-width="${10 * s}" stroke-linecap="round"`);
      else P(`M${(swim ? 28 : 18) * s} ${by - 2 * s} L${hx} ${hy + 4 * s}`, 'none', `stroke="${nc}" stroke-width="${(sp.thin ? 9 : 10) * s}" stroke-linecap="round"`);
      if (sp.collar) L(hx - 1 * s, hy + 9 * s, hx + 3 * s, hy + 11 * s, sp.collar, 2.2 * s);
      if (sp.stripes) for (let k = 0; k < 4; k++) L(hx - 4 * s - k * 1.5 * s, hy + 8 * s + k * 3 * s, hx + 1 * s - k * 1.5 * s, hy + 9 * s + k * 3 * s, '#eee', 1.1 * s);
      head(hx, hy, 8.5 * s);
      // the water line hides the bottom of a swimming bird; a standing bird gets a shadow and a tuft of shore grass
      if (swim) { E(0, by + 13 * s, 50 * s, 6 * s, 'rgba(70,100,120,0.92)'); E(-6 * s, by + 12 * s, 56 * s, 1.6 * s, 'rgba(220,235,245,0.55)'); }
      else { const gy = by + (sp.legLen || 1) * 34 * s + 8 * s; E(2 * s, gy, 26 * s, 4 * s, 'rgba(0,0,0,0.25)'); for (let k = -3; k <= 3; k++) L(k * 7 * s, gy + 2, k * 7 * s + 3 * s, gy - 9 * s, '#5a7a3a', 1.5); }
    }
    return out.join('');
  }

  // ---------- real photographs: the lead image of each species' Wikipedia article, from Wikimedia Commons ----------
  // Loaded in the player's browser (the APIs allow cross-origin reads); if they can't be reached the drawn birds are used.
  const PHOTO = {};               // species name -> { url, img, ok, credit }
  let photosAsked = false;
  const strip = h => String(h || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  function loadPhotos() {
    if (photosAsked) return;
    photosAsked = true;
    const titles = SP.map(sp => sp.w);
    const u = 'https://en.wikipedia.org/w/api.php?action=query&prop=pageimages&piprop=thumbnail|name&pithumbsize=1000&redirects=1&format=json&origin=*&titles=' + encodeURIComponent(titles.join('|'));
    fetch(u).then(r => r.json()).then(j => {
      const q = j.query || {}, byTitle = {};
      for (const sp of SP) byTitle[sp.w] = sp;
      // follow the API's title normalisation and redirects back to our species
      for (const x of (q.normalized || [])) if (byTitle[x.from]) byTitle[x.to] = byTitle[x.from];
      for (const x of (q.redirects || [])) if (byTitle[x.from]) byTitle[x.to] = byTitle[x.from];
      const files = [];
      for (const pg of Object.values(q.pages || {})) {
        if (!pg.thumbnail) continue;
        const sp = byTitle[pg.title];
        if (!sp) continue;
        const img = new Image();
        img.referrerPolicy = 'no-referrer';
        const rec = { url: pg.thumbnail.source, img, ok: false, file: pg.pageimage, credit: '' };
        img.onload = () => { rec.ok = true; };
        img.src = rec.url;
        PHOTO[sp.n] = rec;
        if (pg.pageimage) files.push('File:' + pg.pageimage);
      }
      // photographer and licence for the credit line
      if (!files.length) return;
      const m = 'https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&iiprop=extmetadata&format=json&origin=*&titles=' + encodeURIComponent(files.join('|'));
      return fetch(m).then(r => r.json()).then(j2 => {
        for (const pg of Object.values((j2.query || {}).pages || {})) {
          const md = pg.imageinfo && pg.imageinfo[0] && pg.imageinfo[0].extmetadata || {};
          const fname = pg.title.replace(/^File:/, '').replace(/ /g, '_');
          for (const rec of Object.values(PHOTO)) if (rec.file && rec.file.replace(/ /g, '_') === fname) {
            rec.credit = 'Foto: ' + (strip(md.Artist && md.Artist.value) || 'okänd') + ' · ' + (strip(md.LicenseShortName && md.LicenseShortName.value) || 'Wikimedia Commons') + ' · Wikimedia Commons';
          }
        }
      });
    }).catch(() => { /* offline: the drawn birds stand in */ });
  }

  const GEAR = [
    { id: 'kikare', n: 'Kikare 8×42', zoom: 1.0, shake: 1.0, shape: 'bino', note: 'Brett synfält, lätt att hitta fågeln' },
    { id: 'tub', n: 'Tubkikare på stativ', zoom: 1.75, shake: 0.25, shape: 'scope', note: 'Stor förstoring, stadig, smalt synfält' },
    { id: 'kamera', n: 'Kamera med 600 mm tele', zoom: 1.4, shake: 0.6, shape: 'cam', note: 'Bra förstoring och skärpa' },
  ];

  function create(o) {
    const { say } = o;
    const st = { mode: null, gear: GEAR[0], round: 0, me: 0, urban: 0, bird: null, t: 0, urbanT: 0, answered: false, urbanSaid: false, rounds: 10 };
    const root = document.createElement('div');
    root.id = 'birds';
    root.style.cssText = 'position:fixed;inset:0;z-index:55;display:none;font-family:system-ui,sans-serif;color:#fff;user-select:none;-webkit-user-select:none';
    document.body.appendChild(root);
    for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'click', 'wheel']) root.addEventListener(ev, e => e.stopPropagation());

    // ---------- the bird room ----------
    const gearSvg = id => id === 'kikare'
      ? '<svg viewBox="0 0 80 50" width="80" height="50"><rect x="8" y="10" width="24" height="34" rx="6" fill="#2a2d31"/><rect x="48" y="10" width="24" height="34" rx="6" fill="#2a2d31"/><rect x="30" y="18" width="20" height="10" fill="#3a3d42"/><circle cx="20" cy="42" r="9" fill="#1c3a52"/><circle cx="60" cy="42" r="9" fill="#1c3a52"/></svg>'
      : id === 'tub'
        ? '<svg viewBox="0 0 80 60" width="80" height="60"><rect x="4" y="10" width="58" height="13" rx="5" fill="#59606a" transform="rotate(-8 30 16)"/><circle cx="64" cy="10" r="8" fill="#1c3a52"/><line x1="34" y1="22" x2="20" y2="58" stroke="#222" stroke-width="3"/><line x1="34" y1="22" x2="34" y2="58" stroke="#222" stroke-width="3"/><line x1="34" y1="22" x2="48" y2="58" stroke="#222" stroke-width="3"/></svg>'
        : '<svg viewBox="0 0 80 50" width="80" height="50"><rect x="4" y="12" width="30" height="26" rx="4" fill="#1e1f22"/><rect x="12" y="7" width="12" height="7" fill="#2a2b2f"/><rect x="32" y="16" width="44" height="18" rx="3" fill="#d8d4c8"/><circle cx="76" cy="25" r="9" fill="#1c3a52"/></svg>';
    function roomHtml() {
      return `<div style="position:absolute;inset:0;background:linear-gradient(#6b4a30,#4a3220 60%,#3a2618);overflow:auto">
        <div style="max-width:560px;margin:0 auto;padding:calc(env(safe-area-inset-top,0px) + 14px) 14px 20px">
          <h1 style="margin:0;font-size:22px">Urbans fågelrum <small style="font-size:13px;opacity:.75;font-weight:500">· innanför altandörren</small></h1>
          <p style="margin:6px 0 12px;font-size:14px;opacity:.9">Hyllorna är fulla av kameror, kikare och tubkikare. På väggen hänger fågelaffischer, och genom fönstret syns Bolmen.<br><b>Urban:</b> "Kom in, kom in! Ta vad du vill ha, så tävlar vi ute på altanen om vem som känner igen flest fåglar."</p>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px">
            ${GEAR.map(g => `<button data-g="${g.id}" class="bg-item" style="background:${st.gear.id === g.id ? '#e8b04a' : 'rgba(255,240,215,.12)'};color:${st.gear.id === g.id ? '#2a1a0a' : '#fff'};border:2px solid ${st.gear.id === g.id ? '#fff3d0' : 'rgba(255,255,255,.25)'};border-radius:14px;padding:10px 6px;font:600 13px system-ui;cursor:pointer">${gearSvg(g.id)}<div>${g.n}</div><div style="font-weight:400;font-size:11px;opacity:.8;margin-top:3px">${g.note}</div></button>`).join('')}
          </div>
          <div style="margin:12px 0;display:flex;gap:8px;flex-wrap:wrap;opacity:.8;font-size:12px">${['📷 Gammal Hasselblad', '🔭 Mässingstub från 1950-talet', '📚 Fågelboken (Mullarney)', '🗂️ Lådor med diabilder', '🪶 Fjädersamling'].map(x => `<span style="background:rgba(0,0,0,.25);border-radius:8px;padding:4px 8px">${x}</span>`).join('')}</div>
          <div style="display:flex;gap:10px;margin-top:6px">
            <button id="bd-go" style="flex:2;font:700 16px system-ui;padding:12px;border-radius:12px;border:0;background:#3f7a4a;color:#fff;cursor:pointer">Ta med ut på altanen</button>
            <button id="bd-leave" style="flex:1;font:600 14px system-ui;padding:12px;border-radius:12px;border:0;background:rgba(0,0,0,.35);color:#fff;cursor:pointer">Gå ut igen</button>
          </div>
        </div></div>`;
    }
    function showRoom() {
      loadPhotos();
      st.mode = 'room';
      root.style.display = 'block';
      root.innerHTML = roomHtml();
      root.querySelectorAll('.bg-item').forEach(b => b.addEventListener('click', () => { st.gear = GEAR.find(g => g.id === b.dataset.g); showRoom(); }));
      root.querySelector('#bd-go').addEventListener('click', startGame);
      root.querySelector('#bd-leave').addEventListener('click', exit);
      if (document.pointerLockElement) document.exitPointerLock();
    }

    // ---------- the contest on the terrace ----------
    let order = [];
    function startGame() {
      st.mode = 'game'; st.round = 0; st.me = 0; st.urban = 0;
      order = SP.slice().sort(() => Math.random() - 0.5);
      root.innerHTML = `
        <svg id="bd-view" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none"></svg>
        <svg id="bd-mask" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none"></svg>
        <div id="bd-credit" style="position:absolute;left:0;right:0;bottom:calc(env(safe-area-inset-bottom,0px) + 128px);text-align:center;font:10px system-ui;opacity:.65;padding:0 12px"></div>
        <div style="position:absolute;top:calc(env(safe-area-inset-top,0px) + 10px);right:10px;background:rgba(0,0,0,.6);border-radius:12px;padding:6px 12px;font:700 14px system-ui;white-space:nowrap">
          <span id="bd-round"></span> · Älgen <span id="bd-me" style="color:#ffd27a">0</span> – <span id="bd-ur" style="color:#9fd3ff">0</span> Urban</div>
        <div id="bd-msg" style="position:absolute;top:calc(env(safe-area-inset-top,0px) + 52px);left:50%;transform:translateX(-50%);background:rgba(20,30,20,.75);border-radius:10px;padding:6px 12px;font:600 14px system-ui;max-width:88%;text-align:center;display:none"></div>
        <div id="bd-opts" style="position:absolute;left:0;right:0;bottom:calc(env(safe-area-inset-bottom,0px) + 14px);display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:0 12px;max-width:520px;margin:0 auto"></div>
        <div id="bd-time" style="position:absolute;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 118px);max-width:496px;margin:0 auto;height:5px;border-radius:3px;background:rgba(255,255,255,.2);overflow:hidden"><div style="height:100%;width:100%;background:#ffc24a"></div></div>
        <button id="bd-quit" style="position:absolute;top:calc(env(safe-area-inset-top,0px) + 10px);left:10px;font:600 13px system-ui;padding:8px 12px;border-radius:10px;border:0;background:rgba(0,0,0,.55);color:#fff">⟵ In igen</button>`;
      root.querySelector('#bd-quit').addEventListener('click', showRoom);
      drawMask();
      if (o.onTerrace) o.onTerrace();
      say(`Urban: "Ut på altanen med ${st.gear.n.split(' ')[0].toLowerCase()}n! Först att säga rätt art får poängen."`, 3500);
      nextRound(1.8);
    }
    function drawMask() {
      const W = innerWidth, H = innerHeight, g = st.gear, cx = W / 2, cy = H * 0.42;
      let holes;
      if (g.shape === 'bino') { const r = Math.min(W * 0.3, H * 0.27); holes = `<circle cx="${cx - r * 0.62}" cy="${cy}" r="${r}" fill="black"/><circle cx="${cx + r * 0.62}" cy="${cy}" r="${r}" fill="black"/>`; st.viewR = r * 1.25; }
      else if (g.shape === 'scope') { const r = Math.min(W * 0.36, H * 0.3); holes = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="black"/>`; st.viewR = r * 0.85; }
      else { const w = Math.min(W * 0.84, H * 0.75), h = w * 0.66; holes = `<rect x="${cx - w / 2}" y="${cy - h / 2}" width="${w}" height="${h}" rx="6" fill="black"/>`; st.viewR = w * 0.4; }
      root.querySelector('#bd-mask').innerHTML = `<defs><mask id="bdm"><rect width="100%" height="100%" fill="white"/>${holes}</mask></defs><rect width="100%" height="100%" fill="#050608" mask="url(#bdm)"/>` +
        (g.shape === 'cam' ? `<g stroke="rgba(255,255,255,.7)" stroke-width="2" fill="none"><path d="M${cx - 30} ${cy}h20M${cx + 10} ${cy}h20M${cx} ${cy - 30}v20M${cx} ${cy + 10}v20"/></g>` : '');
      st.cx = cx; st.cy = cy;
    }
    function nextRound(delay) {
      st.bird = null; st.answered = false; st.urbanSaid = false; st.myWrong = false;
      root.querySelector('#bd-opts').innerHTML = '';
      root.querySelector('#bd-view').innerHTML = ''; root.querySelector('#bd-view').dataset.sp = '';
      if (st.round >= st.rounds) { setTimeout(endGame, 1200); return; }
      setTimeout(() => {
        if (st.mode !== 'game') return;
        st.round++;
        const sp = order[(st.round - 1) % order.length];
        // where it is in the view and how it moves
        const dir = Math.random() < 0.5 ? -1 : 1;
        st.bird = { sp, x: (Math.random() - 0.5) * st.viewR * 0.9, y: (Math.random() - 0.4) * st.viewR * 0.35, vx: sp.t === 'fly' ? dir * 25 : sp.t === 'swim' ? dir * 6 : 0, dir, dist: 0.6 + Math.random() * 0.45, t: 0 };
        st.t = 0;
        // Urban: quick on easy birds, slower and less sure on hard ones
        st.urbanT = 1.8 + Math.random() * 3.2 + sp.diff * 1.1;
        st.urbanRight = Math.random() < 0.93 - sp.diff * 0.12;
        // four names to choose from, mostly birds of the same kind
        const same = SP.filter(x => x !== sp && x.t === sp.t).sort(() => Math.random() - 0.5);
        const other = SP.filter(x => x !== sp && x.t !== sp.t).sort(() => Math.random() - 0.5);
        const opts = same.slice(0, 2).concat(other.slice(0, 3)).slice(0, 3).concat([sp]).sort(() => Math.random() - 0.5);
        st.opts = opts;
        root.querySelector('#bd-round').textContent = `Fågel ${st.round} av ${st.rounds}`;
        root.querySelector('#bd-opts').innerHTML = opts.map((x, i) => `<button data-i="${i}" style="font:700 16px system-ui;padding:13px 6px;border-radius:12px;border:2px solid rgba(255,255,255,.3);background:rgba(25,40,30,.85);color:#fff;cursor:pointer">${x.n}</button>`).join('');
        root.querySelectorAll('#bd-opts button').forEach(b => b.addEventListener('click', () => answer(opts[+b.dataset.i], b)));
      }, delay * 1000);
    }
    function msg(t, ms) {
      const m = root.querySelector('#bd-msg'); if (!m) return;
      m.innerHTML = t; m.style.display = 'block';
      clearTimeout(msg.tm); msg.tm = setTimeout(() => { m.style.display = 'none'; }, ms || 2200);
    }
    function reveal(winner) {
      st.answered = true;
      root.querySelectorAll('#bd-opts button').forEach((b, i) => {
        const ok = st.opts[i] === st.bird.sp;
        b.style.background = ok ? '#3f8a4a' : 'rgba(25,40,30,.5)'; b.style.opacity = ok ? 1 : 0.55; b.disabled = true;
      });
      root.querySelector('#bd-me').textContent = st.me; root.querySelector('#bd-ur').textContent = st.urban;
      if (!winner) msg(`Ingen hann! Det var en <b>${st.bird.sp.n.toLowerCase()}</b>.`, 2200);
      nextRound(2.3);
    }
    function answer(sp, btn) {
      if (!st.bird || st.answered || st.myWrong) return;
      if (sp === st.bird.sp) { st.me++; msg(`Rätt! En <b>${sp.n.toLowerCase()}</b>. Poäng till älgen!`, 2000); reveal('me'); }
      else {
        // wrong guess: you are out of this bird, Urban can still take it
        st.myWrong = true; btn.style.background = '#8a2a20';
        msg(`Nej, det är ingen ${sp.n.toLowerCase()}…`, 1600);
        st.urbanT = Math.min(st.urbanT, st.t + 1.2 + Math.random() * 1.5);
      }
    }
    function endGame() {
      st.mode = 'end';
      const res = st.me > st.urban ? `Du vann ${st.me}–${st.urban} mot Urban!` : st.me < st.urban ? `Urban vann ${st.urban}–${st.me}.` : `Oavgjort, ${st.me}–${st.urban}!`;
      const line = st.me > st.urban ? 'Urban: "Jaså minsann! Du har bättre ögon än jag, älgen. Fast du har ju haft hela livet på dig att titta på fåglar."' : st.me < st.urban ? 'Urban: "Femtio år med kikaren ger utdelning! Vi tar en runda till sen."' : 'Urban: "Jämnt! Då får det bli kaffe på det."';
      root.innerHTML = `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(5,8,10,.6)"><div style="background:#fbf5e6;color:#2b2112;border-radius:18px;padding:22px;max-width:340px;width:86%;text-align:center;font:15px system-ui">
        <h2 style="margin:0 0 8px;font-size:22px">${res}</h2><p style="margin:0 0 16px;line-height:1.45">${line}</p>
        <button id="bd-again" style="font:700 15px system-ui;padding:10px 14px;border-radius:12px;border:0;background:#3f7a4a;color:#fff;margin:4px">En runda till</button>
        <button id="bd-room" style="font:700 15px system-ui;padding:10px 14px;border-radius:12px;border:0;background:#8a6a3a;color:#fff;margin:4px">Byt utrustning</button>
        <button id="bd-out" style="font:700 15px system-ui;padding:10px 14px;border-radius:12px;border:0;background:#4a5a6a;color:#fff;margin:4px">Avsluta</button></div></div>`;
      root.querySelector('#bd-again').addEventListener('click', startGame);
      root.querySelector('#bd-room').addEventListener('click', showRoom);
      root.querySelector('#bd-out').addEventListener('click', exit);
    }
    function exit() {
      st.mode = null; root.style.display = 'none'; root.innerHTML = '';
      if (o.onExit) o.onExit();
    }

    // called every frame while on the terrace
    function frame(dt) {
      if (st.mode !== 'game' || !st.bird) return;
      const b = st.bird;
      st.t += dt; b.t += dt;
      if (!st.answered) {
        // Urban answers when his time comes
        if (st.t >= st.urbanT && !st.urbanSaid) {
          st.urbanSaid = true;
          if (st.urbanRight) { st.urban++; msg(`Urban: "Där! En <b>${b.sp.n.toLowerCase()}</b>!" Poäng till Urban.`, 2200); reveal('urban'); }
          else {
            const wrong = SP.filter(x => x !== b.sp && x.t === b.sp.t)[Math.floor(Math.random() * 2)] || SP[0];
            msg(`Urban: "Det måste vara en ${wrong.n.toLowerCase()}…" (fel!)`, 2000);
          }
        }
        if (!st.answered && st.t > 11) reveal(null);
        const bar = root.querySelector('#bd-time div'); if (bar) bar.style.width = Math.max(0, 100 - st.t / 11 * 100) + '%';
      }
      // the bird drifts, the view shakes a little with your breathing (less on the tripod)
      b.x += b.vx * dt * (st.gear.zoom * 0.7);
      if (Math.abs(b.x) > st.viewR * 1.3) b.x = -Math.sign(b.x) * st.viewR * 1.3;
      const sh = st.gear.shake, sx = Math.sin(performance.now() / 380) * 5 * sh + Math.sin(performance.now() / 137) * 2 * sh, sy = Math.cos(performance.now() / 450) * 4 * sh;
      const sc = st.gear.zoom * b.dist * Math.min(innerWidth, innerHeight) / 420;
      const v = root.querySelector('#bd-view');
      const ph = PHOTO[b.sp.n];
      if (v && ph && ph.ok) {
        // the photo through the eyepiece: framed by the gear's view, closer with the scope, drifting and shaking a little
        const R = st.viewR * 1.35 * st.gear.zoom * (0.85 + b.dist * 0.35), asp = ph.img.naturalWidth / Math.max(1, ph.img.naturalHeight);
        const w = 2 * R * Math.max(1, asp), h = w / asp;
        const dx = Math.sin(b.t * 0.4) * st.viewR * 0.06;
        if (v.dataset.sp !== b.sp.n) { v.dataset.sp = b.sp.n; v.innerHTML = `<image id="bd-img" href="${ph.url}" preserveAspectRatio="xMidYMid slice"/>`; const c = root.querySelector('#bd-credit'); if (c) c.textContent = ph.credit; }
        const im = v.querySelector('#bd-img');
        if (im) { im.setAttribute('x', st.cx - w / 2 + sx + dx); im.setAttribute('y', st.cy - h / 2 + sy); im.setAttribute('width', w); im.setAttribute('height', h); }
        return;
      }
      if (v) v.dataset.sp = '';
      const c0 = root.querySelector('#bd-credit'); if (c0) c0.textContent = '';
      if (v) v.innerHTML = `<defs><clipPath id="bdc"><circle cx="${st.cx}" cy="${st.cy}" r="${st.viewR * 1.3}"/></clipPath></defs><g clip-path="url(#bdc)"><g transform="translate(${st.cx + b.x + sx} ${st.cy + b.y + sy}) scale(${sc * b.dir} ${sc})">${draw(b.sp, b.t)}</g></g>`;
    }

    return { showRoom, frame, exit, get active() { return !!st.mode; }, get onTerrace() { return st.mode === 'game' || st.mode === 'end'; }, st, SP, draw };
  }
  return { create };
})();
