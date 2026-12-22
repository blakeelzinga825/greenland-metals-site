#!/usr/bin/env python3
"""Draws assets/img/locator.svg, the small map of Greenland beside news stories.

assets/js/news.js marks sites on it, using the same projection and the FRAME below; if the
frame changes, change LOCATOR there too. The coastline doesn't change, so this only needs
running by hand: python3 scripts/build_locator_map.py
"""
import os

import build_survey_map as sm

FRAME = (-2414, 2354, -1480, 1500)  # km from 72 N 41 W: left, right, top, bottom (16 : 10)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "img", "locator.svg")

if __name__ == "__main__":
    sm.X0, sm.X1, sm.Y0, sm.Y1 = FRAME
    sm.W, sm.H = 800, 500
    sm.S = sm.W / (FRAME[1] - FRAME[0])
    base = {f["properties"]["id"]: f["geometry"] for f in sm.load("basemap-dark.geojson")["features"]}
    with open(OUT, "w", encoding="utf-8") as fh:
        fh.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {sm.W} {sm.H}">'
                 f'<rect width="{sm.W}" height="{sm.H}" fill="#d8e0df"/>'
                 f'<path d="{sm.path(base["land"], 5, 1)}" fill="#d9d5c6" stroke="#3a4a52" stroke-width="1.2" stroke-linejoin="round"/>'
                 f'<path d="{sm.path(base["ice"], 5, 1)}" fill="#fbfcfb" fill-rule="evenodd" stroke="#8fa5a9" stroke-width=".8"/></svg>')
