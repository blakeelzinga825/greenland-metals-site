#!/usr/bin/env python3
"""
Refresh the official map data from GEUS (Geological Survey of Denmark and Greenland).

Downloads the public WFS layers that power the Greenland Mineral Resources Portal
and writes compact files the map page reads:

  data/occurrences.json          every mineral occurrence (lite, for the map)
  data/occurrence-details.json   long-form geology text, loaded on demand
  data/licences.geojson          current mineral licences + applications
  data/tracts.geojson            GEUS mineral-potential tracts (simplified)
  data/towns.geojson             towns and settlements
  data/meta.json                 snapshot date and record counts

Standard library only. Run from the site root:

    python3 scripts/build_geus_data.py            # download live from GEUS
    python3 scripts/build_geus_data.py --cache DIR  # use previously downloaded *.json files

Data: GEUS / Greenland Mineral Resources Portal (data.geus.dk). Please keep the
attribution on the map page if you republish.
"""
import argparse
import datetime as dt
import json
import math
import os
import re
import sys
import urllib.request

WFS = ("https://data.geus.dk/geusmap/ows/4326.jsp?nocache=nocache&whoami=data@geus.dk"
       "&mapname=greenland_portal&service=WFS&version=1.0.0&request=GetFeature"
       "&outputformat=geojson&typename=")

LAYERS = [
    "mineral_occurrences_v3_external",
    "grl_lic_minerals_exploitation",
    "grl_lic_minerals_exploration",
    "grl_lic_minerals_exploration_small",
    "grl_lic_applications",
    "gmom_tracts",
    "byer_og_bygder",
]

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data")

# GEUS commodity groups -> site categories (id, label)
GROUPS = {
    "Precious metals": "precious",
    "Base metals": "base",
    "Iron and ferro-alloy metals": "ferro",
    "Specialty and rare metals": "critical",
    "Energy commodities": "energy",
    "Industrial rocks and minerals": "industrial",
    "Precious gemstones": "gem",
    "Semi-precious gemstones": "semigem",
}

SIGNIFICANCE = {  # GEUS significance -> (site status id, rank)
    "open mine": ("mine-open", 6),
    "closed mine": ("mine-closed", 5),
    "deposit": ("deposit", 4),
    "prospect": ("prospect", 3),
    "showing": ("showing", 2),
    "indication": ("indication", 1),
}

DETAIL_FIELDS = [
    ("occurrence_description", "Description"),
    ("commodity_description", "Commodity notes"),
    ("gradedescription", "Grades"),
    ("geologicalsetting", "Geological setting"),
    ("geological_environment", "Geological environment"),
    ("depositform", "Deposit form"),
    ("rocktypes", "Host rocks"),
    ("oremineralogy", "Ore minerals"),
    ("gangue_mineralogy", "Gangue minerals"),
    ("texture", "Texture"),
    ("ore_controls", "Ore controls"),
    ("genetic_models", "Genesis"),
    ("geotectonic_setting", "Tectonic setting"),
    ("geological_province", "Geological province"),
    ("weathering", "Weathering"),
    ("explorationhistory", "Exploration history"),
    ("recommendations", "GEUS recommendations"),
]

CP1252_FIX = {"\x91": "\u2018", "\x92": "\u2019", "\x93": "\u201c", "\x94": "\u201d",
              "\x96": "\u2013", "\x97": "\u2014", "\x85": "\u2026", "\xb4": "\u2019"}


def clean(s):
    if s is None:
        return ""
    s = str(s)
    for a, b in CP1252_FIX.items():
        s = s.replace(a, b)
    s = s.replace("\r\n", "\n").replace("\r", "\n")
    s = re.sub(r"[ \t]+", " ", s)
    s = re.sub(r"\n{3,}", "\n\n", s)
    return s.strip()


def fetch(layer, cache):
    if cache:
        with open(os.path.join(cache, layer + ".json"), encoding="utf-8") as fh:
            return json.load(fh)
    url = WFS + layer
    req = urllib.request.Request(url, headers={"User-Agent": "greenland-minerals-site/1.0"})
    with urllib.request.urlopen(req, timeout=180) as r:
        return json.loads(r.read().decode("utf-8"))


def parse_activity(s):
    """'mining activity period:1904 - 1915: -1 t' -> [{from, to, tonnage}]"""
    out = []
    for m in re.finditer(r"period:\s*(\d{4})\s*-\s*(\d{4})?\s*:\s*([^\n]*)", s or ""):
        ton = m.group(3).strip()
        if ton.startswith("-1"):
            ton = ""
        out.append({"from": int(m.group(1)), "to": int(m.group(2)) if m.group(2) else None,
                    "tonnage": ton})
    return out


def parse_resources(s):
    """Split GEUS resource/reserve strings into [{code, text}] lines."""
    s = clean(s)
    if not s:
        return []
    out = []
    parts = re.split(r"\n(?=[A-Z][^\n]*\(.*?UNFC)", "\n" + s)
    for p in parts:
        p = p.strip()
        if not p:
            continue
        bits = re.split(r":\s*\n", p, maxsplit=1)
        head, body = (bits + [""])[:2]
        head = re.sub(r",?\s*UNFC:[^)]*", "", head).strip()
        body = body.strip().replace("\n", " ")
        body = re.sub(r"(?<![\d.])\.(\d)", r"0.\1", body)  # '.355 Mt' -> '0.355 Mt'
        body = re.sub(r"@\s*%\s*", "of ", body)
        body = re.sub(r"\s*@\s*$", "", body)
        body = re.sub(r"\s+,", ",", body)
        out.append({"code": head, "text": body})
    return out


def r5(x):
    return round(float(x), 5)


def simplify(points, tol):
    """Ramer-Douglas-Peucker on [lon, lat] lists."""
    if len(points) < 5:
        return points

    def perp(p, a, b):
        (x, y), (x1, y1), (x2, y2) = p, a, b
        dx, dy = x2 - x1, y2 - y1
        if dx == 0 and dy == 0:
            return math.hypot(x - x1, y - y1)
        t = max(0, min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)))
        return math.hypot(x - (x1 + t * dx), y - (y1 + t * dy))

    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        i, j = stack.pop()
        dmax, idx = 0, None
        for k in range(i + 1, j):
            d = perp(points[k], points[i], points[j])
            if d > dmax:
                dmax, idx = d, k
        if idx is not None and dmax > tol:
            keep[idx] = True
            stack += [(i, idx), (idx, j)]
    out = [p for p, k in zip(points, keep) if k]
    return out if len(out) >= 4 else points


def geom_round(g, tol=None, nd=4):
    def ring(r):
        r = [[round(c[0], nd), round(c[1], nd)] for c in r]
        return simplify(r, tol) if tol else r
    t = g["type"]
    if t == "Polygon":
        return {"type": t, "coordinates": [ring(r) for r in g["coordinates"]]}
    if t == "MultiPolygon":
        return {"type": t, "coordinates": [[ring(r) for r in poly] for poly in g["coordinates"]]}
    return g


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", help="directory holding <layer>.json downloads")
    a = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    raw = {}
    for layer in LAYERS:
        print("fetching", layer, file=sys.stderr)
        try:
            raw[layer] = fetch(layer, a.cache)
        except Exception as e:  # keep going; the map tolerates a missing layer
            print("  failed:", e, file=sys.stderr)
            raw[layer] = {"features": []}

    # ---- occurrences --------------------------------------------------------
    occ, details = [], {}
    for f in raw["mineral_occurrences_v3_external"]["features"]:
        p = f["properties"]
        try:
            lat, lon = float(p["latitude"]), float(p["longitude"])
        except (TypeError, ValueError):
            lon, lat = f["geometry"]["coordinates"][:2]
        commodities = [clean(p.get(k)) for k in
                       ("main_commodity", "commodity2", "commodity3", "commodity4",
                        "commodity5", "commodity6", "commodity7")]
        commodities = list(dict.fromkeys(c for c in commodities if c))
        sig = (p.get("significance") or "").strip().lower()
        status, rank = SIGNIFICANCE.get(sig, ("indication", 1))
        oid = int(p.get("geolfeatureid_hidden") or p["ogc_fid"])
        rec = {
            "id": oid,
            "n": clean(p.get("occurrence_name")) or "Unnamed",
            "lat": r5(lat), "lon": r5(lon),
            "g": GROUPS.get(clean(p.get("commodity_group")), "industrial"),
            "c": commodities,
            "s": status,
            "r": clean(p.get("regionname")),
            "a": clean(p.get("areanames")),
            "m": clean(p.get("genetic_model")),
        }
        if clean(p.get("main_occurrence_name")):
            rec["p"] = clean(p.get("main_occurrence_name"))
        act = parse_activity(p.get("mining_activity"))
        if act:
            rec["act"] = act
        res = parse_resources(p.get("resources"))
        resv = parse_resources(p.get("reserves"))
        d = {}
        if res:
            d["resources"] = res
        if resv:
            d["reserves"] = resv
        for key, label in DETAIL_FIELDS:
            v = clean(p.get(key))
            if v and v.lower() not in ("none.", "none"):
                d.setdefault("text", []).append([label, v])
        link = p.get("main_occurrence_link") or ""
        if link:
            d["link"] = link
        if d:
            details[str(oid)] = d
            rec["d"] = 1
            if res or resv:
                rec["res"] = 1
        occ.append(rec)
    occ.sort(key=lambda r: SIGNIFICANCE.get(r["s"], ("", 0))[1])

    # ---- licences -----------------------------------------------------------
    lic_feats = []
    kinds = {
        "grl_lic_minerals_exploitation": "exploitation",
        "grl_lic_minerals_exploration": "exploration",
        "grl_lic_minerals_exploration_small": "small-scale",
        "grl_lic_applications": "application",
    }
    for layer, kind in kinds.items():
        for f in raw[layer]["features"]:
            p = f["properties"]
            if not f.get("geometry"):
                continue
            lic_feats.append({
                "type": "Feature",
                "geometry": geom_round(f["geometry"], tol=0.002 if kind == "exploration" else None),
                "properties": {
                    "kind": kind,
                    "code": clean(p.get("liccode")),
                    "owner": clean(p.get("ownername")),
                    "status": clean(p.get("licstatus")),
                    "type": clean(p.get("lictype")),
                    "area": p.get("area"),
                    "granted": clean(p.get("grantdate")),
                    "expires": clean(p.get("expirydate")),
                    "applied": clean(p.get("applicdate")),
                },
            })

    # ---- tracts -------------------------------------------------------------
    tracts = []
    for f in raw["gmom_tracts"]["features"]:
        p = f["properties"]
        if not f.get("geometry"):
            continue
        tracts.append({
            "type": "Feature",
            "geometry": geom_round(f["geometry"], tol=0.01, nd=3),
            "properties": {
                "workshop": clean(p.get("workshop")),
                "year": clean(p.get("year")),
                "tract": clean(p.get("tract_name")),
                "type": clean(p.get("mineralisation_type")),
                "known": p.get("number_known_deposits"),
                "undiscovered": p.get("number_unknown_deposits"),
                "report": clean(p.get("geology_and_ore")),
            },
        })

    # ---- towns --------------------------------------------------------------
    towns = []
    for f in raw["byer_og_bygder"]["features"]:
        p = f["properties"]
        g = f.get("geometry") or {}
        if g.get("type") != "Point":
            continue
        towns.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [r5(g["coordinates"][0]), r5(g["coordinates"][1])]},
            "properties": {
                "name": clean(p.get("new_greenlandic_name")) or clean(p.get("danish_name")),
                "danish": clean(p.get("danish_name")),
                "type": clean(p.get("type_")),
            },
        })

    def dump(name, obj):
        path = os.path.join(OUT, name)
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(obj, fh, ensure_ascii=False, separators=(",", ":"))
        print(f"wrote {name}: {os.path.getsize(path)/1024:.0f} KB", file=sys.stderr)

    dump("occurrences.json", occ)
    dump("occurrence-details.json", details)
    dump("licences.geojson", {"type": "FeatureCollection", "features": lic_feats})
    dump("tracts.geojson", {"type": "FeatureCollection", "features": tracts})
    dump("towns.geojson", {"type": "FeatureCollection", "features": towns})
    dump("meta.json", {
        "geusSnapshot": dt.date.today().isoformat(),
        "counts": {"occurrences": len(occ), "licences": len(lic_feats),
                   "tracts": len(tracts), "towns": len(towns)},
        "source": "GEUS Greenland Mineral Resources Portal (data.geus.dk)",
    })


if __name__ == "__main__":
    main()
