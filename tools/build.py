# Assemble game.html from src/shell.html, src/world.js, src/scores.js, and ordered src/*.js modules
# (index.html is the lightweight cache-busting loader that fetches game.html)
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
MODULES = [
    "src/engine.js",
    "src/models.js",
    "src/island.js",
    "src/audio.js",
    "src/wolves.js",
    "src/police.js",
    "src/game.js",
]

shell = (ROOT / "src/shell.html").read_text(encoding="utf-8")
world = (ROOT / "src/world.js").read_text(encoding="utf-8")
scores = (ROOT / "src/scores.js").read_text(encoding="utf-8")
game_bundle = "\n\n".join(
    f"// === {m} ===\n" + (ROOT / m).read_text(encoding="utf-8")
    for m in MODULES
)

out = (
    shell.replace("/*WORLD*/", world)
    .replace("/*SCORES*/", scores)
    .replace("/*GAME*/", game_bundle)
)
(ROOT / "game.html").write_text(out, encoding="utf-8")
print(f"Built game.html ({round(len(out)/1024)} KB) from scores.js + {len(MODULES)} modules + world.js")
