# Assemble index.html from src/shell.html, src/world.js (made by tools/export.py) and src/game.js
import pathlib
r=pathlib.Path(__file__).resolve().parent.parent
s=(r/'src/shell.html').read_text()
s=s.replace('/*WORLD*/',(r/'src/world.js').read_text()).replace('/*SCORES*/',(r/'src/scores.js').read_text()).replace('/*GAME*/',(r/'src/game.js').read_text())
(r/'index.html').write_text(s)
