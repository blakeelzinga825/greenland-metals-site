#!/usr/bin/env python3
"""Draws data/survey-map.svg, the geological map at the top of the Geology page.

It shows the rock provinces (geology.geojson), ice and coastline, every recorded mineral
occurrence and the current licences. update_licences.py and build_geus_data.py call it after
they save new data, so the picture stays in step. By hand: python3 scripts/build_survey_map.py

The place labels are SVG text in geology.html and share this file's 1000 x 1360 frame; if the
frame or projection below changes, move them too. No extra packages needed.
"""
import json
import math
import os

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")


def load(name):
    with open(os.path.join(DATA, name), encoding="utf-8") as fh:
        return json.load(fh)


LA0, LO0 = math.radians(72), math.radians(-41)
def raw(lon, lat):  # Lambert azimuthal equal area, km
    a, o = math.radians(lat), math.radians(lon) - LO0
    k = math.sqrt(2 / (1 + math.sin(LA0)*math.sin(a) + math.cos(LA0)*math.cos(a)*math.cos(o)))
    return 6371*k*math.cos(a)*math.sin(o), -6371*k*(math.cos(LA0)*math.sin(a) - math.sin(LA0)*math.cos(a)*math.cos(o))
X0, X1, Y0, Y1 = -1130, 1010, -1440, 1470
W = 1000
S = W/(X1-X0)
H = round((Y1-Y0)*S)


def P(lon, lat):
    x, y = raw(lon, lat); return (x-X0)*S, (y-Y0)*S
def area(r): return abs(sum(a[0]*b[1]-b[0]*a[1] for a, b in zip(r, r[1:]+r[:1])))/2
def dp(p, e):
    if len(p) < 3: return p
    keep, st = {0, len(p)-1}, [(0, len(p)-1)]
    while st:
        i, j = st.pop(); (ax, ay), (bx, by) = p[i], p[j]; L = math.hypot(bx-ax, by-ay); m, k = 0, None
        for q in range(i+1, j):
            d = abs((bx-ax)*(ay-p[q][1])-(ax-p[q][0])*(by-ay))/L if L else math.dist(p[i], p[q])
            if d > m: m, k = d, q
        if m > e: keep.add(k); st += [(i, k), (k, j)]
    return [p[i] for i in sorted(keep)]
def path(g, mn=.8, e=.45):
    polys = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
    out = []
    for poly in polys:
        if max(c[1] for c in poly[0]) < 0: continue  # Antarctica wraps the projection's edge
        poly = [q for q in ([c for c in r if c[1] > 20] for r in poly) if len(q) > 2]  # far south of the frame
        if not poly: continue
        b = [P(*c[:2]) for c in poly[0]]
        if max(p[0] for p in b) < 0 or min(p[0] for p in b) > W or max(p[1] for p in b) < 0 or min(p[1] for p in b) > H: continue
        for i, r in enumerate(poly):
            q = [P(*c[:2]) for c in r]
            if area(q) < mn:
                if i == 0: break
                continue
            out.append("M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in dp(q, e)) + "Z")
    return "".join(out)


def draw():
    base = {f["properties"]["id"]: f["geometry"] for f in load("basemap-dark.geojson")["features"]}
    geo = {f["properties"]["id"]: f["geometry"] for f in load("geology.geojson")["features"]}
    COL = {p["id"]: p["color"] for p in load("geology-guide.json")["provinces"]}
    s = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}"><rect width="{W}" height="{H}" fill="#d8e0df"/>']
    grat = ""
    for lon in range(-100, 21, 10): grat += "M" + "L".join("%.1f %.1f" % P(lon, la) for la in range(56, 87, 1))
    for lat in range(55, 86, 5): grat += "M" + "L".join("%.1f %.1f" % P(lo, lat) for lo in range(-110, 31, 2))
    s.append(f'<path d="{grat}" fill="none" stroke="#a9b9ba" stroke-width="1"/>')
    s.append(f'<path d="{path(base["land"])}" fill="#d9d5c6" stroke="#3a4a52" stroke-width="1.6" stroke-linejoin="round"/>')
    for k, c in COL.items(): s.append(f'<path d="{path(geo[k])}" fill="{c}" stroke="#3a4a52" stroke-width=".7"/>')
    s.append(f'<path d="{path(geo["ice"], 1.5)}" fill="#fbfcfb" fill-rule="evenodd" stroke="#8fa5a9" stroke-width=".8"/>')
    lic = load("licences.geojson")["features"]
    for kind, w, c in (("exploration", 1.6, "#192b35"), ("exploitation", 3.4, "#8a4522")):
        s.append(f'<path d="{"".join(path(f["geometry"], 0, .2) for f in lic if f["properties"]["kind"]==kind)}" fill="none" stroke="{c}" stroke-width="{w}"/>')
    occ = load("occurrences.json")
    s.append('<g fill="#192b35">' + "".join('<circle cx="%.1f" cy="%.1f" r="2.1"/>' % P(o["lon"], o["lat"]) for o in occ) + "</g></svg>")
    return "".join(s)


def refresh():
    """Redraw after a data update. A failed drawing must never block the data itself."""
    try:
        svg = draw()
        with open(os.path.join(DATA, "survey-map.svg"), "w", encoding="utf-8") as fh:
            fh.write(svg)
    except Exception as e:
        print(f"survey map not redrawn: {e}")


if __name__ == "__main__":
    with open(os.path.join(DATA, "survey-map.svg"), "w", encoding="utf-8") as fh:
        fh.write(draw())
