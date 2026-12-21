#!/usr/bin/env python3
"""
Build data/geology.geojson, which feeds two optional layers on the map page:
geological provinces (one feature each, ice-free land only) and ice cover (one
"ice" feature; the provinces together are the ice-free land).

Bedrock does not change, so this is run by hand and is NOT part of the scheduled
data refresh. The popup text lives in data/geology-guide.json and is edited by hand.

    pip install numpy scipy pillow pyproj rasterio "shapely>=2.1"
    python3 scripts/build_geology_layers.py --cache DIR   # DIR keeps the downloads (about 140 MB)

How it works
  1. Every mapped unit in the GEUS 1:500 000 geological map is assigned to a province
     by the prefix of its GEUS unit code (UNIT_RULES).
  2. The public GEUS service leaves out most basement gneiss, so ice-free land with no
     mapped unit nearby gets its province from the boundaries that GEUS Bulletin 18
     and GEUS Report 2004/29 (fig. 7) describe (basement_province).
  3. Ice comes from Natural Earth 1:10m, minus places where GEUS maps exposed bedrock.
  4. Everything is smoothed on a 500 m grid and simplified for the web.

Sources
  GEUS, Geological map of Greenland 1:500 000 (Kokfelt et al. 2013), via data.geus.dk
  Henriksen et al. 2009, GEUS Bulletin 18
  Natural Earth 1:10m glaciated areas and countries (public domain)
"""
import argparse
import json
import os
import urllib.request

import numpy as np
from PIL import Image, ImageDraw
from pyproj import Transformer
from rasterio.features import shapes, sieve
from rasterio.transform import from_origin
from scipy import ndimage as ndi
import shapely
from shapely.geometry import mapping, shape
from shapely.ops import unary_union

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data")
NE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/"
SOURCES = {
    "g500.json": ("https://data.geus.dk/geusmap/ows/4326.jsp?nocache=nocache&whoami=data@geus.dk"
                  "&mapname=greenland_portal&service=WFS&version=1.0.0&request=GetFeature"
                  "&outputformat=geojson&typename=grl_g500_lithostr_search"),
    "ne_10m_glaciated_areas.geojson": NE + "ne_10m_glaciated_areas.geojson",
    "ne_10m_admin_0_countries.geojson": NE + "ne_10m_admin_0_countries.geojson",
}

# Working grid: polar stereographic (EPSG:3413), 500 m cells
RES = 500
X0, Y1 = -750_000, -550_000
W, H = 3400, 5800
TO_XY = Transformer.from_crs(4326, 3413, always_xy=True)
TO_LL = Transformer.from_crs(3413, 4326, always_xy=True)

PROVINCES = ["craton", "nagssugtoqidian", "rinkian", "ketilidian", "gardar",
             "thule", "north", "caledonian", "rift", "basalt"]

# GEUS unit code (the part after the age prefix) -> province. First match wins;
# None = too widespread or too small to define a province.
UNIT_RULES = [
    ("GP", "gardar"),
    ("NAC", "craton"), ("NS", "nagssugtoqidian"),
    ("RCN", "thule"), ("RC", "rinkian"), ("KBK", "rinkian"), ("PWp", "rinkian"),
    ("KE", "ketilidian"),
    ("TB", "thule"), ("IMB", "thule"),
    ("FS", "north"), ("WS", "north"), ("PQ", "north"),
    ("HHR", "caledonian"), ("HHm", "caledonian"),
    ("IFIa", "caledonian"), ("IFIf", "caledonian"), ("IFIh", "caledonian"), ("IFIo", "caledonian"),
    ("HH", "north"), ("IFI", "north"), ("MNm", "north"),
    ("EB", "caledonian"), ("PB", "caledonian"), ("IO", "caledonian"), ("CG", "caledonian"),
    ("ER", "rift"), ("DB", "rift"),
    ("PWs", None), ("PWr", None), ("PWA", None), ("PWwa", None), ("PWwn", None), ("PWww", None),
    ("PWt", None), ("PWH", None),
    ("PW", "basalt"), ("NBN", "basalt"), ("KAK", "basalt"),
]


# Where each province can occur, as (min lat, max lat, min lon, max lon). GEUS reuses
# some code letters for unrelated units elsewhere, so matches outside are ignored.
LIMITS = {
    "rinkian": (69, 76, -60, -48), "gardar": (59, 62, -50, -42), "thule": (75, 80, -74, -55),
    "north": (79, 84, -70, -10), "rift": (69, 79, -30, -15), "nagssugtoqidian": (64, 70, -56, -30),
    "caledonian": (69.5, 82, -33, -10), "craton": (61, 68, -55, -38), "ketilidian": (59, 62.5, -50, -41),
}


def province_of(code):
    unit = code.split("-", 1)[1] if "-" in code else code
    for prefix, prov in UNIT_RULES:
        if unit.startswith(prefix):
            return prov
    return None


def basement_province(lon, lat):
    """Province index for ice-free land without a mapped unit (arrays in, array out)."""
    east = lon > np.where(lat < 66, -44.0, -42.0)
    out = np.full(lat.shape, -1, np.int8)

    def put(mask, name):
        out[mask & (out < 0)] = PROVINCES.index(name)

    ketilidian_edge = np.interp(lon, [-48.8, -47.6, -43.0], [61.25, 61.6, 61.75])
    south_nag_front = np.interp(lon, [-54.0, -51.4, -50.7, -49.5], [66.55, 66.5, 67.0, 67.2])
    put(lat < ketilidian_edge, "ketilidian")
    put(east & (lat < 64.5), "craton")
    put(east & (lat < 68.0), "nagssugtoqidian")
    put(~east & (lat < south_nag_front), "craton")
    put(~east & (lat < 69.5), "nagssugtoqidian")
    put(~east & (lat < 75.0), "rinkian")
    put((lon < -50) & (lat < 79.3), "thule")
    put((lat < 81.0) & (lon > -26), "caledonian")
    put(lat < 79.0, "caledonian")
    put(lat >= 79.0, "north")
    return out


def to_grid(ring):
    a = np.asarray(ring, float)
    x, y = TO_XY.transform(a[:, 0], a[:, 1])
    return np.column_stack([(x - X0) / RES, (Y1 - y) / RES])


def burn(mask, rings):
    """Fill rings with the even-odd rule. GEUS packs separate outcrops as extra rings."""
    rings = [to_grid(r) for r in rings if len(r) > 3]
    if not rings:
        return
    allp = np.vstack(rings)
    x0, y0 = np.maximum(np.floor(allp.min(0)).astype(int) - 1, 0)
    x1, y1 = np.minimum(np.ceil(allp.max(0)).astype(int) + 2, [W, H])
    if x1 <= x0 or y1 <= y0:
        return
    unit = np.zeros((y1 - y0, x1 - x0), bool)
    for r in rings:
        a = np.maximum(np.floor(r.min(0)).astype(int) - 1, [x0, y0])
        b = np.minimum(np.ceil(r.max(0)).astype(int) + 2, [x1, y1])
        if (b <= a).any():
            continue
        im = Image.new("1", tuple(int(v) for v in b - a))
        ImageDraw.Draw(im).polygon([tuple(p) for p in r - a], fill=1)
        unit[a[1] - y0:b[1] - y0, a[0] - x0:b[0] - x0] ^= np.array(im)
    mask[y0:y1, x0:x1] |= unit


def polys(geom):
    return geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]


def load(cache, name):
    path = os.path.join(cache, name)
    if not os.path.exists(path):
        print("downloading", name)
        req = urllib.request.Request(SOURCES[name], headers={"User-Agent": "greenland-minerals-site/1.0"})
        with urllib.request.urlopen(req, timeout=600) as r, open(path + ".part", "wb") as fh:
            while chunk := r.read(1 << 20):
                fh.write(chunk)
        os.replace(path + ".part", path)
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def vectorise(classes, names, tol):
    """Label raster -> simplified features whose shared borders still match."""
    affine = from_origin(X0, Y1, RES, RES)
    parts, labels = [], []
    for geom, value in shapes(classes.astype(np.int16), mask=classes >= 0, transform=affine):
        parts.append(shape(geom))
        labels.append(int(value))
    parts = shapely.coverage_simplify(parts, tol)
    feats = []
    for i, name in enumerate(names):
        mine = [p for p, v in zip(parts, labels) if v == i and not p.is_empty]
        if not mine:
            continue
        g = shapely.transform(unary_union(mine), TO_LL.transform, interleaved=False)
        g = shapely.make_valid(shapely.set_precision(g, 0.001))
        feats.append({"type": "Feature", "properties": {"id": name}, "geometry": mapping(g)})
    return feats


def dump(name, feats):
    path = os.path.join(OUT, name)
    with open(path, "w", encoding="utf-8") as fh:
        json.dump({"type": "FeatureCollection", "features": feats}, fh, separators=(",", ":"))
    print(f"wrote {name}: {os.path.getsize(path) / 1024:.0f} KB")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", required=True, help="directory for the source downloads")
    cache = ap.parse_args().cache
    os.makedirs(cache, exist_ok=True)

    # ---- land and ice ---------------------------------------------------------
    land, ice = np.zeros((H, W), bool), np.zeros((H, W), bool)
    for f in load(cache, "ne_10m_admin_0_countries.geojson")["features"]:
        if f["properties"]["ADMIN"] == "Greenland":
            for p in polys(f["geometry"]):
                burn(land, p)
    for f in load(cache, "ne_10m_glaciated_areas.geojson")["features"]:
        for p in polys(f["geometry"]):
            lon, lat = np.asarray(p[0], float).T
            if lon.max() > -75 and lon.min() < -10 and lat.max() > 59:
                burn(ice, p)

    # ---- mapped units ---------------------------------------------------------
    votes = np.zeros((len(PROVINCES), H, W), bool)
    rock = np.zeros((H, W), bool)
    for f in load(cache, "g500.json")["features"]:
        rings = f["geometry"]["coordinates"]
        if len(rings) == 1 and len(rings[0]) == 62:
            continue  # a small circle: GEUS's placeholder for units without mapped outlines
        burn(rock, rings)
        prov = province_of(f["properties"]["gu_mapcode"])
        if prov:
            burn(votes[PROVINCES.index(prov)], rings)

    free = land & (~ice | rock)
    free = ndi.gaussian_filter(free.astype(np.float32), 1.2) > 0.5
    free &= land
    cover = np.where(free, 1, 0).astype(np.int16)      # 0 = ice, 1 = ice-free
    cover[~land] = 2
    cover = sieve(cover, 60, connectivity=4)           # drop specks under 15 km2
    cover[~land] = -1
    cover[cover == 2] = 0
    free = cover == 1

    # ---- provinces ------------------------------------------------------------
    rows, cols = np.nonzero(free)
    lon, lat = TO_LL.transform(X0 + (cols + .5) * RES, Y1 - (rows + .5) * RES)
    base = basement_province(np.asarray(lon), np.asarray(lat))
    order = [i for i, n in enumerate(PROVINCES) if n != "gardar"]
    seed = np.full((H, W), -1, np.int8)
    for i in order:
        rr, cc = np.nonzero(votes[i] & free)
        if PROVINCES[i] in LIMITS:
            s, n, w, e = LIMITS[PROVINCES[i]]
            x, y = TO_LL.transform(X0 + (cc + .5) * RES, Y1 - (rr + .5) * RES)
            ok = (y >= s) & (y <= n) & (x >= w) & (x <= e)
            if PROVINCES[i] == "north":   # south of Kronprins Christian Land these rocks are in the fold belt
                ok &= ~((y < 80.2) & (x > -24))
            rr, cc = rr[ok], cc[ok]
        seed[rr, cc] = i
    dist, (ny, nx) = ndi.distance_transform_edt(seed < 0, return_indices=True)
    near = seed[ny, nx][rows, cols]
    # Only sedimentary and volcanic cover is extended across nearby unmapped ground
    # (mostly river gravel and moraine); basement follows the described boundaries.
    spread = np.zeros(len(PROVINCES))
    for name, km in (("north", 25), ("rift", 10), ("basalt", 3), ("thule", 10), ("rinkian", 3)):
        spread[PROVINCES.index(name)] = km * 1000 / RES
    d = dist[rows, cols]
    classes = np.full((H, W), -1, np.int8)
    classes[rows, cols] = np.where((d == 0) | (d <= spread[near]), near, base)
    # Gardar rift: ground within 9 km of a Gardar intrusion or lava
    g = votes[PROVINCES.index("gardar")].copy()
    rr, cc = np.nonzero(g)
    y = TO_LL.transform(X0 + (cc + .5) * RES, Y1 - (rr + .5) * RES)[1]
    g[rr[y > LIMITS["gardar"][1]], cc[y > LIMITS["gardar"][1]]] = False
    g = ndi.distance_transform_edt(~g) <= 9000 / RES
    classes[g & free] = PROVINCES.index("gardar")

    best = np.zeros((H, W), np.float32)
    smooth = classes.copy()
    for i in range(len(PROVINCES)):
        v = ndi.gaussian_filter((classes == i).astype(np.float32), 5)
        smooth[v > best] = i
        best = np.maximum(best, v)
    smooth[~free] = -1
    smooth = sieve(np.where(smooth < 0, 99, smooth).astype(np.int16), 120, mask=free, connectivity=8)
    smooth[~free] = -1
    smooth[smooth == 99] = -1

    km2 = (RES / 1000) ** 2
    print(f"land {land.sum() * km2:,.0f} km2, ice-free {free.sum() * km2:,.0f} km2")
    for i, n in enumerate(PROVINCES):
        print(f"  {n:16s}{(smooth == i).sum() * km2:>10,.0f} km2")

    smooth[cover == 0] = len(PROVINCES)
    dump("geology.geojson", vectorise(smooth, PROVINCES + ["ice"], 1300))


if __name__ == "__main__":
    main()
