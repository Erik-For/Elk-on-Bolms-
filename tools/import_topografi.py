"""Import Lantmäteriet's building outlines and jetties for Bolmsö from a Geotorget delivery.

The owner downloads the open vector data for Ljungby kommun (kommun 0781) from Geotorget as a zip of
GeoPackages (byggnadsverk_kn0781.zip, hydro_kn0781.zip, ...). This script reads the buildings and the
jetties/piers on and around the island and writes them in game coordinates (metres east / south of the
Bollstad Hjärtstorp 2 pin) to assets/lm/island/byggnader.json, which tools/build_island_world.py uses.

  python3 tools/import_topografi.py path/to/delivery.zip

Needs: geopandas, pyogrio, shapely. Data: (c) Lantmäteriet, open data.
"""
import json
import pathlib
import sys
import tempfile
import zipfile

import geopandas as gpd
from shapely.geometry import shape

ROOT = pathlib.Path(__file__).resolve().parent.parent
I = ROOT / "assets" / "lm" / "island"
META = json.load(open(I / "meta.json"))
PE, PN = META["pin"]["e3006"], META["pin"]["n3006"]
ISLAND = shape(json.load(open(I / "island.geojson"))["features"][0]["geometry"])

KIND = {"Bostad": "h", "Komplementbyggnad": "o", "Ekonomibyggnad": "e", "Samhällsfunktion": "s",
        "Verksamhet": "v", "Industri": "i", "Övrig byggnad": "x"}


def game(x, y):
    return [round(x - PE, 2), round(-(y - PN), 2)]


def gpkg(zf, name, tmp):
    """Extract <name>_kn0781.zip from the delivery and return the GeoPackage path inside it."""
    inner = next(n for n in zf.namelist() if n.startswith(name + "_") and n.endswith(".zip"))
    p = pathlib.Path(tmp) / inner
    p.write_bytes(zf.read(inner))
    z2 = zipfile.ZipFile(p)
    g = next(n for n in z2.namelist() if n.endswith(".gpkg"))
    z2.extract(g, tmp)
    return str(pathlib.Path(tmp) / g)


def main(src):
    zf = zipfile.ZipFile(src)
    box = ISLAND.buffer(300).bounds
    with tempfile.TemporaryDirectory() as tmp:
        b = gpd.read_file(gpkg(zf, "byggnadsverk", tmp), layer="byggnad", bbox=box)
        h = gpd.read_file(gpkg(zf, "hydro", tmp), layer="hydroanlaggningslinje", bbox=box)
    near = ISLAND.buffer(30)
    blds = []
    for _, r in b.iterrows():
        if not r.geometry.intersects(near):
            continue
        for poly in getattr(r.geometry, "geoms", [r.geometry]):
            ring = [game(x, y) for x, y in poly.exterior.coords[:-1]]
            o = {"k": KIND.get(r["objekttyp"], "x"), "ring": ring}
            if r.get("huvudbyggnad") == "Ja":
                o["main"] = 1
            if isinstance(r.get("byggnadsnamn1"), str) and r["byggnadsnamn1"]:
                o["name"] = r["byggnadsnamn1"]
            blds.append(o)
    jetties = []
    for _, r in h.iterrows():
        if r["objekttyp"] in ("Brygga", "Pir") and r.geometry.distance(ISLAND) < 60:
            jetties.append({"t": "pir" if r["objekttyp"] == "Pir" else "brygga",
                            "line": [game(x, y) for x, y in r.geometry.coords]})
    blds.sort(key=lambda o: (o["ring"][0][1], o["ring"][0][0]))
    jetties.sort(key=lambda o: (o["line"][0][1], o["line"][0][0]))
    out = {"source": "(c) Lantmäteriet (open data). Buildings and jetties from the Geotorget delivery for kommun 0781.",
           "coords": "game metres: x = east - pin, z = -(north - pin)", "buildings": blds, "jetties": jetties}
    path = I / "byggnader.json"
    with open(path, "w") as f:
        f.write("{\n")
        f.write(f'"source": {json.dumps(out["source"], ensure_ascii=False)},\n"coords": {json.dumps(out["coords"])},\n')
        f.write('"buildings": [\n' + ",\n".join(json.dumps(o, ensure_ascii=False, separators=(",", ":")) for o in blds) + "\n],\n")
        f.write('"jetties": [\n' + ",\n".join(json.dumps(o, separators=(",", ":")) for o in jetties) + "\n]\n}\n")
    print(f"{len(blds)} buildings, {len(jetties)} jetties/piers -> {path.relative_to(ROOT)} ({path.stat().st_size / 1e6:.2f} MB)")


if __name__ == "__main__":
    main(sys.argv[1])
