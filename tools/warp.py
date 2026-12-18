"""Correct the hand-traced Bollstad/Hjärtstorp data onto true SWEREF 99 positions.

The first Min karta screenshot (Bollstad roads/buildings) and the owner's Hjärtstorp map were georeferenced by eye
against each other, so they carry a smooth error of up to ~10 m. Lantmäteriet's building outlines
(assets/lm/island/byggnader.json, or the older tracing of their map tiles if that file is missing) are exact. Matching the hand-traced buildings to those gives control points; warp(x, z) moves any point of the
hand-traced data by the locally weighted offset (zero far away from the traced area)."""
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
T = ROOT / "assets" / "lm" / "traced"


def _load(use_real=True):
    mk = []
    real = ROOT / "assets" / "lm" / "island" / "byggnader.json"
    max_d = 20 if use_real and real.exists() else 15
    if use_real and real.exists():
        # Lantmäteriet's own building outlines (tools/import_topografi.py): the exact positions
        from shapely.geometry import Polygon
        for b in json.load(open(real))["buildings"]:
            mr = Polygon(b["ring"]).minimum_rotated_rectangle
            c = list(mr.exterior.coords)
            mk.append((mr.centroid.x, mr.centroid.y, math.dist(c[0], c[1]), math.dist(c[1], c[2]), "h" if b["k"] == "h" else "o"))
    else:
        for line in open(T / "minkarta_buildings.csv"):
            f = line.strip().split(",")
            if len(f) == 6:
                mk.append((int(f[0]) / 2, int(f[1]) / 2, int(f[2]) / 2, int(f[3]) / 2, f[5]))
    traced = [(b["x"], b["z"], b["w"], b["d"], "h" if b["kind"] == "house" else "o")
              for b in json.load(open(T / "buildings.json"))["buildings"]]
    traced += [(b["x"], b["z"], b["w"], b["d"], "h" if b["kind"] == "house" else "o")
               for b in json.load(open(T / "hjartstorp.json"))["buildings"]]
    pairs = []
    for x, z, w, d, k in traced:
        best = None
        for m in mk:
            dist = math.hypot(m[0] - x, m[1] - z)
            if dist > max_d or m[4] != k:
                continue
            a0, a1 = sorted((w, d)), sorted((m[2], m[3]))
            if abs(a0[1] - a1[1]) > 0.45 * max(a0[1], a1[1]) + 1.5:
                continue
            if best is None or dist < best[0]:
                best = (dist, m)
        if best:
            pairs.append((x, z, best[1][0] - x, best[1][1] - z))
    # reject pairs that disagree with their neighbours (wrong match)
    good = []
    for p in pairs:
        nb = sorted((q for q in pairs if q is not p), key=lambda q: math.hypot(q[0] - p[0], q[1] - p[1]))[:6]
        if not nb:
            continue
        mx = sorted(q[2] for q in nb)[len(nb) // 2]
        mz = sorted(q[3] for q in nb)[len(nb) // 2]
        if math.hypot(p[2] - mx, p[3] - mz) < 4.5:
            good.append(p)
    return good


CONTROL = _load()
# the control points used before Lantmäteriet's outlines were imported (matched to the Min karta tracing)
CONTROL_MK = _load(use_real=False)


def warp(x, z, control=None):
    """Offset hand-traced point (x, z) onto the true map (inverse-distance weighting, fading out beyond ~250 m)."""
    wsum = ox = oz = 0.0
    near = 1e9
    for cx, cz, dx, dz in (CONTROL if control is None else control):
        d = math.hypot(cx - x, cz - z)
        near = min(near, d)
        w = 1.0 / (d + 25.0) ** 2
        wsum += w; ox += w * dx; oz += w * dz
    if not wsum:
        return x, z
    fade = max(0.0, min(1.0, (400.0 - near) / 250.0))
    return x + ox / wsum * fade, z + oz / wsum * fade


def shift(x, z):
    """How far a point placed against the older Min karta alignment moves now that the real outlines are used.
    For objects that were placed by hand next to a building (props, villagers, the family's spots)."""
    a, b = warp(x, z)
    c, d = warp(x, z, CONTROL_MK)
    return a - c, b - d


if __name__ == "__main__":
    print(len(CONTROL), "control points")
    for p in CONTROL[:10]:
        print([round(v, 1) for v in p])
    for q in [(0, 0), (68, 186), (290, 185), (-200, 600), (500, 700)]:
        print(q, [round(v, 1) for v in warp(*q)])
