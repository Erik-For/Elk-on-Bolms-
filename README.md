# The elk of Bolmsö

A small 3D browser game: you are an elk running around Bollstad Hjärtstorp 2 on Bolmsö (lake Bolmen, Småland), eating apples. It is made for phones and works with no install. Open `index.html` (a small loader that always fetches the newest `game.html`) or `game.html` directly.

## Controls
- Phone: drag on the left half to run (push far to gallop), drag on the right half to look. Use the Jump and Zoom buttons. Tap the minimap to enlarge it.
- Keyboard: WASD or the arrow keys, Shift to gallop, Space to jump.

## How it's built
- A plain WebGL2 engine written for this game, with no dependencies (`src/game.js`).
- The world covers about 380 × 620 m. It was traced from a satellite screenshot:
  - lake shoreline, forest density and open fields come from the pixel colours (`tools/prep.py`, `tools/export.py`)
  - roads and 47 buildings were hand-traced
- Terrain height is made up (gentle slopes up from the lake), not real elevation data.
- `src/world.js` holds the generated world data and the ground texture.
- To rebuild `game.html`, run `python3 tools/build.py`.

The ground texture comes from a Google Maps satellite screenshot, so the imagery is © Google and its data providers.
