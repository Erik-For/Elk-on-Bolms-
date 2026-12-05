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
  - `src/island.js` — Low-detail 3D map of surrounding Lake Bolmen mainland shores & 15 islets, plus Bolmsöbron (blocked northern bridge), Bolmsöleden (blocked southern ferry pier & docked yellow car ferry), and Bolmsö Kyrka (white island church & wooden belfry)
  - `src/audio.js` — Procedural Web Audio API synthesizer (surface-aware hoofsteps, crunches, smashes, elk bellow, Fika chime, car alarms, sirens, helicopter, wolf cues)
  - `src/police.js` — GTA-style 1★–5★ wanted system with Elk Tax villager/crate drops (bonus apples & Fika *Kanelbulle* turbo boosts), car alarm distractions, directional vision cones, forest/lake stealth evasion, Viking *Skeppsättning* sanctuaries, Polis cruisers, officers, off-road rangers, and 4★–5★ helicopter searchlight
  - `src/wolves.js` — Independent roaming Småland grey wolf (`Varg`) wildlife threat (scared off by car alarms & antler rams)
  - `src/game.js` & `src/shell.html` — Pointer Lock + mobile touch controls, spring-arm camera collision, walkable jetty/bridge/ferry decks, 360° Lake Bolmen escape-prevention currents, HUD & GTA radar minimap
- The playable world covers the **entire Bolmsö Island (900 × 1440 m)** completely surrounded by Lake Bolmen, preserving Bollstad Hjärtstorp 2 in the NW alongside northern Bolmsöbron, eastern Kyrkby, and southern Lanthandel & ferry terminal, with 25 apples and winding forest trails (`skogsstigar`).
- `src/scores.js` & `supabase.sql` power the run timer, partial run ("Stop & save"), and shared Supabase high score board (falling back to on-device storage).
- `src/world.js` holds the generated full-island world data, biome splat map, and stylized minimap (`tools/build_island.py`).
- `index.html` is a cache-busting loader that always fetches the latest `game.html`. To rebuild `game.html`, run `python3 tools/build.py`.

Original base imagery derived from a Google Maps satellite screenshot (© Google and its data providers).
