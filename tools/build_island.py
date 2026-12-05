"""
Build the complete 360°-surrounded Bolmsö Island world (`src/world.js`) for "The Elk of Bolmsö".

Preserves the exact original Bollstad Hjärtstorp 2 core (x in [-129.9, 254.1], z in [-167.4, 454.2])
seamlessly inside the northwest quadrant of the full Bolmsö Island, surrounded on all 4 sides
by open Lake Bolmen water (90-130m+ offshore margin).

Regions & Landmarks:
  - Bollstad Hjärtstorp 2 (NW core): all 47 original buildings, 7 original roads, walkable jetty [-72, 29]
  - Northern Bolmsö & Bolmsöbron (North): paved bridge road to (165, -315), bridge export, 8 buildings,
    coastal meadow, Bollstad Skeppsättning sanctuary (78, -48)
  - Kyrkby & Eastern Bolmsö (Center-East): paved east loop, Bolmsö Kyrka (372, 145), ~18 buildings,
    sandy east-shore bay, Kyrkby Rune Ring sanctuary (315, 365)
  - Southern Bolmsö, Lanthandel & Bolmsöleden Ferry (South): Bolmsö Lanthandel shop (-24, 500) with 3 crates,
    forest pond (-82, 532), paved road to ferry pier (35, 895), ferry export, ~22 buildings,
    Southern Stone Circle sanctuary (96, 572)
"""
import base64
import io
import json
import math
import pathlib
import random
import subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = pathlib.Path(__file__).resolve().parent.parent
WORLD_PATH = ROOT / "src" / "world.js"
BACKUP_PATH = ROOT / "tools" / "world_orig.js"


def load_original():
    if BACKUP_PATH.exists():
        txt = BACKUP_PATH.read_text(encoding="utf-8")
    else:
        res = subprocess.run(
            ["git", "show", "origin/main:src/world.js"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            encoding="utf-8",
        )
        if res.returncode == 0 and res.stdout.strip():
            txt = res.stdout
        else:
            txt = WORLD_PATH.read_text(encoding="utf-8")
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


def catmull_rom_closed(ctrl_pts, samples_per_seg=14):
    """Evaluate a smooth closed Catmull-Rom spline through ctrl_pts."""
    n = len(ctrl_pts)
    out = []
    for i in range(n):
        p0 = ctrl_pts[(i - 1) % n]
        p1 = ctrl_pts[i]
        p2 = ctrl_pts[(i + 1) % n]
        p3 = ctrl_pts[(i + 2) % n]
        for s in range(samples_per_seg):
            t = s / samples_per_seg
            t2 = t * t
            t3 = t2 * t
            x = 0.5 * (
                (2.0 * p1[0])
                + (-p0[0] + p2[0]) * t
                + (2.0 * p0[0] - 5.0 * p1[0] + 4.0 * p2[0] - p3[0]) * t2
                + (-p0[0] + 3.0 * p1[0] - 3.0 * p2[0] + p3[0]) * t3
            )
            z = 0.5 * (
                (2.0 * p1[1])
                + (-p0[1] + p2[1]) * t
                + (2.0 * p0[1] - 5.0 * p1[1] + 4.0 * p2[1] - p3[1]) * t2
                + (-p0[1] + 3.0 * p1[1] - 3.0 * p2[1] + p3[1]) * t3
            )
            out.append((x, z))
    return np.array(out, dtype=np.float32)


def compute_polygon_sdf(xs, zs, poly):
    """
    Compute exact signed distance field on meshgrid (zs, xs) to closed polygon `poly` (M, 2).
    Positive inside polygon (land), negative outside (Lake Bolmen water).
    """
    gh, gw = len(zs), len(xs)
    XX, ZZ = np.meshgrid(xs, zs)  # (gh, gw)
    pts_x = XX.ravel()
    pts_z = ZZ.ravel()
    N = pts_x.shape[0]

    # Segment endpoints
    ax = poly[:, 0]
    az = poly[:, 1]
    bx = np.roll(ax, -1)
    bz = np.roll(az, -1)
    dx = bx - ax
    dz = bz - az
    l2 = np.maximum(dx * dx + dz * dz, 1e-8)

    min_d2 = np.full(N, 1e18, dtype=np.float32)
    inside = np.zeros(N, dtype=bool)

    # Process in chunks of polygon segments to keep peak memory small & fast
    M = len(poly)
    chunk = 64
    for s0 in range(0, M, chunk):
        s1 = min(M, s0 + chunk)
        c_ax = ax[s0:s1][None, :]
        c_az = az[s0:s1][None, :]
        c_bx = bx[s0:s1][None, :]
        c_bz = bz[s0:s1][None, :]
        c_dx = dx[s0:s1][None, :]
        c_dz = dz[s0:s1][None, :]
        c_l2 = l2[s0:s1][None, :]

        px = pts_x[:, None]
        pz = pts_z[:, None]

        t = np.clip(((px - c_ax) * c_dx + (pz - c_az) * c_dz) / c_l2, 0.0, 1.0)
        qx = c_ax + t * c_dx
        qz = c_az + t * c_dz
        d2 = (px - qx) ** 2 + (pz - qz) ** 2
        min_d2 = np.minimum(min_d2, np.min(d2, axis=1))

        # Ray-casting even-odd rule along +X
        cond_y = (c_az > pz) != (c_bz > pz)
        denom = np.where(np.abs(c_bz - c_az) < 1e-8, 1e-8, c_bz - c_az)
        x_int = c_ax + (pz - c_az) * (c_bx - c_ax) / denom
        crossings = cond_y & (px < x_int)
        inside ^= (np.sum(crossings, axis=1) % 2) == 1

    dist = np.sqrt(min_d2)
    sdf = np.where(inside, dist, -dist)
    return sdf.reshape((gh, gw))


def smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def blur2d(arr, radius):
    im = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8), mode="L")
    im = im.filter(ImageFilter.GaussianBlur(radius=radius))
    return np.array(im, dtype=np.float32) / 255.0


def main():
    rng = random.Random(42)
    np.random.seed(42)

    orig, sat_img = load_original()

    # Original Bollstad core bounds
    ox_old, oz_old = float(orig["ox"]), float(orig["oz"])  # -129.9, -167.4
    W_old, H_old = float(orig["W"]), float(orig["H"])      # 384.0, 621.6
    cell_old = float(orig["cell"])                          # 3.0
    gw_old, gh_old = int(orig["gw"]), int(orig["gh"])      # 129, 208
    x0_old, x1_old = ox_old, ox_old + W_old                # -129.9, 254.1
    z0_old, z1_old = oz_old, oz_old + H_old                # -167.4, 454.2

    hraw_old = np.frombuffer(base64.b64decode(orig["hgt"]), dtype=np.int8).reshape((gh_old, gw_old))
    h_old = hraw_old.astype(np.float32) / 20.0

    # New full-island world bounds
    ox, oz = -240.0, -420.0
    W, H = 900.0, 1440.0
    cell = 4.5
    gw, gh = 201, 321  # 200 * 4.5 = 900, 320 * 4.5 = 1440
    x_min, x_max = ox, ox + W  # -240, +660
    z_min, z_max = oz, oz + H  # -420, +1020

    xs_grid = ox + np.arange(gw, dtype=np.float32) * cell
    zs_grid = oz + np.arange(gh, dtype=np.float32) * cell
    XX, ZZ = np.meshgrid(xs_grid, zs_grid)  # (gh, gw)

    # --- 1. Key Island Landmarks ---
    bridge = {"x": 165, "z": -315, "dirX": 0.12, "dirZ": -0.993, "len": 170, "blockDist": 52}
    church = {"x": 372, "z": 145, "r": 0.12}
    ferry = {"x": 35, "z": 895, "dirX": -0.22, "dirZ": 0.975, "len": 46, "blockDist": 28}
    sanctuaries = [
        {"x": 78, "z": -48, "r": 0.4, "name": "Bollstad Skeppsättning"},
        {"x": 315, "z": 365, "r": 1.1, "name": "Kyrkby Rune Ring"},
        {"x": 96, "z": 572, "r": -0.6, "name": "Southern Stone Circle"},
    ]
    jetty_pos = (-72.0, 29.0)

    # --- 2. Full Bolmsö Island Coastline (360° surrounded by Lake Bolmen!) ---
    # Clockwise coastal control points (world x, z):
    # - North shore max z >= -323 (>=97m water to z=-420)
    # - South shore max z <= +907 (>=113m water to z=+1020)
    # - West shore min x >= -150 (>=90m water to x=-240, 100% water for x < -155)
    # - East shore max x <= +534 (>=126m water to x=+660, 100% water for x > +545)
    # - Passes right through Bollstad NW bay join points (-109, -167) and (-130, 73),
    #   bridgehead shoreline (166, -321), and ferry pier shoreline (33, 901)!
    coast_ctrl = [
        # NW join at Bollstad north edge -> North shore & Bolmsöbron
        (-109.0, -167.0),
        (-98.0, -206.0),
        (-66.0, -242.0),
        (-18.0, -264.0),
        (40.0, -288.0),
        (106.0, -308.0),
        (166.0, -321.0),  # Bolmsöbron bridgehead shore (bridge starts at 165, -315)
        (214.0, -321.0),  # North headland
        (264.0, -296.0),
        (318.0, -258.0),
        (362.0, -205.0),
        (408.0, -142.0),
        # East shore (Kyrkby headlands & scenic sandy east-shore bay)
        (456.0, -72.0),
        (492.0, 8.0),
        (518.0, 86.0),
        (532.0, 154.0),   # Easternmost Kyrkby headland
        (490.0, 214.0),   # Sandy east-shore bay (curves inward)
        (486.0, 264.0),   # South curve of sandy bay
        (522.0, 336.0),   # SE Kyrkby headland
        (506.0, 422.0),
        (472.0, 504.0),
        (434.0, 582.0),
        (386.0, 656.0),
        (324.0, 728.0),
        (254.0, 792.0),
        (186.0, 852.0),
        (118.0, 892.0),
        # South tip & Bolmsöleden Ferry Pier
        (72.0, 905.0),    # Southernmost cape
        (33.0, 901.0),    # Ferry pier shore (ferry starts at 35, 895 going (-0.22, 0.975))
        (-16.0, 878.0),
        (-66.0, 830.0),
        (-104.0, 760.0),
        (-128.0, 680.0),
        (-144.0, 598.0),  # West of southern village & pond
        (-148.0, 514.0),  # West of Lanthandel
        (-146.0, 424.0),
        (-148.0, 335.0),  # West of yngve road (-129.9, 335.1)
        (-148.0, 246.0),  # West of west road (-129.9, 246.6)
        (-144.0, 158.0),
        (-136.0, 102.0),
        (-130.0, 73.0),   # Joins exact Bollstad west bay shoreline
        # Interior trace along original NW bay (overridden inside core by exact h_old)
        (-104.0, 58.0),
        (-66.0, 28.0),
        (-52.0, -2.0),
        (-56.0, -45.0),
        (-32.0, -62.0),
        (-46.0, -92.0),
        (-100.0, -110.0),
    ]

    coast_poly = catmull_rom_closed(coast_ctrl, samples_per_seg=10)
    # Add very gentle organic shoreline ripple strictly outside core & away from bridge/ferry anchors
    # Compute smooth normals along polygon
    p_prev = np.roll(coast_poly, 1, axis=0)
    p_next = np.roll(coast_poly, -1, axis=0)
    tang = p_next - p_prev
    tlen = np.maximum(np.hypot(tang[:, 0], tang[:, 1]), 1e-6)
    nx_p = tang[:, 1] / tlen
    nz_p = -tang[:, 0] / tlen

    # Dampen ripple near pinned anchors (bridgehead, ferry pier, NW bay joins)
    anchors = [(-109.0, -167.0), (-130.0, 73.0), (165.0, -320.0), (34.0, 900.0)]
    damp = np.ones(len(coast_poly), dtype=np.float32)
    for ax_a, az_a in anchors:
        da = np.hypot(coast_poly[:, 0] - ax_a, coast_poly[:, 1] - az_a)
        damp *= smoothstep(12.0, 42.0, da)
    # Also suppress ripple inside core box
    in_core_poly = (
        (coast_poly[:, 0] >= x0_old - 4.0)
        & (coast_poly[:, 0] <= x1_old + 4.0)
        & (coast_poly[:, 1] >= z0_old - 4.0)
        & (coast_poly[:, 1] <= z1_old + 4.0)
    )
    damp = np.where(in_core_poly, 0.0, damp)
    ang_c = np.linspace(0, 2 * math.pi, len(coast_poly), endpoint=False)
    ripple = (
        3.2 * np.sin(ang_c * 19.0 + 0.5)
        + 2.0 * np.cos(ang_c * 31.0 - 1.1)
        + 1.2 * np.sin(ang_c * 47.0 + 2.3)
    ) * damp
    coast_poly[:, 0] += nx_p * ripple
    coast_poly[:, 1] += nz_p * ripple
    # Clamp outer envelope so water margin guarantees hold strictly everywhere
    coast_poly[:, 0] = np.clip(coast_poly[:, 0], -151.0, 536.0)
    coast_poly[:, 1] = np.clip(coast_poly[:, 1], -323.0, 907.0)

    sdf = compute_polygon_sdf(xs_grid, zs_grid, coast_poly)

    # --- 3. Build Seamless Full-Island Heightmap ---
    def sample_h_old_vec(xq, zq):
        gx = np.clip((xq - ox_old) / cell_old, 0.0, gw_old - 1.0001)
        gz = np.clip((zq - oz_old) / cell_old, 0.0, gh_old - 1.0001)
        i = np.floor(gx).astype(np.int32)
        j = np.floor(gz).astype(np.int32)
        fx = gx - i
        fz = gz - j
        return (
            h_old[j, i] * (1.0 - fx) * (1.0 - fz)
            + h_old[j, i + 1] * fx * (1.0 - fz)
            + h_old[j + 1, i] * (1.0 - fx) * fz
            + h_old[j + 1, i + 1] * fx * fz
        )

    # Nearest point on core rectangle for seamless boundary continuation
    cx = np.clip(XX, x0_old, x1_old)
    cz = np.clip(ZZ, z0_old, z1_old)
    d_box = np.hypot(XX - cx, ZZ - cz)
    in_core = (XX >= x0_old) & (XX <= x1_old) & (ZZ >= z0_old) & (ZZ <= z1_old)
    h_edge = sample_h_old_vec(cx, cz)

    # Rolling Småland island interior elevation (0.4m near shore up to ~5.8m rolling hills)
    hills_base = (
        2.85
        + 1.35 * np.sin(XX * 0.014 + 0.5) * np.cos(ZZ * 0.011 - 0.3)
        + 0.85 * np.sin(XX * 0.029 - ZZ * 0.022 + 0.9)
        + 0.55 * np.cos(XX * 0.008 + ZZ * 0.009 + 1.4)
        + 0.35 * np.sin(XX * 0.055 + ZZ * 0.048)
    )
    # Gentle scenic hill knoll beneath Bolmsö Kyrka (372, 145)
    d_church = np.hypot(XX - church["x"], ZZ - church["z"])
    church_knoll = 1.15 * np.exp(-((d_church / 68.0) ** 2))
    # Gentle scenic ridge in northern pine woods
    d_north_hill = np.hypot((XX - 90.0) / 95.0, (ZZ - (-220.0)) / 58.0)
    north_hill = 0.85 * np.exp(-(d_north_hill ** 2))
    # Gentle dip for sandy east-shore bay beach
    d_east_bay = np.hypot((XX - 486.0) / 38.0, (ZZ - 235.0) / 48.0)
    east_bay_flat = np.exp(-(d_east_bay ** 2))

    interior_h = np.clip(hills_base + church_knoll + north_hill, 1.35, 5.75)
    interior_h = interior_h * (1.0 - 0.45 * east_bay_flat) + 1.1 * (0.45 * east_bay_flat)

    # Coastline elevation profile:
    # - On land (sdf >= 0): rises smoothly from 0.0m at shore to full interior_h over ~42m
    # - In water (sdf < 0): slopes smoothly from 0.0m at shore down to -3.8m offshore
    land_rise = smoothstep(0.0, 42.0, sdf)
    shore_lip = smoothstep(0.0, 7.5, sdf) * 0.45
    h_land_proc = np.maximum(shore_lip, interior_h * (0.28 + 0.72 * land_rise)) * smoothstep(0.0, 3.0, sdf)
    # Ensure exact 0 crossing at sdf = 0
    h_land_proc = np.where(sdf > 0.0, np.maximum(0.05, h_land_proc), 0.0)

    h_water_proc = -3.8 * (1.0 - np.exp(np.minimum(sdf, 0.0) / 24.0))
    h_proc = np.where(sdf >= 0.0, h_land_proc, h_water_proc)

    # Blend core seamlessly into full island outside core over ~30m
    fade = np.exp(-d_box / 26.0)
    # Near outer shore (sdf < 22), let shoreline taper smoothly dominate so west edge slopes gently to 0m
    shore_taper = smoothstep(0.0, 22.0, sdf)
    h_blended_land = (h_edge * fade + h_proc * (1.0 - fade)) * (0.15 + 0.85 * shore_taper)
    h_blended_land = np.where(sdf < 6.0, h_blended_land * smoothstep(0.0, 6.0, sdf) + 0.12 * smoothstep(0.0, 2.5, sdf), h_blended_land)

    # In water right outside NW bay where h_edge < 0, blend h_edge into h_water_proc for zero seam
    nw_water_fade = np.where(h_edge < 0.0, np.exp(-d_box / 22.0), 0.0)
    h_blended_water = h_edge * nw_water_fade + h_water_proc * (1.0 - nw_water_fade)
    # Force deep lakebed near outer world box edges so perimeter is always < -3.0m
    edge_dist = np.minimum(np.minimum(XX - x_min, x_max - XX), np.minimum(ZZ - z_min, z_max - ZZ))
    outer_water_blend = 1.0 - smoothstep(12.0, 50.0, edge_dist)
    h_blended_water = h_blended_water * (1.0 - outer_water_blend) + (-3.75) * outer_water_blend

    h_new = np.where(in_core, h_edge, np.where(sdf >= 0.0, h_blended_land, h_blended_water))

    # Carve charming southern forest pond around (-82, 532)
    ang_p = np.arctan2(ZZ - 532.0, XX - (-82.0))
    pond_r = 22.0 + 4.5 * np.sin(ang_p * 3.0 + 0.6) + 2.5 * np.cos(ang_p * 5.0 - 0.4)
    pond_d = np.hypot((XX - (-82.0)) * 0.9, (ZZ - 532.0) * 1.05)
    pond_mask = np.clip((pond_r - pond_d) / 10.0, 0.0, 1.0)
    h_new = h_new * (1.0 - pond_mask) + (-2.1 * pond_mask)

    # Flatten slightly right at bridgehead (165, -315) and ferry pier (35, 895) so decks join shore cleanly
    for lx, lz in ((bridge["x"], bridge["z"]), (ferry["x"], ferry["z"])):
        dl = np.hypot(XX - lx, ZZ - lz)
        lm = np.exp(-((dl / 10.0) ** 2)) * (sdf > 1.5)
        h_new = h_new * (1.0 - 0.55 * lm) + 1.15 * (0.55 * lm)

    # Smooth gently along the dry seam band of the core box so transitions are 100% seamless
    # (Skip NW bay shoreline where h_old crosses 0 so exact Bollstad shoreline stays crisp!)
    seam_band = (
        (d_box <= 12.0)
        & (
            (np.abs(XX - x1_old) < 12.0)
            | (np.abs(ZZ - z1_old) < 12.0)
            | ((np.abs(ZZ - z0_old) < 12.0) & (XX > -96.0))
            | ((np.abs(XX - x0_old) < 12.0) & (ZZ > 88.0))
        )
    )
    for _ in range(3):
        sm = h_new.copy()
        sm[1:-1, 1:-1] = (
            h_new[1:-1, 1:-1] * 0.5
            + (h_new[:-2, 1:-1] + h_new[2:, 1:-1] + h_new[1:-1, :-2] + h_new[1:-1, 2:]) * 0.125
        )
        h_new = np.where(seam_band, sm, h_new)

    # Clamp height to [-4.2, +6.2] so int8 (h * 20) never overflows [-127, 127]
    h_new = np.clip(h_new, -4.2, 6.2).astype(np.float32)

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

    def sdf_at(x, z):
        gx = (x - ox) / cell
        gz = (z - oz) / cell
        i = max(0, min(gw - 2, int(math.floor(gx))))
        j = max(0, min(gh - 2, int(math.floor(gz))))
        fx = max(0.0, min(1.0, gx - i))
        fz = max(0.0, min(1.0, gz - j))
        return float(
            sdf[j, i] * (1 - fx) * (1 - fz)
            + sdf[j, i + 1] * fx * (1 - fz)
            + sdf[j + 1, i] * (1 - fx) * fz
            + sdf[j + 1, i + 1] * fx * fz
        )

    # --- 4. Island-Wide Road Network & Forest Trails ---
    roads = json.loads(json.dumps(orig["roads"]))

    # Extend original `main` road BOTH:
    #   - South through Lanthandel (-43, 515) all the way to Bolmsöleden Ferry Pier (35, 895)
    #   - East from [254.1, 119.1] through Kyrkby village & eastern shore meadows back to [246, 526]
    for r in roads:
        if r["n"] == "main":
            south_ext = [
                [35.0, 895.0],
                [30.0, 850.0],
                [18.0, 795.0],
                [-5.0, 725.0],
                [-30.0, 660.0],
                [-45.0, 600.0],
                [-47.0, 548.0],
                [-43.0, 515.0],
                [-41.5, 484.0],
            ]
            east_ext = [
                [290.0, 122.0],
                [328.0, 118.0],
                [360.0, 112.0],
                [406.0, 124.0],
                [436.0, 166.0],
                [440.0, 228.0],
                [428.0, 305.0],
                [404.0, 386.0],
                [368.0, 462.0],
                [310.0, 515.0],
                [246.0, 526.0],
            ]
            r["p"] = south_ext + r["p"] + east_ext

    # Paved northern highway to Bolmsöbron bridgehead (n="main" renders as asphalt in 3D & minimap!)
    roads.append(
        {
            "n": "main",
            "w": 6.0,
            "p": [
                [125.1, 58.2],
                [135.0, 10.0],
                [146.0, -40.0],
                [154.0, -95.0],
                [152.0, -150.0],
                [156.0, -210.0],
                [160.0, -265.0],
                [165.0, -315.0],
            ],
        }
    )

    # Regional gravel lanes connecting all villages, meadows, bays & landmarks
    roads.extend(
        [
            # West coastal connector between original `west` and `yngve` roads
            {
                "n": "west_shore",
                "w": 4.2,
                "p": [
                    [-129.9, 246.6],
                    [-136.0, 290.0],
                    [-129.9, 335.1],
                ],
            },
            # Northern Bolmsö gravel lanes
            {
                "n": "north_west",
                "w": 4.4,
                "p": [
                    [152.0, -150.0],
                    [96.0, -176.0],
                    [36.0, -210.0],
                    [-24.0, -212.0],
                    [-62.0, -176.0],
                ],
            },
            {
                "n": "north_east",
                "w": 4.5,
                "p": [
                    [156.0, -210.0],
                    [220.0, -215.0],
                    [280.0, -186.0],
                    [336.0, -135.0],
                ],
            },
            # Kyrkby & Eastern Bolmsö lanes
            {
                "n": "kyrkby_north",
                "w": 4.6,
                "p": [
                    [360.0, 112.0],
                    [364.0, 35.0],
                    [368.0, -45.0],
                    [336.0, -135.0],
                ],
            },
            {
                "n": "kyrkby_bay",
                "w": 4.0,
                "p": [
                    [440.0, 228.0],
                    [474.0, 224.0],
                ],
            },
            {
                "n": "kyrkby_mid",
                "w": 4.4,
                "p": [
                    [428.0, 305.0],
                    [358.0, 314.0],
                    [280.0, 318.0],
                    [220.0, 290.0],
                ],
            },
            # Southern Bolmsö lanes (Lanthandel crossroads -> Kyrkby east loop, orchard, pond, south loop, ferry)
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
            },
            {
                "n": "south_orchard",
                "w": 3.8,
                "p": [
                    [48.0, 520.0],
                    [62.0, 488.0],
                    [95.0, 476.0],
                    [132.0, 488.0],
                ],
            },
            {
                "n": "south_pond",
                "w": 4.0,
                "p": [
                    [-47.0, 548.0],
                    [-72.0, 566.0],
                    [-105.0, 568.0],
                    [-122.0, 555.0],
                ],
            },
            {
                "n": "south_loop",
                "w": 4.6,
                "p": [
                    [-5.0, 725.0],
                    [82.0, 712.0],
                    [172.0, 682.0],
                    [254.0, 632.0],
                    [308.0, 575.0],
                    [310.0, 515.0],
                ],
            },
            {
                "n": "ferry_east",
                "w": 4.0,
                "p": [
                    [18.0, 795.0],
                    [92.0, 810.0],
                    [154.0, 784.0],
                ],
            },
        ]
    )

    # Winding Småland forest trails (skogsstigar) connecting all wooded sectors & sanctuaries
    trails = [
        # Core Bollstad trails
        {
            "n": "trail_north",
            "w": 2.8,
            "p": [[18.0, 22.0], [32.0, -20.0], [60.0, -48.0], [92.0, -96.0], [146.0, -92.0]],
        },
        {
            "n": "trail_center",
            "w": 2.6,
            "p": [[-2.0, 118.0], [26.0, 102.0], [64.0, 96.0], [96.0, 118.0], [116.0, 152.0], [142.0, 178.0]],
        },
        {
            "n": "trail_east",
            "w": 2.8,
            "p": [[158.0, 168.0], [176.0, 215.0], [188.0, 268.0], [172.0, 326.0], [156.0, 384.0], [136.0, 442.0], [116.0, 482.0]],
        },
        {
            "n": "trail_mid_east",
            "w": 2.6,
            "p": [[84.0, 248.0], [124.0, 258.0], [168.0, 268.0], [220.0, 290.0]],
        },
        {
            "n": "trail_se",
            "w": 2.6,
            "p": [[24.0, 345.0], [64.0, 368.0], [108.0, 396.0], [136.0, 442.0]],
        },
        {
            "n": "trail_south",
            "w": 2.8,
            "p": [[-78.0, 554.0], [-58.0, 594.0], [4.0, 592.0], [74.0, 578.0], [122.0, 576.0], [164.0, 552.0]],
        },
        # New full-island trails
        {
            "n": "trail_far_north",
            "w": 2.8,
            "p": [[-24.0, -212.0], [38.0, -258.0], [102.0, -276.0], [160.0, -265.0]],
        },
        {
            "n": "trail_ne_woods",
            "w": 2.8,
            "p": [[156.0, -210.0], [238.0, -152.0], [296.0, -82.0], [364.0, -35.0]],
        },
        {
            "n": "trail_kyrkby_sanctuary",
            "w": 2.8,
            "p": [[280.0, 318.0], [302.0, 355.0], [330.0, 398.0], [368.0, 462.0]],
        },
        {
            "n": "trail_east_shore",
            "w": 2.6,
            "p": [[432.0, -40.0], [472.0, 45.0], [492.0, 138.0], [474.0, 224.0], [486.0, 326.0], [456.0, 424.0]],
        },
        {
            "n": "trail_south_woods",
            "w": 2.8,
            "p": [[-45.0, 600.0], [-88.0, 672.0], [-62.0, 762.0], [18.0, 795.0]],
        },
        {
            "n": "trail_south_ridge",
            "w": 2.6,
            "p": [[98.0, 588.0], [148.0, 634.0], [172.0, 682.0], [222.0, 738.0], [154.0, 784.0]],
        },
    ]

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

    # --- 5. Buildings Across All 4 Island Regions ---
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

    FALU = [0.56, 0.14, 0.11]
    CREAM = [0.93, 0.91, 0.85]
    OCHRE = [0.89, 0.76, 0.40]
    SLATE = [0.58, 0.61, 0.60]
    ROOF_RED = [0.46, 0.21, 0.16]
    ROOF_DARK = [0.22, 0.23, 0.25]
    ROOF_TIN = [0.32, 0.34, 0.36]

    # 8 Northern Bolmsö cottages/barns/sheds
    north_blds = [
        {"p": [128.0, -140.0], "w": 10.6, "d": 7.6, "r": 0.12, "roof": ROOF_RED, "wall": FALU, "h": 3.2, "type": "house"},
        {"p": [112.0, -148.0], "w": 6.2, "d": 4.8, "r": 0.12, "roof": ROOF_DARK, "wall": FALU, "h": 2.6, "type": "shed"},
        {"p": [58.0, -218.0], "w": 11.2, "d": 7.8, "r": -0.35, "roof": ROOF_RED, "wall": CREAM, "h": 3.3, "type": "house"},
        {"p": [28.0, -234.0], "w": 15.5, "d": 9.4, "r": -0.25, "roof": ROOF_TIN, "wall": FALU, "h": 4.5, "type": "barn"},
        {"p": [-50.0, -216.0], "w": 9.8, "d": 7.0, "r": 0.45, "roof": ROOF_RED, "wall": FALU, "h": 3.1, "type": "house"},
        {"p": [182.0, -242.0], "w": 10.8, "d": 7.5, "r": 0.08, "roof": ROOF_DARK, "wall": OCHRE, "h": 3.2, "type": "house"},
        {"p": [204.0, -264.0], "w": 14.8, "d": 9.0, "r": 0.18, "roof": ROOF_RED, "wall": FALU, "h": 4.4, "type": "barn"},
        {"p": [258.0, -212.0], "w": 10.2, "d": 7.2, "r": -0.40, "roof": ROOF_RED, "wall": FALU, "h": 3.1, "type": "house"},
    ]

    # 18 Kyrkby & Eastern Bolmsö cottages, big red Småland barns & sheds (all >= 26m clear of church at 372, 145!)
    east_blds = [
        # Northern Kyrkby approach
        {"p": [336.0, -98.0], "w": 11.0, "d": 7.8, "r": 0.20, "roof": ROOF_RED, "wall": FALU, "h": 3.3, "type": "house"},
        {"p": [354.0, -112.0], "w": 6.4, "d": 4.8, "r": 0.20, "roof": ROOF_DARK, "wall": FALU, "h": 2.6, "type": "shed"},
        {"p": [392.0, -32.0], "w": 16.2, "d": 9.8, "r": 1.45, "roof": ROOF_TIN, "wall": FALU, "h": 4.6, "type": "barn"},
        {"p": [344.0, 28.0], "w": 10.6, "d": 7.4, "r": 1.50, "roof": ROOF_RED, "wall": CREAM, "h": 3.2, "type": "house"},
        # Kyrkby village around Bolmsö Kyrka (372, 145) — well outside 24m clear radius!
        {"p": [326.0, 142.0], "w": 11.4, "d": 8.0, "r": 0.12, "roof": ROOF_DARK, "wall": CREAM, "h": 3.4, "type": "house"},  # Rectory (46m W of church)
        {"p": [332.0, 96.0], "w": 10.4, "d": 7.4, "r": -0.10, "roof": ROOF_RED, "wall": OCHRE, "h": 3.2, "type": "house"},   # 63m NW of church
        {"p": [416.0, 102.0], "w": 11.0, "d": 7.8, "r": 0.30, "roof": ROOF_RED, "wall": FALU, "h": 3.3, "type": "house"},    # 62m NE of church
        {"p": [438.0, 114.0], "w": 16.5, "d": 9.8, "r": 0.32, "roof": ROOF_DARK, "wall": FALU, "h": 4.6, "type": "barn"},    # 73m NE of church
        {"p": [456.0, 162.0], "w": 10.8, "d": 7.6, "r": 1.48, "roof": ROOF_RED, "wall": CREAM, "h": 3.2, "type": "house"},
        {"p": [460.0, 184.0], "w": 6.0, "d": 4.6, "r": 1.48, "roof": ROOF_DARK, "wall": FALU, "h": 2.6, "type": "shed"},
        {"p": [416.0, 206.0], "w": 11.2, "d": 7.8, "r": 1.52, "roof": ROOF_RED, "wall": FALU, "h": 3.3, "type": "house"},
        # Sandy east-shore bay cottages
        {"p": [464.0, 246.0], "w": 9.8, "d": 7.0, "r": -0.25, "roof": ROOF_RED, "wall": SLATE, "h": 3.1, "type": "house"},
        {"p": [458.0, 276.0], "w": 15.2, "d": 9.2, "r": 1.38, "roof": ROOF_TIN, "wall": FALU, "h": 4.4, "type": "barn"},
        # Mid-east & SE Kyrkby farmsteads
        {"p": [392.0, 294.0], "w": 10.6, "d": 7.5, "r": -0.12, "roof": ROOF_RED, "wall": OCHRE, "h": 3.2, "type": "house"},
        {"p": [356.0, 296.0], "w": 6.2, "d": 4.8, "r": -0.12, "roof": ROOF_DARK, "wall": FALU, "h": 2.6, "type": "shed"},
        {"p": [428.0, 366.0], "w": 11.0, "d": 7.6, "r": 1.32, "roof": ROOF_RED, "wall": FALU, "h": 3.2, "type": "house"},
        {"p": [394.0, 446.0], "w": 15.8, "d": 9.6, "r": 0.92, "roof": ROOF_DARK, "wall": FALU, "h": 4.5, "type": "barn"},
        {"p": [356.0, 508.0], "w": 10.4, "d": 7.4, "r": -0.52, "roof": ROOF_RED, "wall": CREAM, "h": 3.2, "type": "house"},
    ]

    # 22 Southern Bolmsö buildings (Lanthandel crossroads + southern farms + ferry village!)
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
        # Pondside cabin & west road cottage
        {"p": [-96.0, 582.0], "w": 9.4, "d": 6.8, "r": 0.10, "roof": ROOF_RED, "wall": FALU, "h": 3.0, "type": "house"},
        {"p": [-24.0, 614.0], "w": 10.2, "d": 7.2, "r": -1.35, "roof": ROOF_DARK, "wall": SLATE, "h": 3.1, "type": "house"},
        # Mid-south farmstead & south_loop cottages
        {"p": [68.0, 694.0], "w": 11.2, "d": 7.8, "r": -0.15, "roof": ROOF_RED, "wall": FALU, "h": 3.3, "type": "house"},
        {"p": [96.0, 688.0], "w": 16.0, "d": 9.6, "r": -0.18, "roof": ROOF_TIN, "wall": FALU, "h": 4.5, "type": "barn"},
        {"p": [216.0, 628.0], "w": 10.6, "d": 7.4, "r": -0.62, "roof": ROOF_RED, "wall": CREAM, "h": 3.2, "type": "house"},
        {"p": [296.0, 616.0], "w": 10.4, "d": 7.2, "r": -0.78, "roof": ROOF_DARK, "wall": OCHRE, "h": 3.2, "type": "house"},
        # Ferry village cottages & harbormaster shed near southern tip (35, 895)
        {"p": [-12.0, 774.0], "w": 10.8, "d": 7.6, "r": 1.25, "roof": ROOF_RED, "wall": FALU, "h": 3.2, "type": "house"},
        {"p": [112.0, 792.0], "w": 11.0, "d": 7.6, "r": -0.25, "roof": ROOF_RED, "wall": CREAM, "h": 3.3, "type": "house"},
        {"p": [58.0, 846.0], "w": 10.6, "d": 7.4, "r": 1.38, "roof": ROOF_DARK, "wall": OCHRE, "h": 3.2, "type": "house"},
        {"p": [54.0, 868.0], "w": 6.4, "d": 4.8, "r": 1.38, "roof": ROOF_RED, "wall": FALU, "h": 2.7, "type": "shed"},
    ]

    bld.extend(north_blds)
    bld.extend(east_blds)
    bld.extend(south_blds)

    def near_building(x, z, pad=3.5):
        for b in bld:
            bx, bz = b["p"]
            r = max(b["w"], b["d"]) * 0.55 + pad
            if (x - bx) ** 2 + (z - bz) ** 2 < r * r:
                return True
        return False

    def near_landmark(x, z, church_r=24.0, sanc_r=12.0, pier_r=16.0):
        if (x - church["x"]) ** 2 + (z - church["z"]) ** 2 < church_r * church_r:
            return True
        for sc in sanctuaries:
            if (x - sc["x"]) ** 2 + (z - sc["z"]) ** 2 < sanc_r * sanc_r:
                return True
        if (x - bridge["x"]) ** 2 + (z - bridge["z"]) ** 2 < pier_r * pier_r:
            return True
        if (x - ferry["x"]) ** 2 + (z - ferry["z"]) ** 2 < pier_r * pier_r:
            return True
        if (x - jetty_pos[0]) ** 2 + (z - jetty_pos[1]) ** 2 < 10.0 * 10.0:
            return True
        return False

    # --- 6. Synthesize Crisp Full-Island Biome Splat Map (BIOME_IMG: 320 x 512 RGBA PNG) ---
    # Working canvas: 450 x 720 (exact 2.0 m/px), saved at 320 x 512 PNG
    BW, BH = 450, 720

    def w2bm(x, z):
        u = int(round((x - ox) / W * (BW - 1)))
        v = int(round((z - oz) / H * (BH - 1)))
        return max(0, min(BW - 1, u)), max(0, min(BH - 1, v))

    yy_b, xx_b = np.mgrid[0:BH, 0:BW]
    wx_b = ox + (xx_b / (BW - 1)) * W
    wz_b = oz + (yy_b / (BH - 1)) * H

    h_bm = np.array(Image.fromarray(h_new, mode="F").resize((BW, BH), Image.Resampling.BILINEAR), dtype=np.float32)

    # Procedural Småland island biomes everywhere outside core:
    # Lush meadows around Kyrkby, Northern coastal meadow, Southern farms/orchards, and Ferry village;
    # Rich Swedish spruce/pine forest on hills & between villages!
    n_patch = (
        0.5
        + 0.26 * np.sin(wx_b * 0.022 + wz_b * 0.017)
        + 0.20 * np.cos(wx_b * 0.045 - wz_b * 0.036)
        + 0.12 * np.sin(wx_b * 0.011 - wz_b * 0.013 + 1.2)
    )
    meadow_blobs = [
        # Northern coastal meadow & bridge approach
        (115.0, -245.0, 90.0, 58.0, 1.05),
        (25.0, -210.0, 72.0, 48.0, 0.90),
        # Kyrkby village & churchyard open pastures
        (385.0, 138.0, 96.0, 108.0, 1.15),
        (425.0, 268.0, 68.0, 62.0, 0.95),
        (365.0, -35.0, 62.0, 72.0, 0.78),
        (380.0, 430.0, 68.0, 66.0, 0.85),
        # Southern Bolmsö: Lanthandel, orchard, eastern meadow, mid-south farms, ferry village
        (-38.0, 520.0, 56.0, 65.0, 0.88),
        (95.0, 512.0, 88.0, 52.0, 1.12),
        (188.0, 540.0, 68.0, 50.0, 0.95),
        (85.0, 702.0, 76.0, 54.0, 0.96),
        (248.0, 632.0, 68.0, 58.0, 0.88),
        (60.0, 822.0, 78.0, 62.0, 0.95),
    ]
    m_proc = np.zeros((BH, BW), dtype=np.float32)
    for mx, mz, sx, sz, amp in meadow_blobs:
        m_proc += amp * np.exp(-(((wx_b - mx) / sx) ** 2 + ((wz_b - mz) / sz) ** 2))
    m_proc = np.clip(m_proc + n_patch * 0.24 - 0.06, 0.0, 1.0)
    f_proc = np.clip(1.0 - m_proc * 1.12 + 0.16 * (1.0 - n_patch), 0.0, 1.0)
    d_proc = np.clip(0.10 * m_proc + 0.06, 0.0, 0.40)

    # Classify original Bollstad satellite image inside core sub-rectangle
    u0 = int(round((x0_old - ox) / W * (BW - 1)))
    u1 = int(round((x1_old - ox) / W * (BW - 1)))
    v0 = int(round((z0_old - oz) / H * (BH - 1)))
    v1 = int(round((z1_old - oz) / H * (BH - 1)))
    cw, ch = u1 - u0, v1 - v0

    sat_rs = np.array(sat_img.resize((cw, ch), Image.Resampling.BILINEAR), dtype=np.float32)
    R, G, B = sat_rs[:, :, 0], sat_rs[:, :, 1], sat_rs[:, :, 2]
    lum = (R + G + B) / 3.0
    greenness = G - np.maximum(R, B)
    sat_diff = np.maximum(np.maximum(R, G), B) - np.minimum(np.minimum(R, G), B)

    lum_n = np.clip(lum / 255.0, 0.0, 1.0)
    lum_m = blur2d(lum_n, 2.5)
    lum_sq = blur2d(lum_n * lum_n, 2.5)
    lstd = np.sqrt(np.maximum(lum_sq - lum_m * lum_m, 0.0)) * 255.0

    is_grey_overlay = (sat_diff < 18.0) & (lum > 105.0) & (lum < 215.0)
    m_raw = (
        np.clip((14.5 - lstd) / 8.0, 0.0, 1.0)
        * np.clip((greenness - 4.0) / 14.0, 0.0, 1.0)
        * np.clip((lum - 34.0) / 28.0, 0.0, 1.0)
    )
    f_raw = np.clip(1.0 - m_raw * 1.1, 0.0, 1.0) * np.clip((88.0 - lum) / 48.0 + lstd / 24.0, 0.0, 1.0)
    d_raw = np.clip((R - G + 14.0) / 30.0, 0.0, 1.0) * np.clip((lum - 42.0) / 55.0, 0.0, 1.0)

    f_core = blur2d(np.where(is_grey_overlay, blur2d(f_raw, 4.0), f_raw), 1.8)
    m_core = blur2d(np.where(is_grey_overlay, blur2d(m_raw, 4.0), m_raw), 1.8)
    d_core = blur2d(np.where(is_grey_overlay, blur2d(d_raw, 4.0), d_raw), 1.6)

    # Feather-blend core biome rectangle into procedural island with wavy organic border!
    wave = 7.0 * np.sin(wx_b * 0.04 + wz_b * 0.03) + 4.0 * np.cos(wx_b * 0.07 - wz_b * 0.05)
    dx_in = np.minimum(wx_b - x0_old, x1_old - wx_b)
    dz_in = np.minimum(wz_b - z0_old, z1_old - wz_b)
    d_in = np.minimum(dx_in, dz_in) + wave
    core_w = smoothstep(-2.0, 28.0, d_in)

    meadow = m_proc.copy()
    forest = f_proc.copy()
    dirt = d_proc.copy()

    cw_sub = core_w[v0:v1, u0:u1]
    meadow[v0:v1, u0:u1] = m_core * cw_sub + m_proc[v0:v1, u0:u1] * (1.0 - cw_sub)
    forest[v0:v1, u0:u1] = f_core * cw_sub + f_proc[v0:v1, u0:u1] * (1.0 - cw_sub)
    dirt[v0:v1, u0:u1] = d_core * cw_sub + d_proc[v0:v1, u0:u1] * (1.0 - cw_sub)

    meadow = blur2d(meadow, 1.4)
    forest = blur2d(forest, 1.4)
    dirt = blur2d(dirt, 1.2)

    # Paint building yards, church lawn, and sanctuary clearings
    yard_im = Image.new("L", (BW, BH), 0)
    yd = ImageDraw.Draw(yard_im)
    for b in bld:
        u, v = w2bm(b["p"][0], b["p"][1])
        rad = max(5, int(max(b["w"], b["d"]) * 1.35 / W * BW) + 4)
        yd.ellipse((u - rad, v - rad, u + rad, v + rad), fill=215)
    # Churchyard manicured green lawn
    cu, cv = w2bm(church["x"], church["z"])
    crad = int(26.0 / W * BW)
    yd.ellipse((cu - crad, cv - crad, cu + crad, cv + crad), fill=245)
    # Viking sanctuary mossy clearings
    for sc in sanctuaries:
        su, sv = w2bm(sc["x"], sc["z"])
        srad = int(12.0 / W * BW)
        yd.ellipse((su - srad, sv - srad, su + srad, sv + srad), fill=185)
    yard_mask = np.array(yard_im.filter(ImageFilter.GaussianBlur(radius=3.0)), dtype=np.float32) / 255.0

    # Paint road shoulders & forest trails
    road_im = Image.new("L", (BW, BH), 0)
    rd = ImageDraw.Draw(road_im)
    for r in roads:
        pts = [w2bm(p[0], p[1]) for p in r["p"]]
        width_px = max(3, int(round((r["w"] + 2.8) / W * BW)))
        if len(pts) >= 2:
            rd.line(pts, fill=255, width=width_px, joint="curve")
    trail_im = Image.new("L", (BW, BH), 0)
    td = ImageDraw.Draw(trail_im)
    for tr in trails:
        pts = [w2bm(p[0], p[1]) for p in tr["p"]]
        width_px = max(2, int(round((tr["w"] + 1.2) / W * BW)))
        if len(pts) >= 2:
            td.line(pts, fill=215, width=width_px, joint="curve")
    road_mask = np.array(road_im.filter(ImageFilter.GaussianBlur(radius=2.0)), dtype=np.float32) / 255.0
    trail_mask = np.array(trail_im.filter(ImageFilter.GaussianBlur(radius=1.4)), dtype=np.float32) / 255.0

    # Shoreline sand/pebbles + extra sandy beach at east-shore bay (485, 225)
    shore_mask = np.clip(1.0 - np.abs(h_bm - 0.15) / 0.85, 0.0, 1.0)
    east_beach = np.exp(-(((wx_b - 486.0) / 26.0) ** 2 + ((wz_b - 236.0) / 42.0) ** 2)) * np.clip(1.0 - h_bm / 2.0, 0.0, 1.0)
    shore_mask = np.clip(shore_mask + east_beach * 0.75, 0.0, 1.0)
    underwater = np.clip(-h_bm / 1.2, 0.0, 1.0)

    meadow = np.clip(meadow + yard_mask * 0.75 - shore_mask * 0.55 - trail_mask * 0.35, 0.0, 1.0)
    forest = np.clip(
        forest * (1.0 - yard_mask * 0.88) * (1.0 - road_mask * 0.92) * (1.0 - trail_mask * 0.80) * (1.0 - shore_mask * 0.85),
        0.0,
        1.0,
    )
    dirt = np.clip(dirt * 0.42 + road_mask * 0.95 + trail_mask * 0.88 + shore_mask * 0.95 + underwater * 0.90, 0.0, 1.0)

    tot = meadow + forest + dirt + 1e-4
    r_ch = meadow / tot
    g_ch = forest / tot
    b_ch = dirt / tot
    a_ch = np.clip(0.35 + 0.55 * r_ch + 0.20 * yard_mask - 0.25 * underwater, 0.15, 1.0)

    biome_rgba = np.stack([r_ch, g_ch, b_ch, a_ch], axis=-1)
    biome_img = Image.fromarray(np.clip(biome_rgba * 255.0, 0, 255).astype(np.uint8), mode="RGBA")
    biome_save = biome_img.resize((320, 512), Image.Resampling.BILINEAR)
    # Mild 2-bit-LSB rounding keeps smooth visual quality while making PNG ~2x smaller
    bm_arr = np.array(biome_save, dtype=np.uint8)
    bm_arr = (bm_arr & 0xFC)
    biome_save = Image.fromarray(bm_arr, mode="RGBA")
    buf_bm = io.BytesIO()
    biome_save.save(buf_bm, format="PNG", optimize=True)
    biome_b64 = base64.b64encode(buf_bm.getvalue()).decode("ascii")

    # --- 7. Island-Wide Trees (~9,500-12,500, 3 species: 0=birch, 1=spruce, 2=scots pine) ---
    trees = []
    tree_grid = {}

    def try_add_tree(tx, tz, sp, sc, min_sp=4.2):
        if h_at(tx, tz) < 0.42:
            return False
        if near_landmark(tx, tz, church_r=24.0, sanc_r=12.0, pier_r=16.0):
            return False
        if near_building(tx, tz, 4.0):
            return False
        rd_d, _ = road_dist(tx, tz)
        if rd_d < 3.0:
            return False
        if trail_dist(tx, tz) < 2.2:
            return False
        gx, gz = int(math.floor(tx / 4.5)), int(math.floor(tz / 4.5))
        ms2 = min_sp * min_sp
        for dx in (-1, 0, 1):
            for dz in (-1, 0, 1):
                for oxt, ozt in tree_grid.get((gx + dx, gz + dz), ()):
                    if (tx - oxt) ** 2 + (tz - ozt) ** 2 < ms2:
                        return False
        tree_grid.setdefault((gx, gz), []).append((tx, tz))
        trees.append([round(tx, 1), round(tz, 1), sp, sc])
        return True

    # Keep Bollstad core trees (min_sp = 3.6m inside core, cleared from new north road/trails/sanctuaries)
    for x, z, sp, sc in orig["trees"]:
        if sp == 1 and rng.random() < 0.28:
            sp = 2
        try_add_tree(x, z, sp, sc, min_sp=3.6)

    core_tree_count = len(trees)

    # Scatter trees outside Bollstad core across the entire island (min_sp = 4.2m)
    step = 4.4
    z_cursor = z_min + 85.0
    while z_cursor < z_max - 95.0:
        x_cursor = x_min + 80.0
        while x_cursor < x_max - 110.0:
            tx = x_cursor + rng.uniform(-1.9, 1.9)
            tz = z_cursor + rng.uniform(-1.9, 1.9)
            # Skip strictly inside original core rectangle
            if x0_old <= tx <= x1_old and z0_old <= tz <= z1_old:
                x_cursor += step
                continue
            if h_at(tx, tz) > 0.45:
                u, v = w2bm(tx, tz)
                fd = float(g_ch[v, u])
                prob = fd * 0.90 + (0.06 if fd < 0.25 else 0.0)
                if rng.random() < prob:
                    r_sp = rng.random()
                    if fd > 0.55:
                        sp = 1 if r_sp < 0.54 else (2 if r_sp < 0.86 else 0)
                    else:
                        sp = 0 if r_sp < 0.60 else (2 if r_sp < 0.82 else 1)
                    sc = round(rng.uniform(0.80, 1.34), 2)
                    try_add_tree(tx, tz, sp, sc, min_sp=4.2)
            x_cursor += step
        z_cursor += step

    # --- 8. Rich Classified Foliage Across the Full Island ---
    foliage = {"grass": [], "flowers": [], "ferns": [], "bushes": [], "rocks": [], "reeds": []}

    # Meadow grass tufts (~3,200)
    for _ in range(18000):
        if len(foliage["grass"]) >= 3200:
            break
        fx = rng.uniform(-155.0, 540.0)
        fz = rng.uniform(-325.0, 910.0)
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

    # Wildflowers (~1,000)
    for _ in range(9000):
        if len(foliage["flowers"]) >= 1000:
            break
        fx = rng.uniform(-155.0, 540.0)
        fz = rng.uniform(-325.0, 910.0)
        h = h_at(fx, fz)
        if h < 0.40 or near_building(fx, fz, 1.8):
            continue
        rd_d, _ = road_dist(fx, fz)
        if rd_d < 1.4:
            continue
        u, v = w2bm(fx, fz)
        if float(r_ch[v, u]) > 0.44 and rng.random() < 0.72:
            foliage["flowers"].append([round(fx, 1), round(fz, 1), round(rng.uniform(0.8, 1.35), 2), rng.randrange(0, 4)])

    # Forest ferns (~2,400)
    for _ in range(16000):
        if len(foliage["ferns"]) >= 2400:
            break
        fx = rng.uniform(-155.0, 540.0)
        fz = rng.uniform(-325.0, 910.0)
        h = h_at(fx, fz)
        if h < 0.42 or near_building(fx, fz, 2.5) or near_landmark(fx, fz, church_r=22.0, sanc_r=10.0, pier_r=14.0):
            continue
        rd_d, _ = road_dist(fx, fz)
        if rd_d < 1.8 or trail_dist(fx, fz) < 1.2:
            continue
        u, v = w2bm(fx, fz)
        fw = float(g_ch[v, u])
        if fw > 0.35 and rng.random() < fw:
            foliage["ferns"].append([round(fx, 1), round(fz, 1), round(rng.uniform(0.75, 1.45), 2)])

    # Bilberry / lingonberry bushes (~1,600)
    for _ in range(12000):
        if len(foliage["bushes"]) >= 1600:
            break
        fx = rng.uniform(-155.0, 540.0)
        fz = rng.uniform(-325.0, 910.0)
        h = h_at(fx, fz)
        if h < 0.42 or near_building(fx, fz, 2.5) or near_landmark(fx, fz, church_r=22.0, sanc_r=10.0, pier_r=14.0):
            continue
        rd_d, _ = road_dist(fx, fz)
        if rd_d < 2.0 or trail_dist(fx, fz) < 1.4:
            continue
        u, v = w2bm(fx, fz)
        fw = float(g_ch[v, u])
        if fw > 0.32 and rng.random() < fw * 0.9:
            foliage["bushes"].append([round(fx, 1), round(fz, 1), round(rng.uniform(0.75, 1.35), 2)])

    # Mossy Småland granite boulders (~550)
    for _ in range(6000):
        if len(foliage["rocks"]) >= 550:
            break
        fx = rng.uniform(-155.0, 540.0)
        fz = rng.uniform(-325.0, 910.0)
        h = h_at(fx, fz)
        if h < -0.10 or near_building(fx, fz, 4.0) or near_landmark(fx, fz, church_r=24.0, sanc_r=12.0, pier_r=16.0):
            continue
        rd_d, _ = road_dist(fx, fz)
        if rd_d < 3.0 or trail_dist(fx, fz) < 2.0:
            continue
        u, v = w2bm(fx, fz)
        if float(g_ch[v, u]) > 0.32 or h < 0.70:
            foliage["rocks"].append([round(fx, 1), round(fz, 1), round(rng.uniform(0.7, 1.85), 2)])

    # Shoreline reeds / cattails (~750) sampled around the ENTIRE 360° island shoreline + southern pond!
    shore_cells = []
    for jj in range(1, gh - 1):
        for ii in range(1, gw - 1):
            hv = float(h_new[jj, ii])
            if -0.45 < hv < 0.55:
                shore_cells.append((ox + ii * cell, oz + jj * cell))
    rng.shuffle(shore_cells)
    for cx_s, cz_s in shore_cells:
        if len(foliage["reeds"]) >= 750:
            break
        for _ in range(2):
            fx = cx_s + rng.uniform(-2.0, 2.0)
            fz = cz_s + rng.uniform(-2.0, 2.0)
            # Keep jetty, bridgehead, and ferry pier clear of reeds
            if -92.0 < fx < -66.0 and 22.0 < fz < 36.0:
                continue
            if (fx - bridge["x"]) ** 2 + (fz - bridge["z"]) ** 2 < 22.0 ** 2:
                continue
            if (fx - ferry["x"]) ** 2 + (fz - ferry["z"]) ** 2 < 22.0 ** 2:
                continue
            h = h_at(fx, fz)
            if -0.35 < h < 0.35:
                foliage["reeds"].append([round(fx, 1), round(fz, 1), round(rng.uniform(0.85, 1.45), 2)])
                if len(foliage["reeds"]) >= 750:
                    break

    # --- 9. Distribute EXACTLY 25 Apples Across the Entire Island ---
    # 8 in Bollstad core + 4 in North Bolmsö + 7 in Kyrkby & East + 6 in South / Lanthandel / Ferry = 25!
    north_apples = [
        [136.0, -172.0, 1],  # North village yard
        [44.0, -216.0, 1],   # Northern farmhouse meadow
        [84.0, -56.0, 0],    # Near Bollstad Skeppsättning sanctuary
        [176.0, -254.0, 1],  # Bolmsöbron bridgehead cottage yard
    ]
    east_apples = [
        [346.0, 128.0, 1],   # Bolmsö Kyrka rectory orchard
        [422.0, 114.0, 1],   # Kyrkby village cottage yard
        [470.0, 232.0, 0],   # Sandy east-shore bay
        [356.0, -98.0, 1],   # North Kyrkby cottage yard
        [324.0, 358.0, 0],   # Near Kyrkby Rune Ring sanctuary
        [418.0, 354.0, 1],   # Southeast Kyrkby garden
        [352.0, 474.0, 1],   # Eastern loop farm meadow
    ]
    south_apples = [
        [-14.0, 492.0, 1],   # Right by Bolmsö Lanthandel!
        [82.0, 492.0, 1],    # Southern orchard
        [-56.0, 558.0, 0],   # By the southern forest pond
        [104.0, 566.0, 0],   # Near Southern Stone Circle sanctuary
        [82.0, 702.0, 1],    # Mid-south farmhouse yard
        [48.0, 842.0, 1],    # Ferry village cottage yard
    ]

    extra_apples = north_apples + east_apples + south_apples
    assert len(extra_apples) == 17, f"Expected 17 extra apples, got {len(extra_apples)}"

    # Pick 8 well-spaced apples from original Bollstad core
    orig_valid = [p for p in orig["apples"] if h_at(p[0], p[1]) > 0.35 and not near_building(p[0], p[1], 1.0)]
    orig_sorted = sorted(orig_valid, key=lambda p: (p[1], p[0]))
    core_keep = 25 - len(extra_apples)  # 8
    apples = []
    for k in range(core_keep):
        idx = int(round(k * (len(orig_sorted) - 1) / max(1, core_keep - 1)))
        ax, az = orig_sorted[idx]
        is_yard = 1 if near_building(ax, az, 16.0) else 0
        apples.append([round(ax, 1), round(az, 1), is_yard])
    apples.extend(extra_apples)
    assert len(apples) == 25, f"Total apples must be 25, got {len(apples)}"

    # --- 10. Destructible Props (~180), Parked Swedish Volvos (~22), Villagers (~24) ---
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

    # Explicitly place 3 crates right by Bolmsö Lanthandel shop (-24, 500)!
    props.append({"t": "crate", "x": -16.2, "z": 498.8, "r": 0.15})
    props.append({"t": "crate", "x": -16.0, "z": 500.6, "r": -0.22})
    props.append({"t": "crate", "x": -17.6, "z": 504.4, "r": 0.42})

    car_count = 0
    for idx, b in enumerate(bld):
        bx, bz = b["p"]
        ang = b["r"]
        c, s = math.cos(ang), math.sin(ang)
        hw, hd = b["w"] * 0.5, b["d"] * 0.5

        def prop_ok(px, pz, b_pad=1.0, r_pad=1.2):
            if h_at(px, pz) < 0.35:
                return False
            if near_building(px, pz, b_pad):
                return False
            if near_landmark(px, pz, church_r=22.0, sanc_r=12.0, pier_r=14.0):
                return False
            rd_d, _ = road_dist(px, pz)
            return rd_d > r_pad

        # Mailboxes near houses/shops
        if b["type"] in ("house", "shop") and idx % 2 == 0:
            mx = bx + (-s) * (hd + 4.0) + c * (hw * 0.35)
            mz = bz + (c) * (hd + 4.0) + s * (hw * 0.35)
            if prop_ok(mx, mz, 1.2, 0.9):
                props.append({"t": "mailbox", "x": round(mx, 1), "z": round(mz, 1), "r": round(ang, 2)})

        # Wooden garden fences near select houses & barns
        if b["type"] in ("house", "barn") and idx % 3 == 1:
            for k in (-1, 0, 1):
                fx = bx + c * (k * 3.5) - s * (hd + 3.2)
                fz = bz + s * (k * 3.5) + c * (hd + 3.2)
                if prop_ok(fx, fz, 0.9, 1.5):
                    props.append({"t": "fence", "x": round(fx, 1), "z": round(fz, 1), "r": round(ang, 2)})

        # Trash bins
        if b["type"] in ("house", "shop") and idx % 3 == 0:
            tx = bx + c * (hw + 2.5)
            tz = bz + s * (hw + 2.5)
            if prop_ok(tx, tz, 0.8, 1.0):
                props.append({"t": "trash", "x": round(tx, 1), "z": round(tz, 1), "r": round(ang, 2)})

        # Picnic tables
        if b["type"] in ("house", "shop") and idx % 4 == 2:
            tx = bx - c * (hw + 3.4) + s * 1.5
            tz = bz - s * (hw + 3.4) - c * 1.5
            if prop_ok(tx, tz, 1.0, 2.0):
                props.append({"t": "table", "x": round(tx, 1), "z": round(tz, 1), "r": round(ang, 2)})

        # Apple crates near barns & select houses
        if (b["type"] == "barn" and idx % 2 == 0) or (b["type"] == "house" and idx % 6 == 0):
            cx_p = bx + c * (hw + 2.3) - s * (hd * 0.55)
            cz_p = bz + s * (hw + 2.3) + c * (hd * 0.55)
            if prop_ok(cx_p, cz_p, 0.7, 1.0):
                props.append({"t": "crate", "x": round(cx_p, 1), "z": round(cz_p, 1), "r": round(ang + 0.3, 2)})

        # Parked Swedish Volvos (~22 across all villages!)
        if b["type"] in ("house", "shop") and idx % 2 == 1 and car_count < 23:
            vx = bx - s * (hd + 4.8) - c * (hw * 0.25)
            vz = bz + c * (hd + 4.8) - s * (hw * 0.25)
            if prop_ok(vx, vz, 1.8, 1.4):
                props.append(
                    {
                        "t": "car",
                        "x": round(vx, 1),
                        "z": round(vz, 1),
                        "r": round(ang + (math.pi * 0.5 if idx % 2 else 0.0), 2),
                        "col": car_colors[idx % len(car_colors)],
                    }
                )
                car_count += 1

    # Swedish "Varning för älg!" (Elk warning) road signs across the entire island!
    sign_spots = [
        # Bollstad core
        (-46.0, 92.0, 0.4),
        (178.0, 148.0, -0.5),
        (78.0, 244.0, 1.1),
        (18.0, 350.0, 0.8),
        # North Bolmsö & Bolmsöbron approach
        (140.0, -44.0, 0.1),
        (158.0, -218.0, 0.2),
        (156.0, -296.0, 0.1),
        # Kyrkby & Eastern Bolmsö
        (308.0, 114.0, -1.5),
        (428.0, 174.0, 0.2),
        (418.0, 344.0, -0.3),
        (332.0, 506.0, -1.0),
        # Southern Bolmsö & Bolmsöleden Ferry approach
        (-36.0, 488.0, 0.2),
        (46.0, 514.0, -1.3),
        (-20.0, 676.0, 0.3),
        (24.0, 868.0, -0.2),
    ]
    for sx, sz, sr in sign_spots:
        if h_at(sx, sz) > 0.35 and not near_building(sx, sz, 1.5):
            props.append({"t": "sign", "x": sx, "z": sz, "r": sr})

    # Villagers (~24) evenly distributed across Bollstad (8), North (4), Kyrkby East (6), Lanthandel/South (4), Ferry (2)
    npc_spots = [
        # Bollstad Hjärtstorp 2 (8)
        (-34.0, 32.0), (14.0, 38.0), (88.0, 64.0), (-74.0, 112.0),
        (24.0, 152.0), (-58.0, 258.0), (42.0, 316.0), (-26.0, 412.0),
        # Northern Bolmsö (4)
        (140.0, -152.0), (48.0, -206.0), (176.0, -230.0), (248.0, -202.0),
        # Kyrkby & Eastern Bolmsö (6)
        (344.0, 134.0), (398.0, 132.0), (446.0, 174.0), (452.0, 236.0),
        (386.0, 308.0), (364.0, 492.0),
        # Southern Bolmsö & Lanthandel (4)
        (-28.0, 514.0), (36.0, 526.0), (186.0, 534.0), (76.0, 708.0),
        # Bolmsöleden Ferry Village (2)
        (102.0, 800.0), (46.0, 858.0),
    ]
    for nx, nz in npc_spots:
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

    # --- 11. Wolves (6 independent wild forest wolves in separate wooded sectors!) ---
    wolves = [
        {"x": 45.0, "z": -165.0, "homeX": 45.0, "homeZ": -165.0, "patrolR": 62.0},    # 1. Northern pine forest
        {"x": 265.0, "z": -95.0, "homeX": 265.0, "homeZ": -95.0, "patrolR": 68.0},    # 2. Northeast woods
        {"x": 195.0, "z": 285.0, "homeX": 195.0, "homeZ": 285.0, "patrolR": 65.0},    # 3. Central Bollstad-Kyrkby forest
        {"x": 365.0, "z": 365.0, "homeX": 365.0, "homeZ": 365.0, "patrolR": 66.0},    # 4. Eastern deep woods
        {"x": -55.0, "z": 665.0, "homeX": -55.0, "homeZ": 665.0, "patrolR": 62.0},    # 5. Southwest forest
        {"x": 175.0, "z": 735.0, "homeX": 175.0, "homeZ": 735.0, "patrolR": 66.0},    # 6. Southern peninsula forest
    ]

    # --- 12. 360° Offshore Lake Bolmen Warning Buoys (~45) ---
    # Walk along the coastline polygon shifted outward by ~28m, spacing buoys evenly around the whole island!
    offshore_pts = []
    # Recompute outward normal for coast_poly (clockwise polygon in (x, z) -> outward is (-dz, dx) or (dz, -dx); check with sdf!)
    for idx_c in range(len(coast_poly)):
        p_a = coast_poly[(idx_c - 1) % len(coast_poly)]
        p_b = coast_poly[(idx_c + 1) % len(coast_poly)]
        tx_c, tz_c = p_b[0] - p_a[0], p_b[1] - p_a[1]
        tl = math.hypot(tx_c, tz_c) or 1.0
        # Pick the normal direction pointing into water (lower h_at)
        n1x, n1z = tz_c / tl, -tx_c / tl
        cx_c, cz_c = float(coast_poly[idx_c][0]), float(coast_poly[idx_c][1])
        if h_at(cx_c + n1x * 28.0, cz_c + n1z * 28.0) > h_at(cx_c - n1x * 28.0, cz_c - n1z * 28.0):
            n1x, n1z = -n1x, -n1z
        bx_c, bz_c = cx_c + n1x * 28.0, cz_c + n1z * 28.0
        offshore_pts.append((bx_c, bz_c))

    # Subsample evenly by arc length (~45 buoys around the full ~2.9 km perimeter -> ~64m spacing)
    buoys = []
    accum = 0.0
    spacing = 66.0
    prev_p = offshore_pts[0]
    for bx_c, bz_c in offshore_pts:
        accum += math.hypot(bx_c - prev_p[0], bz_c - prev_p[1])
        prev_p = (bx_c, bz_c)
        if accum < spacing:
            continue
        # Must stay inside world margin and in proper offshore water depth (-3.8 < h < -1.0)
        if not (x_min + 22.0 < bx_c < x_max - 22.0 and z_min + 22.0 < bz_c < z_max - 22.0):
            continue
        hv = h_at(bx_c, bz_c)
        if not (-3.75 <= hv <= -1.0):
            continue
        # Avoid bridge corridor & ferry pier corridor
        d_bridge_seg = dist_point_seg(
            bx_c, bz_c,
            bridge["x"], bridge["z"],
            bridge["x"] + bridge["dirX"] * bridge["len"], bridge["z"] + bridge["dirZ"] * bridge["len"],
        )
        d_ferry_seg = dist_point_seg(
            bx_c, bz_c,
            ferry["x"], ferry["z"],
            ferry["x"] + ferry["dirX"] * ferry["len"], ferry["z"] + ferry["dirZ"] * ferry["len"],
        )
        if d_bridge_seg < 20.0 or d_ferry_seg < 22.0:
            continue
        # Also ensure not too close to an already-placed buoy (handles wrap-around & tight coves)
        if any((bx_c - oxb) ** 2 + (bz_c - ozb) ** 2 < 42.0 ** 2 for oxb, ozb in buoys):
            continue
        buoys.append([round(float(bx_c), 1), round(float(bz_c), 1)])
        accum = 0.0

    # No artificial box barriers or perimeter stone walls — island is naturally surrounded 360° by Lake Bolmen!
    barriers = []
    border_walls = []

    # --- 13. Synthesize Crisp Stylized Minimap Texture (MAP_IMG: 360 x 576 JPEG) ---
    MW, MH = 360, 576
    bm_sm = np.array(biome_img.resize((MW, MH), Image.Resampling.BILINEAR), dtype=np.float32) / 255.0
    h_sm = np.array(Image.fromarray(h_new, mode="F").resize((MW, MH), Image.Resampling.BILINEAR), dtype=np.float32)

    map_rgb = np.zeros((MH, MW, 3), dtype=np.float32)
    c_meadow = np.array([106, 152, 74], dtype=np.float32)
    c_forest = np.array([42, 82, 48], dtype=np.float32)
    c_dirt = np.array([154, 140, 108], dtype=np.float32)
    for k in range(3):
        map_rgb[:, :, k] = bm_sm[:, :, 0] * c_meadow[k] + bm_sm[:, :, 1] * c_forest[k] + bm_sm[:, :, 2] * c_dirt[k]

    dy = np.gradient(h_sm, axis=0)
    dx = np.gradient(h_sm, axis=1)
    shade = np.clip(1.0 + (-dx * 0.14 - dy * 0.14), 0.86, 1.14)
    map_rgb *= shade[:, :, None]

    is_w = h_sm < 0.0
    w_depth = np.clip(-h_sm / 3.6, 0.0, 1.0)
    water_col = np.stack([36 + (1 - w_depth) * 44, 86 + (1 - w_depth) * 58, 134 + (1 - w_depth) * 46], axis=-1)
    map_rgb = np.where(is_w[:, :, None], water_col, map_rgb)
    shore_ring = (h_sm >= 0.0) & (h_sm < 0.30)
    map_rgb = np.where(shore_ring[:, :, None], np.array([182, 168, 132], dtype=np.float32), map_rgb)

    map_im = Image.fromarray(np.clip(map_rgb, 0, 255).astype(np.uint8), mode="RGB")
    md = ImageDraw.Draw(map_im)

    def w2m(x, z):
        return (int(round((x - ox) / W * (MW - 1))), int(round((z - oz) / H * (MH - 1))))

    # Forest trails
    for tr in trails:
        pts = [w2m(p[0], p[1]) for p in tr["p"]]
        if len(pts) >= 2:
            md.line(pts, fill=(144, 120, 88), width=2, joint="curve")

    # Gravel & paved roads
    for r in roads:
        pts = [w2m(p[0], p[1]) for p in r["p"]]
        if len(pts) < 2:
            continue
        is_main = r["n"] == "main"
        rw_px = max(3 if is_main else 2, int(round(r["w"] / W * MW)))
        md.line(pts, fill=(44, 46, 50) if is_main else (118, 106, 84), width=rw_px + 2, joint="curve")
        md.line(pts, fill=(144, 148, 154) if is_main else (208, 196, 168), width=rw_px, joint="curve")

    # Bolmsöbron bridge extending north from (165, -315) across Lake Bolmen
    b0 = w2m(bridge["x"], bridge["z"])
    b1 = w2m(bridge["x"] + bridge["dirX"] * bridge["len"], bridge["z"] + bridge["dirZ"] * bridge["len"])
    md.line([b0, b1], fill=(56, 58, 64), width=6)
    md.line([b0, b1], fill=(182, 186, 192), width=3)

    # Bolmsöleden Ferry Pier & Yellow Car Ferry at (35, 895)
    f0 = w2m(ferry["x"], ferry["z"])
    f1 = w2m(ferry["x"] + ferry["dirX"] * ferry["len"], ferry["z"] + ferry["dirZ"] * ferry["len"])
    f_dock = w2m(ferry["x"] + ferry["dirX"] * (ferry["len"] + 12.0), ferry["z"] + ferry["dirZ"] * (ferry["len"] + 12.0))
    md.line([f0, f1], fill=(92, 74, 54), width=5)
    md.line([f0, f1], fill=(166, 134, 96), width=3)
    # Yellow ferry silhouette at end of pier
    md.line([f1, f_dock], fill=(64, 52, 22), width=7)
    md.line([f1, f_dock], fill=(238, 198, 44), width=5)

    # Bollstad wooden jetty
    jx, jz = jetty_pos
    md.line([w2m(jx + 1, jz), w2m(jx - 14, jz)], fill=(156, 118, 78), width=2)

    # Viking sanctuaries (subtle stone ring)
    for sc in sanctuaries:
        su, sv = w2m(sc["x"], sc["z"])
        md.ellipse((su - 4, sv - 4, su + 4, sv + 4), outline=(218, 212, 196), width=1)

    # All buildings as crisp footprints
    for b in bld:
        bx, bz = b["p"]
        c, s = math.cos(b["r"]), math.sin(b["r"])
        hw, hd = b["w"] * 0.5, b["d"] * 0.5
        poly = [
            w2m(bx + c * u * hw - s * v * hd, bz + s * u * hw + c * v * hd)
            for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))
        ]
        fill = (
            (220, 168, 52)
            if b["type"] == "shop"
            else ((176, 52, 42) if b["wall"][0] > 0.45 and b["wall"][1] < 0.3 else (228, 222, 208))
        )
        md.polygon(poly, fill=fill, outline=(36, 30, 26))

    # Bolmsö Kyrka (crisp white church silhouette + steeple dot at 372, 145)
    cu, cv = w2m(church["x"], church["z"])
    md.rectangle((cu - 6, cv - 4, cu + 6, cv + 4), fill=(246, 244, 238), outline=(42, 42, 48))
    md.line([(cu, cv - 7), (cu, cv + 7)], fill=(42, 42, 48), width=2)
    md.line([(cu - 5, cv - 2), (cu + 5, cv - 2)], fill=(42, 42, 48), width=2)

    buf_map = io.BytesIO()
    map_im.save(buf_map, format="JPEG", quality=84, optimize=True)
    map_b64 = base64.b64encode(buf_map.getvalue()).decode("ascii")

    # --- 14. Quantize Heightmap & Write src/world.js ---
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
        "bridge": bridge,
        "church": church,
        "ferry": ferry,
        "sanctuaries": sanctuaries,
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

    print(
        f"Built full-island src/world.js: {round(len(js_out)/1024)} KB ({len(js_out)/1024/1024:.2f} MB)\n"
        f"  Grid: {W}x{H}m (ox={ox}, oz={oz}, cell={cell}, gw={gw}, gh={gh})\n"
        f"  Height range: [{float(h_new.min()):.2f}, {float(h_new.max()):.2f}] m\n"
        f"  Buildings: {len(bld)} (core={len(orig['bld'])}, north={len(north_blds)}, east={len(east_blds)}, south={len(south_blds)})\n"
        f"  Roads: {len(roads)} | Trails: {len(trails)}\n"
        f"  Trees: {len(trees)} (core={core_tree_count}, outer={len(trees)-core_tree_count})\n"
        f"  Apples: {len(apples)} | Sanctuaries: {len(sanctuaries)}\n"
        f"  Foliage: { {k: len(v) for k, v in foliage.items()} }\n"
        f"  Props: {len(props)} (cars={car_count}) | NPCs: {len(npcs)} | Wolves: {len(wolves)} | Buoys: {len(buoys)}\n"
        f"  BIOME_IMG (320x512 PNG): {round(len(biome_b64)*0.75/1024)} KB | MAP_IMG (360x576 JPG): {round(len(map_b64)*0.75/1024)} KB"
    )


if __name__ == "__main__":
    main()
