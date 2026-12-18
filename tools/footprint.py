"""Split a building outline into the rectangles the game draws (each with its own walls and gabled roof).

Most Swedish houses are one rectangle, or a main body with one or two wings (an L or T shape). The outline
is turned onto its main axis and cut into slabs at its corners; slabs with the same width are merged again.
Whichever cutting direction gives fewer parts wins. Outlines that don't split cleanly fall back to their
smallest enclosing rectangle."""
import math

from shapely.geometry import Polygon, box
from shapely import affinity


def _main_angle(poly):
    mr = poly.minimum_rotated_rectangle
    c = list(mr.exterior.coords)
    best = max(((c[i], c[i + 1]) for i in range(4)), key=lambda e: math.dist(*e))
    (x0, z0), (x1, z1) = best
    return math.atan2(z1 - z0, x1 - x0)


def _slabs(poly, axis):
    """Cut the axis-aligned polygon into slabs along x (axis 0) or z (axis 1); returns [(u0, u1, v0, v1)]."""
    x0, z0, x1, z1 = poly.bounds
    cuts = sorted({round(c[axis], 1) for c in poly.exterior.coords})
    merged = [cuts[0]]
    for c in cuts[1:]:
        if c - merged[-1] > 0.8:
            merged.append(c)
    merged[-1] = max(merged[-1], cuts[-1])
    parts = []
    for a, b in zip(merged, merged[1:]):
        cell = box(a, z0 - 1, b, z1 + 1) if axis == 0 else box(x0 - 1, a, x1 + 1, b)
        s = poly.intersection(cell)
        if s.is_empty or s.area < 0.5:
            continue
        bx0, bz0, bx1, bz1 = s.bounds
        v0, v1 = (bz0, bz1) if axis == 0 else (bx0, bx1)
        if parts and abs(parts[-1][2] - v0) < 0.6 and abs(parts[-1][3] - v1) < 0.6 and abs(parts[-1][1] - a) < 0.01:
            p = parts[-1]
            parts[-1] = (p[0], b, min(p[2], v0), max(p[3], v1))
        else:
            parts.append((a, b, v0, v1))
    return parts


def decompose(ring, max_parts=4):
    """ring: [[x, z], ...] -> list of dicts {p: [x, z], w, d, r} (w along r, d across), largest first."""
    poly = Polygon(ring).buffer(0)
    if poly.geom_type != "Polygon":
        poly = max(poly.geoms, key=lambda g: g.area)
    ang = _main_angle(poly)
    c = poly.centroid
    flat = affinity.rotate(poly, -ang, origin=c, use_radians=True)

    def rect(u0, u1, v0, v1, axis):
        if axis == 1:
            u0, u1, v0, v1 = v0, v1, u0, u1
        lx, lz = (u0 + u1) / 2 - c.x, (v0 + v1) / 2 - c.y
        x = c.x + lx * math.cos(ang) - lz * math.sin(ang)
        z = c.y + lx * math.sin(ang) + lz * math.cos(ang)
        return {"p": [round(x, 2), round(z, 2)], "w": round(u1 - u0, 2), "d": round(v1 - v0, 2), "r": ang}

    bx0, bz0, bx1, bz1 = flat.bounds
    whole = [rect(bx0, bx1, bz0, bz1, 0)]
    if poly.area / ((bx1 - bx0) * (bz1 - bz0)) > 0.9:
        return whole
    best = None
    for axis in (0, 1):
        parts = _slabs(flat, axis)
        if not parts or len(parts) > max_parts:
            continue
        cover = sum((p[1] - p[0]) * (p[3] - p[2]) for p in parts)
        if abs(cover - poly.area) / poly.area > 0.12:   # not a clean rectilinear shape
            continue
        if best is None or len(parts) < len(best[0]):
            best = (parts, axis)
    if best is None:
        return whole
    rects = [rect(*p, best[1]) for p in best[0]]
    # tiny slivers (a step in the outline) are not worth a roof of their own
    rects = [r for r in rects if min(r["w"], r["d"]) >= 1.5 and r["w"] * r["d"] >= 4] or whole
    rects.sort(key=lambda r: -r["w"] * r["d"])
    return rects
