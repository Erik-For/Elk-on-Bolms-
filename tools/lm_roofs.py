"""Building heights and roof shapes from Lantmäteriet's laser point cloud (Laserdata Nedladdning, skog).

Runs in GitHub Actions (mode "roofs" of .github/workflows/lantmateriet.yml) with the LM_USER / LM_PASS secrets.
For every building in assets/lm/island/byggnader.json, and for every body the game draws it as (see
tools/footprint.py), it measures from the laser points above the ground inside the outline:
  eave   height of the walls (metres above the ground), from the points along the eaves
  ridge  height of the ridge (metres above the ground)
  axis   "w" if the ridge runs along the body's w side (the side footprint.decompose calls w), "d" if across
Writes assets/lm/island/roofs.json, one entry per building in byggnader.json:
  {"whole": [eave, ridge, axis] or null, "parts": [[eave, ridge, axis] or null, ...]}
"whole" is the building measured as one simple body (used for the family's houses, which stay one body).

  python tools/lm_roofs.py            # needs laspy[lazrs], shapely, pyproj, numpy, requests

Data: (c) Lantmäteriet, open data.
"""
import json
import math
import os
import pathlib
import sys

import numpy as np
import requests
import shapely
from shapely.geometry import Polygon

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from footprint import decompose  # noqa: E402

I = ROOT / "assets" / "lm" / "island"
META = json.load(open(I / "meta.json"))
PE, PN = META["pin"]["e3006"], META["pin"]["n3006"]
AUTH = (os.environ.get("LM_USER", ""), os.environ.get("LM_PASS", ""))
UA = {"User-Agent": "ElkOnBolmso/1.0 (github.com/ghosthugger/Elk-on-Bolms-)"}
STAC = "https://api.lantmateriet.se/stac-hojd/v1"
CACHE = ROOT / ".lm_cache" / "laser"


def to3006(x, z):
    return x + PE, PN - z


def search(bbox):
    url, params, out = f"{STAC}/search", {"collections": "dsm-skoglig-copc", "bbox": ",".join(map(str, bbox)), "limit": 100}, []
    while url:
        r = requests.get(url, headers=UA, auth=AUTH, params=params, timeout=60)
        r.raise_for_status()
        j = r.json()
        out += j.get("features", [])
        nxt = [l for l in j.get("links", []) if l.get("rel") == "next"]
        url, params = (nxt[0]["href"], None) if nxt else (None, None)
    return out


def latest_per_tile(items):
    """Items are named <survey>-<tile>; keep the newest survey of each tile."""
    best = {}
    for it in items:
        sid, _, tile = it["id"].partition("-")
        key = tile or it["id"]
        when = it.get("properties", {}).get("datetime") or it.get("properties", {}).get("start_datetime") or sid
        if key not in best or when > best[key][0]:
            best[key] = (when, it)
    return [v[1] for v in best.values()]


def fetch(it):
    CACHE.mkdir(parents=True, exist_ok=True)
    p = CACHE / (it["id"] + ".copc.laz")
    if not p.exists():
        with requests.get(it["assets"]["data"]["href"], headers=UA, auth=AUTH, timeout=900, stream=True) as r:
            r.raise_for_status()
            with open(str(p) + ".part", "wb") as f:
                for chunk in r.iter_content(1 << 20):
                    f.write(chunk)
        os.replace(str(p) + ".part", p)
    return p


def body_frame(cx, cz, r):
    """game (x, z) body centre + angle -> function mapping 3006 points to body-local (u along w, v along d)."""
    e0, n0 = to3006(cx, cz)
    c, s = math.cos(r), math.sin(r)

    def local(E, N):
        dx, dz = E - e0, -(N - n0)
        return dx * c + dz * s, -dx * s + dz * c
    return local


def measure(E, N, Hg, body):
    """Laser points (E, N, height above ground) -> [eave, ridge, axis] for a body, or None."""
    u, v = body_frame(body["p"][0], body["p"][1], body["r"])(E, N)
    hw, hd = body["w"] / 2, body["d"] / 2
    inside = (np.abs(u) < hw - 0.3) & (np.abs(v) < hd - 0.3)
    if inside.sum() < 8:
        return None
    u, v, h = u[inside], v[inside], Hg[inside]
    h = h[(h > 1.2) & (h < 25)] if ((h > 1.2) & (h < 25)).sum() >= 8 else None
    if h is None:
        return None
    keep = (Hg[inside] > 1.2) & (Hg[inside] < 25)
    u, v = u[keep], v[keep]
    ridge = float(np.percentile(h, 95))
    # The ridge runs where the roof is highest: compare the middle strip along w with the middle strip along d
    mid_w = np.abs(v) < max(0.6, hd * 0.2)
    mid_d = np.abs(u) < max(0.6, hw * 0.2)
    side_w = np.abs(v) > hd * 0.6          # along the eaves if the ridge runs along w
    side_d = np.abs(u) > hw * 0.6
    def med(m):
        return float(np.median(h[m])) if m.sum() >= 3 else None
    a_w = (med(mid_w) or 0) - (med(side_w) or ridge)
    a_d = (med(mid_d) or 0) - (med(side_d) or ridge)
    axis = "w" if a_w >= a_d else "d"
    # eaves: fit the roof slope (height against distance from the ridge line) and read it off at the wall
    q, half = (np.abs(v), hd) if axis == "w" else (np.abs(u), hw)
    sl = q > half * 0.25
    eave = None
    if sl.sum() >= 6 and np.ptp(q[sl]) > 0.5:
        b_, a_ = np.polyfit(q[sl], h[sl], 1)
        if b_ < 0.15:                      # sloping down towards the wall, or flat
            eave = float(a_ + b_ * half)
    if eave is None or eave < 1.5:
        eave = med(side_w if axis == "w" else side_d) or float(np.percentile(h, 15))
    eave = min(eave, ridge)
    return [round(eave, 2), round(ridge, 2), axis]


def main():
    data = json.load(open(I / "byggnader.json"))
    blds = data["buildings"]
    polys = [Polygon([to3006(x, z) for x, z in b["ring"]]) for b in blds]
    bodies = [decompose(b["ring"]) for b in blds]
    wholes = []
    for b in blds:
        mr = Polygon(b["ring"]).minimum_rotated_rectangle
        c = list(mr.exterior.coords)
        wholes.append({"p": [mr.centroid.x, mr.centroid.y], "w": math.dist(c[0], c[1]), "d": math.dist(c[1], c[2]),
                       "r": math.atan2(c[1][1] - c[0][1], c[1][0] - c[0][0])})
    union = shapely.union_all(polys)
    e0, n0, e1, n1 = union.bounds
    from pyproj import Transformer
    t = Transformer.from_crs("EPSG:3006", "EPSG:4326", always_xy=True)
    lo0, la0 = t.transform(e0, n0)
    lo1, la1 = t.transform(e1, n1)
    items = latest_per_tile(search([lo0 - 0.01, la0 - 0.01, lo1 + 0.01, la1 + 0.01]))
    print(f"{len(items)} laser tiles for {len(blds)} buildings", flush=True)
    out = [None] * len(blds)
    tree = shapely.STRtree(polys)
    import laspy
    for k, it in enumerate(items):
        tb = shapely.box(*it["bbox"]) if "bbox" in it else None
        path = fetch(it)
        with laspy.open(path) as f:
            las = f.read()
        X, Y, Z = np.asarray(las.x), np.asarray(las.y), np.asarray(las.z)
        C = np.asarray(las.classification)
        tile = shapely.box(X.min(), Y.min(), X.max(), Y.max())
        idx = [i for i in tree.query(tile) if out[i] is None and polys[i].centroid.within(tile)]
        gnd = C == 2
        GX, GY, GZ = X[gnd], Y[gnd], Z[gnd]
        ok = ~np.isin(C, (2, 7, 9, 18))
        PX, PY, PZ = X[ok], Y[ok], Z[ok]
        # bucket points by 10 m cells for fast lookups
        def grid(xs, ys):
            keys = (np.floor(xs / 10).astype(np.int64) << 20) + np.floor(ys / 10).astype(np.int64)
            order = np.argsort(keys)
            return keys[order], order
        gk, go = grid(GX, GY)
        pk, po = grid(PX, PY)
        def pick(keys, order, xs, ys, bb, pad):
            ids = []
            for cx in range(int(math.floor((bb[0] - pad) / 10)), int(math.floor((bb[2] + pad) / 10)) + 1):
                for cy in range(int(math.floor((bb[1] - pad) / 10)), int(math.floor((bb[3] + pad) / 10)) + 1):
                    key = (cx << 20) + cy
                    a, b_ = np.searchsorted(keys, key), np.searchsorted(keys, key, side="right")
                    ids.append(order[a:b_])
            return np.concatenate(ids) if ids else np.zeros(0, np.int64)
        done = 0
        for i in idx:
            bb = polys[i].bounds
            gi = pick(gk, go, GX, GY, bb, 4)
            ring = polys[i].buffer(4).difference(polys[i].buffer(0.8))
            gm = shapely.contains_xy(ring, GX[gi], GY[gi]) if len(gi) else np.zeros(0, bool)
            if gm.sum() < 3:
                continue
            ground = float(np.median(GZ[gi][gm]))
            pi = pick(pk, po, PX, PY, bb, 0)
            if not len(pi):
                continue
            m = shapely.contains_xy(polys[i], PX[pi], PY[pi])
            E, N, Hg = PX[pi][m], PY[pi][m], PZ[pi][m] - ground
            if len(E) < 8:
                continue
            out[i] = {"whole": measure(E, N, Hg, wholes[i]), "parts": [measure(E, N, Hg, q) for q in bodies[i]]}
            done += 1
        print(f"tile {k + 1}/{len(items)} {it['id']}: {done} buildings measured", flush=True)
        path.unlink()
    n = sum(1 for o in out if o)
    with open(I / "roofs.json", "w") as f:
        f.write('{"source": "(c) Lantmäteriet, Laserdata Nedladdning skog (open data)", "note": "per building in byggnader.json: whole/parts = [eave m, ridge m, ridge axis w|d] above the ground", "roofs": [\n')
        f.write(",\n".join(json.dumps(o, separators=(",", ":")) for o in out) + "\n]}\n")
    print(f"{n} of {len(blds)} buildings measured -> assets/lm/island/roofs.json")


if __name__ == "__main__":
    main()
