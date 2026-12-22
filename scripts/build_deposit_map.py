#!/usr/bin/env python3
"""Draws the location map on a deposit profile page, e.g. data/deposit-map-kvanefjeld.svg.

    python3 scripts/build_deposit_map.py --cache DIR   # DIR keeps the coastline download (28 MB)

Run by hand: it is not part of the scheduled refresh, so run it again if a mining licence shown
on the map changes. To add a deposit, add an entry to MAPS. The labels are SVG text in the
deposit's HTML page and share the frame this script prints; if the frame changes, move them too.
Coastline: OpenStreetMap contributors, from the same file as build_dark_basemap.py.
"""
import argparse
import json
import math
import os
import tarfile
import urllib.request

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
COAST = "https://registry.npmjs.org/@geo-maps/earth-lands-100m/-/earth-lands-100m-0.6.0.tgz"
WIDTH = 1000
EDGE = 40       # shapes run this far past the frame, so their outline does not show along it
# west, east, north, south in degrees
MAPS = {"kvanefjeld": (-46.30, -45.62, 61.035, 60.685)}


def load(name):
    with open(os.path.join(DATA, name), encoding="utf-8") as fh:
        return json.load(fh)


def coast(cache):
    path = os.path.join(cache, "earth-lands-100m.tgz")
    if not os.path.exists(path):
        os.makedirs(cache, exist_ok=True)
        urllib.request.urlretrieve(COAST, path + ".part")
        os.replace(path + ".part", path)
    with tarfile.open(path) as tar:
        return json.load(tar.extractfile("package/map.geo.json"))["geometries"]


def draw(name, land, licences):
    west, east, north, south = MAPS[name]
    k = math.cos(math.radians((north + south) / 2))
    s = WIDTH / ((east - west) * k)
    h = round((north - south) * s)

    def path(geoms):
        out = []
        for g in geoms:
            for poly in [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]:
                xs, ys = [c[0] for c in poly[0]], [c[1] for c in poly[0]]
                if max(xs) < west or min(xs) > east or max(ys) < south or min(ys) > north:
                    continue
                for ring in poly[:1]:   # outer rings only: the holes in this file are not real lakes
                    q = []
                    for c in ring:
                        p = (round(min(max((c[0] - west) * k * s, -EDGE), WIDTH + EDGE)),
                             round(min(max((north - c[1]) * s, -EDGE), h + EDGE)))
                        if q and q[-1] == p:
                            continue
                        # along the outside of the frame only the corners matter
                        if len(q) > 1 and any(q[-2][i] == q[-1][i] == p[i] for i in (0, 1)):
                            q.pop()
                        q.append(p)
                    if len(q) > 2:
                        out.append("M" + "L".join(f"{x} {y}" for x, y in q) + "Z")
        return "".join(out)

    print(f"{name}: frame {WIDTH} x {h}, {s / 111.2:.2f} units per km. x = (lon - {west}) * {k * s:.1f}, y = ({north} - lat) * {s:.1f}")
    mining = [f["geometry"] for f in licences if f["properties"]["kind"] == "exploitation"]
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {WIDTH} {h}"><rect width="{WIDTH}" height="{h}" fill="#d8e0df"/>'
            f'<path d="{path(land)}" fill="#f1efe6" stroke="#3a4a52" stroke-width="1.6" stroke-linejoin="round"/>'
            f'<path d="{path(mining)}" fill="#b36b45" fill-opacity=".18" stroke="#8a4522" stroke-width="4"/></svg>')


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", required=True, help="directory for the coastline download")
    land, licences = coast(ap.parse_args().cache), load("licences.geojson")["features"]
    for name in MAPS:
        svg = draw(name, land, licences)
        with open(os.path.join(DATA, f"deposit-map-{name}.svg"), "w", encoding="utf-8") as fh:
            fh.write(svg)
