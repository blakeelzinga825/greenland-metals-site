#!/usr/bin/env python3
"""Writes the pages that search engines and visitors without JavaScript should be able to read:

  projects/<id>.html   one page per entry in data/projects.json, except those with their own `page`
  company/<id>.html    one profile per entry in data/companies.json
  companies.html       the rows of the company table, between the build:companies marks
  sitemap.xml          the lines for the pages above; the other lines are left as they are

Nothing is typed here: the text comes from the data files, and the menu and footer are copied from
companies.html. Run it after changing any of them. The update workflow runs it too, so the licences and
headlines on these pages stay current. By hand: python3 scripts/build_pages.py
"""
import json
import math
import os
import re
import unicodedata
from datetime import date
from html import escape
from urllib.parse import quote

from stamp_dates import long_date

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SITE = "https://greenlandmetals.com/"
MAX_NEWS = 5
MAX_NEAR = 4
QUOTE_LENGTH = 700
# the parts of a GEUS record shown on a project page. Its tonnages and grades are left out: some are wrong
# or out of date, and data/resources.json has the checked ones.
GEUS_PARTS = ["Geological setting", "Deposit form", "Host rocks", "Ore minerals"]


# ---------------- reading ----------------
def read(*path):
    with open(os.path.join(ROOT, *path), encoding="utf-8", newline="") as f:
        return f.read()


def load(name):
    return json.loads(read("data", name))


def write(path, text):
    """Saves only real changes, so an unchanged page makes no commit."""
    full = os.path.join(ROOT, path)
    if os.path.exists(full) and read(path) == text:
        return
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "w", encoding="utf-8", newline="") as f:
        f.write(text)
    print("wrote", path)


COMMON = read("assets", "js", "common.js")
# labels and short names are defined once, in common.js
STATUS = dict(re.findall(r'^\s+(\w+):\s+\{ label: "([^"]+)"', COMMON.split("const STATUS = {")[1].split("};")[0], re.M))
SIGNIFICANCE = dict(re.findall(r'^\s+"?([\w-]+)"?:\s+\{ label: "([^"]+)"', COMMON.split("const SIGNIFICANCE = {")[1].split("};")[0], re.M))
NAME_TAIL = re.compile(re.search(r"function shortName\(n\) \{ return n\.replace\(/(.+?)/, \"\"\)", COMMON).group(1))


def short_name(name):
    return re.sub(r"\s*\(.*\)$", "", NAME_TAIL.sub("", name))


# ---------------- small pieces of HTML ----------------
def esc(s):
    return escape(str("" if s is None else s), quote=True).replace("&#x27;", "&#39;")


def ext(url, label, cls=""):
    """A link to another site. Headlines come from outside, so anything but a web address is dropped."""
    href = url if re.match(r"https?://", url or "") else "#"
    return f'<a{f" class={chr(34)}{cls}{chr(34)}" if cls else ""} href="{esc(href)}" target="_blank" rel="noopener">{label}</a>'


def short_date(iso):
    d = date.fromisoformat(iso[:10])
    return f"{d.day} {d:%b %Y}"


def number(n, digits=0):
    text = f"{n:,.{digits}f}"
    return text.rstrip("0").rstrip(".") if digits else text


def plural(n, word):
    return f"{number(n)} {word}{'' if n == 1 else 's'}"


def licence_url(codes):
    return "../index.html#licence=" + quote("|".join(codes), safe="")


def project_url(p):
    return "../" + p["page"] if p.get("page") else f"../projects/{p['id']}.html"


def map_url(p):
    return f"../index.html#project={p['id']}"


def stage(status, label):
    """common.js draws the symbol into data-mine."""
    return f'<span class="co-stage"><span class="mine-slot" data-mine="{esc(status)}"></span>{esc(label)}</span>'


def shorten(text, limit):
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) <= limit:
        return text
    end = text.rfind(". ", 0, limit) + 1
    return text[:end] if end > limit * 0.4 else text[:text.rfind(" ", 0, limit - 1)].rstrip(" ,;:") + "…"


def distance_km(a, b):
    la, lb = math.radians(a["lat"]), math.radians(b["lat"])
    h = math.sin((lb - la) / 2) ** 2 + math.cos(la) * math.cos(lb) * math.sin(math.radians(b["lon"] - a["lon"]) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


# ---------------- the page around the content ----------------
def frame(path, title, description, image, css, body, scripts, current=""):
    """The menu and footer come from companies.html, with links that work one folder down."""
    source = read("companies.html")
    header = re.search(r'<header class="site-nav">.*?</header>', source, re.S).group(0).replace(' aria-current="page"', "")
    footer = re.search(r'<footer class="site-footer">.*?</footer>', source, re.S).group(0)
    counter = re.search(r"<script data-goatcounter.*?</script>", source, re.S).group(0)
    if current:
        header = header.replace(f'<a href="{current}">', f'<a href="{current}" aria-current="page">')
    up = lambda html: re.sub(r'(href|src)="(?!https?:|//|#|mailto:)', r'\1="../', html)
    nl = "\n"
    return f"""<!DOCTYPE html>
<html lang="en">
<!-- Written by scripts/build_pages.py. Change the data files, not this page. -->
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{esc(title)} | Greenland Metals</title>
<meta name="description" content="{esc(description)}">
<link rel="canonical" href="{SITE}{path}">
<meta property="og:site_name" content="Greenland Metals">
<meta property="og:type" content="website">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(description)}">
<meta property="og:url" content="{SITE}{path}">
<meta property="og:image" content="{SITE}assets/img/share/{image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#192b35">
<link rel="icon" href="../assets/img/favicon.svg" type="image/svg+xml">
<link rel="preload" href="../assets/fonts/libre-franklin-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="../assets/vendor/leaflet/leaflet.css">
<link rel="stylesheet" href="../assets/css/site.css">
{nl.join(f'<link rel="stylesheet" href="../assets/css/{c}">' for c in css)}
</head>
<body>
{up(header)}

{body}

{up(footer)}

<script src="../assets/vendor/leaflet/leaflet.js"></script>
{nl.join(f'<script src="../assets/js/{s}"></script>' for s in ["common.js", "wheel-zoom.js", "map-limits.js", "site-map.js"] + scripts)}
{counter}
</body>
</html>
"""


# ---------------- licences, map and news, on both kinds of page ----------------
def licence_type(p):
    if re.search("oil", p["type"], re.I):
        return "Oil exploration"
    return {"exploitation": "Mining", "application": "Pending"}.get(p["kind"], "Exploration")


def licence_rank(p):
    return (p["kind"] != "exploitation", -float(p["area"] or 0))


def licence_table(licences):
    rows = "".join(
        f'<tr><td>{f"""<a href="{licence_url([p["code"]])}">{esc(p["code"])}</a>""" if p["code"] else "No number yet"}</td><td>{licence_type(p)}</td>'
        f'<td class="opt">{esc(p["owner"] or "–")}</td><td class="num">{number(float(p["area"] or 0))} km²</td><td class="num">{esc((p["expires"] or "–")[:4])}</td></tr>'
        for p in licences)
    return ('<table class="co-lic"><thead><tr><th>Licence</th><th>Type</th><th class="opt">Holder</th><th class="num">Area</th><th class="num">Expires</th></tr></thead>'
            f'<tbody>{rows}</tbody></table><div class="co-more" hidden><button type="button" class="btn small" data-all-lic></button></div>')


def small_map(label, licences, points):
    """site-map.js draws it from the licence register and these points."""
    data = {"licences": [p["code"] for p in licences if p["code"]], "points": [[p["lat"], p["lon"], p["name"]] for p in points if p.get("lat")]}
    return f'<div class="co-map" data-site-map="{esc(json.dumps(data, ensure_ascii=False))}" role="region" aria-label="{esc(label)}"></div>'


def register_note(d):
    return f'<p class="co-src">From the government licence register, last checked {short_date(d["checked"])}. <a href="../tracker.html">See recent changes</a></p>' if d["checked"] else ""


def news_note(a):
    n = a.get("note")
    return f'<p class="news-note"><b>Our note:</b> {esc(n["text"])} <a href="../{esc(n["link"])}">{esc(n["label"])}</a></p>' if n else ""


def news_list(items):
    return '<ul class="co-news">' + "".join(
        f'<li>{ext(a["url"], esc(a["title"]))}<div>{esc(a["source"])}, {short_date(a["date"])}</div>{news_note(a)}</li>' for a in items) + "</ul>"


def tidy(title):
    """The news index puts spaces around punctuation."""
    return re.sub(r" - (?=[a-z])", "-", re.sub(r"\(\s+", "(", re.sub(r"\s+([,.;:!?%)])", r"\1", title)))


def newest(articles):
    seen, out = set(), []
    for a in sorted(articles, key=lambda a: a["date"], reverse=True):
        key = re.sub("[^a-z0-9]", "", a["title"].lower())[:60]
        if a["url"] in seen or key in seen:
            continue
        seen.update((a["url"], key))
        out.append({**a, "title": tidy(a["title"])})
    return out[:MAX_NEWS]


# ---------------- company profiles ----------------
KIND = {"company": "Company", "partner": "Partner company", "register": "Register", "independent": ""}
KIND_NOTE = {"company": "the company's own statement", "partner": "a partner company's statement", "register": "government register", "independent": "independent site"}


def source_date(d):
    return "" if not d else f"{date.fromisoformat(d + '-15'):%b %Y}" if len(d) == 7 else short_date(d)


def source_link(s, label):
    return ext(s["url"], label) if re.match("https?:", s["url"]) else f'<a href="../{esc(s["url"])}">{label}</a>'


def cited(c, x):
    """A statement with its sources. The kind says whose statement it is."""
    marks = "; ".join(source_link(s, esc(", ".join(filter(None, [KIND[s["kind"]] or s["title"], source_date(s.get("date"))]))))
                      for s in (c["sources"][k] for k in x["src"]))
    end = "." if x["text"].endswith(".") else ""
    return f'{esc(x["text"].removesuffix("."))} <span class="cite">({marks})</span>{end}'


def licences_of(c, d):
    return sorted((p for p in d["licences"] if p["owner"] in c["owners"] or p["code"] in c.get("codes", [])), key=licence_rank)


def company_page(c, d):
    licences = licences_of(c, d)
    codes = [p["code"] for p in licences if p["code"]]
    area = sum(float(p["area"] or 0) for p in licences)
    pending = sum(p["kind"] == "application" for p in licences)
    own = [d["project"][i] for i in c["projects"]]
    match = re.compile(c["match"], re.I)
    news = newest(c["news"] + [a for a in d["news"] if match.search(a["title"])])
    email = c["email"][0] if c["email"] else None

    def project(p, name, url):
        return (f'<article class="co-proj">{stage(p["status"], STATUS[p["status"]])}<h3>{name}</h3><div class="muted small">{esc(p["region"])}</div>'
                f'<div class="facts-row">{esc(", ".join(p["commodities"][:4]))}</div><a href="{url}">Open on the map</a></article>')
    projects = "".join(project(p, f'<a href="{project_url(p)}">{esc(p["name"])}</a>', map_url(p)) for p in own) \
        + "".join(project(p, esc(p["name"]), licence_url([p["licence"]])) for p in c["extra"])
    row = lambda label, html: f"<div><dt>{esc(label)}</dt><dd>{html}</dd></div>"
    contact = "".join([row(l + " email", f'<a href="mailto:{esc(v)}">{esc(v)}</a>') for l, v in c["email"]]
                      + [row(l + " phone", f'<a href="tel:{re.sub("[^+0-9]", "", v)}">{esc(v)}</a>') for l, v in c["phone"]]
                      + [row(l, esc(v)) for l, v in c["address"]])
    links = [("Official website", c["website"]), ("Investor relations", c.get("ir")), ("Contact page", c.get("contactPage"))] + [(s["label"], s["url"]) for s in c["social"]]
    see_all = "it" if len(licences) == 1 else f"all {len(licences)}"
    nl = "\n"
    body = f"""<section class="page-hero co-hero"><div class="inner"><a class="co-back" href="../companies.html">All companies</a>
<h1>{esc(c["name"])}</h1><div class="co-hq">{esc(c["legal"])}, {esc(c["hq"])}</div>
<p class="lede">{esc(c["tagline"])}</p>
<div class="co-status">{stage(c["stage"], c["stageLabel"])}<span class="facts-row">{esc(", ".join(c["tickers"]) or "Private company")}</span></div>
<div class="actions">{ext(c["website"], "Visit website", "btn primary")}{ext(c["ir"], "Investor relations", "btn") if c.get("ir") else ""}{f'<a class="btn" href="mailto:{esc(email[1])}">Email the company</a>' if email else ""}</div></div></section>

<main class="container co-layout">
<div class="co-main">
<section><h2>About</h2><p>{" ".join(cited(c, x) for x in c["about"])}</p>
<ul class="co-facts">{"".join(f"<li>{cited(c, x)}</li>" for x in c["facts"])}</ul>
<p class="co-src">“Company” marks the company's own statements. We checked that the source says this, not that it is correct.</p></section>
<section><h2>Projects in Greenland</h2><div class="co-projects">{projects}</div></section>
<section><h2>Licences</h2><p>{f"{plural(len(licences), 'licence')} covering about {number(area)} km²{f', including {pending} still listed as pending' if pending else ''}." if licences else "No active licence is listed for this company in the current register snapshot. The marker shows its project."}</p>
{small_map(f"Map of {c['name']} licences", licences, own + c["extra"])}
{licence_table(licences) if licences else ""}
{f'<div class="co-more"><a class="btn small" href="{licence_url(codes)}">See {see_all} on the mineral map</a></div>' if codes else ""}
{register_note(d)}{f'<p class="co-src">{cited(c, c["ownerNote"])}</p>' if c.get("ownerNote") else ""}</section>
<section><h2>Latest news</h2>{news_list(news) if news else "<p>No recent headlines.</p>"}</section>
<section><h2>Sources</h2><ul class="co-sources">{"".join(f'<li>{source_link(s, esc(s["title"]))}<div>{esc(", ".join(filter(None, [source_date(s.get("date")), KIND_NOTE[s["kind"]]])))}</div></li>' for s in c["sources"].values())}</ul>
<p class="co-src">Last checked {short_date(d["sourcesChecked"])}.</p></section>
</div>
<aside class="co-side" aria-label="Contact and links">
<div class="co-panel"><h2>Contact</h2><dl class="co-contact">{contact}</dl>
<p class="co-src">Checked {short_date(d["contactsChecked"])} against {ext(c["contactSource"], esc(c.get("contactSourceLabel") or "the company's own published details"))}.</p></div>
<div class="co-panel"><h2>Useful links</h2><ul class="co-links">{"".join(f"<li>{ext(u, esc(l))}</li>" for l, u in links if u)}</ul></div>
</aside>
</main>"""
    return frame(f"company/{c['id']}.html", f"{c['name']}: Greenland projects, licences and contacts", c["tagline"], "companies.jpg",
                 ["companies.css"], re.sub(r"\n+", nl, body), ["companies.js"], current="companies.html")


def directory(d):
    """The rows of the table on companies.html. companies.js filters them by data-stage and data-text."""
    rows = []
    for c in d["companies"]:
        text = " ".join([c["name"], c["legal"], *c["tickers"], c["tagline"], *(x["text"] for x in c["about"]), *(f'{p["name"]} {p["region"]} {" ".join(p["commodities"])}' for p in c["extra"])])
        quick = ext(c["website"], "Website") + (ext(c["ir"], "Investors") if c.get("ir") else "") + (f'<a href="mailto:{esc(c["email"][0][1])}">Email</a>' if c["email"] else "")
        rows.append(f"""<tr data-stage="{esc(c["stage"])}" data-text="{esc(text.lower())}">
<th scope="row"><a href="company/{c["id"]}.html">{esc(c["name"])}</a><span class="co-hq">{esc(c["hq"])}</span></th>
<td>{stage(c["stage"], c["stageLabel"])}</td>
<td>{esc(c["tagline"])}</td>
<td class="co-tick">{"<br>".join(map(esc, c["tickers"][:2])) or "Private company"}</td>
<td class="num co-n">{len(licences_of(c, d)) or "–"}</td>
<td class="co-quick">{quick}</td></tr>""")
    return "\n".join(rows)


# ---------------- project pages ----------------
def tonnage(t):
    if isinstance(t, list):
        return f"{number(t[0], 3)} to {number(t[1], 3)} Mt"
    return f"{number(round(t * 1e6))} t" if t < 1 and len(str(t)) > 3 else f"{number(t, 3)} Mt"


ESTIMATE_KIND = {"current": "Resource", "reserve": "Reserve", "stopped": "Resource, project stopped", "historic": "Older estimate, no reporting code"}


def estimate(e, table):
    rows = "".join(
        f'<tr><td class="rs-class">{f"{esc(r[3])}, {esc(r[0].lower())}" if len(r) > 3 and r[3] else esc(r[0])}</td><td class="num rs-t">{tonnage(r[1])}</td>'
        + "".join(f'<td class="num" data-label="{esc(col)}">{esc(g) or "–"}</td>' for g, col in zip(r[2], table["cols"])) + "</tr>"
        for r in e["rows"])
    cols = "".join(f'<th scope="col" class="num">{esc(c)}</th>' for c in table["cols"])
    more = ", ".join(ext(s["url"], esc(s["title"])) for s in e.get("more", []))
    return f"""<h3>{ESTIMATE_KIND[table["list"]]}: {esc(e["name"])}, {esc(e["date"])}</h3>
<table class="data pr-est"><thead><tr><th scope="col">Class</th><th scope="col" class="num">Tonnage</th>{cols}</tr></thead><tbody>{rows}</tbody></table>
<p class="note">Reported by {esc(e["holder"])}. Code: {esc(e["code"])}. Cut-off: {esc(e["cutoff"])}. Source: {ext(e["source"]["url"], esc(e["source"]["title"]))}{f". Also: {more}" if more else ""}.{f" {esc(e['note'])}" if e.get("note") else ""}</p>"""


def production_chart(c):
    """Columns drawn in HTML, so the text keeps its size on a phone. The table under it has the same figures."""
    years = [y for g in c["groups"] for y in g["years"]]
    top = max(y[3] for y in years)
    total = lambda rows, i: sum(y[i] for y in rows)
    groups = "".join(
        f'<div class="pr-group" style="flex-grow:{len(g["years"])}"><div class="pr-cols">'
        + "".join(f'<div><b>{number(oz)}</b><i style="height:{oz / top * 100:.1f}%"></i><span>{year}</span></div>' for year, _, _, oz in g["years"])
        + f'</div><p>Processed in {esc(g["place"])}<br>{number(total(g["years"], 3))} oz</p></div>' for g in c["groups"])
    rows = "".join(f'<tr><th scope="row">{year}</th><td>{esc(g["place"])}</td><td class="num">{number(t)}</td><td class="num">{grade:.2f}</td><td class="num">{number(oz)}</td></tr>'
                   for g in c["groups"] for year, t, grade, oz in g["years"])
    return f"""<figure class="pr-chart"><h3>{esc(c["title"])}</h3><p class="pr-unit">{esc(c["unit"])}</p>
<div class="pr-plot" role="img" aria-label="Column chart of the gold recovered each year. The table below has the figures.">{groups}</div></figure>
<details class="pr-figures"><summary>Show the figures as a table</summary>
<table class="data"><thead><tr><th scope="col">Year</th><th scope="col">Processed in</th><th scope="col" class="num">Ore, dry t</th><th scope="col" class="num">Gold, g/t</th><th scope="col" class="num">Recovered, oz</th></tr></thead>
<tbody>{rows}<tr class="sum"><th scope="row">Total</th><td></td><td class="num">{number(total(years, 1))}</td><td class="num"></td><td class="num">{number(total(years, 3))}</td></tr></tbody></table></details>
{"".join(f'<p class="note">{esc(n)}</p>' for n in c["notes"])}"""


def history(h):
    events = "".join(f'<li><time datetime="{esc(when)}">{esc(when)}</time><div>{esc(text)}</div></li>' for when, text in h["events"])
    return f"""<ol class="p-time">{events}</ol>
{production_chart(h["production"]) if h.get("production") else ""}
<p class="note">Source: {ext(h["source"]["url"], esc(h["source"]["title"]))}.</p>"""


def periods(p):
    return ", ".join(f"{'c. ' if a < 1800 else ''}{a}" if a == b else f"{'c. ' if a < 1800 else ''}{a} to {b or 'today'}" for a, b in p["periods"])


def photo(i):
    licence = ext(i["licenseUrl"], esc(i["license"])) if i.get("licenseUrl") else esc(i["license"])
    extra = "".join(f", {esc(i[k])}" for k in ("date", "held") if i.get(k))
    return f"""<figure class="pr-photo"><img src="../assets/img/photos/{esc(i["file"])}" alt="{esc(i["alt"])}" loading="lazy">
<figcaption>{esc(i["alt"])} <span class="credit">{esc(i.get("kind") or "Photo")}: {ext(i["source"], esc(i["author"]))}{extra}. {licence}.</span></figcaption></figure>"""


def plain(s):
    """Lower case without accents or punctuation, so "Disko–Nuussuaq" and "Disko-Nuussuaq" are the same."""
    letters = "".join(ch for ch in unicodedata.normalize("NFD", s.lower()) if not unicodedata.combining(ch))
    return re.sub(r"\W+", " ", letters).strip()


def project_news(p, d):
    """The news page tags stories by company as well, so here the title has to name the project."""
    name = plain(short_name(p["name"]))
    return newest([a for a in d["news"] if p["id"] in a.get("projects", []) and name in plain(a["title"])])


def project_page(p, d):
    licences = sorted((x for x in d["licences"] if x["code"] in p.get("licenceCodes", [])), key=licence_rank)
    company = next((c for c in d["companies"] if p["id"] in c["projects"]), None)
    site = d["occurrences"].get(p.get("geusId"))
    short = short_name(p["name"])
    estimates = [(e, t) for t in d["tables"] for e in t["estimates"] if e.get("project") == p["id"]]

    facts = [("Status", stage(p["status"], STATUS[p["status"]])), ("Commodities", esc(", ".join(p["commodities"]))), ("Location", esc(p["region"])),
             ("Coordinates", f'{abs(p["lat"]):.3f}°N, {abs(p["lon"]):.3f}°W{" (approximate)" if p.get("approx") else ""}')]
    if p["operator"]:
        facts.append(("Company", esc(p["operator"]) + (f'<br><a href="../company/{company["id"]}.html">{esc(company["name"])}: profile and contacts</a>' if company else "")))
    if len(licences) == 1:
        x = licences[0]
        facts.append(("Licence", f'<a href="{licence_url([x["code"]])}">{esc(x["code"])}</a>, {licence_type(x).lower()}, held by {esc(x["owner"])}' + (f' until {long_date(x["expires"])}' if x["expires"] else "")))
    elif licences:
        facts.append(("Licences", f'<a href="#licences">{len(licences)} licences</a>'))
    elif p["licence"]:
        facts.append(("Licence", esc(p["licence"])))
    if p["periods"]:
        facts.append(("Years active", esc(periods(p))))
    if p.get("planned"):
        facts.append(("Planned start", esc(p["planned"].get("note") or p["planned"]["year"])))
    if site:
        facts.append(("GEUS class", f'<a href="../sources.html#terms">{esc(SIGNIFICANCE[site["s"]])}</a>' + (f', {esc(site["m"][0].lower() + site["m"][1:] if site["m"][1:2].islower() else site["m"])}' if site.get("m") else "")))

    record = dict(d["details"].get(str(p.get("geusId")), {}).get("text", []))
    parts = [(k, record[k]) for k in GEUS_PARTS if record.get(k)] or [(k, record[k]) for k in ["Description"] if record.get(k)]
    near = sorted(((distance_km(p, x), x) for x in d["projects"] if x is not p), key=lambda t: t[0])[:MAX_NEAR]
    news = project_news(p, d)
    refs = [d["references"][r] | {"id": r} for r in p.get("refs", []) if r in d["references"]]

    sections = [("facts", "Key facts", f'<ul class="co-facts">{"".join(f"<li>{esc(f)}</li>" for f in p["facts"])}</ul>' if p["facts"] else "")]
    sections.append(("history", "History", history(p["history"]) if p.get("history") else ""))
    sections.append(("resources", "Resource estimates", "\n".join(estimate(e, t) for e, t in estimates)
                     + '\n<p class="note"><a href="../resources.html">Compare with other deposits</a>. <a href="../sources.html#terms">What resource and reserve mean</a>.</p>' if estimates else ""))
    sections.append(("licences", "Licences", f'{licence_table(licences)}\n{register_note(d)}' if licences else ""))
    sections.append(("geology", "Geology", '<dl class="pr-geo">' + "".join(f"<div><dt>{esc(k)}</dt><dd>{esc(shorten(v, QUOTE_LENGTH))}</dd></div>" for k, v in parts)
                     + f'</dl>\n<p class="note">Quoted from the {ext("https://data.geus.dk/greenlanddb/webresources/mineral-resources/geolfeatureid/" + str(p["geusId"]), "GEUS record of this site")}, the Geological Survey of Denmark and Greenland.'
                     + f' Long entries are cut. The <a href="{map_url(p)}">map</a> has the full record.</p>' if parts else ""))
    sections.append(("news", "In the news", news_list(news) if news else ""))
    sections.append(("nearby", "Closest mines and projects", '<ul class="pr-near">' + "".join(
        f'<li><a href="{project_url(x)}">{esc(x["name"])}</a><span>{number(km)} km</span><div>{esc(STATUS[x["status"]])}. {esc(", ".join(x["commodities"][:3]))}</div></li>' for km, x in near) + "</ul>"))
    sections.append(("sources", "Sources", '<ul class="co-sources">' + "".join(f'<li>{ext(s["url"], esc(s["title"]))}</li>' for s in p["sources"])
                     + "".join(f'<li><a href="../sources.html#ref-{esc(r["id"])}">{esc(r["short"])}</a>, in the bibliography</li>' for r in refs)
                     + f'</ul>\n<p class="note">Project details last updated {long_date(p.get("updated") or d["projectsUpdated"])}. Found an error? <a href="../contact.html?topic=correction">Send a correction</a>.</p>'))
    html = "\n".join(f'<section id="{i}"><div class="container p-side"><h2>{h}</h2><div class="p-text">{b}</div></div></section>' for i, h, b in sections if b)

    body = f"""<main>
<div class="container p-open pr-open">
<div class="p-intro"><h1>{esc(p["name"])}</h1>{f'<p class="p-local">{esc(p["local"])}</p>' if p.get("local") else ""}
<p class="lede">{esc(p["summary"])}</p>
<dl class="p-facts">{"".join(f"<div><dt>{k}</dt><dd>{v}</dd></div>" for k, v in facts)}</dl>
<div class="pr-actions"><a class="btn primary" href="{map_url(p)}">Open on the mineral map</a><a class="btn" href="../report.html?lat={p["lat"]}&amp;lon={p["lon"]}">Report on this area</a></div></div>
<div class="pr-side">{small_map(f"Map of {short}", licences, [p])}{photo(d["images"][p["photo"]]) if p.get("photo") else ""}</div>
</div>
{html}
</main>"""
    title = p["name"] if "Greenland" in p["name"] else p["name"] + ", Greenland"
    return frame(f"projects/{p['id']}.html", title, shorten(p["summary"], 160), "map.jpg", ["companies.css", "deposit.css", "projects.css"], body, ["companies.js"])


# ---------------- everything ----------------
def gather():
    companies, projects, tables = load("companies.json"), load("projects.json"), load("resources.json")
    return {
        "companies": companies["companies"], "contactsChecked": companies["checked"], "sourcesChecked": companies["sourcesChecked"],
        "projects": projects["projects"], "project": {p["id"]: p for p in projects["projects"]}, "projectsUpdated": projects["updated"],
        "tables": tables["tables"], "news": load("news.json")["articles"], "images": load("images.json"), "references": load("references.json"),
        "licences": [f["properties"] for f in load("licences.geojson")["features"]], "checked": load("licence-tracker.json").get("checked"),
        "occurrences": {o["id"]: o for o in load("occurrences.json")}, "details": load("occurrence-details.json"),
    }


def between(html, mark, text):
    new, n = re.subn(rf"(<!-- build:{mark} -->).*?(<!-- /build:{mark} -->)", lambda m: f"{m[1]}\n{text}\n{m[2]}", html, flags=re.S)
    if n != 1:
        raise ValueError(f"expected one build:{mark} mark, found {n}")
    return new


def build():
    """Every generated file, as {path: text}."""
    d = gather()
    pages = {f"projects/{p['id']}.html": project_page(p, d) for p in d["projects"] if not p.get("page")}
    pages |= {f"company/{c['id']}.html": company_page(c, d) for c in d["companies"]}
    kept = [l for l in read("sitemap.xml").splitlines() if "<loc>" in l and not re.search(rf"<loc>{SITE}(company/|projects/|company\.html)", l)]
    urls = kept + [f"  <url><loc>{SITE}{path}</loc></url>" for path in pages]
    pages["sitemap.xml"] = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + "\n".join(urls) + "\n</urlset>\n"
    pages["companies.html"] = between(read("companies.html"), "companies", directory(d))
    return pages


def main():
    pages = build()
    for path, text in pages.items():
        write(path, text)
    for folder in ("projects", "company"):          # pages whose entry has gone
        for name in os.listdir(os.path.join(ROOT, folder)):
            if f"{folder}/{name}" not in pages:
                os.remove(os.path.join(ROOT, folder, name))
                print("removed", f"{folder}/{name}")


if __name__ == "__main__":
    main()
