#!/usr/bin/env python3
"""
Build data/basemap-dark.geojson, the background of the "Dark" map style: two features,
"land" and "ice". The site hosts this file itself, so the Dark map needs no tile
provider, account or API key.

Coastlines hardly change, so this is run by hand and is NOT part of the scheduled
data refresh. Run it after build_geology_layers.py if the ice cover changes.

    pip install numpy "shapely>=2.1"
    python3 scripts/build_dark_basemap.py --cache DIR   # DIR keeps the downloads (about 160 MB)

Sources
  OpenStreetMap coastlines (ODbL), via the npm package @geo-maps/earth-lands-100m
  Natural Earth 1:50m land and 1:10m glaciated areas (public domain), away from Greenland
  data/geology.geojson, for the ice on Greenland
"""
import argparse
import json
import os
import tarfile
import urllib.request

import numpy as np
import shapely
from shapely.geometry import shape

DATA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data")
NE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/"
SOURCES = {
    "earth-lands-100m.tgz": "https://registry.npmjs.org/@geo-maps/earth-lands-100m/-/earth-lands-100m-0.6.0.tgz",
    "ne_50m_land.geojson": NE + "ne_50m_land.geojson",
    "ne_10m_glaciated_areas.geojson": NE + "ne_10m_glaciated_areas.geojson",
}
DETAIL = (-75, 59, -10, 84.5)        # west, south, east, north: OpenStreetMap coast inside, Natural Earth outside
LON_SCALE = 0.3                      # a degree of longitude is about 0.3 of a degree of latitude here


def fetch(cache, name):
    path = os.path.join(cache, name)
    if not os.path.exists(path):
        print("downloading", name)
        urllib.request.urlretrieve(SOURCES[name], path + ".part")
        os.replace(path + ".part", path)
    return path


def polygons(geom):
    return [p for p in shapely.get_parts(geom) if p.geom_type == "Polygon"]


def features(path):
    with open(path, encoding="utf-8") as fh:
        for f in json.load(fh)["features"]:
            for p in shapely.get_parts(shape(f["geometry"])):
                yield from polygons(shapely.make_valid(p))


def simplify(geoms, tol, min_area):
    """Simplify in locally square units, round to about 100 m and drop specks."""
    out = []
    for g in geoms:
        g = shapely.transform(g, lambda a: a * [LON_SCALE, 1])
        g = shapely.transform(g.simplify(tol), lambda a: a / [LON_SCALE, 1])
        out += [p for p in polygons(shapely.set_precision(g, 0.001)) if p.area * LON_SCALE > min_area]
    return out


def osm_land(path):
    """OpenStreetMap land inside DETAIL. Outer rings only, so inland lakes are not cut out."""
    with tarfile.open(path) as tar:
        world = json.load(tar.extractfile("package/map.geo.json"))
    w, s, e, n = DETAIL
    out = []
    for g in world["geometries"]:
        for rings in g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]:
            ring = np.asarray(rings[0], float)
            (x0, y0), (x1, y1) = ring.min(0), ring.max(0)
            if x1 < w or x0 > e or y1 < s or y0 > n:
                continue
            p = shapely.Polygon(ring)
            if x0 < w or x1 > e or y0 < s or y1 > n:
                p = shapely.clip_by_rect(p, *DETAIL)
            out += polygons(shapely.make_valid(p))
    return polygons(shapely.union_all(out))


def feature(name, geoms):
    # Merge overlaps first: the map fills with the even-odd rule, which would show them as gaps.
    merged = polygons(shapely.union_all([shapely.make_valid(p) for p in geoms], grid_size=0.001))
    geom = json.loads(shapely.to_geojson(shapely.MultiPolygon(merged)))
    return {"type": "Feature", "properties": {"id": name}, "geometry": geom}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", required=True, help="directory for the source downloads")
    cache = ap.parse_args().cache
    os.makedirs(cache, exist_ok=True)

    near = osm_land(fetch(cache, "earth-lands-100m.tgz"))
    # Slightly smaller than DETAIL, so the two coastlines overlap and leave no gap.
    hole = shapely.box(*DETAIL).buffer(-0.05)
    far = [q for p in features(fetch(cache, "ne_50m_land.geojson")) for q in polygons(p.difference(hole))]

    greenland_ice = [p for f in json.load(open(os.path.join(DATA, "geology.geojson"), encoding="utf-8"))["features"]
                     if f["properties"]["id"] == "ice" for p in polygons(shapely.make_valid(shape(f["geometry"])))]
    greenland = max(near, key=lambda p: p.area if p.bounds[0] > -74 else 0)
    # Full detail for Greenland and its islands, less for the neighbours.
    zone = shapely.convex_hull(greenland).buffer(0.2)
    home = [p for p in near if p.intersects(zone) and p.bounds[0] > -73.5]
    away = [p for p in near if not (p.intersects(zone) and p.bounds[0] > -73.5)]
    land = simplify(home, 0.0025, 2e-5) + simplify(away, 0.01, 1e-3) + simplify(far, 0.05, 0.05)

    far_ice = [p for p in features(fetch(cache, "ne_10m_glaciated_areas.geojson"))
               if p.bounds[1] > 55 and p.area > 0.3 and not p.intersects(greenland)]
    solid = shapely.union_all([shapely.make_valid(p) for p in land])
    ice = (simplify(polygons(shapely.union_all(greenland_ice).intersection(solid)), 0.004, 5e-4)
           + simplify(polygons(shapely.union_all(far_ice).intersection(solid)), 0.02, 0.01))

    path = os.path.join(DATA, "basemap-dark.geojson")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump({"type": "FeatureCollection", "features": [feature("land", land), feature("ice", ice)]},
                  fh, separators=(",", ":"))
    print(f"wrote basemap-dark.geojson: {os.path.getsize(path) / 1024:.0f} KB")


if __name__ == "__main__":
    main()
