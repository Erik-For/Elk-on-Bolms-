# The Elk of Bolmsö

A standalone 3D WebGL2 browser game: you are an elk roaming Bollstad Hjärtstorp 2 and its expanded southern meadows on Bolmsö (Lake Bolmen, Småland). Eat every apple across the island—or cause chaos and outrun Ljungby Polis while dodging wild forest wolves. Works with no install: open `index.html` in any WebGL2 browser.

## Controls
- **Desktop**: Click **Start** (or the canvas) to lock your cursor for smooth 3D mouse look; press **Esc** anytime to release the cursor and pause.
  - **WASD / Arrow keys**: Move (`Shift` to gallop, `Space` to jump, `Scroll` to zoom)
  - **Left Click / `F`**: Antler ram (smash mailboxes, fences, signs, Volvos, or fend off wolves)
  - **Right Click / `Q`**: Elk bellow (spooks villagers into calling 112 & alerts nearby wolves)
  - **`M` / `Tab`**: Enlarge radar minimap
- **Phone / Touch**: Drag on the left half to run (push far to gallop), drag on the right half to look, and use the Jump, Ram, Call, and Zoom buttons. Tap the minimap to enlarge it.

## How it's built
- Plain zero-dependency WebGL2 engine split into clean modules:
  - `src/engine.js` — WebGL2 renderer, procedural multi-scale biome-splatted terrain shader, Lake Bolmen water shader, skybox with sun & drifting clouds, particle system
  - `src/models.js` — Detailed Norway spruce, Silver birch, and Scots pine trees; 6,000+ instanced foliage meshes; 61 detailed Swedish houses/barns/shop; panoramic Lake Bolmen horizon; natural borders; articulated elk, wolves, police, and helicopter
  - `src/audio.js` — Procedural Web Audio API synthesizer (surface-aware hoofsteps, crunches, smashes, elk bellow, sirens, helicopter, wolf cues)
  - `src/police.js` — GTA-style 1★–5★ wanted system with road-following Swedish Polis cruisers, foot officers, off-road Forest Rangers with tranquilizer darts, 4★–5★ Police Helicopter with searchlight, destructible props, evasion, and BUSTED flow
  - `src/wolves.js` — Independent roaming Småland grey wolf (`Varg`) wildlife threat
  - `src/game.js` & `src/shell.html` — Pointer Lock, spring-arm camera collision, walkable jetty, deep-water currents, HUD & radar minimap
- The world covers **384 × 784 m** (original Bollstad satellite area + southern crossroads, orchard, and forest pond) with 6 winding forest trails (`skogsstigar`) and 25 apples.
- `src/scores.js` & `supabase.sql` power the run timer, partial run ("Stop & save"), and shared Supabase high score board (falling back to on-device storage).
- `src/world.js` holds the generated world data, biome splat map, and stylized minimap (`tools/upgrade_world.py`).
- `index.html` is a cache-busting loader that always fetches the latest `game.html`. To rebuild `game.html`, run `python3 tools/build.py`.

Original base imagery derived from a Google Maps satellite screenshot (© Google and its data providers).
