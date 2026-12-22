#!/usr/bin/env python3
"""
Refresh the licence register and record what changed since the last check.

Reads the public GEUS licence layers and writes:

  data/licences.geojson              current licences + pending applications (map)
  data/licence-tracker.json          change log and year-end watch list (tracker page)
  data/licence-snapshots/*.json      a dated copy of the register, saved on every change

Standard library only. Run from the site root:

    python3 scripts/update_licences.py
    python3 scripts/update_licences.py --force   # accept an unusually large drop

The GEUS server sometimes answers a request with a different layer's features
(e.g. expired licences when asked for applications). Every reply is therefore
checked against the layer's own id prefix and must be seen twice before it is
used. If that fails, nothing is written and the previous data stays in place.
"""
import argparse
import datetime as dt
import glob
import json
import os
import sys
import time

import build_survey_map
from build_geus_data import OUT, clean, dump, fetch, geom_round

# layer -> (kind, id prefix every feature of that layer carries)
LAYERS = {
    "grl_lic_minerals_exploitation": ("exploitation", "mcas_mlsa_public_exploitation"),
    "grl_lic_minerals_exploration": ("exploration", "mcas_mlsa_public_exploration"),
    "grl_lic_minerals_exploration_small": ("small-scale", "mcas_mlsa_public_small_scale"),
    "grl_lic_applications": ("application", "mcas_mlsa_public_applications"),
}
HISTORICAL = ("grl_lic_minerals_historical", "mcas_mlsa_public_historic")

SNAPSHOTS = os.path.join(OUT, "licence-snapshots")
TRACKER = os.path.join(OUT, "licence-tracker.json")

WATCH_AHEAD = 60    # days before its end date that a licence joins the watch list
WATCH_AFTER = 365   # days after its end date that it leaves the list
MAX_DROP = 0.4      # refuse a run in which more than this share of licences vanish


class BadReply(Exception):
    pass


def fetch_checked(layer, prefix, get=fetch, tries=12, wait=5):
    """Return the layer's features once two valid replies agree."""
    seen, problem = None, "no reply"
    for i in range(tries):
        if i:
            time.sleep(wait)
        try:
            feats = get(layer, None)["features"]
        except Exception as e:
            problem = str(e)
            continue
        ids = sorted(f["properties"].get("gml_id") or "" for f in feats)
        if any(x.rsplit(".", 1)[0] != prefix for x in ids):
            problem = "reply contained another layer"
            print(f"  {layer}: {problem}, asking again", file=sys.stderr)
            continue
        content = json.dumps(sorted((f["properties"] for f in feats), key=lambda p: p["gml_id"]), sort_keys=True)
        if content == seen:
            return feats
        seen, problem = content, "replies did not agree"
    raise BadReply(f"{layer}: {problem}")


def record(p, kind):
    return {
        "id": clean(p.get("appliccode")) or "uid-" + clean(p.get("uid")),
        "kind": kind,
        "code": clean(p.get("liccode")),
        "owner": clean(p.get("ownername")),
        "status": clean(p.get("licstatus")),
        "type": clean(p.get("lictype")),
        "area": clean(p.get("area")),
        "granted": clean(p.get("grantdate")),
        "expires": clean(p.get("expirydate")),
        "applied": clean(p.get("applicdate")),
    }


def number(s):
    try:
        return float(s)
    except (TypeError, ValueError):
        return 0.0


def compare(old, new, historical, today, changes=()):
    """List the differences between two registers ({id: record}).

    A licence that is no longer on the active list counts as "expired" only when
    the register's historical list has it; otherwise it is just "delisted".
    """
    out = []

    def add(kind, rec, **extra):
        out.append({"date": today, "change": kind, "id": rec["id"], "code": rec["code"],
                    "kind": rec["kind"], "owner": rec["owner"], "area": rec["area"],
                    "end": rec["expires"], **extra})

    last = {}
    for c in changes:
        if c["change"] in ("expired", "delisted", "relisted"):
            last[c["id"]] = c["change"]

    for i, n in new.items():
        o = old.get(i)
        if o is None:
            if last.get(i) in ("expired", "delisted"):
                add("relisted", n)
            else:
                add("applied" if n["kind"] == "application" else "granted", n)
            continue
        if o["kind"] == "application" and n["kind"] != "application":
            add("granted", n)
            continue
        if o["expires"] != n["expires"] and o["expires"] and n["expires"]:
            add("extended" if n["expires"] > o["expires"] else "shortened", n,
                **{"from": o["expires"], "to": n["expires"]})
        if o["owner"].casefold() != n["owner"].casefold() and o["owner"] and n["owner"]:
            add("holder", n, **{"from": o["owner"], "to": n["owner"]})
        a, b = number(o["area"]), number(n["area"])
        if a and b and abs(a - b) / a > 0.005:
            add("area", n, **{"from": o["area"], "to": n["area"]})

    for i, o in old.items():
        if i not in new:
            if o["kind"] == "application":
                add("application-closed", o)
            else:
                add("expired" if i in historical else "delisted", o)

    # licences that left the active list earlier and have since been filed as expired
    for c in changes:
        if (c["change"] == "delisted" and last.get(c["id"]) == "delisted"
                and c["id"] in historical and c["id"] not in new):
            out.append({**c, "date": today, "change": "expired"})
            last[c["id"]] = "expired"
    return out


def update_watch(watch, new, changes, today):
    """Follow every licence whose end date is near until well after it has passed."""
    day = dt.date.fromisoformat(today)
    ahead = (day + dt.timedelta(days=WATCH_AHEAD)).isoformat()
    oldest = (day - dt.timedelta(days=WATCH_AFTER)).isoformat()
    items = {(w["id"], w["end"]): w for w in watch if w["end"] >= oldest}
    for i, r in new.items():
        if r["kind"] != "application" and r["expires"] and oldest <= r["expires"] <= ahead:
            items.setdefault((i, r["expires"]), {
                "id": i, "code": r["code"], "kind": r["kind"], "owner": r["owner"],
                "area": r["area"], "end": r["expires"]})
    gone = {c["id"]: c for c in changes if c["change"] in ("expired", "delisted")}
    for (i, end), w in items.items():
        w.pop("newEnd", None)
        w.pop("seen", None)
        if i in new:
            w["outcome"] = "listed"
            if new[i]["expires"] > end:
                w["outcome"], w["newEnd"] = "extended", new[i]["expires"]
                seen = [c["date"] for c in changes if c["id"] == i and c["change"] == "extended" and c["from"] == end]
                if seen:
                    w["seen"] = seen[-1]
        elif i in gone:
            w["outcome"], w["seen"] = gone[i]["change"], gone[i]["date"]
    return sorted(items.values(), key=lambda w: (w["end"], w["code"]))


def latest_snapshot():
    files = sorted(glob.glob(os.path.join(SNAPSHOTS, "*.json")))
    if not files:
        return None
    with open(files[-1], encoding="utf-8") as fh:
        return json.load(fh)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true", help="accept an unusually large drop in licences")
    a = ap.parse_args()

    now = dt.datetime.now(dt.timezone.utc)
    today = now.date().isoformat()
    new, feats = {}, []
    try:
        for layer, (kind, prefix) in LAYERS.items():
            for f in fetch_checked(layer, prefix):
                r = record(f["properties"], kind)
                new[r["id"]] = r
                if f.get("geometry"):
                    feats.append({
                        "type": "Feature",
                        "geometry": geom_round(f["geometry"], tol=0.002 if kind == "exploration" else None),
                        "properties": {k: v for k, v in r.items() if k != "id"},
                    })
        historical = {record(f["properties"], "")["id"] for f in fetch_checked(*HISTORICAL)}
    except BadReply as e:
        sys.exit(f"Licence data not updated, keeping the previous copy. {e}")

    prev = latest_snapshot()
    old = {r["id"]: r for r in prev["licences"]} if prev else {}
    active = [i for i, r in old.items() if r["kind"] != "application"]
    lost = [i for i in active if i not in new]
    if active and len(lost) / len(active) > MAX_DROP and not a.force:
        sys.exit(f"Licence data not updated: {len(lost)} of {len(active)} licences vanished at once. "
                 "Check the register, then run again with --force if it is right.")

    tracker = {"since": today, "changes": [], "watch": []}
    if os.path.exists(TRACKER):
        with open(TRACKER, encoding="utf-8") as fh:
            tracker = json.load(fh)
    if prev:
        tracker["changes"] += compare(old, new, historical, today, tracker["changes"])
    tracker["checked"] = today
    tracker["watch"] = update_watch(tracker["watch"], new, tracker["changes"], today)

    if new != old:
        os.makedirs(SNAPSHOTS, exist_ok=True)
        dump(f"licence-snapshots/{now:%Y-%m-%dT%H%MZ}.json", {
            "taken": f"{now:%Y-%m-%dT%H:%MZ}",
            "source": "GEUS Greenland Mineral Resources Portal (data.geus.dk)",
            "licences": sorted(new.values(), key=lambda r: r["id"]),
        }, indent=1)
    dump("licences.geojson", {"type": "FeatureCollection", "features": feats})
    dump("licence-tracker.json", tracker, indent=1)
    build_survey_map.refresh()


if __name__ == "__main__":
    main()
