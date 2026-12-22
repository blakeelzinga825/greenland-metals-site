"""Write the "checked" and "copied" dates into the pages, so they show before, or without, JavaScript.

Run after changing `checked` in data/companies.json or data/resources.json. The update workflow runs it too.
"""
import json
import os
import re
from datetime import date

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
# page, id of the element holding the date, data file, key
STAMPS = [
    ("index.html", "geus-date", "meta.json", "geusSnapshot"),
    ("companies.html", "co-checked", "companies.json", "checked"),
    ("resources.html", "rs-date", "resources.json", "checked"),
]


def long_date(iso):
    d = date.fromisoformat(iso[:10])
    return f"{d.day} {d:%B %Y}"


def stamped(html, element_id, text):
    new, n = re.subn(rf'(<span id="{element_id}">)[^<]*(</span>)', rf"\g<1>{text}\g<2>", html)
    if n != 1:
        raise ValueError(f"expected one #{element_id}, found {n}")
    return new


def main():
    for page, element_id, name, key in STAMPS:
        with open(os.path.join(ROOT, "data", name), encoding="utf-8") as f:
            text = long_date(json.load(f)[key])
        path = os.path.join(ROOT, page)
        with open(path, encoding="utf-8", newline="") as f:
            html = f.read()
        new = stamped(html, element_id, text)
        if new != html:
            with open(path, "w", encoding="utf-8", newline="") as f:
                f.write(new)
            print(f"{page}: {text}")


if __name__ == "__main__":
    main()
