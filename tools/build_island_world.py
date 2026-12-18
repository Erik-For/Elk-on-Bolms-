"""Build src/world.js for the WHOLE of Bolmsö at real 1:1 scale (streamed by src/stream.js).

Inputs (assets/lm/island/, from .github/workflows/lantmateriet.yml):
  dtm_4m.png + meta.json   Lantmäteriet Markhöjdmodell, 4 m
  marktacke.geojson        Lantmäteriet land cover
  ortnamn.geojson          Lantmäteriet place names
  osm.json                 OpenStreetMap roads, tracks, bridges, ferry route, shops
  byggnader.json           Lantmäteriet building outlines and jetties (tools/import_topografi.py)
Plus the detailed Bollstad map (assets/lm/traced/*.json and the current Bollstad gameplay objects).

Run:  python3 tools/build_island_world.py && python3 tools/build.py
"""
import base64, heapq, io, json, math, pathlib, random, sys
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from sweref import to3006  # noqa: E402
from warp import warp, shift  # noqa: E402  hand-traced data -> true map positions (see tools/warp.py)
def W2(x, z):
    a, b = warp(x, z)
    return round(a, 2), round(b, 2)

I = ROOT / "assets" / "lm" / "island"
META = json.load(open(I / "meta.json"))
PE, PN = META["pin"]["e3006"], META["pin"]["n3006"]
AE0, AN0, AE1, AN1 = META["area"]
LAKE = 141.48
rng = random.Random(42)
np.random.seed(42)

# Bollstad core (the detailed area traced from Min karta) in game coordinates
CORE = dict(x0=-296.0, z0=-910.0, x1=603.0, z1=783.0)


def g(e, n):
    return e - PE, -(n - PN)


def ll(lat, lon):
    return g(*to3006(lat, lon))


OX, OZ = g(AE0, AN1)
WM, HM = AE1 - AE0, AN1 - AN0
CELL = 8.0
GW, GH = int(WM / CELL) + 1, int(HM / CELL) + 1
print(f"area {WM / 1000:.1f} x {HM / 1000:.1f} km, origin ({OX:.0f},{OZ:.0f}), height grid {GW}x{GH}")


def in_core(x, z, pad=0):
    return CORE["x0"] - pad < x < CORE["x1"] + pad and CORE["z0"] - pad < z < CORE["z1"] + pad


# ---------------- land cover raster ----------------
MKR = 6.0   # biome resolution (m)
BW, BH = int(WM / MKR), int(HM / MKR)
CL = {"Sjö": 1, "Barr- och blandskog": 2, "Lövskog": 3, "Åker": 4, "Öppen mark": 5, "Bebyggelse": 5, "Låg bebyggelse": 5,
      "Sankmark, fast": 6, "Sankmark, våt": 7, "Fruktodling": 5, "Vattendragsyta": 1, "Anlagt vatten": 1}
LC = np.full((BH, BW), 2, np.uint8)
MK = json.load(open(I / "marktacke.geojson"))


def px(e, n):
    return ((e - AE0) / MKR, (AN1 - n) / MKR)


order = ["Barr- och blandskog", "Lövskog", "Öppen mark", "Bebyggelse", "Låg bebyggelse", "Fruktodling", "Åker",
         "Sankmark, fast", "Sankmark, våt", "Sjö", "Vattendragsyta", "Anlagt vatten"]
for cls in order:
    for f in MK["features"]:
        if f["properties"]["objekttyp"] != cls:
            continue
        geom = f["geometry"]
        polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"] if geom["type"] == "MultiPolygon" else []
        for poly in polys:
            rings = [np.round(np.array([px(q[0], q[1]) for q in r], np.float32) * 4).astype(np.int32) for r in poly]
            cv2.fillPoly(LC, [rings[0]], CL[cls], shift=2)
            for h in rings[1:]:
                cv2.fillPoly(LC, [h], 2, shift=2)
# Areas the owner circled as mainly birch and other broad-leaved trees
_dec = np.zeros((BH, BW), np.uint8)
for _poly in json.load(open(ROOT / "assets" / "lm" / "traced" / "deciduous.json"))["polygons"]:
    cv2.fillPoly(_dec, [np.array([[(W2(x, z)[0] - OX) / MKR, (W2(x, z)[1] - OZ) / MKR] for x, z in _poly], np.int32)], 1)
LC[(_dec > 0) & (LC != 1)] = 3

# open gravel/grass parking spot for the family's three cars by the access road (no trees there)
for _cx, _cz in (W2(33.9, -16.8), W2(47.2, -15.1), W2(35.6, -3.6), W2(41.0, -10.0)):
    cv2.circle(LC, (int((_cx - OX) / MKR), int((_cz - OZ) / MKR)), 2, 5, -1)

# Roadside detail from Street View: strips of field / broad-leaved / spruce / mixed woods along a route
ROADSIDE = json.load(open(ROOT / "assets" / "lm" / "traced" / "roadside_hjartstorp.json"))
def _along(route, d, side, off):
    """Point at distance d along route, offset sideways (L or R, facing along the route)."""
    acc = 0.0
    for a, b in zip(route, route[1:]):
        L = math.dist(a, b)
        if acc + L >= d or b is route[-1]:
            f = max(0.0, min(1.0, (d - acc) / (L or 1)))
            ux, uz = (b[0] - a[0]) / (L or 1), (b[1] - a[1]) / (L or 1)
            nx, nz = (uz, -ux) if side == "L" else (-uz, ux)
            return a[0] + (b[0] - a[0]) * f + nx * off, a[1] + (b[1] - a[1]) * f + nz * off
        acc += L
    return route[-1][0], route[-1][1]
_KIND = {"field": 4, "open": 5, "decid": 3, "spruce": 2}
for st in ROADSIDE["strips"]:
    d0, d1 = st["d"]
    d = d0
    while d < d1:
        e = min(d1, d + 4)
        q = [_along(ROADSIDE["route"], d, st["side"], 3), _along(ROADSIDE["route"], e, st["side"], 3),
             _along(ROADSIDE["route"], e, st["side"], st["w"]), _along(ROADSIDE["route"], d, st["side"], st["w"])]
        poly = np.array([[(x - OX) / MKR, (z - OZ) / MKR] for x, z in q], np.int32)
        m = np.zeros((BH, BW), np.uint8)
        cv2.fillPoly(m, [poly], 1)
        sel = (m > 0) & (LC != 1)
        if st["kind"] == "mixed":   # patches of broad-leaved and spruce
            yy, xx = np.nonzero(sel)
            LC[yy, xx] = np.where(((xx // 2 + yy // 2) % 2) == 0, 3, 2)
        else:
            LC[sel] = _KIND[st["kind"]]
        d = e

# Land-cover "Sjö" also marks small inland ponds and pits lying well above Lake Bolmen. The game has one water
# level (Bolmen's), so treating those as lake dug 10-20 m deep holes into the land. Lake surface in the
# elevation model sits at Bolmen's level, so anything clearly higher becomes wet marsh at its real height.
_dtm0 = np.asarray(Image.open(I / META["dtm"]["file"])).astype(np.float32)
_dtm0 = np.where(_dtm0 == 65535, np.nan, _dtm0 / 100 + META["dtm"]["base_m"] - LAKE)
_dtmLC = cv2.resize(np.nan_to_num(_dtm0, nan=0.0), (BW, BH), interpolation=cv2.INTER_AREA)
_nc, _lab = cv2.connectedComponents((LC == 1).astype(np.uint8), connectivity=8)
_med = np.zeros(_nc, np.float32)
for _k in range(1, _nc):
    _med[_k] = np.median(_dtmLC[_lab == _k])
_pond = (_lab > 0) & (_med[_lab] > 1.2)
print(f"inland ponds above lake level: {int(_pond.sum() * MKR * MKR / 1e4)} ha (kept as shallow ponds at their own level)")
WATER = ((LC == 1) & ~_pond).astype(np.uint8)
DW = cv2.distanceTransform(WATER, cv2.DIST_L2, 5) * MKR
DL = cv2.distanceTransform(1 - WATER, cv2.DIST_L2, 5) * MKR


def lc_at(x, z):
    c, r = int((x - OX) / MKR), int((z - OZ) / MKR)
    return int(LC[r, c]) if 0 <= r < BH and 0 <= c < BW else 1


def water_d(x, z):
    c, r = int((x - OX) / MKR), int((z - OZ) / MKR)
    if not (0 <= r < BH and 0 <= c < BW):
        return 99.0
    return float(DW[r, c]) if WATER[r, c] else -float(DL[r, c])


# ---------------- heights (8 m grid, 0.25 m steps, uint8) ----------------
D = np.asarray(Image.open(I / META["dtm"]["file"])).astype(np.float32)
nod = D == 65535
D = D / 100 + META["dtm"]["base_m"]
D[nod] = LAKE
D = cv2.resize(D, (GW, GH), interpolation=cv2.INTER_AREA) - LAKE
wg = cv2.resize(WATER.astype(np.float32), (GW, GH), interpolation=cv2.INTER_AREA)
dwg = cv2.resize(DW, (GW, GH), interpolation=cv2.INTER_LINEAR)
dlg = cv2.resize(DL, (GW, GH), interpolation=cv2.INTER_LINEAR)
H = np.where(wg > 0.5, -(0.35 + np.minimum(dwg * 0.05, 4.4)), np.maximum(D, 0.18 + np.minimum(dlg * 0.02, 0.4)))
H = cv2.GaussianBlur(H.astype(np.float32), (0, 0), 0.6)
# 4 m detail patch around Bollstad / Hjärtstorp straight from the elevation model (the 8 m grid smooths away the
# banks between the houses and the roads). Water keeps the lake bed from the 8 m grid; the border blends into it.
_D4 = np.asarray(Image.open(I / META["dtm"]["file"])).astype(np.float32)
_D4 = np.where(_D4 == 65535, LAKE, _D4 / 100 + META["dtm"]["base_m"]) - LAKE
_P0x, _P0z, _P1x, _P1z = -460.0, -980.0, 820.0, 880.0
_pi0, _pj0 = int((_P0x - OX) / 4), int((_P0z - OZ) / 4)
_pw, _ph = int((_P1x - _P0x) / 4), int((_P1z - _P0z) / 4)
_px0, _pz0 = OX + (_pi0 + 0.5) * 4, OZ + (_pj0 + 0.5) * 4
_xs = _px0 + np.arange(_pw) * 4
_zs = _pz0 + np.arange(_ph) * 4
_gx = (_xs - OX) / CELL
_gz = (_zs - OZ) / CELL
_Hup = cv2.remap(H.astype(np.float32), *np.meshgrid(_gx.astype(np.float32), _gz.astype(np.float32)), cv2.INTER_LINEAR)
_Dp = _D4[_pj0:_pj0 + _ph, _pi0:_pi0 + _pw]
_patch = np.where(_Hup < 0, _Hup, np.maximum(_Dp, 0.18))
_bx = np.minimum(np.arange(_pw), np.arange(_pw)[::-1])[None, :] * 4
_bz = np.minimum(np.arange(_ph), np.arange(_ph)[::-1])[:, None] * 4
_wb = np.clip(np.minimum(_bx, _bz) / 40.0, 0, 1)
_patch = _patch * _wb + _Hup * (1 - _wb)
HPATCH = {"x0": round(float(_px0), 2), "z0": round(float(_pz0), 2), "cell": 4, "w": int(_pw), "h": int(_ph),
          "u8": base64.b64encode(np.clip(np.round((_patch + 5) / 0.25), 0, 255).astype(np.uint8).tobytes()).decode()}
print(f"height patch {_pw}x{_ph} at 4 m")

# Granite rocks showing above the water off Bollstad (placed from a satellite view the user marked up)
LAKE_ROCKS = [{"x": -140.8, "z": -122.6, "l": 3.6, "w": 3.0, "r": 0.6, "top": 1.0}, {"x": -176.4, "z": -77.0, "l": 3.2, "w": 2.7, "r": 0.6, "top": 0.9}, {"x": -93.8, "z": -35.4, "l": 13.3, "w": 3.6, "r": -0.513, "top": 1.2}, {"x": -42.3, "z": -36.1, "l": 10.3, "w": 3.4, "r": 0.0, "top": 1.1}]
for _r in LAKE_ROCKS:   # placed from a satellite view lined up with the hand-traced roads
    _r["x"], _r["z"] = W2(_r["x"], _r["z"])
# Inland ponds: water surface at the pond's own height (median of the elevation model over it, which
# measures the water surface), bed shallow: 0.4 m at the edge sloping to at most 1.2 m
_pg = cv2.resize(_pond.astype(np.float32), (GW, GH), interpolation=cv2.INTER_AREA) > 0.45
_pn, _plab = cv2.connectedComponents(_pg.astype(np.uint8), connectivity=8)
_pdist = cv2.distanceTransform(_pg.astype(np.uint8), cv2.DIST_L2, 3) * CELL
PONDS = []
for _k in range(1, _pn):
    _m = _plab == _k
    if _m.sum() < 2:
        continue
    _y = float(np.median(D[_m]))
    H[_m] = np.minimum(H[_m], _y - np.minimum(1.2, 0.4 + 0.06 * _pdist[_m]))
    # the ring of land around it must not dip below the water, or the water sheet would show through
    _ring = cv2.dilate(_m.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & ~_m
    H[_ring] = np.maximum(H[_ring], _y + 0.12)
    _rows, _cols = np.nonzero(_m | _ring)   # water sheet spans the pond and its shore ring (hidden under the ring's land)
    runs = []
    for _r in np.unique(_rows):
        cs = np.sort(_cols[_rows == _r])
        st = cs[0]
        for a, b in zip(cs, list(cs[1:]) + [None]):
            if b is None or b != a + 1:
                runs.append([int(_r), int(st), int(a)])
                st = b
    PONDS.append({"y": round(_y, 2), "runs": runs})
print(f"{len(PONDS)} ponds")

# rocky shoal around each rock: the bed rises towards it
_gx = OX + np.arange(GW) * CELL
_gz = OZ + np.arange(GH) * CELL
for _r in LAKE_ROCKS:
    _c0, _c1 = int((_r["x"] - 60 - OX) / CELL), int((_r["x"] + 60 - OX) / CELL) + 1
    _r0, _r1 = int((_r["z"] - 60 - OZ) / CELL), int((_r["z"] + 60 - OZ) / CELL) + 1
    _X, _Z = np.meshgrid(_gx[_c0:_c1], _gz[_r0:_r1])
    _d = np.maximum(0, np.hypot(_X - _r["x"], _Z - _r["z"]) - _r["l"] / 2)
    _sub = H[_r0:_r1, _c0:_c1]
    H[_r0:_r1, _c0:_c1] = np.where(_sub < 0, np.maximum(_sub, -0.9 - _d * 0.06), _sub)
HMIN, HSTEP = -5.0, 0.25
q = (H - HMIN) / HSTEP
# error-diffusion along rows hides 0.25 m terracing
qi = np.zeros_like(q, dtype=np.uint8)
err = np.zeros(GW, np.float32)
for j in range(GH):
    row = q[j] + err * 0.5
    r = np.clip(np.round(row), 0, 255)
    err = row - r
    qi[j] = r.astype(np.uint8)
print(f"heights {H.min():.1f}..{H.max():.1f} m (lake = 0)")


def h_at(x, z):
    fx, fz = (x - OX) / CELL, (z - OZ) / CELL
    i, j = int(np.clip(math.floor(fx), 0, GW - 2)), int(np.clip(math.floor(fz), 0, GH - 2))
    a, b = fx - i, fz - j
    return float(H[j, i] * (1 - a) * (1 - b) + H[j, i + 1] * a * (1 - b) + H[j + 1, i] * (1 - a) * b + H[j + 1, i + 1] * a * b)


# ---------------- OpenStreetMap roads, tracks, bridges, ferry, POIs ----------------
OSM = json.load(open(I / "osm.json"))
ROADW = {"tertiary": ("paved", 6.0), "secondary": ("paved", 6.5), "unclassified": ("road", 4.8), "residential": ("road", 4.4), "service": ("road", 3.6)}
roads, trails, bridges = [], [], []
graph = {}          # node id -> list of (node id, metres)
nodexz = {}
pois = {}


TR = json.load(open(ROOT / "assets" / "lm" / "traced" / "roads.json"))["roads"]
_snapf = ROOT / "assets" / "lm" / "traced" / "roads_snapped.json"
_snapped = json.load(open(_snapf))["roads"] if _snapf.exists() else None
for _i, _r in enumerate(TR):
    # snapped onto the road centrelines of Lantmäteriet's map; otherwise just the smooth correction
    _r["p"] = _snapped[_i] if _snapped and _i < len(_snapped) else [list(W2(*q)) for q in _r["p"]]
# grid hash of the traced Bollstad road segments, for removing OSM duplicates of them
TRSEG = {}
for r in TR:
    for a, b in zip(r["p"], r["p"][1:]):
        for gx in range(int(min(a[0], b[0]) // 32) - 1, int(max(a[0], b[0]) // 32) + 2):
            for gz in range(int(min(a[1], b[1]) // 32) - 1, int(max(a[1], b[1]) // 32) + 2):
                TRSEG.setdefault((gx, gz), []).append((a, b))


def near_traced(x, z):
    """(distance, closest point) to the traced road network, or (inf, None)."""
    best, bp = float("inf"), None
    for a, b in TRSEG.get((int(x // 32), int(z // 32)), ()):
        dx, dz = b[0] - a[0], b[1] - a[1]
        L2 = dx * dx + dz * dz or 1e-9
        t = max(0.0, min(1.0, ((x - a[0]) * dx + (z - a[1]) * dz) / L2))
        px, pz = a[0] + dx * t, a[1] + dz * t
        d = math.hypot(x - px, z - pz)
        if d < best:
            best, bp = d, (px, pz)
    return best, bp


def uncovered_pieces(pts, cover=14.0):
    """Split an OSM polyline into the parts NOT already drawn by a traced Bollstad road. Each part is
    extended onto the traced road it leaves from / runs into, so junctions join with no gap."""
    dense = []
    for a, b in zip(pts, pts[1:]):
        n = max(1, int(math.ceil(math.hypot(b[0] - a[0], b[1] - a[1]) / 4.0)))
        dense += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n)]
    dense.append(tuple(pts[-1]))
    info = [near_traced(x, z) for x, z in dense]
    cov = [d < cover for d, _ in info]
    pieces, k = [], 0
    while k < len(dense):
        if cov[k]:
            k += 1
            continue
        j = k
        while j + 1 < len(dense) and not cov[j + 1]:
            j += 1
        piece = dense[k:j + 1]
        # an OSM copy of a traced road drawn a few tens of metres off: drop it rather than show a parallel road
        if sum(info[q][0] < 38 for q in range(k, j + 1)) > 0.7 * (j + 1 - k):
            k = j + 1
            continue
        if k > 0:
            piece = [info[k - 1][1]] + piece
        if j + 1 < len(dense):
            piece = piece + [info[j + 1][1]]
        # thin the 4 m resampling back out where the line is straight
        out = [piece[0]]
        for q in range(1, len(piece) - 1):
            a, b, c = out[-1], piece[q], piece[q + 1]
            cr = abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))
            if cr > 0.6 * math.hypot(c[0] - a[0], c[1] - a[1]) or math.hypot(b[0] - a[0], b[1] - a[1]) > 40:
                out.append(b)
        out.append(piece[-1])
        both_asphalt = k > 0 and j + 1 < len(dense) and is_asph(info[k - 1][1]) and is_asph(info[j + 1][1])
        pieces.append((out, both_asphalt))
        k = j + 1
    return pieces


def is_asph(pt):
    """Is the traced road nearest this point an asphalt one?"""
    best, asph = float("inf"), False
    for r in TR:
        if r.get("small"):
            continue
        for a, b in zip(r["p"], r["p"][1:]):
            dx, dz = b[0] - a[0], b[1] - a[1]
            L2 = dx * dx + dz * dz or 1e-9
            t = max(0.0, min(1.0, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dz) / L2))
            d = math.hypot(pt[0] - a[0] - dx * t, pt[1] - a[1] - dz * t)
            if d < best:
                best = d
    return best < 1.0


def clip_t(a, b):
    """Parameter t where segment a->b crosses the core rectangle edge (Liang-Barsky entry/exit)."""
    ts = []
    for k, (lo, hi) in ((0, (CORE["x0"], CORE["x1"])), (1, (CORE["z0"], CORE["z1"]))):
        d = b[k] - a[k]
        if abs(d) > 1e-9:
            for edge in (lo, hi):
                t = (edge - a[k]) / d
                if 0 < t < 1:
                    p = (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
                    o = p[1 - k]
                    if (CORE["z0"] if k == 0 else CORE["x0"]) - 1e-6 <= o <= (CORE["z1"] if k == 0 else CORE["x1"]) + 1e-6:
                        ts.append(t)
    return sorted(ts)


def outside_core_pieces(pts):
    """Split a polyline into the parts that lie outside the Bollstad core, cut exactly at its edge."""
    pieces, cur = [], []
    for k in range(len(pts)):
        p = pts[k]
        if k == 0:
            if not in_core(*p):
                cur.append(p)
            continue
        a = pts[k - 1]
        for t in clip_t(a, p):
            q = (a[0] + (p[0] - a[0]) * t, a[1] + (p[1] - a[1]) * t)
            m = (a[0] + (p[0] - a[0]) * (t - 1e-4), a[1] + (p[1] - a[1]) * (t - 1e-4))
            if in_core(*m):       # entering the outside world
                cur = [q]
            else:                 # leaving it
                cur.append(q)
                pieces.append(cur)
                cur = []
        if not in_core(*p):
            cur.append(p)
    if len(cur) >= 2:
        pieces.append(cur)
    return pieces


def inside(x, z, pad=0):
    return OX + pad < x < OX + WM - pad and OZ + pad < z < OZ + HM - pad


for el in OSM["elements"]:
    t = el.get("tags", {})
    if el["type"] == "node":
        nm = t.get("name")
        if nm:
            pois[nm] = ll(el["lat"], el["lon"])
        continue
    if el["type"] != "way" or "geometry" not in el:
        continue
    hw = t.get("highway")
    pts = [ll(p["lat"], p["lon"]) if p else None for p in el["geometry"]]
    ids = el.get("nodes", [])
    # routing graph (roads drivable by a tractor, bridges included)
    if hw in ROADW or (hw == "track" and t.get("tracktype") in (None, "grade1", "grade2")):
        for k in range(len(ids) - 1):
            a, b = pts[k], pts[k + 1]
            if a is None or b is None:
                continue
            d = math.hypot(a[0] - b[0], a[1] - b[1])
            nodexz[ids[k]], nodexz[ids[k + 1]] = a, b
            graph.setdefault(ids[k], []).append((ids[k + 1], d))
            graph.setdefault(ids[k + 1], []).append((ids[k], d))
    good = [p for p in pts if p and inside(*p)]
    if len(good) < 2:
        continue
    mid = good[len(good) // 2]
    if t.get("bridge") == "yes" and hw in ROADW:
        bridges.append({"a": [round(good[0][0], 1), round(good[0][1], 1)], "b": [round(good[-1][0], 1), round(good[-1][1], 1)], "w": ROADW[hw][1] + 1.2})
        continue
    # Around Bollstad the precisely traced roads are drawn; OSM fills in whatever they don't cover and is
    # joined onto them (cutting OSM at the area edge left gaps and dead-end stubs)
    surf = t.get("surface", "")
    for piece, link in uncovered_pieces(good):
        P = [[round(x, 1), round(z, 1)] for x, z in piece]
        if len(P) < 2:
            continue
        L = sum(math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) for i in range(len(P) - 1))
        if L < 3:
            continue
        if hw in ROADW:
            n, w = ROADW[hw]
            if hw == "service" and L < 120:
                continue
            if surf in ("asphalt", "paved", "chipseal", "concrete"):
                n = "paved"
            elif link and not surf:
                n = "paved"     # untagged link between two asphalt roads: same road, keep it asphalt
            elif surf in ("gravel", "fine_gravel", "unpaved", "compacted", "dirt", "pebblestone", "ground", "grass"):
                n = "road"
            roads.append({"n": n if n == "paved" else f"r{len(roads)}", "w": w, "p": P})
        elif hw in ("track", "path", "footway"):
            trails.append({"n": t.get("name", hw), "w": 2.8 if hw == "track" else 1.8, "p": P})

for k, r in enumerate(TR):
    roads.append({"n": "main" if r["main"] else ("paved" if not r.get("small") else f"t{k}"),
                  "w": 6.5 if r["main"] else (5.2 if not r.get("small") else 4.2), "p": r["p"]})
# Street View: the road from the Hjärtstorp/Haga intersection to the main road is narrow asphalt
def _near_route(p, r=7.0):
    R = ROADSIDE["route"]
    return min(math.hypot(p[0] - a[0], p[1] - a[1]) for a in R[::2]) < r
for r in roads:
    if sum(_near_route(q) for q in r["p"]) >= 0.6 * len(r["p"]):
        r["n"], r["w"] = "paved", 4.6

# The short access road the owner drew by house 2: from the road loop up to the forest track north through Hjärtsvik
roads.append({"n": f"t{len(roads)}", "w": 3.2, "p": [list(W2(48.9, 5.5)), list(W2(48.2, -2.0)), list(W2(47.0, -9.5))]})

# The old stone wall at Hjärtstorp: the owner's line snapped to run 1 m outside the edge of the road it follows
_wl = [list(W2(*q)) for q in json.load(open(ROOT / "assets" / "lm" / "traced" / "stonewall.json"))["line"]]
def _nearest_road_seg(x, z):
    best = (1e9, None)
    for r in roads:
        for a, b in zip(r["p"], r["p"][1:]):
            dx, dz = b[0] - a[0], b[1] - a[1]
            L2 = dx * dx + dz * dz or 1e-9
            t = max(0.0, min(1.0, ((x - a[0]) * dx + (z - a[1]) * dz) / L2))
            px, pz = a[0] + dx * t, a[1] + dz * t
            dd = math.hypot(x - px, z - pz)
            if dd < best[0]:
                best = (dd, (px, pz, dx / math.sqrt(L2), dz / math.sqrt(L2), r["w"]))
    return best[1]
STONE_WALLS = []
_w = []
for x, z in _wl:
    px, pz, ux, uz, rw = _nearest_road_seg(x, z)
    side = 1 if (-uz) * (x - px) + ux * (z - pz) > 0 else -1     # which side of the road the owner drew it
    off = rw / 2 + 1.0 + 0.45                                      # 1 m gap, then the wall's half width
    _w.append([round(px - uz * off * side, 2), round(pz + ux * off * side, 2)])
# light smoothing
_ws = [_w[0]] + [[round((_w[i - 1][0] + 2 * _w[i][0] + _w[i + 1][0]) / 4, 2), round((_w[i - 1][1] + 2 * _w[i][1] + _w[i + 1][1]) / 4, 2)] for i in range(1, len(_w) - 1)] + [_w[-1]]
STONE_WALLS.append({"p": _ws, "seed": 7})
# stone wall seen on Street View along the field at the Hjärtstorp/Haga intersection
for w in ROADSIDE.get("walls", []):
    pts = [list(map(lambda v: round(v, 2), _along(ROADSIDE["route"], dd, w["side"], 2.6 + 1.0 + 0.45))) for dd in np.arange(w["d"][0], w["d"][1] + 0.1, 3.0)]
    STONE_WALLS.append({"p": pts, "seed": 11})
# a stone wall must never run across a road: cut it wherever it comes onto one
def _on_any_road(x, z):
    for r in roads:
        hw = r["w"] / 2 + 0.9
        for a_, b_ in zip(r["p"], r["p"][1:]):
            if min(a_[0], b_[0]) - hw > x or max(a_[0], b_[0]) + hw < x or min(a_[1], b_[1]) - hw > z or max(a_[1], b_[1]) + hw < z:
                continue
            dx, dz = b_[0] - a_[0], b_[1] - a_[1]; L2 = dx * dx + dz * dz or 1e-9
            t = max(0.0, min(1.0, ((x - a_[0]) * dx + (z - a_[1]) * dz) / L2))
            if math.hypot(x - a_[0] - dx * t, z - a_[1] - dz * t) < hw:
                return True
    return False
_cut = []
for wl in STONE_WALLS:
    # resample at 1.5 m so a crossing is found even between the wall's own points
    pts = []
    for a_, b_ in zip(wl["p"], wl["p"][1:]):
        n = max(1, int(math.dist(a_, b_) // 1.5))
        pts += [[round(a_[0] + (b_[0] - a_[0]) * k / n, 2), round(a_[1] + (b_[1] - a_[1]) * k / n, 2)] for k in range(n)]
    pts.append(wl["p"][-1])
    run = []
    for q in pts:
        if _on_any_road(*q):
            if len(run) >= 3:
                _cut.append({"p": run, "seed": wl["seed"] + len(_cut)})
            run = []
        else:
            run.append(q)
    if len(run) >= 3:
        _cut.append({"p": run, "seed": wl["seed"] + len(_cut)})
STONE_WALLS = _cut
print(f"stone walls after cutting at roads: {len(STONE_WALLS)} pieces")
EXTRA_TREES = [[round(v, 1) for v in _along(ROADSIDE["route"], t["d"], t["side"], t["off"])] + [{"birch": 0, "spruce": 1, "pine": 2, "broadleaf": 3}[t["sp"]], t["s"]] for t in ROADSIDE["trees"]]
# Street View shows the woods standing close and dense along this road: line the wooded strips with trees
_rs = random.Random(77)
_MIX = {"decid": [(0, 0.6), (3, 1.0)], "spruce": [(1, 0.85), (0, 1.0)], "mixed": [(1, 0.4), (0, 0.75), (3, 1.0)]}
for st in ROADSIDE["strips"]:
    if st["kind"] not in _MIX:
        continue
    dd = st["d"][0] + 1.5
    while dd < st["d"][1]:
        for off0 in (4.6, 8.5, 12.5):
            if off0 > st["w"]:
                continue
            x, z = _along(ROADSIDE["route"], dd + _rs.uniform(-1.2, 1.2), st["side"], off0 + _rs.uniform(-0.8, 1.0))
            u = _rs.random()
            sp = next(k for k, c in _MIX[st["kind"]] if u <= c)
            EXTRA_TREES.append([round(x, 1), round(z, 1), sp, round(_rs.uniform(0.75, 1.15), 2)])
        dd += _rs.uniform(3.0, 4.6)
print(f"roadside trees {len(EXTRA_TREES)}")
FENCES = [{"p": [[round(v, 2) for v in _along(ROADSIDE["route"], dd, f["side"], f["off"])] for dd in np.arange(f["d"][0], f["d"][1] + 0.1, 4.0)]} for f in ROADSIDE.get("fences", [])]
print(f"stone wall {sum(math.hypot(b[0]-a[0], b[1]-a[1]) for a, b in zip(_ws, _ws[1:])):.0f} m")

# Traced roads stop where the Min karta screenshot stopped. Join each such dead end onto the nearest road
# ahead of it (any distance up to 130 m at the edge of the traced area, 35 m inside it).
def _closest_on(r, x, z):
    best, bp = float("inf"), None
    for a, b in zip(r["p"], r["p"][1:]):
        dx, dz = b[0] - a[0], b[1] - a[1]
        L2 = dx * dx + dz * dz or 1e-9
        t = max(0.0, min(1.0, ((x - a[0]) * dx + (z - a[1]) * dz) / L2))
        px, pz = a[0] + dx * t, a[1] + dz * t
        d = math.hypot(x - px, z - pz)
        if d < best:
            best, bp = d, (px, pz)
    return best, bp


ntr = len(TR)
traced_roads = roads[-ntr:]
links = 0
for r in traced_roads:
    for end, prev in ((r["p"][0], r["p"][1]), (r["p"][-1], r["p"][-2])):
        ex, ez = end
        ux, uz = ex - prev[0], ez - prev[1]
        ul = math.hypot(ux, uz) or 1
        ux, uz = ux / ul, uz / ul
        edge = min(abs(ex - CORE["x0"]), abs(ex - CORE["x1"]), abs(ez - CORE["z0"]), abs(ez - CORE["z1"])) < 8
        reach = 130 if edge else 35
        best = None
        for o in roads:
            if o is r:
                continue
            d, q = _closest_on(o, ex, ez)
            if d < 3:          # already touches another road
                best = None
                break
            if d < reach and ((q[0] - ex) * ux + (q[1] - ez) * uz) / d > 0.6 and (best is None or d < best[0]):
                best = (d, q)
        if best:
            roads.append({"n": r["n"] if not r["n"].startswith("t") else f"t{len(roads)}", "w": r["w"],
                          "p": [[round(ex, 1), round(ez, 1)], [round(best[1][0], 1), round(best[1][1], 1)]]})
            links += 1
print(f"joined {links} dead-end traced roads onto the network")
print(f"{len(roads)} roads, {len(trails)} trails, {len(bridges)} bridges, routing graph {len(graph)} nodes")


# ---------------- key places ----------------
PL = META["places"]
church = g(PL["Bolmsö kyrka"][0]["e"], PL["Bolmsö kyrka"][0]["n"])
bakarebo = g(PL["Bakarebo"][0]["e"], PL["Bakarebo"][0]["n"])
if "Bakarebo" in PL and len(PL["Bakarebo"]) > 1:
    bakarebo = g(PL["Bakarebo"][1]["e"], PL["Bakarebo"][1]["n"])
batbaren = pois.get("Båtbaren i Tannåker", (3440.0, -467.0))
ferry_a = None
for el in OSM["elements"]:
    if el.get("tags", {}).get("route") == "ferry" and "geometry" in el:
        pts = [ll(p["lat"], p["lon"]) for p in el["geometry"] if p]
        ferry_a, ferry_b = (pts[0], pts[-1]) if math.hypot(pts[0][0] - church[0], pts[0][1] - church[1]) < math.hypot(pts[-1][0] - church[0], pts[-1][1] - church[1]) else (pts[-1], pts[0])
print(f"church {church[0]:.0f},{church[1]:.0f} · shop by Båtbaren {batbaren[0]:.0f},{batbaren[1]:.0f} · Bakarebo {bakarebo[0]:.0f},{bakarebo[1]:.0f} · ferry pier {ferry_a[0]:.0f},{ferry_a[1]:.0f}")


def nearest_road_dir(x, z):
    best = (1e9, 0.0, x, z)
    for r in roads:
        p = r["p"]
        for (x1, z1), (x2, z2) in zip(p, p[1:]):
            vx, vz = x2 - x1, z2 - z1
            L2 = vx * vx + vz * vz or 1
            t = max(0, min(1, ((x - x1) * vx + (z - z1) * vz) / L2))
            qx, qz = x1 + t * vx, z1 + t * vz
            d = math.hypot(qx - x, qz - z)
            if d < best[0]:
                best = (d, math.atan2(vz, vx), qx, qz)
    return best


# ---------------- buildings: traced Bollstad + the Tannåker shop ----------------
bld = []
WALL_HOUSE = [[0.55, 0.13, 0.10]] * 10 + [[0.92, 0.91, 0.87]] * 5 + [[0.90, 0.80, 0.50]] * 3 + [[0.66, 0.68, 0.66]] * 2
WALL_OUT = [[0.52, 0.14, 0.10]] * 8 + [[0.58, 0.58, 0.56]] * 2
ROOFS = [[0.21, 0.21, 0.23]] * 5 + [[0.50, 0.21, 0.16]] * 3 + [[0.30, 0.27, 0.26]] * 2
for b in json.load(open(ROOT / "assets" / "lm" / "traced" / "buildings.json"))["buildings"]:
    b["x"], b["z"] = W2(b["x"], b["z"])
    big = max(b["w"], b["d"])
    if big / max(min(b["w"], b["d"]), 0.1) > 3.6 or b.get("fill", 1) < 0.45:
        continue
    if b["kind"] == "house":
        typ, h, wall = "house", (3.4 if big > 13 else 3.0), rng.choice(WALL_HOUSE)
    else:
        typ = "barn" if big >= 10 else "shed"
        h, wall = (4.2 if typ == "barn" else 2.4), rng.choice(WALL_OUT)
    bld.append({"p": [b["x"], b["z"]], "w": max(3.0, b["w"]), "d": max(2.6, b["d"]), "r": round(b["ang"], 3),
                "roof": rng.choice(ROOFS), "wall": wall, "h": h, "type": typ})
# Every building on the island, traced from Lantmäteriet's Min karta map tiles (topowebb, 0.5 m/px; houses are
# brown, outbuildings tan). A building already traced here keeps its colours; the rest get Swedish ones.
_mk_rng = random.Random(4711)
def _inside_rect(px, pz, o, pad):
    c, s_ = math.cos(o["r"]), math.sin(o["r"])
    dx, dz = px - o["p"][0], pz - o["p"][1]
    return abs(dx * c + dz * s_) < o["w"] / 2 + pad and abs(-dx * s_ + dz * c) < o["d"] / 2 + pad
_mk = []
for line in open(ROOT / "assets" / "lm" / "traced" / "minkarta_buildings.csv"):
    f = line.strip().split(",")
    if len(f) != 6:
        continue
    x, z, w, d = (int(v) / 2 for v in f[:4])
    ang, kind = math.radians(int(f[4])), f[5]
    if math.dist((x, z), (555.0, -6171.3)) < 35 or math.dist((x, z), (3449.6, -470.6)) < 18:
        continue   # the church and the shop are modelled separately
    _ci, _cj = int(round((x - OX) / CELL)), int(round((z - OZ) / CELL))
    if 0 <= _cj < GH and 0 <= _ci < GW and H[_cj, _ci] < -0.3:
        continue   # out in the water on our 8 m height grid (jetties, boathouses right on the shoreline)
    _mk.append({"p": [round(x, 1), round(z, 1)], "w": max(3.0, w), "d": max(2.6, d), "r": round(ang, 3), "kind": kind})
_old = bld
bld = []
for m in _mk:
    big = max(m["w"], m["d"])
    if m["kind"] == "h":
        typ, h = "house", (3.4 if big > 13 else 3.0)
    else:
        typ = "barn" if big >= 10 else "shed"
        h = 4.2 if typ == "barn" else 2.4
    same = next((o for o in _old if math.dist(o["p"], m["p"]) < 7 and o["type"] == typ), None)
    bld.append({"p": m["p"], "w": m["w"], "d": m["d"], "r": m["r"],
                "roof": same["roof"] if same else _mk_rng.choice(ROOFS),
                "wall": same["wall"] if same else (_mk_rng.choice(WALL_HOUSE) if typ == "house" else _mk_rng.choice(WALL_OUT)),
                "h": h, "type": typ})
# keep older traced buildings only where the new tracing has nothing
for o in _old:
    if not any(_inside_rect(o["p"][0], o["p"][1], n, 1.5) for n in bld):
        bld.append(o)
print(f"Min karta buildings: {len(_mk)} traced, {len(bld)} in total")

# Hjärtsvik / Hjärtstorp / Haga traced from the owner's Min karta map: replaces the older tracing nearby
# (keeping an older building's colours when it is the same building), adds the ones that were missing
for b in json.load(open(ROOT / "assets" / "lm" / "traced" / "hjartstorp.json"))["buildings"]:
    b["x"], b["z"] = W2(b["x"], b["z"])
    old = None
    for o in bld:
        if math.hypot(o["p"][0] - b["x"], o["p"][1] - b["z"]) < 9:
            old = o
            break
    big = max(b["w"], b["d"])
    if b["kind"] == "house":
        typ, h = "house", (3.4 if big > 13 else 3.0)
    else:
        typ = "barn" if big >= 10 else "shed"
        h = 4.2 if typ == "barn" else 2.4
    nb = {"p": [b["x"], b["z"]], "w": max(3.0, b["w"]), "d": max(2.6, b["d"]), "r": round(b["ang"], 3),
          "roof": old["roof"] if old else rng.choice(ROOFS),
          "wall": old["wall"] if old and old["type"] == typ else (rng.choice(WALL_HOUSE) if typ == "house" else rng.choice(WALL_OUT)),
          "h": h, "type": typ}
    if b.get("red"):
        nb["wall"] = [0.55, 0.13, 0.10] if typ == "house" else [0.52, 0.14, 0.10]
        nb["roof"] = [0.21, 0.21, 0.23] if typ == "house" else nb["roof"]
        nb["_fam"] = True   # the family's houses and the buildings around them keep their look (constitution rule 3)
    # drop every older building standing inside this one's footprint
    _c, _s = math.cos(b["ang"]), math.sin(b["ang"])
    for o in [o for o in bld if o.get("type") != "shop" and not o.get("_hj")]:
        rx, rz = o["p"][0] - b["x"], o["p"][1] - b["z"]
        if abs(rx * _c + rz * _s) < b["w"] / 2 + 2.5 and abs(-rx * _s + rz * _c) < b["d"] / 2 + 2.5 or o is old:
            bld.remove(o)
    nb["_hj"] = True
    bld.append(nb)
for o in bld:
    o.pop("_hj", None)

# ---------------- Lantmäteriet's building outlines (assets/lm/island/byggnader.json) ----------------
# Every building on the island in its real place, size and shape. An L- or T-shaped house becomes a main body
# with wings. A building that the tracing above already had keeps its colours; the family's red buildings keep
# their colours and stay one simple body.
_REAL = I / "byggnader.json"
if _REAL.exists():
    from shapely.geometry import Polygon as _Poly
    from footprint import decompose
    _old_bld, bld = bld, []
    _real_rng = random.Random(1815)
    _KIND_TYPE = {"h": "house", "s": "house", "e": "barn", "v": "barn", "i": "barn"}
    _n_real = 0
    # heights and roofs measured from the laser data (tools/lm_roofs.py), one entry per building, if available
    _ROOFS = json.load(open(I / "roofs.json"))["roofs"] if (I / "roofs.json").exists() else []
    _n_laser = 0
    for _bi, rb in enumerate(json.load(open(_REAL))["buildings"]):
        _lz = _ROOFS[_bi] if _bi < len(_ROOFS) else None
        _mr = _Poly(rb["ring"]).minimum_rotated_rectangle
        cx, cz = _mr.centroid.x, _mr.centroid.y
        if math.dist((cx, cz), (555.0, -6171.3)) < 35 or math.dist((cx, cz), (3449.6, -470.6)) < 18:
            continue   # the church and the shop are modelled separately
        _ci, _cj = int(round((cx - OX) / CELL)), int(round((cz - OZ) / CELL))
        if not (0 <= _cj < GH and 0 <= _ci < GW) or H[_cj, _ci] < -0.3:
            continue   # out in the water on our 8 m height grid (boathouses right on the shoreline)
        parts = decompose(rb["ring"])
        big = max(max(q["w"], q["d"]) for q in parts)
        typ = _KIND_TYPE.get(rb["k"]) or ("barn" if big >= 10 else "shed")
        cls = "house" if typ == "house" else "out"
        same = None
        for o in _old_bld:
            dd = math.dist(o["p"], (cx, cz))
            if dd < (7 if ("house" if o["type"] == "house" else "out") == cls else 3.5) and (same is None or dd < same[0]):
                same = (dd, o)
        same = same[1] if same else None
        if same and same.get("_fam"):
            typ = same["type"] if same["type"] != "shop" else typ
            c = list(_mr.exterior.coords)
            e1, e2 = math.dist(c[0], c[1]), math.dist(c[1], c[2])
            parts = [{"p": [round(cx, 2), round(cz, 2)], "w": round(e1, 2), "d": round(e2, 2),
                      "r": math.atan2(c[1][1] - c[0][1], c[1][0] - c[0][0])}]
            big = max(e1, e2)
        if typ == "house":
            h = 3.4 if big > 13 else 3.0
            wall = same["wall"] if same and same["type"] == "house" else _real_rng.choice(WALL_HOUSE)
        else:
            h = 4.2 if typ == "barn" else 2.4
            wall = same["wall"] if same and same["type"] != "house" else _real_rng.choice(WALL_OUT)
        roof = same["roof"] if same else _real_rng.choice(ROOFS)
        _fam = bool(same and same.get("_fam"))
        _laser = None if _fam or not _lz else _lz.get("parts")
        for _pi, q in enumerate(parts):
            nb = {"p": q["p"], "w": max(2.0, q["w"]), "d": max(2.0, q["d"]), "r": round(q["r"], 3),
                  "roof": roof, "wall": wall, "h": h, "type": typ}
            m = _laser[_pi] if _laser and _pi < len(_laser) else None
            # the family's houses keep their look (rule 3), so only the other buildings take the laser heights
            if m and 1.6 <= m[0] <= (9 if typ == "house" else 7) and m[1] >= m[0]:
                across = q["d"] if m[2] == "w" else q["w"]
                rise = m[1] - m[0]
                nb["h"] = round(min(9.0, max(1.9, m[0] - 0.34)), 2)
                # a rise steeper than the roof can be is a tree over the roof: then keep the usual roof
                if rise <= 0.9 * across:
                    nb["rh"] = round(max(0.25, min(rise, 0.6 * across)), 2)
                    nb["_ridge"] = q["w"] if m[2] == "w" else q["d"]   # the length of the side the ridge runs along
                _n_laser += 1
            if _fam:
                nb["_fam"] = True
            if same and len(parts) == 1:
                nb["_ref"] = same   # keep the side the house faces (front door, the start house's terrace)
            bld.append(nb)
        _n_real += 1
    print(f"Lantmäteriet buildings: {_n_real} buildings as {len(bld)} bodies (replacing {len(_old_bld)} traced), "
          f"{_n_laser} bodies with laser-measured height and roof")

# the shop: across the Tannåker bridge, next to Båtbaren
d, ang, qx, qz = nearest_road_dir(batbaren[0] + 18, batbaren[1] - 14)
sx, sz = batbaren[0] + 18, batbaren[1] - 14
ux, uz = (sx - qx) / (d or 1), (sz - qz) / (d or 1)
sx, sz = qx + ux * 13, qz + uz * 13
shop = {"p": [round(sx, 1), round(sz, 1)], "w": 14.0, "d": 9.0, "r": round(ang, 3), "roof": [0.21, 0.21, 0.23],
        "wall": [0.55, 0.13, 0.10], "h": 3.6, "type": "shop"}
bld.append(shop)
# roofs are drawn with the ridge along the "w" side: make w the long side so ridges run lengthwise
def _long_r(o):
    return o["r"] + math.pi / 2 if o["d"] > o["w"] else o["r"]
for o in bld:
    o.pop("_fam", None)
    ref = o.pop("_ref", None)
    if o["d"] > o["w"]:
        o["w"], o["d"] = o["d"], o["w"]
        o["r"] = round(math.atan2(math.sin(o["r"] + math.pi / 2), math.cos(o["r"] + math.pi / 2)), 3)
    if ref is not None and math.cos(o["r"] - _long_r(ref)) < 0:
        o["r"] = round(math.atan2(math.sin(o["r"] + math.pi), math.cos(o["r"] + math.pi)), 3)
    rl = o.pop("_ridge", None)
    if rl is not None and abs(o["d"] - rl) < abs(o["w"] - rl):
        # the laser shows the ridge across the long side: roofs are drawn with the ridge along w
        o["w"], o["d"] = o["d"], o["w"]
        o["r"] = round(math.atan2(math.sin(o["r"] + math.pi / 2), math.cos(o["r"] + math.pi / 2)), 3)
# small hand-traced driveways ("t" roads) must not run through a building: cut them there
def _in_any_bld(x, z, pad):
    for o in bld:
        if abs(o["p"][0] - x) > 40 or abs(o["p"][1] - z) > 40:
            continue
        c, s_ = math.cos(o["r"]), math.sin(o["r"])
        dx, dz = x - o["p"][0], z - o["p"][1]
        if abs(dx * c + dz * s_) < o["w"] / 2 + pad and abs(-dx * s_ + dz * c) < o["d"] / 2 + pad:
            return True
    return False
_newroads, _ncut = [], 0
for r in roads:
    if not r["n"].startswith("t"):
        _newroads.append(r); continue
    pts = []
    for a_, b_ in zip(r["p"], r["p"][1:]):
        n = max(1, int(math.dist(a_, b_) // 2))
        pts += [[round(a_[0] + (b_[0] - a_[0]) * k / n, 1), round(a_[1] + (b_[1] - a_[1]) * k / n, 1)] for k in range(n)]
    pts.append(r["p"][-1])
    run = []
    for q in pts:
        if _in_any_bld(q[0], q[1], r["w"] / 2):
            _ncut += 1
            if len(run) >= 2:
                _newroads.append(dict(r, p=run))
            run = []
        else:
            run.append(q)
    if len(run) >= 2:
        _newroads.append(dict(r, p=run))
roads = _newroads
print(f"driveway points cut away under buildings: {_ncut}")
houses = [b for b in bld if b["type"] in ("house", "shop")]

# ---------------- Urban and the barn with the old tractor (Hjärtstorp) ----------------
# Urban hangs around house 2 (the start house) and house 10, biking between them along the road.
# The long barn next to house 10 has a door at its northern end with a tractor inside; Urban has the keys.
HOUSE2, HOUSE10 = W2(6.6, -1.2), W2(265.2, 212.7)
# the centre of the real building there (the terrace and the family's spots are built around it)
HOUSE2, HOUSE10 = (tuple(min((b for b in bld if b["type"] == "house"), key=lambda b: math.dist(b["p"], q))["p"]) for q in (HOUSE2, HOUSE10))
def _road_graph():
    nodes, adj = [], {}
    def nid(x, z):
        for k, (a, b) in enumerate(nodes):
            if abs(a - x) < 2.5 and abs(b - z) < 2.5:
                return k
        nodes.append((x, z)); return len(nodes) - 1
    near = lambda p, r: abs(p[0] - 140) < r and abs(p[1] - 100) < r
    rs = [r for r in roads if any(near(q, 420) for q in r["p"])]
    for r in rs:
        # densify so other roads' ends can join mid-segment
        P = []
        for a, b in zip(r["p"], r["p"][1:]):
            n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) // 6))
            P += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n)]
        P.append(tuple(r["p"][-1]))
        ids = [nid(*q) for q in P]
        for i, j in zip(ids, ids[1:]):
            if i != j:
                w = math.dist(nodes[i], nodes[j])
                adj.setdefault(i, []).append((j, w)); adj.setdefault(j, []).append((i, w))
    return nodes, adj
_nodes, _adj = _road_graph()
def _closest_node(p):
    return min((k for k in _adj), key=lambda k: math.dist(_nodes[k], p))
_s, _t = _closest_node(HOUSE2), _closest_node(HOUSE10)
_dist, _prev, _pq = {_s: 0.0}, {}, [(0.0, _s)]
while _pq:
    d0, u = heapq.heappop(_pq)
    if u == _t:
        break
    if d0 > _dist.get(u, 1e18):
        continue
    for v, w in _adj.get(u, ()):
        if d0 + w < _dist.get(v, 1e18):
            _dist[v] = d0 + w; _prev[v] = u; heapq.heappush(_pq, (d0 + w, v))
_path = [_t]
while _path[-1] != _s and _path[-1] in _prev:
    _path.append(_prev[_path[-1]])
_path = [[round(_nodes[k][0], 1), round(_nodes[k][1], 1)] for k in reversed(_path)]
# yard spots: a few metres off the road towards each house
def _yard(h, q):
    dx, dz = h[0] - q[0], h[1] - q[1]; L = math.hypot(dx, dz) or 1
    return [round(q[0] + dx / L * min(L - 7, 12), 1), round(q[1] + dz / L * min(L - 7, 12), 1)]
URBAN = {"path": [_yard(HOUSE2, _path[0])] + _path + [_yard(HOUSE10, _path[-1])], "homes": [list(HOUSE2), list(HOUSE10)]}
print(f"Urban's bike route {sum(math.dist(a, b) for a, b in zip(URBAN['path'], URBAN['path'][1:])):.0f} m, {len(URBAN['path'])} points")
_barn = min((b for b in bld if b["type"] == "barn"), key=lambda b: math.dist(b["p"], W2(316.6, 206.2)))
_bc, _bs = math.cos(_barn["r"]), math.sin(_barn["r"])
_door = 1 if (_barn["p"][1] + _bs * _barn["w"] / 2) < (_barn["p"][1] - _bs * _barn["w"] / 2) else -1   # end with the smaller z = north
BARN_T = {"x": _barn["p"][0], "z": _barn["p"][1], "r": _barn["r"], "w": _barn["w"], "d": _barn["d"], "h": _barn["h"], "door": _door}

# ---------------- the family around Hjärtsvik / Hjärtstorp ----------------
def _route_on_roads(A, Bp, box):
    """Shortest road path from A to Bp using roads inside box (x0, z0, x1, z1)."""
    nodes, idx, adj = [], {}, {}
    def nid(x, z):
        k = (round(x / 2.5), round(z / 2.5))
        if k not in idx:
            idx[k] = len(nodes); nodes.append((x, z))
        return idx[k]
    for r in roads + trails:   # a runner happily takes forest tracks too
        if not any(box[0] < q[0] < box[2] and box[1] < q[1] < box[3] for q in r["p"]):
            continue
        P = []
        for a, b in zip(r["p"], r["p"][1:]):
            n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) // 8))
            P += [(a[0] + (b[0] - a[0]) * t / n, a[1] + (b[1] - a[1]) * t / n) for t in range(n)]
        P.append(tuple(r["p"][-1]))
        ids = [nid(*q) for q in P]
        for u, v in zip(ids, ids[1:]):
            if u != v:
                w = math.dist(nodes[u], nodes[v])
                adj.setdefault(u, []).append((v, w)); adj.setdefault(v, []).append((u, w))
    # snap near-touching nodes together (road ends joined onto other roads)
    grid = {}
    for k, (x, z) in enumerate(nodes):
        grid.setdefault((int(x // 6), int(z // 6)), []).append(k)
    for k, (x, z) in enumerate(nodes):
        for gx in (-1, 0, 1):
            for gz in (-1, 0, 1):
                for m in grid.get((int(x // 6) + gx, int(z // 6) + gz), ()):
                    if m != k and math.dist(nodes[k], nodes[m]) < 5:
                        adj.setdefault(k, []).append((m, math.dist(nodes[k], nodes[m])))
    cl = lambda p: min(adj, key=lambda k: math.dist(nodes[k], p))
    s0, t0 = cl(A), cl(Bp)
    dist, prev, pq = {s0: 0.0}, {}, [(0.0, s0)]
    while pq:
        d0, u = heapq.heappop(pq)
        if u == t0:
            break
        if d0 > dist.get(u, 1e18):
            continue
        for v, w in adj.get(u, ()):
            if d0 + w < dist.get(v, 1e18):
                dist[v] = d0 + w; prev[v] = u; heapq.heappush(pq, (d0 + w, v))
    path = [t0]
    while path[-1] != s0 and path[-1] in prev:
        path.append(prev[path[-1]])
    pts = [nodes[k] for k in reversed(path)]
    out = [pts[0]]
    for q in pts[1:]:
        if math.dist(q, out[-1]) > 7:
            out.append(q)
    return [[round(x, 1), round(z, 1)] for x, z in out]

def _hgrid(x, z):
    c, r = int(round((x - OX) / CELL)), int(round((z - OZ) / CELL))
    return float(H[min(GH - 1, max(0, r)), min(GW - 1, max(0, c))])
def _in_bld(x, z, pad=2.0):
    for b in bld:
        c, s_ = math.cos(b["r"]), math.sin(b["r"])
        dx, dz = x - b["p"][0], z - b["p"][1]
        if abs(dx * c + dz * s_) < b["w"] / 2 + pad and abs(-dx * s_ + dz * c) < b["d"] / 2 + pad:
            return True
    return False
def _road_d(x, z):
    best = 1e9
    for r in roads:
        for a, b in zip(r["p"], r["p"][1:]):
            if min(a[0], b[0]) - 30 > x or max(a[0], b[0]) + 30 < x or min(a[1], b[1]) - 30 > z or max(a[1], b[1]) + 30 < z:
                continue
            dx, dz = b[0] - a[0], b[1] - a[1]; L2 = dx * dx + dz * dz or 1e-9
            t = max(0.0, min(1.0, ((x - a[0]) * dx + (z - a[1]) * dz) / L2))
            best = min(best, math.hypot(x - a[0] - dx * t, z - a[1] - dz * t))
    return best
_frng = random.Random(1234)
def _open_spot(cx, cz, r0, r1, avoid=(), need_land=1.0):
    for _ in range(4000):
        a, r = _frng.random() * 6.283, r0 + (r1 - r0) * _frng.random()
        x, z = cx + math.cos(a) * r, cz + math.sin(a) * r
        if _hgrid(x, z) < need_land or _in_bld(x, z, 4) or _road_d(x, z) < 6:
            continue
        if any(math.dist((x, z), q) < 14 for q in avoid):
            continue
        return [round(x, 1), round(z, 1)]
    return [round(cx + r0, 1), round(cz, 1)]

LOWER, UPPER = list(HOUSE2), list(HOUSE10)
_spots = {}
_spots["lowerYard"] = URBAN["path"][0]
_spots["upperYard"] = URBAN["path"][-1]
# The spots keep their place next to the house (tools/bollstad_objects.json "spots"), moved along with the house
# now that it stands where Lantmäteriet has it. A spot that has ended up in a building or on a road is chosen anew.
_OLD_SPOTS = json.load(open(ROOT / "tools" / "bollstad_objects.json")).get("spots", {})
def _kept(q, need_land=1.0):
    if not q:
        return None
    dx, dz = shift(*q)
    x0, z0 = q[0] + dx, q[1] + dz
    for r in range(0, 13):   # the nearest free place, at most 12 m from where it was
        for k in range(max(1, r * 6)):
            a = k / max(1, r * 6) * 6.2832
            x, z = x0 + math.cos(a) * r, z0 + math.sin(a) * r
            if _hgrid(x, z) >= need_land and not _in_bld(x, z, 4) and _road_d(x, z) >= 6:
                return [round(x, 1), round(z, 1)]
    return None
_spots["sword"] = _kept(_OLD_SPOTS.get("sword")) or _open_spot(UPPER[0], UPPER[1], 16, 40)
_spots["toyTractor"] = _kept(_OLD_SPOTS.get("toyTractor")) or _open_spot(UPPER[0], UPPER[1], 16, 40, [_spots["sword"]])
_spots["range"] = _kept(_OLD_SPOTS.get("range")) or _open_spot(UPPER[0], UPPER[1], 25, 55, [_spots["sword"], _spots["toyTractor"]])
# the range's targets: a few metres further from the house
_ra = math.atan2(_spots["range"][1] - UPPER[1], _spots["range"][0] - UPPER[0])
_spots["targets"] = [round(_spots["range"][0] + math.cos(_ra) * 12, 1), round(_spots["range"][1] + math.sin(_ra) * 12, 1)]
_spots["woods"] = [_kept(q, 1.5) or _open_spot(UPPER[0], UPPER[1], 60, 140, [], 1.5) for q in (_OLD_SPOTS.get("woods") or [None] * 5)]
# fishing: dry shore just south of the boat's pole
_best = None
for _x in range(-40, 10):
    for _z in range(-60, -10):
        h = _hgrid(_x, _z)
        if 0.35 < h < 1.6 and _hgrid(_x - 6, _z) < -0.3 and not _in_bld(_x, _z, 3):
            d = math.dist((_x, _z), (-12, -24))
            if _best is None or d < _best[0]:
                _best = (d, [_x, _z])
_spots["fish"] = _best[1] if _best else [-8, -30]
# Yvonne's swim: a ring about 12 m off the shore of the small island in Hjärtstorpsviken
_land = (H > 0).astype(np.uint8)
_n, _lab = cv2.connectedComponents(_land, connectivity=4)
_c, _r = int((-215 - OX) / CELL), int((-190 - OZ) / CELL)
_k = _lab[_r, _c]
_isl = (_lab == _k).astype(np.uint8) if _k else np.zeros_like(_land)
_isl = cv2.dilate(_isl, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
_cs, _ = cv2.findContours(_isl, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
SWIM = []
if _cs:
    _ct = max(_cs, key=cv2.contourArea).reshape(-1, 2)
    step = max(1, len(_ct) // 48)
    SWIM = [[round(OX + float(p[0]) * CELL, 1), round(OZ + float(p[1]) * CELL, 1)] for p in _ct[::step]]
# Oskar's mountain-bike loop through the terrain around the upper house
_mtb = []
for k in range(14):
    a = k / 14 * 6.283
    for _ in range(60):
        r = 120 + _frng.random() * 220
        x, z = UPPER[0] + math.cos(a) * r, UPPER[1] + math.sin(a) * r
        if _hgrid(x, z) > 1.0 and not _in_bld(x, z, 4):
            _mtb.append([round(x, 1), round(z, 1)]); break
_mtb = [_spots["upperYard"]] + _mtb + [_spots["upperYard"]]
# Åsa's run: from the upper house along the roads to Perstorp in the north and back. (Ortnamn also has a
# second "Perstorp" label out in the lake at about -630,-3752; the village with its houses is this one.)
RUN = _route_on_roads(_spots["upperYard"], (420.0, -2870.3), (-900, -3300, 1500, 600))
print(f"family: run {sum(math.dist(a, b) for a, b in zip(RUN, RUN[1:])):.0f} m, swim ring {len(SWIM)} pts, mtb {len(_mtb)} pts, spots {_spots}")
# The family's three cars, parked where the owner marked them by the access road. Trips leave the island
# over the bridge (towards Halmstad for surfing); a surf trip first stops at house 10 for the surfboard.
_cars_raw = {k: W2(x, z) + (a,) for k, (x, z, a) in {"ford": (33.9, -16.8, -2.328), "volvo": (47.2, -15.1, -2.006), "kia": (35.6, -3.6, -1.947)}.items()}
_entry = W2(48.9, 5.5)
CARS = {}
for k, (x, z, ang) in _cars_raw.items():
    # face the access road
    h = ang if math.cos(ang - math.atan2(_entry[0] - x, _entry[1] - z)) > 0 else ang + math.pi
    CARS[k] = {"x": x, "z": z, "h": round(math.atan2(math.sin(h), math.cos(h)), 3)}
_box = (-600, -1600, 3700, 1200)
_away = (3449.6, -470.6)   # past the bridge, by the shop: out of sight towards the mainland
_to10 = _route_on_roads(_entry, tuple(URBAN["path"][-1]), _box)
CAR_ROUTES = {"out": [list(_entry)] + _route_on_roads(_entry, _away, _box),
              "surf": None}
_r10 = _route_on_roads(tuple(URBAN["path"][-1]), _away, _box)
if sum(math.dist(a, b) for a, b in zip(_r10, _r10[1:])) < 500:   # fall back: back down past the houses and out
    _r10 = list(reversed(_to10)) + CAR_ROUTES["out"]
CAR_ROUTES["surf"] = [list(_entry)] + _to10 + _r10[1:]
print("car routes", {k: round(sum(math.dist(a, b) for a, b in zip(v, v[1:]))) for k, v in CAR_ROUTES.items()})
FAMILY = {"cars": CARS, "carRoutes": CAR_ROUTES, "surfStop": URBAN["path"][-1], "lower": LOWER, "upper": UPPER, "bikePath": URBAN["path"], "run": RUN, "swim": SWIM, "mtb": _mtb, "spots": _spots}


# ---------------- tractor route: church -> bridge -> shop -> Bakarebo (and back) ----------------
def nearest_node(x, z):
    return min(nodexz, key=lambda k: (nodexz[k][0] - x) ** 2 + (nodexz[k][1] - z) ** 2)


def route(a, b):
    dist, prev, pq = {a: 0.0}, {}, [(0.0, a)]
    while pq:
        d0, u = heapq.heappop(pq)
        if u == b:
            break
        if d0 > dist.get(u, 1e18):
            continue
        for v, w in graph.get(u, []):
            nd = d0 + w
            if nd < dist.get(v, 1e18):
                dist[v], prev[v] = nd, u
                heapq.heappush(pq, (nd, v))
    path = [b]
    while path[-1] != a:
        path.append(prev[path[-1]])
    return [nodexz[k] for k in reversed(path)], dist[b]


stops_xy = [("Bolmsö kyrka", church), ("Tannåker shop", (sx, sz)), ("Bakarebo", bakarebo)]
legs, total = [], 0.0
tr_path, stops = [], []
for (n1, p1), (n2, p2) in zip(stops_xy, stops_xy[1:]):
    pts, L = route(nearest_node(*p1), nearest_node(*p2))
    total += L
    if not tr_path:
        stops.append({"i": 0, "name": n1})
        tr_path += pts
    else:
        tr_path += pts[1:]
    stops.append({"i": len(tr_path) - 1, "name": n2})


# snap the tractor onto the traced Bollstad roads where it passes through the core
def snap_core(p):
    if not in_core(*p):
        return p
    best = (12.0, p)
    for r in roads:
        if r["n"].startswith("r"):
            continue
        for (x1, z1), (x2, z2) in zip(r["p"], r["p"][1:]):
            vx, vz = x2 - x1, z2 - z1
            L2 = vx * vx + vz * vz or 1
            t = max(0, min(1, ((p[0] - x1) * vx + (p[1] - z1) * vz) / L2))
            qx2, qz2 = x1 + t * vx, z1 + t * vz
            dd = math.hypot(qx2 - p[0], qz2 - p[1])
            if dd < best[0]:
                best = (dd, (qx2, qz2))
    return best[1]


tr_path = [snap_core(p) for p in tr_path]
# thin to points >= 6 m apart
thin = [tr_path[0]]
idx_map = {0: 0}
for k, p in enumerate(tr_path[1:], 1):
    if math.hypot(p[0] - thin[-1][0], p[1] - thin[-1][1]) >= 6 or any(s["i"] == k for s in stops):
        thin.append(p)
    idx_map[k] = len(thin) - 1
for s in stops:
    s["i"] = idx_map[s["i"]]
tractor = {"path": [[round(x, 1), round(z, 1)] for x, z in thin], "stops": stops, "speed": 7.5, "wait": 14}
print(f"tractor route {total / 1000:.1f} km one way, {len(thin)} points, stops {[s['name'] for s in stops]}")

# The family's car trips follow the real roads: the local roads from the access road out to the main road,
# then the tractors' road (over the Tannåker bridges) to the shop. (The local road graph alone has a gap at
# the bridges, which made the cars drive in a straight line across the lake.)
_tp = tractor["path"]
_shop_i = next(s["i"] for s in stops if s["name"] == "Tannåker shop")
_hi = min(range(_shop_i + 1), key=lambda k: math.dist(_tp[k], _entry))
_lead = _route_on_roads(_entry, tuple(_tp[_hi]), _box)
if len(_lead) > 2 and math.dist(_lead[-1], _tp[_hi]) < 15:
    _road_out = [list(_entry)] + _lead + _tp[_hi + 1:_shop_i + 1]
    CAR_ROUTES["out"] = _road_out
    _r10 = _route_on_roads(tuple(URBAN["path"][-1]), tuple(_tp[_hi]), _box)
    if len(_r10) > 2 and math.dist(_r10[-1], _tp[_hi]) < 15:
        CAR_ROUTES["surf"] = [list(_entry)] + _to10 + _r10[1:] + _tp[_hi + 1:_shop_i + 1]
    else:
        CAR_ROUTES["surf"] = [list(_entry)] + _to10 + list(reversed(_to10))[1:] + _road_out[1:]
    FAMILY["carRoutes"] = CAR_ROUTES
print("car routes on roads", {k: (round(sum(math.dist(a, b) for a, b in zip(v, v[1:]))), len(v)) for k, v in CAR_ROUTES.items()})

# ---------------- biome (r meadow, g forest floor, b gravel/dirt, a mown lawn) ----------------
rgba = np.zeros((BH, BW, 4), np.float32)
rgba[..., 1] = np.isin(LC, (2, 3))
rgba[..., 0] = np.isin(LC, (4, 5)) * 1.0 + np.isin(LC, (6, 7)) * 0.55 + (LC == 3) * 0.3 + (LC == 1) * 1.0
rgba[..., 1] += np.isin(LC, (6, 7)) * 0.45
yard = np.zeros((BH, BW), np.uint8)
for b in houses:
    cv2.circle(yard, (int((b["p"][0] - OX) / MKR), int((b["p"][1] - OZ) / MKR)), int(24 / MKR), 1, -1)
# alpha never 0: browsers wipe the colour of fully transparent pixels when reading images on the CPU
rgba[..., 3] = 0.5 + 0.5 * ((yard > 0) & np.isin(LC, (4, 5)))
rimg = Image.new("L", (BW, BH), 0)
dr = ImageDraw.Draw(rimg)
for r in roads + trails:
    dr.line([((x - OX) / MKR, (z - OZ) / MKR) for x, z in r["p"]], fill=255, width=max(1, int(round((r["w"] + 1.5) / MKR))))
rb = np.asarray(rimg, np.float32) / 255
rgba[..., 2] = rb
rgba[..., :2] *= (1 - rb[..., None] * 0.8)
for k in range(3):
    rgba[..., k] = cv2.GaussianBlur(rgba[..., k], (0, 0), 0.7)
buf = io.BytesIO()
Image.fromarray(np.clip(rgba * 255, 0, 255).astype(np.uint8), "RGBA").save(buf, "PNG", optimize=True)
BIOME_B64 = base64.b64encode(buf.getvalue()).decode()

# ---------------- gameplay objects ----------------
OLD = (ROOT / "src" / "world.js").read_text(encoding="utf-8")
old = json.JSONDecoder().raw_decode(OLD[OLD.index("{"):])[0] if '"stream"' not in OLD[:2000] else json.load(open(ROOT / "tools" / "bollstad_objects.json"))
json.dump({k: old[k] for k in ("props", "npcs", "buoys", "apples", "sanctuaries", "jetty", "spots") if k in old}, open(ROOT / "tools" / "bollstad_objects.json", "w"))
props = [p for p in old["props"] if in_core(p["x"], p["z"])]
# props and villagers were placed next to the traced buildings: move them along with the buildings
props = [dict(p, x=round(p["x"] + shift(p["x"], p["z"])[0], 1), z=round(p["z"] + shift(p["x"], p["z"])[1], 1)) for p in props]
# the owner: around houses 2 and 10 (Gärdstorp) there should be no other cars than the family's own three
props = [p for p in props if not (p["t"] == "car" and min(math.dist((p["x"], p["z"]), W2(6.6, -1.2)), math.dist((p["x"], p["z"]), W2(265.2, 212.7))) < 250)]
# Nothing stands on a road: a prop the road runs over (after the roads and buildings got their real places) is
# moved straight out to beside the road, mailboxes and signs right at the verge, the rest a little further off.
_PROP_CLEAR = {"mailbox": 0.5, "sign": 0.7, "fence": 0.6}
def _road_edge(x, z):
    """(distance from the nearest road's edge, negative on the road; unit vector away from that road)"""
    best = (1e9, 0.0, 0.0)
    for r in roads:
        hw = r["w"] / 2
        for (x1, z1), (x2, z2) in zip(r["p"], r["p"][1:]):
            if min(x1, x2) - 30 > x or max(x1, x2) + 30 < x or min(z1, z2) - 30 > z or max(z1, z2) + 30 < z:
                continue
            vx, vz = x2 - x1, z2 - z1
            L2 = vx * vx + vz * vz or 1
            t = max(0, min(1, ((x - x1) * vx + (z - z1) * vz) / L2))
            qx, qz = x1 + t * vx, z1 + t * vz
            d = math.hypot(x - qx, z - qz)
            if d - hw < best[0]:
                if d > 0.05:
                    nx, nz = (x - qx) / d, (z - qz) / d
                else:
                    L = math.sqrt(L2); nx, nz = -vz / L, vx / L
                best = (d - hw, nx, nz)
    return best
def _bld_out(x, z, pad):
    """If (x, z) is inside a building (plus pad), the shortest move that takes it out; else None."""
    for b in bld:
        if abs(b["p"][0] - x) > 40 or abs(b["p"][1] - z) > 40:
            continue
        c, s_ = math.cos(b["r"]), math.sin(b["r"])
        dx, dz = x - b["p"][0], z - b["p"][1]
        u, v = dx * c + dz * s_, -dx * s_ + dz * c
        ou, ov = b["w"] / 2 + pad - abs(u), b["d"] / 2 + pad - abs(v)
        if ou > 0 and ov > 0:
            if ou < ov:
                mu, mv = math.copysign(ou + 0.05, u or 1), 0.0
            else:
                mu, mv = 0.0, math.copysign(ov + 0.05, v or 1)
            return mu * c - mv * s_, mu * s_ + mv * c
    return None
_moved = 0
for p in props:
    clear = _PROP_CLEAR.get(p["t"], 1.5)
    x0, z0 = p["x"], p["z"]
    for _ in range(6):
        d, nx, nz = _road_edge(p["x"], p["z"])
        if d < clear:
            p["x"], p["z"] = p["x"] + nx * (clear - d + 0.05), p["z"] + nz * (clear - d + 0.05)
            continue
        mv = _bld_out(p["x"], p["z"], 0.6)
        if mv is None:
            break
        p["x"], p["z"] = p["x"] + mv[0], p["z"] + mv[1]
    if _bld_out(p["x"], p["z"], 0.6) or _road_edge(p["x"], p["z"])[0] < clear:
        # wedged between a house and its wing, or between buildings: the nearest free place (at most 12 m away)
        for r in range(1, 25):
            for k in range(r * 6):
                a = k / (r * 6) * 6.2832
                x, z = x0 + math.cos(a) * r * 0.5, z0 + math.sin(a) * r * 0.5
                if not _bld_out(x, z, 0.6) and _road_edge(x, z)[0] >= clear:
                    p["x"], p["z"] = x, z
                    break
            else:
                continue
            break
    p["x"], p["z"] = round(p["x"], 1), round(p["z"], 1)
    _moved += math.dist((x0, z0), (p["x"], p["z"])) > 0.05
print(f"props moved off roads and out of buildings: {_moved}")
npcs = [n for n in old["npcs"] if in_core(n["x"], n["z"])]
for n in npcs:
    _dx, _dz = shift(n["homeX"], n["homeZ"])
    n.update(x=round(n["x"] + _dx, 1), z=round(n["z"] + _dz, 1), homeX=round(n["homeX"] + _dx, 1), homeZ=round(n["homeZ"] + _dz, 1))
buoys = [b for b in old["buoys"] if in_core(*b)]
apples = [a for a in old["apples"] if in_core(a[0], a[1])][:12]


def land(pred, box=None, tries=20000):
    for _ in range(tries):
        x0, z0, x1, z1 = box or (OX + 200, OZ + 200, OX + WM - 200, OZ + HM - 200)
        x, z = rng.uniform(x0, x1), rng.uniform(z0, z1)
        if water_d(x, z) < -6 and pred(x, z):
            return x, z
    return None


for _ in range(400):
    if len(apples) >= 30:
        break
    p = land(lambda x, z: not in_core(x, z, 200) and lc_at(x, z) in (2, 3, 5))
    if p and all(math.hypot(p[0] - a[0], p[1] - a[1]) > 700 for a in apples):
        apples.append([round(p[0], 1), round(p[1], 1), 0])
for name, (px_, pz_) in (("church", church), ("shop", (sx, sz))):
    for k in range(3):
        a = rng.uniform(0, 6.28)
        npcs.append({"x": round(px_ + math.cos(a) * 14, 1), "z": round(pz_ + math.sin(a) * 14, 1), "r": round(a, 2),
                     "homeX": round(px_ + math.cos(a) * 14, 1), "homeZ": round(pz_ + math.sin(a) * 14, 1)})
wolves = []
while len(wolves) < 10:
    p = land(lambda x, z: lc_at(x, z) == 2 and not in_core(x, z, 400) and math.hypot(x - church[0], z - church[1]) > 500)
    if p and all(math.hypot(p[0] - w["x"], p[1] - w["z"]) > 900 for w in wolves):
        wolves.append({"x": round(p[0], 1), "z": round(p[1], 1), "homeX": round(p[0], 1), "homeZ": round(p[1], 1), "patrolR": 70.0})
# Viking stone ship settings: always called skeppsättningar in the game (never domarringar)
sanct = [dict(s, name="Skeppsättningen vid Änga berget") for s in old["sanctuaries"] if s["name"] in ("Änga berget", "Skeppsättningen vid Änga berget")]
kx, kz = land(lambda x, z: lc_at(x, z) in (4, 5), (church[0] + 60, church[1] - 150, church[0] + 260, church[1] + 150)) or (church[0] + 120, church[1])
bx, bz = land(lambda x, z: lc_at(x, z) in (2, 5), (bakarebo[0] - 250, bakarebo[1] - 250, bakarebo[0] + 250, bakarebo[1] + 250)) or bakarebo
sanct += [{"x": round(kx, 1), "z": round(kz, 1), "r": 0.6, "name": "Skeppsättningen vid Kyrkbyns gravfält"},
          {"x": round(bx, 1), "z": round(bz, 1), "r": -0.4, "name": "Skeppsättningen vid Bakarebo"}]

names = []
for f in json.load(open(I / "ortnamn.geojson"))["features"]:
    x, z = g(*f["geometry"]["coordinates"][:2])
    if inside(x, z):
        names.append({"n": f["properties"]["ortnamn"], "x": round(x, 1), "z": round(z, 1), "t": f["properties"].get("detaljtyp", "")})

# ---------------- minimap (whole area) ----------------
MW = 1400
MHt = int(round(MW * HM / WM))
S = MW / WM
cols = {1: (118, 170, 214), 2: (64, 104, 64), 3: (88, 132, 72), 4: (205, 196, 120), 5: (156, 176, 112), 6: (112, 140, 110), 7: (100, 130, 120)}
Lm = cv2.resize(LC, (MW, MHt), interpolation=cv2.INTER_NEAREST)
rgb = np.zeros((MHt, MW, 3), np.float32)
for k, c in cols.items():
    rgb[Lm == k] = c
Hm = cv2.resize(H, (MW, MHt), interpolation=cv2.INTER_LINEAR)
gy_, gx_ = np.gradient(Hm)
rgb *= np.clip(1 + (-gx_ + gy_) * 0.12, 0.75, 1.2)[..., None]
mimg = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))
md = ImageDraw.Draw(mimg)
P = lambda x, z: ((x - OX) * S, (z - OZ) * S)
for r in trails:
    md.line([P(x, z) for x, z in r["p"]], fill=(190, 175, 140), width=1)
for r in roads:
    md.line([P(x, z) for x, z in r["p"]], fill=(250, 246, 235), width=3 if r["n"] in ("main", "paved") else 2)
for b in bridges:
    md.line([P(*b["a"]), P(*b["b"])], fill=(250, 246, 235), width=4)
md.line([P(*ferry_a), P(*ferry_b)], fill=(255, 255, 255), width=1)
for b in bld:
    c_, s_ = math.cos(b["r"]), math.sin(b["r"])
    hw, hd = b["w"] / 2, b["d"] / 2
    md.polygon([P(b["p"][0] + c_ * u * hw - s_ * v * hd, b["p"][1] + s_ * u * hw + c_ * v * hd) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))],
               fill=(176, 64, 48) if b["type"] in ("house", "shop") else (150, 120, 100))
try:
    font = ImageFont.truetype("DejaVuSans-Bold.ttf", 11)
except Exception:
    font = ImageFont.load_default()
for nm in names:
    if nm["t"] not in ("BEBTX", "TRAKTTX", "KYRKATX", "TERRTX"):
        continue
    x, y = P(nm["x"], nm["z"])
    md.text((x + 1, y + 1), nm["n"], fill=(20, 30, 20), font=font)
    md.text((x, y), nm["n"], fill=(255, 255, 250), font=font)
buf = io.BytesIO()
mimg.save(buf, "JPEG", quality=82)
MAP_B64 = base64.b64encode(buf.getvalue()).decode()
mimg.resize((MW // 2, MHt // 2)).save(ROOT / ".map_preview.png")

# ---------------- far landscape (whole area, 48 m, forest canopy silhouettes) ----------------
FC = 48.0
fgw, fgh = int(WM / FC) + 1, int(HM / FC) + 1
FH = cv2.resize(H, (fgw, fgh), interpolation=cv2.INTER_AREA)
FL = cv2.resize(LC, (fgw, fgh), interpolation=cv2.INTER_NEAREST)
noise = cv2.GaussianBlur(np.random.rand(fgh, fgw).astype(np.float32), (0, 0), 1.0)
FH = np.where(FL == 1, np.minimum(FH, -1.5), FH) + np.where(np.isin(FL, (2, 3)), 10.0 + noise * 9.0, 0.0) - 1.0
fcol = np.zeros((fgh, fgw, 3), np.uint8)
for k, c in {1: (60, 90, 110), 2: (40, 66, 42), 3: (58, 88, 48), 4: (150, 146, 92), 5: (104, 122, 76), 6: (80, 100, 80), 7: (74, 96, 88)}.items():
    fcol[FL == k] = c
far = {"ox": OX, "oz": OZ, "cell": FC, "gw": fgw, "gh": fgh, "hole": 360,
       "hgt": base64.b64encode(np.clip(np.round(FH * 10), -32767, 32767).astype("<i2").tobytes()).decode(),
       "col": base64.b64encode(fcol.tobytes()).decode()}

# ---------------- write ----------------
fdx, fdz = ferry_b[0] - ferry_a[0], ferry_b[1] - ferry_a[1]
fl = math.hypot(fdx, fdz)
# ---------------- where a path or a smaller road ends on a road, it stops at that road's edge ----------------
# (drawn on across the road, its surface would float over the asphalt)
_RANK = {"main": 4, "paved": 3, "road": 2}
def _rank(r):
    return _RANK.get(r["n"], 1 if id(r) in _road_ids else 0)   # hand-traced driveways ("t...") 1, trails 0
def _cdist(x, z, o):
    best = 1e9
    for (x1, z1), (x2, z2) in zip(o["p"], o["p"][1:]):
        vx, vz = x2 - x1, z2 - z1
        L2 = vx * vx + vz * vz or 1
        t = max(0, min(1, ((x - x1) * vx + (z - z1) * vz) / L2))
        best = min(best, math.hypot(x - x1 - t * vx, z - z1 - t * vz))
    return best
_trimmed = 0
_ALL = roads + trails
_road_ids = {id(r) for r in roads}
_bbox = {id(o): (min(q[0] for q in o["p"]), min(q[1] for q in o["p"]), max(q[0] for q in o["p"]), max(q[1] for q in o["p"])) for o in _ALL}
for r in _ALL:
    for end in (0, -1):
        P = r["p"] if end == 0 else r["p"][::-1]
        if len(P) < 2:
            continue
        ex, ez = P[0]
        hosts = [o for o in _ALL if o is not r and (_rank(o) > _rank(r) or (_rank(o) == _rank(r) and o["w"] > r["w"] + 0.5))
                 and _bbox[id(o)][0] - 5 < ex < _bbox[id(o)][2] + 5 and _bbox[id(o)][1] - 5 < ez < _bbox[id(o)][3] + 5
                 and _cdist(ex, ez, o) < o["w"] / 2]
        if not hosts:
            continue
        o = min(hosts, key=lambda o: _cdist(P[0][0], P[0][1], o))
        edge = o["w"] / 2 - 0.1
        # walk along the path from its end until it leaves the road
        new = None
        for k in range(len(P) - 1):
            (ax, az), (bx_, bz_) = P[k], P[k + 1]
            n = max(1, int(math.dist(P[k], P[k + 1]) / 0.25))
            for j in range(1, n + 1):
                x, z = ax + (bx_ - ax) * j / n, az + (bz_ - az) * j / n
                if _cdist(x, z, o) >= edge:
                    new = [[round(x, 2), round(z, 2)]] + P[k + 1:]
                    break
            if new:
                break
        if new and len(new) >= 2 and math.dist(new[0], new[-1]) > 1.0:
            r["p"] = new if end == 0 else new[::-1]
            _trimmed += 1
print(f"path and road ends trimmed back to the edge of the road they join: {_trimmed}")

# ---------------- jetties and piers (Lantmäteriet hydroanläggning, assets/lm/island/byggnader.json) ----------------
# Each one is laid out from where the shore drops below the deck into the lake. The one off the start house,
# where the rowboat is moored, is marked main.
JETTIES = []
if _REAL.exists():
    for jt in json.load(open(_REAL)).get("jetties", []):
        L = jt["line"]
        if h_at(*L[0]) < h_at(*L[-1]):
            L = L[::-1]                        # from the shore end out into the lake
        (ax, az), (bx_, bz_) = L[0], L[-1]
        ln = math.dist(L[0], L[-1])
        if ln < 3:
            continue
        ux, uz = (bx_ - ax) / ln, (bz_ - az) / ln
        t0 = next((t * 0.5 for t in range(int(ln * 2) + 1) if h_at(ax + ux * t * 0.5, az + uz * t * 0.5) < 0.3), None)
        if t0 is None or ln - t0 < 2.5:
            continue                           # on dry land in our terrain
        if t0 == 0:
            # our terrain has the shore a little further in than the map: reach back to the bank (at most 15 m)
            t0 = -next((k * 0.5 for k in range(1, 31) if h_at(ax - ux * k * 0.5, az - uz * k * 0.5) >= 0.3), 15.0)
        t0 -= 1.2                              # rest the inner end on the bank
        JETTIES.append({"p": [round(ax + ux * t0, 2), round(az + uz * t0, 2)], "r": round(math.atan2(uz, ux), 3),
                        "len": round(ln - t0, 1), "w": 2.4 if jt["t"] == "pir" else 1.8, "t": jt["t"]})
    if JETTIES:
        _mj = min(JETTIES, key=lambda j: math.dist(j["p"], (-55, 25)))
        if math.dist(_mj["p"], (-55, 25)) < 30:
            _mj["main"] = 1
    print(f"jetties: {len(JETTIES)} ({sum(1 for j in JETTIES if math.hypot(*j['p']) < 400)} near the start house)")

data = {
    "S": 0.3, "W": WM, "H": HM, "ox": OX, "oz": OZ, "cell": CELL, "gw": GW, "gh": GH,
    "real": True, "stream": {"chunk": 128, "sub": 4}, "hfmt": "u8", "hmin": HMIN, "hstep": HSTEP,
    "play": {"x0": OX + 60, "z0": OZ + 60, "x1": OX + WM - 60, "z1": OZ + HM - 60},
    "hgt": base64.b64encode(qi.tobytes()).decode(),
    "roads": roads, "trails": trails, "bld": bld, "trees": [], "apples": apples,
    "jetty": old.get("jetty", {"p": [-72.0, 29.0], "r": 3.14}),
    "jetties": JETTIES,
    "bridge": {"x": -90000, "z": -90000, "dirX": 0, "dirZ": -1, "len": 60, "blockDist": 40},
    "realBridges": bridges,
    "lakeRocks": LAKE_ROCKS,
    "ponds": PONDS,
    "stoneWalls": STONE_WALLS,
    "hpatch": HPATCH,
    "boatPole": list(W2(-22, -34)),
    "urban": URBAN,
    "barnTractor": BARN_T,
    "family": FAMILY,
    "extraTrees": EXTRA_TREES,
    "fences": FENCES,
    "church": {"x": round(church[0], 1), "z": round(church[1], 1), "r": 0.0},
    "ferry": {"x": round(ferry_a[0], 1), "z": round(ferry_a[1], 1), "dirX": round(fdx / fl, 3), "dirZ": round(fdz / fl, 3), "len": 46, "blockDist": 28},
    "sanctuaries": sanct, "foliage": {}, "props": props, "npcs": npcs, "barriers": [], "buoys": buoys, "borderWalls": [],
    "wolves": wolves, "names": names, "far": far, "tractor": tractor,
    "places": {"church": [round(church[0], 1), round(church[1], 1)], "shop": [round(sx, 1), round(sz, 1)], "bakarebo": [round(bakarebo[0], 1), round(bakarebo[1], 1)]},
    "credits": "Elevation, land cover, place names, buildings and jetties (c) Lantmäteriet. Roads (c) OpenStreetMap contributors.",
}
js = ("const WORLD=" + json.dumps(data, separators=(",", ":"), ensure_ascii=False, default=lambda o: o.item())
      + ';\nconst BIOME_IMG="data:image/png;base64,' + BIOME_B64 + '";\nconst MAP_IMG="data:image/jpeg;base64,' + MAP_B64 + '";\n')
(ROOT / "src" / "world.js").write_text(js, encoding="utf-8")
print(f"world.js {len(js) / 1e6:.2f} MB (heights {len(data['hgt']) / 1e6:.2f}, biome {len(BIOME_B64) / 1e6:.2f}, map {len(MAP_B64) / 1e6:.2f}, far {len(far['hgt']) / 1e6:.2f} MB) · "
      f"{len(apples)} apples, {len(npcs)} npcs, {len(wolves)} wolves, {len(names)} names")
