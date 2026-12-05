"""
Upgrade & expand the Elk on Bolmsö world data:
1. Reads original src/world.js (backed up to tools/world_orig.js on first run) + extracts ground image.
2. Classifies the satellite imagery into clean biome channels (removing blurred inpainting smudges,
   baked map road lines, and 2D tree shadows) to synthesize:
   - BIOME_IMG: crisp 512x1040 RGBA biome splat texture for high-res procedural terrain shading
   - MAP_IMG: crisp stylized GTA/trail minimap texture with zero smudges
3. Expands the southern (bottom) zone by +160 m (from 621.6 m to 781.6 m total length):
   - Extends main asphalt road south + adds southern gravel lanes, crossroads, meadow, orchard & pond
   - Adds ~14 southern Swedish houses, red barns, sheds, and Bolmsö Lanthandel shop
   - Adds southern forest trees, apples, props, and villagers
4. Classifies tree species (spruce, birch, Scots pine) and generates rich foliage placements
   (meadow grass, wildflowers, forest ferns, bilberry bushes, mossy boulders, shoreline reeds),
   destructible village props (mailboxes, fences, trash bins, picnic tables, signs, crates, parked cars),
   villagers, natural border structures (road/bridge barriers, deep-water buoys, perimeter stone walls/ridges),
   and wolf patrol territories.
5. Writes updated src/world.js.
"""
import base64
import io
import json
import math
import pathlib
import random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = pathlib.Path(__file__).resolve().parent.parent
WORLD_PATH = ROOT / "src" / "world.js"
BACKUP_PATH = ROOT / "tools" / "world_orig.js"


def load_original():
    if not BACKUP_PATH.exists():
        import subprocess
        res = subprocess.run(
            ["git", "show", "origin/main:src/world.js"],
            cwd=ROOT, capture_output=True, text=True, encoding="utf-8",
        )
        if res.returncode == 0 and res.stdout.strip():
            txt = res.stdout
        else:
            txt = WORLD_PATH.read_text(encoding="utf-8")
    else:
        txt = BACKUP_PATH.read_text(encoding="utf-8")
    l1, l2 = txt.strip().splitlines()[:2]
    world = json.loads(l1[len("const WORLD=") : -1])
    b64 = l2.split("base64,")[1].split('"')[0]
    img = Image.open(io.BytesIO(base64.b64decode(b64))).convert("RGB")
    return world, img


def dist_point_seg(px, pz, ax, az, bx, bz):
    dx, dz = bx - ax, bz - az
    l2 = dx * dx + dz * dz
    if l2 < 1e-6:
        return math.hypot(px - ax, pz - az)
    t = max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / l2))
    return math.hypot(px - (ax + t * dx), pz - (az + t * dz))


def main():
    rng = random.Random(42)
    np.random.seed(42)

    orig, sat_img = load_original()
    ox, oz = orig["ox"], orig["oz"]
    W = orig["W"]  # 384.0
    H_old = orig["H"]  # 621.6
    cell = orig["cell"]  # 3.0
    gw = orig["gw"]  # 129
    gh_old = orig["gh"]  # 208

    # Expand bottom (+Z) by 162m (54 cells of 3m) -> total H = 783.6m (~26% bigger)
    extra_cells = 54
    extra_m = extra_cells * cell  # 162.0m
    H = round(H_old + extra_m, 1)  # 783.6
    gh = gh_old + extra_cells  # 262
    x_min, x_max = ox, ox + W
    z_min, z_max = oz, oz + H
    z_old_max = oz + H_old  # ~454.2

    # --- 1. Decode & extend heightmap ---
    hraw = np.frombuffer(base64.b64decode(orig["hgt"]), dtype=np.int8).reshape((gh_old, gw))
    h_old = hraw.astype(np.float32) / 20.0

    # Build extended heightmap smoothly continuing from southern row of h_old
    h_new = np.zeros((gh, gw), dtype=np.float32)
    h_new[:gh_old, :] = h_old
    edge_row = h_old[-1, :]
    edge_slope = np.clip((h_old[-1, :] - h_old[-4, :]) / 3.0, -0.15, 0.15)

    xs_grid = ox + np.arange(gw) * cell
    for j in range(gh_old, gh):
        dj = j - (gh_old - 1)
        z = oz + j * cell
        fade = math.exp(-dj / 18.0)
        # Gentle Småland rolling hills in the southern zone
        hills = (
            2.1
            + 1.3 * np.sin(xs_grid * 0.019 + 0.7) * np.cos(z * 0.016)
            + 0.7 * np.sin(xs_grid * 0.045 - z * 0.032)
            + 0.5 * np.cos(xs_grid * 0.011 + z * 0.012)
        )
        # Smooth blend from northern border into southern hills
        row = edge_row * fade + hills * (1.0 - fade) + edge_slope * dj * fade * 0.5
        # Add a charming organic southern forest pond around (-82, 532)
        ang_p = np.arctan2(z - 532.0, xs_grid - (-82.0))
        pond_r = 22.0 + 4.5 * np.sin(ang_p * 3.0 + 0.6) + 2.5 * np.cos(ang_p * 5.0 - 0.4)
        pond_d = np.hypot((xs_grid - (-82.0)) * 0.9, (z - 532.0) * 1.05)
        pond_mask = np.clip((pond_r - pond_d) / 10.0, 0.0, 1.0)
        row = row * (1.0 - pond_mask) + (-2.1 * pond_mask)
        h_new[j, :] = row

    # Raise natural rocky ridge/berm right along the dry perimeter borders (outside playable road exits)
    # so land boundaries feel like natural Småland forest ridges rather than abrupt flat drop-offs.
    # Keep western Lake Bolmen shoreline underwater untouched!
    # Smooth slightly with a 3x3 box pass at the seam
    for _ in range(2):
        seam_slice = h_new[gh_old - 4 : gh_old + 5, :].copy()
        for jj in range(1, seam_slice.shape[0] - 1):
            h_new[gh_old - 4 + jj, 1:-1] = (
                seam_slice[jj, 1:-1] * 0.5
                + (seam_slice[jj - 1, 1:-1] + seam_slice[jj + 1, 1:-1] + seam_slice[jj, :-2] + seam_slice[jj, 2:]) * 0.125
            )

    def h_at(x, z):
        gx = (x - ox) / cell
        gz = (z - oz) / cell
        i = max(0, min(gw - 2, int(math.floor(gx))))
        j = max(0, min(gh - 2, int(math.floor(gz))))
        fx = max(0.0, min(1.0, gx - i))
        fz = max(0.0, min(1.0, gz - j))
        return float(
            h_new[j, i] * (1 - fx) * (1 - fz)
            + h_new[j, i + 1] * fx * (1 - fz)
            + h_new[j + 1, i] * (1 - fx) * fz
            + h_new[j + 1, i + 1] * fx * fz
        )

    # --- 2. Extend roads into the southern zone ---
    roads = json.loads(json.dumps(orig["roads"]))
    # Find 'main' road: its first point is [-42.9, 454.2] (at the bottom edge).
    # Prepend southern extension points so main continues smoothly south to z = 610 (blocked bridge/gate).
    for r in roads:
        if r["n"] == "main":
            south_ext = [
                [-56.0, 610.0],
                [-52.0, 580.0],
                [-47.0, 548.0],
                [-43.0, 515.0],
                [-41.5, 484.0],
            ]
            r["p"] = south_ext + r["p"]

    # Add 3 new southern gravel roads branching off the southern main road:
    roads.append(
        {
            "n": "south_east",
            "w": 4.8,
            "p": [
                [-43.0, 515.0],
                [0.0, 512.0],
                [48.0, 520.0],
                [98.0, 536.0],
                [146.0, 550.0],
                [195.0, 542.0],
                [246.0, 526.0],
            ],
        }
    )
    roads.append(
        {
            "n": "south_orchard",
            "w": 3.8,
            "p": [
                [48.0, 520.0],
                [62.0, 488.0],
                [95.0, 476.0],
                [132.0, 488.0],
            ],
        }
    )
    roads.append(
        {
            "n": "south_pond",
            "w": 4.0,
            "p": [
                [-47.0, 548.0],
                [-72.0, 566.0],
                [-105.0, 568.0],
                [-125.0, 558.0],
            ],
        }
    )

    # Winding forest trails (skogsstigar) through the dense woods so the elk can run naturally
    # under the canopy without needing trees to disappear!
    trails = [
        # Northern woods trail from loop north through pine/spruce forest to north clearing
        {"n": "trail_north", "w": 2.8, "p": [[18.0, 22.0], [32.0, -20.0], [56.0, -68.0], [92.0, -96.0], [142.0, -92.0], [168.0, -45.0], [146.0, 12.0], [124.0, 48.0]]},
        # Central forest shortcut trail inside the Bollstad loop
        {"n": "trail_center", "w": 2.6, "p": [[-2.0, 118.0], [26.0, 102.0], [64.0, 96.0], [96.0, 118.0], [116.0, 152.0], [142.0, 178.0]]},
        # Eastern deep woods trail (main road south-east down through the spruce forest)
        {"n": "trail_east", "w": 2.8, "p": [[158.0, 168.0], [176.0, 215.0], [188.0, 268.0], [172.0, 326.0], [156.0, 384.0], [136.0, 442.0], [116.0, 482.0]]},
        # Cross-forest link from west/main road into eastern woods
        {"n": "trail_mid_east", "w": 2.6, "p": [[84.0, 248.0], [124.0, 258.0], [168.0, 268.0], [218.0, 276.0]]},
        # Southeast woods loop from main road around to south_east road
        {"n": "trail_se", "w": 2.6, "p": [[24.0, 345.0], [64.0, 368.0], [108.0, 396.0], [136.0, 442.0]]},
        # Southern forest trail looping around southern woods & pond
        {"n": "trail_south", "w": 2.8, "p": [[-78.0, 554.0], [-58.0, 594.0], [4.0, 592.0], [64.0, 582.0], [122.0, 576.0], [164.0, 552.0]]},
    ]

    # Precompute road & trail segments for distance queries
    road_segs = []
    for r in roads:
        pts = r["p"]
        for k in range(len(pts) - 1):
            road_segs.append((pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1], r["w"], r["n"]))
    trail_segs = []
    for tr in trails:
        pts = tr["p"]
        for k in range(len(pts) - 1):
            trail_segs.append((pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1], tr["w"], tr["n"]))

    def road_dist(x, z):
        best = 1e9
        best_n = ""
        for ax, az, bx, bz, rw, rn in road_segs:
            d = dist_point_seg(x, z, ax, az, bx, bz) - rw * 0.5
            if d < best:
                best = d
                best_n = rn
        return best, best_n

    def trail_dist(x, z):
        best = 1e9
        for ax, az, bx, bz, rw, _ in trail_segs:
            d = dist_point_seg(x, z, ax, az, bx, bz) - rw * 0.5
            if d < best:
                best = d
        return best

    # --- 3. Classify & expand buildings ---
    bld = []
    for b in orig["bld"]:
        b2 = dict(b)
        big = max(b["w"], b["d"])
        if b["h"] >= 4.0 or (big >= 12.5 and b["wall"][0] > 0.45 and b["wall"][1] < 0.25):
            b2["type"] = "barn"
        elif big < 6.8:
            b2["type"] = "shed"
        else:
            b2["type"] = "house"
        bld.append(b2)

    # Add 14 new southern Småland buildings (village crossroads, Bolmsö Lanthandel shop, barns, cottages, sheds)
    FALU = [0.56, 0.14, 0.11]
    CREAM = [0.93, 0.91, 0.85]
    OCHRE = [0.89, 0.76, 0.40]
    SLATE = [0.58, 0.61, 0.60]
    ROOF_RED = [0.46, 0.21, 0.16]
    ROOF_DARK = [0.22, 0.23, 0.25]
    ROOF_TIN = [0.32, 0.34, 0.36]

    south_blds = [
        # Bolmsö Lanthandel (country store right by the southern crossroads!)
        {"p": [-24.0, 500.0], "w": 13.5, "d": 8.5, "r": 0.08, "roof": ROOF_DARK, "wall": OCHRE, "h": 3.8, "type": "shop"},
        # Crossroads cottages & sheds
        {"p": [-66.0, 492.0], "w": 10.5, "d": 7.5, "r": -1.45, "roof": ROOF_RED, "wall": FALU, "h": 3.2, "type": "house"},
        {"p": [-72.0, 476.0], "w": 5.8, "d": 4.5, "r": -1.45, "roof": ROOF_DARK, "wall": FALU, "h": 2.6, "type": "shed"},
        {"p": [-22.0, 540.0], "w": 11.0, "d": 8.0, "r": 1.48, "roof": ROOF_RED, "wall": CREAM, "h": 3.3, "type": "house"},
        {"p": [-12.0, 556.0], "w": 6.0, "d": 4.8, "r": 1.48, "roof": ROOF_DARK, "wall": FALU, "h": 2.6, "type": "shed"},
        # Southern farmstead & big red Småland barn along south_east road
        {"p": [28.0, 538.0], "w": 11.5, "d": 8.2, "r": 0.16, "roof": ROOF_RED, "wall": FALU, "h": 3.4, "type": "house"},
        {"p": [54.0, 546.0], "w": 17.0, "d": 10.2, "r": 0.18, "roof": ROOF_TIN, "wall": FALU, "h": 4.6, "type": "barn"},
        {"p": [32.0, 554.0], "w": 6.4, "d": 5.0, "r": 0.16, "roof": ROOF_DARK, "wall": FALU, "h": 2.6, "type": "shed"},
        # Orchard cottage north of south_east road
        {"p": [108.0, 496.0], "w": 10.2, "d": 7.4, "r": 0.30, "roof": ROOF_RED, "wall": OCHRE, "h": 3.2, "type": "house"},
        {"p": [126.0, 506.0], "w": 6.2, "d": 4.8, "r": 0.30, "roof": ROOF_DARK, "wall": FALU, "h": 2.6, "type": "shed"},
        # Eastern meadow farm & barn
        {"p": [168.0, 526.0], "w": 15.5, "d": 9.5, "r": -0.18, "roof": ROOF_DARK, "wall": FALU, "h": 4.5, "type": "barn"},
        {"p": [196.0, 522.0], "w": 10.4, "d": 7.6, "r": -0.22, "roof": ROOF_RED, "wall": CREAM, "h": 3.3, "type": "house"},
        # Pondside cabin in southwest
        {"p": [-96.0, 582.0], "w": 9.4, "d": 6.8, "r": 0.10, "roof": ROOF_RED, "wall": FALU, "h": 3.0, "type": "house"},
        {"p": [-30.0, 584.0], "w": 10.0, "d": 7.2, "r": -1.42, "roof": ROOF_DARK, "wall": SLATE, "h": 3.1, "type": "house"},
    ]
    bld.extend(south_blds)

    def near_building(x, z, pad=3.5):
        for b in bld:
            bx, bz = b["p"]
            r = max(b["w"], b["d"]) * 0.55 + pad
            if (x - bx) ** 2 + (z - bz) ** 2 < r * r:
                return True
        return False

    # --- 4. Analyze satellite image -> Crisp Biome Splat Map + Stylized Minimap ---
    # Working biome resolution: 384 x 784, saved at 256 x 522 PNG (~120KB) since all crisp detail is procedural in GLSL
    BW = 384
    BH_OLD = int(round(BW * H_old / W))
    BH = int(round(BW * H / W))

    sat_rs = np.array(sat_img.resize((BW, BH_OLD), Image.Resampling.BILINEAR), dtype=np.float32)
    R, G, B = sat_rs[:, :, 0], sat_rs[:, :, 1], sat_rs[:, :, 2]
    lum = (R + G + B) / 3.0
    greenness = G - np.maximum(R, B)
    sat_diff = np.maximum(np.maximum(R, G), B) - np.minimum(np.minimum(R, G), B)

    h_img = Image.fromarray(h_new, mode="F").resize((BW, BH), Image.Resampling.BILINEAR)
    h_bm = np.array(h_img, dtype=np.float32)

    def blur2d(arr, radius):
        im = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8), mode="L")
        im = im.filter(ImageFilter.GaussianBlur(radius=radius))
        return np.array(im, dtype=np.float32) / 255.0

    # Compute local luminance texture variance (open fields are smooth, conifer canopies are textured!)
    lum_n = np.clip(lum / 255.0, 0.0, 1.0)
    lum_m = blur2d(lum_n, 3.0)
    lum_sq = blur2d(lum_n * lum_n, 3.0)
    lstd = np.sqrt(np.maximum(lum_sq - lum_m * lum_m, 0.0)) * 255.0

    meadow = np.zeros((BH, BW), dtype=np.float32)
    forest = np.zeros((BH, BW), dtype=np.float32)
    dirt = np.zeros((BH, BW), dtype=np.float32)

    is_grey_overlay = (sat_diff < 18.0) & (lum > 105.0) & (lum < 215.0)
    # Open meadow / hayfield: relatively smooth texture (lstd < 13) + positive greenness + moderate-to-bright lum
    m_raw = (
        np.clip((14.5 - lstd) / 8.0, 0.0, 1.0)
        * np.clip((greenness - 4.0) / 14.0, 0.0, 1.0)
        * np.clip((lum - 34.0) / 28.0, 0.0, 1.0)
    )
    # Conifer forest canopy: textured or dark green
    f_raw = np.clip(1.0 - m_raw * 1.1, 0.0, 1.0) * np.clip((88.0 - lum) / 48.0 + lstd / 24.0, 0.0, 1.0)
    # Clearing / sandy / bare earth
    d_raw = np.clip((R - G + 14.0) / 30.0, 0.0, 1.0) * np.clip((lum - 42.0) / 55.0, 0.0, 1.0)

    f_clean = np.where(is_grey_overlay, blur2d(f_raw, 5), f_raw)
    m_clean = np.where(is_grey_overlay, blur2d(m_raw, 5), m_raw)
    d_clean = np.where(is_grey_overlay, blur2d(d_raw, 5), d_raw)

    forest[:BH_OLD, :] = blur2d(f_clean, 2.5)
    meadow[:BH_OLD, :] = blur2d(m_clean, 2.5)
    dirt[:BH_OLD, :] = blur2d(d_clean, 2.2)

    # Synthesize southern (bottom) expansion biomes seamlessly with an organic wavy blend!
    yy_s, xx_s = np.mgrid[BH_OLD:BH, 0:BW]
    wx_s = ox + (xx_s / (BW - 1)) * W
    wz_s = oz + (yy_s / (BH - 1)) * H

    seam_f = np.mean(forest[BH_OLD - 10 : BH_OLD, :], axis=0, keepdims=True)
    seam_m = np.mean(meadow[BH_OLD - 10 : BH_OLD, :], axis=0, keepdims=True)
    seam_d = np.mean(dirt[BH_OLD - 10 : BH_OLD, :], axis=0, keepdims=True)
    wave_off = 12.0 * np.sin(wx_s * 0.035) + 6.0 * np.cos(wx_s * 0.07)
    t_blend = np.clip((yy_s - BH_OLD + wave_off) / 34.0, 0.0, 1.0)
    fade_s = 1.0 - t_blend * t_blend * (3.0 - 2.0 * t_blend)

    n_patch = (
        0.5
        + 0.28 * np.sin(wx_s * 0.028 + wz_s * 0.019)
        + 0.22 * np.cos(wx_s * 0.052 - wz_s * 0.041)
    )
    orchard_blob = np.exp(-(((wx_s - 95.0) / 85.0) ** 2 + ((wz_s - 512.0) / 48.0) ** 2))
    east_field = np.exp(-(((wx_s - 180.0) / 62.0) ** 2 + ((wz_s - 548.0) / 42.0) ** 2))
    village_blob = np.exp(-(((wx_s - (-40.0)) / 52.0) ** 2 + ((wz_s - 525.0) / 65.0) ** 2))
    m_south = np.clip(orchard_blob * 1.15 + east_field * 0.95 + village_blob * 0.8 + n_patch * 0.22, 0.0, 1.0)
    f_south = np.clip(1.0 - m_south * 1.15 + (wz_s > 568) * 0.48 + (wx_s < -80) * 0.35, 0.0, 1.0)
    d_south = np.clip(village_blob * 0.30 + (1.0 - f_south) * 0.12, 0.0, 0.55)

    forest[BH_OLD:, :] = seam_f * fade_s + f_south * (1.0 - fade_s)
    meadow[BH_OLD:, :] = seam_m * fade_s + m_south * (1.0 - fade_s)
    dirt[BH_OLD:, :] = seam_d * fade_s + d_south * (1.0 - fade_s)

    # Smooth across the seam band so there is zero visible horizontal line
    forest = blur2d(forest, 1.6)
    meadow = blur2d(meadow, 1.6)
    dirt = blur2d(dirt, 1.4)

    # Boost forest floor underneath actual trees, and manicured yard lawns + gravel yards around buildings & roads
    tree_dens_map = np.zeros((BH, BW), dtype=np.float32)

    def w2bm(x, z):
        u = int(round((x - ox) / W * (BW - 1)))
        v = int(round((z - oz) / H * (BH - 1)))
        return max(0, min(BW - 1, u)), max(0, min(BH - 1, v))

    # Paint building yards (bright lawn + slight gravel pad) onto biome masks
    yard_im = Image.new("L", (BW, BH), 0)
    yd = ImageDraw.Draw(yard_im)
    for b in bld:
        u, v = w2bm(b["p"][0], b["p"][1])
        rad = int(max(b["w"], b["d"]) * 1.45 / W * BW) + 6
        yd.ellipse((u - rad, v - rad, u + rad, v + rad), fill=210)
    yard_mask = np.array(yard_im.filter(ImageFilter.GaussianBlur(radius=4)), dtype=np.float32) / 255.0

    # Paint road shoulders & forest trails (earthy dirt path)
    road_im = Image.new("L", (BW, BH), 0)
    rd = ImageDraw.Draw(road_im)
    for r in roads:
        pts = [w2bm(p[0], p[1]) for p in r["p"]]
        width_px = max(4, int(round((r["w"] + 3.0) / W * BW)))
        if len(pts) >= 2:
            rd.line(pts, fill=255, width=width_px, joint="curve")
    trail_im = Image.new("L", (BW, BH), 0)
    td = ImageDraw.Draw(trail_im)
    for tr in trails:
        pts = [w2bm(p[0], p[1]) for p in tr["p"]]
        width_px = max(3, int(round((tr["w"] + 1.4) / W * BW)))
        if len(pts) >= 2:
            td.line(pts, fill=220, width=width_px, joint="curve")
    road_mask = np.array(road_im.filter(ImageFilter.GaussianBlur(radius=2.5)), dtype=np.float32) / 255.0
    trail_mask = np.array(trail_im.filter(ImageFilter.GaussianBlur(radius=1.8)), dtype=np.float32) / 255.0

    # Shoreline sand/pebbles where -0.6 < h < 0.85
    shore_mask = np.clip(1.0 - np.abs(h_bm - 0.15) / 0.85, 0.0, 1.0)
    underwater = np.clip(-h_bm / 1.2, 0.0, 1.0)

    # Combine cleanly
    meadow = np.clip(meadow + yard_mask * 0.75 - shore_mask * 0.5 - trail_mask * 0.35, 0.0, 1.0)
    forest = np.clip(forest * (1.0 - yard_mask * 0.85) * (1.0 - road_mask * 0.9) * (1.0 - trail_mask * 0.78) * (1.0 - shore_mask * 0.8), 0.0, 1.0)
    dirt = np.clip(dirt * 0.45 + road_mask * 0.95 + trail_mask * 0.88 + shore_mask * 0.95 + underwater * 0.9, 0.0, 1.0)

    # Normalize weights so R+G+B = 1.0 cleanly everywhere
    tot = meadow + forest + dirt + 1e-4
    r_ch = meadow / tot
    g_ch = forest / tot
    b_ch = dirt / tot
    # Alpha channel encodes sunlit yard/open-field richness (1.0 in open yards/meadows, 0.35 in deep forest, 0.25 underwater)
    a_ch = np.clip(0.35 + 0.55 * r_ch + 0.2 * yard_mask - 0.25 * underwater, 0.15, 1.0)

    biome_rgba = np.stack([r_ch, g_ch, b_ch, a_ch], axis=-1)
    biome_img = Image.fromarray(np.clip(biome_rgba * 255.0, 0, 255).astype(np.uint8), mode="RGBA")
    biome_save = biome_img.resize((256, 522), Image.Resampling.BILINEAR)
    buf_bm = io.BytesIO()
    biome_save.save(buf_bm, format="PNG", optimize=True)
    biome_b64 = base64.b64encode(buf_bm.getvalue()).decode("ascii")

    # --- 5. Upgrade & expand trees (3 species: 0=birch, 1=spruce, 2=scots pine) ---
    # Clear forest trails so paths wind naturally through the woods, and gently enforce
    # a 3.4m minimum spacing in interior forest so you can run & see between trunks without needing vanishing trees!
    trees = []
    tree_grid = {}
    def try_add_tree(tx, tz, sp, sc, min_sp=3.4):
        if trail_dist(tx, tz) < 2.2:
            return False
        gx, gz = int(math.floor(tx / 4.0)), int(math.floor(tz / 4.0))
        for dx in (-1, 0, 1):
            for dz in (-1, 0, 1):
                for oxt, ozt in tree_grid.get((gx + dx, gz + dz), ()):
                    if (tx - oxt) ** 2 + (tz - ozt) ** 2 < min_sp * min_sp:
                        return False
        tree_grid.setdefault((gx, gz), []).append((tx, tz))
        trees.append([round(tx, 1), round(tz, 1), sp, sc])
        return True

    for x, z, sp, sc in orig["trees"]:
        # Convert ~28% of spruces into iconic Småland Scots pine (sp=2)
        if sp == 1 and rng.random() < 0.28:
            sp = 2
        try_add_tree(x, z, sp, sc, min_sp=3.5)

    # Scatter trees in the new southern expansion using our biome forest density
    step = 4.6
    z_cursor = z_old_max + 1.5
    while z_cursor < z_max - 3.0:
        x_cursor = x_min + 3.0
        while x_cursor < x_max - 3.0:
            tx = x_cursor + rng.uniform(-1.6, 1.6)
            tz = z_cursor + rng.uniform(-1.6, 1.6)
            if h_at(tx, tz) > 0.35 and not near_building(tx, tz, 4.2):
                rd_d, _ = road_dist(tx, tz)
                if rd_d > 3.2:
                    u, v = w2bm(tx, tz)
                    fd = float(g_ch[v, u])
                    prob = fd * 0.82 + (0.04 if fd < 0.25 else 0.0)
                    if rng.random() < prob:
                        r_sp = rng.random()
                        if fd > 0.55:
                            sp = 1 if r_sp < 0.56 else (2 if r_sp < 0.86 else 0)
                        else:
                            sp = 0 if r_sp < 0.62 else (2 if r_sp < 0.82 else 1)
                        sc = round(rng.uniform(0.78, 1.32), 2)
                        try_add_tree(tx, tz, sp, sc, min_sp=3.6)
            x_cursor += step
        z_cursor += step

    # Add a dense natural perimeter treeline right along the dry borders (north, east, south, southwest)
    # so the edge of the playable map looks like thick impassable Småland forest!
    def add_border_tree(tx, tz):
        if h_at(tx, tz) < 0.3:
            return
        rd_d, _ = road_dist(tx, tz)
        if rd_d < 4.5 or trail_dist(tx, tz) < 3.0 or near_building(tx, tz, 3.0):
            return
        sp = 1 if rng.random() < 0.72 else 2
        trees.append([round(tx, 1), round(tz, 1), sp, round(rng.uniform(1.05, 1.48), 2)])

    for x in np.arange(x_min + 2, x_max - 2, 4.0):
        add_border_tree(x + rng.uniform(-1, 1), z_min + rng.uniform(1.0, 4.5))
        add_border_tree(x + rng.uniform(-1, 1), z_max - rng.uniform(1.0, 4.5))
    for z in np.arange(z_min + 2, z_max - 2, 4.0):
        add_border_tree(x_max - rng.uniform(1.0, 4.5), z + rng.uniform(-1, 1))
        if z > oz + 235:
            add_border_tree(x_min + rng.uniform(1.0, 4.5), z + rng.uniform(-1, 1))

    # --- 6. Generate Rich Classified Foliage ---
    # Sample from biome channels so each foliage type grows naturally where it belongs!
    foliage = {"grass": [], "flowers": [], "ferns": [], "bushes": [], "rocks": [], "reeds": []}

    # Meadow grass tufts (4200) & wildflowers (1100) in open meadows/yards
    for _ in range(9500):
        if len(foliage["grass"]) >= 4200:
            break
        fx = rng.uniform(x_min + 3, x_max - 3)
        fz = rng.uniform(z_min + 3, z_max - 3)
        h = h_at(fx, fz)
        if h < 0.35 or near_building(fx, fz, 1.5):
            continue
        rd_d, _ = road_dist(fx, fz)
        if rd_d < 1.2:
            continue
        u, v = w2bm(fx, fz)
        mw = float(r_ch[v, u])
        if mw > 0.36 and rng.random() < mw * 1.15:
            foliage["grass"].append([round(fx, 1), round(fz, 1), round(rng.uniform(0.75, 1.45), 2)])

    for _ in range(4200):
        if len(foliage["flowers"]) >= 1150:
            break
        fx = rng.uniform(x_min + 4, x_max - 4)
        fz = rng.uniform(z_min + 4, z_max - 4)
        h = h_at(fx, fz)
        if h < 0.4 or near_building(fx, fz, 1.8):
            continue
        rd_d, _ = road_dist(fx, fz)
        if rd_d < 1.4:
            continue
        u, v = w2bm(fx, fz)
        if float(r_ch[v, u]) > 0.44 and rng.random() < 0.7:
            foliage["flowers"].append([round(fx, 1), round(fz, 1), round(rng.uniform(0.8, 1.35), 2), rng.randrange(0, 4)])

    # Forest ferns (1800) & bilberry/lingonberry bushes (1200) in forest biome
    for _ in range(5500):
        if len(foliage["ferns"]) >= 1800:
            break
        fx = rng.uniform(x_min + 3, x_max - 3)
        fz = rng.uniform(z_min + 3, z_max - 3)
        h = h_at(fx, fz)
        if h < 0.4 or near_building(fx, fz, 2.5):
            continue
        rd_d, _ = road_dist(fx, fz)
        if rd_d < 1.8:
            continue
        u, v = w2bm(fx, fz)
        fw = float(g_ch[v, u])
        if fw > 0.35 and rng.random() < fw:
            foliage["ferns"].append([round(fx, 1), round(fz, 1), round(rng.uniform(0.75, 1.45), 2)])

    for _ in range(4000):
        if len(foliage["bushes"]) >= 1200:
            break
        fx = rng.uniform(x_min + 3, x_max - 3)
        fz = rng.uniform(z_min + 3, z_max - 3)
        h = h_at(fx, fz)
        if h < 0.4 or near_building(fx, fz, 2.5):
            continue
        rd_d, _ = road_dist(fx, fz)
        if rd_d < 2.0:
            continue
        u, v = w2bm(fx, fz)
        fw = float(g_ch[v, u])
        if fw > 0.32 and rng.random() < fw * 0.9:
            foliage["bushes"].append([round(fx, 1), round(fz, 1), round(rng.uniform(0.75, 1.35), 2)])

    # Mossy Småland granite boulders (360) in woods, rocky clearings & shoreline
    for _ in range(2500):
        if len(foliage["rocks"]) >= 360:
            break
        fx = rng.uniform(x_min + 5, x_max - 5)
        fz = rng.uniform(z_min + 5, z_max - 5)
        h = h_at(fx, fz)
        if h < -0.15 or near_building(fx, fz, 4.0):
            continue
        rd_d, _ = road_dist(fx, fz)
        if rd_d < 3.0:
            continue
        u, v = w2bm(fx, fz)
        if float(g_ch[v, u]) > 0.32 or h < 0.65:
            foliage["rocks"].append([round(fx, 1), round(fz, 1), round(rng.uniform(0.7, 1.85), 2)])

    # Shoreline reeds / cattails along Lake Bolmen & southern pond (-0.35 < h < 0.38)
    # Directly iterate shoreline height cells so reeds grow lushly along the entire water edge!
    shore_cells = []
    for jj in range(1, gh - 1):
        for ii in range(1, gw - 1):
            hv = float(h_new[jj, ii])
            if -0.45 < hv < 0.55:
                shore_cells.append((ox + ii * cell, oz + jj * cell))
    rng.shuffle(shore_cells)
    for cx, cz in shore_cells:
        if len(foliage["reeds"]) >= 380:
            break
        for _ in range(3):
            fx = cx + rng.uniform(-1.5, 1.5)
            fz = cz + rng.uniform(-1.5, 1.5)
            if -90 < fx < -68 and 24 < fz < 34:
                continue
            h = h_at(fx, fz)
            if -0.35 < h < 0.35:
                foliage["reeds"].append([round(fx, 1), round(fz, 1), round(rng.uniform(0.85, 1.45), 2)])
                if len(foliage["reeds"]) >= 380:
                    break

    # --- 7. Distribute 25 Apples across full expanded map (compatible with Supabase 1..25 check!) ---
    south_apple_candidates = [
        [-14.0, 492.0, 1],   # By Bolmsö Lanthandel!
        [82.0, 492.0, 1],    # Southern orchard
        [118.0, 480.0, 1],   # Orchard cottage yard
        [152.0, 536.0, 1],   # Near eastern barn
        [44.0, 578.0, 0],    # Southern forest clearing
        [-62.0, 538.0, 0],   # By the southern forest pond
        [208.0, 502.0, 1],   # Far southeast farm meadow
    ]
    south_apples = [[ax, az, iy] for ax, az, iy in south_apple_candidates if h_at(ax, az) > 0.25]
    # Keep evenly distributed original apples so total is exactly 25
    orig_keep = max(1, 25 - len(south_apples))
    orig_sorted = sorted(orig["apples"], key=lambda p: (p[1], p[0]))
    apples = []
    for k in range(orig_keep):
        idx = int(round(k * (len(orig_sorted) - 1) / max(1, orig_keep - 1)))
        ax, az = orig_sorted[idx]
        is_yard = 1 if near_building(ax, az, 16.0) else 0
        apples.append([ax, az, is_yard])
    apples.extend(south_apples)

    # --- 8. Destructible Props & Parked Swedish Cars & Villagers ---
    props = []
    npcs = []
    car_colors = [
        [0.68, 0.14, 0.12],  # Volvo red
        [0.16, 0.28, 0.46],  # Nordic navy
        [0.78, 0.78, 0.75],  # Silver-white
        [0.18, 0.36, 0.24],  # Forest green
        [0.76, 0.62, 0.20],  # Mustard yellow
        [0.32, 0.34, 0.37],  # Dark charcoal
    ]

    # Home mailbox first
    props.append({"t": "mailbox", "x": 1.5, "z": 6.0, "r": 0.4})

    for idx, b in enumerate(bld):
        bx, bz = b["p"]
        ang = b["r"]
        c, s = math.cos(ang), math.sin(ang)
        hw, hd = b["w"] * 0.5, b["d"] * 0.5

        # Place mailbox near road side of houses
        if b["type"] in ("house", "shop") and idx % 2 == 0:
            mx = bx + (-s) * (hd + 4.2) + c * (hw * 0.4)
            mz = bz + (c) * (hd + 4.2) + s * (hw * 0.4)
            if h_at(mx, mz) > 0.3 and not near_building(mx, mz, 1.5):
                props.append({"t": "mailbox", "x": round(mx, 1), "z": round(mz, 1), "r": round(ang, 2)})

        # Wooden garden fences near houses & barns
        if b["type"] in ("house", "barn") and idx % 2 == 1:
            for k in (-1, 0, 1):
                fx = bx + c * (k * 3.5) - s * (hd + 3.2)
                fz = bz + s * (k * 3.5) + c * (hd + 3.2)
                rd_d, _ = road_dist(fx, fz)
                if h_at(fx, fz) > 0.3 and rd_d > 1.5 and not near_building(fx, fz, 1.0):
                    props.append({"t": "fence", "x": round(fx, 1), "z": round(fz, 1), "r": round(ang, 2)})

        # Trash bins, picnic tables & apple crates
        if b["type"] in ("house", "shop") and idx % 3 == 0:
            tx = bx + c * (hw + 2.4)
            tz = bz + s * (hw + 2.4)
            if h_at(tx, tz) > 0.3 and not near_building(tx, tz, 0.8):
                props.append({"t": "trash", "x": round(tx, 1), "z": round(tz, 1), "r": round(ang, 2)})

        if b["type"] in ("house", "shop") and idx % 4 == 1:
            tx = bx - c * (hw + 3.4) + s * 1.5
            tz = bz - s * (hw + 3.4) - c * 1.5
            rd_d, _ = road_dist(tx, tz)
            if h_at(tx, tz) > 0.3 and rd_d > 2.0 and not near_building(tx, tz, 1.0):
                props.append({"t": "table", "x": round(tx, 1), "z": round(tz, 1), "r": round(ang, 2)})

        if b["type"] in ("barn", "shop") or (b["type"] == "house" and idx % 5 == 0):
            cx = bx + c * (hw + 2.2) - s * (hd * 0.6)
            cz = bz + s * (hw + 2.2) + c * (hd * 0.6)
            if h_at(cx, cz) > 0.3 and not near_building(cx, cz, 0.7):
                props.append({"t": "crate", "x": round(cx, 1), "z": round(cz, 1), "r": round(ang + 0.3, 2)})

        # Parked Swedish cars in ~14 driveways
        if b["type"] in ("house", "shop") and idx % 3 == 2:
            vx = bx - s * (hd + 4.6) - c * (hw * 0.25)
            vz = bz + c * (hd + 4.6) - s * (hw * 0.25)
            rd_d, _ = road_dist(vx, vz)
            if h_at(vx, vz) > 0.4 and rd_d > 1.8 and not near_building(vx, vz, 2.2):
                props.append(
                    {
                        "t": "car",
                        "x": round(vx, 1),
                        "z": round(vz, 1),
                        "r": round(ang + (math.pi * 0.5 if idx % 2 else 0.0), 2),
                        "col": car_colors[idx % len(car_colors)],
                    }
                )

        # Villagers strolling near ~15 houses/shops
        if b["type"] in ("house", "shop") and idx % 3 == 0 and len(npcs) < 16:
            nx = bx - s * (hd + 5.5)
            nz = bz + c * (hd + 5.5)
            if h_at(nx, nz) > 0.4 and not near_building(nx, nz, 1.5):
                npcs.append(
                    {
                        "x": round(nx, 1),
                        "z": round(nz, 1),
                        "r": round(rng.uniform(0, 6.28), 2),
                        "homeX": round(nx, 1),
                        "homeZ": round(nz, 1),
                    }
                )

    # Swedish "Varning för älg!" (Elk warning) signs along main road & junctions!
    sign_spots = [
        (-46.0, 92.0, 0.4),
        (178.0, 148.0, -0.5),
        (78.0, 244.0, 1.1),
        (18.0, 350.0, 0.8),
        (-36.0, 488.0, 0.2),
        (46.0, 514.0, -1.3),
        (165.0, 540.0, 0.4),
    ]
    for sx, sz, sr in sign_spots:
        if h_at(sx, sz) > 0.35:
            props.append({"t": "sign", "x": sx, "z": sz, "r": sr})

    # --- 9. Natural Map Borders (road/bridge barriers, lake buoys, stone walls) ---
    # Place physical roadblock/closed-bridge gates wherever a road exits the map boundary!
    barriers = []
    for r in roads:
        for end_idx in (0, -1):
            p = r["p"][end_idx]
            p2 = r["p"][1 if end_idx == 0 else -2]
            near_edge = (
                p[0] < x_min + 12
                or p[0] > x_max - 12
                or p[1] < z_min + 12
                or p[1] > z_max - 12
            )
            if near_edge:
                dx, dz = p2[0] - p[0], p2[1] - p[1]
                L = math.hypot(dx, dz) or 1.0
                # Place barrier ~5m inside the edge, perpendicular to road
                bx = max(x_min + 4.0, min(x_max - 4.0, p[0] + dx / L * 4.5))
                bz = max(z_min + 4.0, min(z_max - 4.0, p[1] + dz / L * 4.5))
                ang = math.atan2(dx, dz)
                barriers.append({"x": round(bx, 1), "z": round(bz, 1), "r": round(ang, 2), "w": round(r["w"] + 1.5, 1)})

    # Deep-water warning buoys along western Lake Bolmen deep boundary (x ≈ ox + 8, z from oz+8 to oz+235)
    buoys = []
    for bz in np.arange(z_min + 12.0, oz + 235.0, 24.0):
        bx = x_min + 10.0
        if h_at(bx, bz) < -0.5:
            buoys.append([round(bx, 1), round(float(bz), 1)])
    for bx in np.arange(x_min + 14.0, -35.0, 24.0):
        bz = z_min + 10.0
        if h_at(bx, bz) < -0.5:
            buoys.append([round(float(bx), 1), round(bz, 1)])

    # Småland dry-stone walls (`stenmur`) along open border segments (so open edges feel fenced-in!)
    border_walls = []
    for x in np.arange(x_min + 12, x_max - 12, 9.0):
        for bz, ang in ((z_min + 4.0, 0.0), (z_max - 4.0, 0.0)):
            rd_d, _ = road_dist(x, bz)
            if h_at(x, bz) > 0.35 and rd_d > 6.5 and not near_building(x, bz, 3.0):
                border_walls.append([round(float(x), 1), round(bz, 1), ang])
    for z in np.arange(z_min + 12, z_max - 12, 9.0):
        for bx, ang in ((x_max - 4.0, 1.57), (x_min + 4.0, 1.57)):
            rd_d, _ = road_dist(bx, z)
            if h_at(bx, z) > 0.35 and rd_d > 6.5 and not near_building(bx, z, 3.0):
                border_walls.append([round(bx, 1), round(float(z), 1), ang])

    # Wolf territories (4 independent wild wolves prowling Småland woods!)
    wolves = [
        {"x": 95.0, "z": -65.0, "homeX": 95.0, "homeZ": -65.0, "patrolR": 65.0},   # Northern forest
        {"x": 168.0, "z": 265.0, "homeX": 168.0, "homeZ": 265.0, "patrolR": 72.0}, # Eastern deep woods
        {"x": 115.0, "z": 415.0, "homeX": 115.0, "homeZ": 415.0, "patrolR": 68.0}, # Southeast forest
        {"x": -35.0, "z": 565.0, "homeX": 15.0, "homeZ": 575.0, "patrolR": 65.0},  # Southern woods
    ]

    # --- 10. Synthesize Crisp Stylized Minimap Texture (MAP_IMG) ---
    # Clean Swedish trail / GTA radar map (360 x 734) — no blurry Google smudges!
    MW = 360
    MH = int(round(MW * H / W))
    bm_sm = np.array(biome_img.resize((MW, MH), Image.Resampling.BILINEAR), dtype=np.float32) / 255.0
    h_sm = np.array(Image.fromarray(h_new, mode="F").resize((MW, MH), Image.Resampling.BILINEAR), dtype=np.float32)

    map_rgb = np.zeros((MH, MW, 3), dtype=np.float32)
    # Lush meadow green, dark forest conifer green, warm gravel/sand
    c_meadow = np.array([106, 152, 74], dtype=np.float32)
    c_forest = np.array([43, 82, 48], dtype=np.float32)
    c_dirt = np.array([154, 140, 108], dtype=np.float32)
    for k in range(3):
        map_rgb[:, :, k] = bm_sm[:, :, 0] * c_meadow[k] + bm_sm[:, :, 1] * c_forest[k] + bm_sm[:, :, 2] * c_dirt[k]
    # Subtle elevation shading on map
    dy = np.gradient(h_sm, axis=0)
    dx = np.gradient(h_sm, axis=1)
    shade = np.clip(1.0 + (-dx * 0.14 - dy * 0.14), 0.86, 1.14)
    map_rgb *= shade[:, :, None]

    # Water color with depth gradient & crisp shoreline highlight
    is_w = h_sm < 0.0
    w_depth = np.clip(-h_sm / 3.5, 0.0, 1.0)
    water_col = np.stack([42 + (1 - w_depth) * 38, 92 + (1 - w_depth) * 52, 136 + (1 - w_depth) * 44], axis=-1)
    map_rgb = np.where(is_w[:, :, None], water_col, map_rgb)
    shore_ring = (h_sm >= 0.0) & (h_sm < 0.28)
    map_rgb = np.where(shore_ring[:, :, None], np.array([178, 166, 132], dtype=np.float32), map_rgb)

    map_im = Image.fromarray(np.clip(map_rgb, 0, 255).astype(np.uint8), mode="RGB")
    md = ImageDraw.Draw(map_im)

    def w2m(x, z):
        return (int(round((x - ox) / W * (MW - 1))), int(round((z - oz) / H * (MH - 1))))

    # Draw forest trails cleanly on minimap (warm forest footpath color)
    for tr in trails:
        pts = [w2m(p[0], p[1]) for p in tr["p"]]
        if len(pts) >= 2:
            md.line(pts, fill=(142, 118, 86), width=2, joint="curve")

    # Draw roads cleanly on minimap
    for r in roads:
        pts = [w2m(p[0], p[1]) for p in r["p"]]
        if len(pts) < 2:
            continue
        is_main = r["n"] == "main"
        rw_px = max(3, int(round(r["w"] / W * MW)))
        md.line(pts, fill=(48, 48, 52) if is_main else (120, 108, 86), width=rw_px + 2, joint="curve")
        md.line(pts, fill=(138, 142, 148) if is_main else (206, 194, 166), width=rw_px, joint="curve")

    # Draw buildings as crisp footprints on minimap
    for b in bld:
        bx, bz = b["p"]
        c, s = math.cos(b["r"]), math.sin(b["r"])
        hw, hd = b["w"] * 0.5, b["d"] * 0.5
        poly = [
            w2m(bx + c * u * hw - s * v * hd, bz + s * u * hw + c * v * hd)
            for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))
        ]
        fill = (210, 160, 50) if b["type"] == "shop" else ((168, 54, 44) if b["wall"][0] > 0.45 and b["wall"][1] < 0.3 else (222, 216, 202))
        md.polygon(poly, fill=fill, outline=(36, 30, 26))

    # Draw jetty on minimap
    jx, jz = -72.0, 29.0
    md.line([w2m(jx + 1, jz), w2m(jx - 14, jz)], fill=(156, 118, 78), width=3)

    # Save JPEG minimap
    buf_map = io.BytesIO()
    map_im.save(buf_map, format="JPEG", quality=86, optimize=True)
    map_b64 = base64.b64encode(buf_map.getvalue()).decode("ascii")

    # Save debug previews to scratch if desired
    hq = np.clip(np.round(h_new * 20.0), -127, 127).astype(np.int8)

    out_world = {
        "S": orig["S"],
        "W": W,
        "H": H,
        "ox": ox,
        "oz": oz,
        "cell": cell,
        "gw": gw,
        "gh": gh,
        "hgt": base64.b64encode(hq.tobytes()).decode("ascii"),
        "roads": roads,
        "trails": trails,
        "bld": bld,
        "trees": trees,
        "apples": apples,
        "jetty": {"p": [jx, jz], "r": 3.14},
        "foliage": foliage,
        "props": props,
        "npcs": npcs,
        "barriers": barriers,
        "buoys": buoys,
        "borderWalls": border_walls,
        "wolves": wolves,
    }

    js_out = (
        "const WORLD="
        + json.dumps(out_world, separators=(",", ":"))
        + ';\nconst BIOME_IMG="data:image/png;base64,'
        + biome_b64
        + '";\nconst MAP_IMG="data:image/jpeg;base64,'
        + map_b64
        + '";\n'
    )
    WORLD_PATH.write_text(js_out, encoding="utf-8")

    # Also save preview images for inspection in artifact scratch
    print(
        f"Upgraded world.js: {round(len(js_out)/1024)} KB | "
        f"Area {W}x{H}m (gw={gw}, gh={gh}) | "
        f"{len(bld)} bld | {len(trees)} trees | {len(apples)} apples | "
        f"foliage: { {k: len(v) for k, v in foliage.items()} } | "
        f"props={len(props)} npcs={len(npcs)} barriers={len(barriers)} buoys={len(buoys)} walls={len(border_walls)} wolves={len(wolves)} | "
        f"BIOME_IMG={round(len(biome_b64)*0.75/1024)}KB MAP_IMG={round(len(map_b64)*0.75/1024)}KB"
    )
    # Save quick preview to tools/preview_map.jpg & tools/preview_biome.png (we'll inspect and clean up after)
    map_im.save(ROOT / "tools" / "_preview_map.jpg")
    biome_img.save(ROOT / "tools" / "_preview_biome.png")


if __name__ == "__main__":
    main()
