#!/usr/bin/env python3
"""
Build data/news.json: the headline feed for the "Greenland Mining in the News" page.

Sources
  * GDELT 2.0 DOC API (free, global news index, no key needed)
  * Publisher RSS feeds listed in FEEDS (headline + link only)
  * Mining Weekly's Greenland topic page (headline, date + link only)
  * The hand-checked company news in data/companies.json

Notes in data/news-notes.json, keyed by story address, are copied onto their stories.

Every run merges new headlines into the existing file, so the archive grows over
time (kept to MAX_DAYS / MAX_ITEMS). Standard library only.

    python3 scripts/update_news.py              # run from the site root
    python3 scripts/update_news.py --days 90    # how far back GDELT should look

Schedule it (GitHub Actions workflow included, or cron on your host) every few hours.
Headlines and links belong to their publishers; the page only links out to them.
"""
import argparse
import datetime as dt
import email.utils
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "news.json")
UA = "Mozilla/5.0 (compatible; GreenlandMetalsNewsBot/1.0)"
MAX_ITEMS = 600
MAX_DAYS = 400

GDELT = "https://api.gdeltproject.org/api/v2/doc/doc"
GDELT_QUERIES = [
    'greenland (mining OR mine OR miner OR minerals OR "rare earth" OR "rare earths" OR "critical minerals")',
    'greenland (uranium OR graphite OR gold OR zinc OR molybdenum OR titanium OR anorthosite OR ruby)',
    # Greenland-focused companies and projects: their headlines often leave out the word "Greenland"
    # (two queries, because GDELT refuses long ones)
    '(Tanbreez OR Kvanefjeld OR Nalunaq OR Amaroq OR Malmbjerg OR Skaergaard OR Sarfartoq OR Amitsoq OR GreenRoc OR Dalaroo)',
    '("Critical Metals Corp" OR "Energy Transition Minerals" OR "Greenland Resources" OR "Greenland Mines" OR "Eclipse Metals" OR "GreenX Metals")',
]

FEEDS = [
    "https://www.mining.com/feed/",
]
MINING_WEEKLY = "https://www.miningweekly.com"
MINING_WEEKLY_TOPIC = MINING_WEEKLY + "/topic/greenland"

# ---------------------------------------------------------------- relevance + topics
MINING_WORDS = r"(min(e|es|ing|er|ers|eral|erals)|rare.earths?|critical.(raw.)?materials?|critical.minerals?|uranium|graphite|gold|zinc|lead|molybdenum|titanium|ilmenite|nickel|copper|lithium|ruby|rubies|gem|gems|gemstones?|anorthosite|deposit|ore|drill(ing)?|exploration|resources?|metals?|lithium|platinum|palladium|germanium|gallium|cryolite|natural.resources)"
PROJECT_KEYS = {
    "tanbreez": r"tanbreez|kringlerne|killavaat",
    "kvanefjeld": r"kvanefjeld|kuannersuit|energy transition minerals|greenland minerals a/s",
    "nalunaq": r"nalunaq",
    "black-angel": r"black angel|maarmorilik",
    "malmbjerg": r"malmbjerg|greenland resources inc|greenland resources\b",
    "amitsoq": r"amitsoq|greenroc",
    "skaergaard": r"skaergaard|sk\u00e6rg\u00e5rd",
    "sarfartoq": r"sarfartoq",
    "dundas": r"dundas|80 mile",
    "disko": r"disko|nuussuaq",
    "white-mountain": r"white mountain|qaqortorsuaq|lumina sustainable",
    "gam-anorthosite": r"greenland anorthosite mining|anortech",
    "citronen": r"citronen|ironbark",
    "aappaluttoq": r"aappaluttoq|greenland ruby",
    "isua": r"\bisua\b",
}
COMPANY_KEYS = r"amaroq|critical metals|energy transition minerals|greenland resources|greenland mines|greenroc|80 mile|lumina|bluejay|kobold|tanbreez mining|eclipse metals|gr\u00f8nnedal|gronnedal|dalaroo|pulsar helium|brunswick exploration|greenx"
TOPICS = [
    ("rare-earths", r"rare.earths?|\bree\b|neodymium|dysprosium|terbium|tanbreez|kvanefjeld|sarfartoq|magnet"),
    ("gold-precious", r"\bgold\b|nalunaq|palladium|platinum|\bpgm\b|silver|ruby|rubies|gem"),
    ("critical-minerals", r"critical.(raw.)?(minerals?|materials?|metals?)|graphite|molybdenum|titanium|germanium|gallium|zinc|nickel|lithium|supply.chain|battery"),
    ("uranium", r"uranium|nuclear|radioactive"),
    ("geopolitics", r"trump|united states|\bu\.s\.|\bus\b|washington|china|chinese|denmark|danish|\beu\b|european union|europe|\bnato\b|security|annex|\bdeals?\b|agreement|white house|landry|\bvance\b|arctic strategy"),
    ("policy", r"licen[cs]e|permit|approv|government|minister|naalakkersuisut|inatsisartut|\blaws?\b|\bban(s|ned|ning)?\b|arbitration|\bcourt|regulat|royalt|election|parliament"),
    ("companies", COMPANY_KEYS + r"|shares|stock|investor|financing|funding|acquisition|acquire|\bipo\b|offtake|feasibility|drilling|results|resource estimate"),
    ("environment", r"environment|climate|\bice\b|melting|communit|indigenous|inuit|protest|pollution|fjord|consultation|hearing"),
]


def relevant(title, desc=""):
    t = (title + " " + desc).lower()
    if any(re.search(p, t) for p in PROJECT_KEYS.values()):
        return True
    # Eclipse, Dalaroo and GreenX also work in other countries, so their name alone is not enough
    # "^": Eastport, Apex and Core Critical Metals Corp. are unrelated companies
    if re.search(r"gr\u00f8nnedal|gronnedal|blue lagoon|eleonore north|pulsar helium|amaroq|greenroc|greenland mines|greenland resources|\bcrml\b|^critical metals corp", t):
        return True
    if re.search(r"greenland|gr\u00f8nland|kalaallit", t) and re.search(MINING_WORDS, t):
        return True
    return False


def classify(title, desc=""):
    t = (title + " " + desc).lower()
    topics = [k for k, p in TOPICS if re.search(p, t)]
    projects = [k for k, p in PROJECT_KEYS.items() if re.search(p, t)]
    return topics or ["general"], projects


# ---------------------------------------------------------------- fetching
def get(url, timeout=40):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def gdelt(query, days):
    params = {
        "query": query + " sourcelang:english",
        "mode": "artlist", "format": "json", "maxrecords": "250",
        "sort": "datedesc", "timespan": f"{days}d",
    }
    url = GDELT + "?" + urllib.parse.urlencode(params)
    raw = ""
    for attempt in range(4):
        try:
            raw = get(url, timeout=60).decode("utf-8", "replace").strip()
            if raw.startswith("{"):
                break
        except urllib.error.HTTPError as e:
            if e.code != 429 or attempt == 3:
                raise
        time.sleep(20 * (attempt + 1))  # rate limited: back off and retry
    if not raw.startswith("{"):
        raise RuntimeError(raw[:160])
    data = json.loads(raw)
    out = []
    for a in data.get("articles", []):
        try:
            d = dt.datetime.strptime(a["seendate"], "%Y%m%dT%H%M%SZ").replace(tzinfo=dt.timezone.utc)
        except Exception:
            continue
        out.append({
            "title": clean_title(a.get("title", "")),
            "url": a.get("url", ""),
            "source": a.get("domain", ""),
            "date": d.isoformat().replace("+00:00", "Z"),
            "image": real_picture(a.get("socialimage")),
            "country": a.get("sourcecountry", ""),
            "via": "gdelt",
        })
    return out


def real_picture(url):
    """Drops GlobeNewswire's tracking pixel, which GDELT reports as the story's picture."""
    return "" if not url or "globenewswire.com/newsroom/ti?" in url else url


def rss(url):
    root = ET.fromstring(get(url))
    out = []
    items = root.findall(".//item") or root.findall(".//{http://www.w3.org/2005/Atom}entry")
    for it in items:
        def tx(tag):
            el = it.find(tag)
            return (el.text or "").strip() if el is not None and el.text else ""
        title = tx("title") or tx("{http://www.w3.org/2005/Atom}title")
        link = tx("link")
        if not link:
            le = it.find("{http://www.w3.org/2005/Atom}link")
            link = le.get("href", "") if le is not None else ""
        date = tx("pubDate") or tx("{http://www.w3.org/2005/Atom}updated") or tx("{http://www.w3.org/2005/Atom}published")
        desc = re.sub(r"<[^>]+>", " ", html.unescape(tx("description")))[:400]
        try:
            d = email.utils.parsedate_to_datetime(date)
        except Exception:
            try:
                d = dt.datetime.fromisoformat(date.replace("Z", "+00:00"))
            except Exception:
                continue
        if d.tzinfo is None:
            d = d.replace(tzinfo=dt.timezone.utc)
        img = ""
        for el in it.iter():
            if el.tag.endswith("content") or el.tag.endswith("thumbnail"):
                if el.get("url") and re.search(r"\.(jpe?g|png|webp)", el.get("url"), re.I):
                    img = el.get("url"); break
        out.append({
            "title": clean_title(title), "url": link,
            "source": urllib.parse.urlparse(link).netloc.replace("www.", ""),
            "date": d.astimezone(dt.timezone.utc).isoformat().replace("+00:00", "Z"),
            "image": img, "desc": desc.strip(), "via": "rss",
        })
    return out


def mining_weekly():
    """Headlines, dates and links from Mining Weekly's Greenland topic page."""
    page = get(MINING_WEEKLY_TOPIC).decode("utf-8", "replace")
    out = []
    for m in re.finditer(r'<a\s[^>]*?class="card-title[^>]*?href="\s*(/article/[^"\s]+)\s*"[^>]*>(.*?)</a>(.*?)(?=class="card-title|\Z)', page, re.S):
        link, title, rest = m.groups()
        day = re.search(r"(\d{1,2})(?:st|nd|rd|th) ([A-Z][a-z]+ \d{4})", rest)
        if not day:
            continue
        d = dt.datetime.strptime(" ".join(day.groups()), "%d %B %Y")
        out.append({
            "title": clean_title(re.sub(r"<[^>]+>", " ", title)), "url": MINING_WEEKLY + link,
            "source": "miningweekly.com", "date": d.strftime("%Y-%m-%dT08:00:00Z"), "image": "", "via": "page",
        })
    if not out:
        raise RuntimeError("no articles found, the page layout may have changed")
    return out


def company_news():
    """The company announcements shown on the company profiles."""
    with open(os.path.join(ROOT, "data", "companies.json"), encoding="utf-8") as fh:
        companies = json.load(fh)["companies"]
    out = []
    for c in companies:
        for n in c.get("news", []):
            named = re.search(re.escape(c["name"]) + "|" + c["match"], n["title"], re.I)
            out.append({
                "title": n["title"] if named else f"{c['name']}: {n['title']}", "url": n["url"],
                "source": urllib.parse.urlparse(n["url"]).netloc.replace("www.", ""),
                "date": n["date"] + "T12:00:00Z", "image": "", "company": c["id"],
            })
    return out


def clean_title(t):
    t = html.unescape(t or "").strip()
    t = re.sub(r"\s+", " ", t)
    t = re.sub(r"\b([A-Z]) \. ([A-Z]) \.", r"\1.\2.", t)          # GDELT: "U . S ." -> "U.S."
    t = re.sub(r"\s+([,.:;!?%)\]])", r"\1", t)
    t = re.sub(r"([(\[$])\s+", r"\1", t)
    t = re.sub(r"(\d), (\d{3})\b", r"\1,\2", t)
    t = re.sub(r"\s+'\s*s\b", "'s", t)
    t = re.sub(r"\s+[|\u2013\u2014-]\s+[^|\u2013\u2014-]{2,40}$", "", t) if len(t) > 60 else t  # drop " | Site Name"
    return t


def norm_key(title):
    return re.sub(r"[^a-z0-9]+", " ", title.lower()).strip()[:90]


# ---------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=90)
    ap.add_argument("--no-rss", action="store_true")
    ap.add_argument("--no-gdelt", action="store_true")
    a = ap.parse_args()

    existing = []
    if os.path.exists(OUT):
        try:
            with open(OUT, encoding="utf-8") as fh:
                existing = json.load(fh).get("articles", [])
        except Exception:
            existing = []

    fresh, errors = [], []
    seed = os.path.join(ROOT, "data", "news-seed.json")  # hand-picked key headlines, always kept
    if os.path.exists(seed):
        with open(seed, encoding="utf-8") as fh:
            for x in json.load(fh):
                x["key"] = True
                fresh.append(x)
    try:
        fresh += company_news()
    except Exception as e:
        errors.append(f"company news: {e}")
    # GDELT often turns requests away. Start with a different query each run so none is always last.
    order = list(range(len(GDELT_QUERIES)))
    turn = dt.datetime.now(dt.timezone.utc).hour // 3 % len(order)
    for n, i in enumerate([] if a.no_gdelt else order[turn:] + order[:turn]):
        q = GDELT_QUERIES[i]
        if n:
            time.sleep(20)  # GDELT asks for at most one request every 5 s
        try:
            got = gdelt(q, a.days)
            print(f"gdelt q{i}: {len(got)}", file=sys.stderr)
            fresh += got
        except Exception as e:
            errors.append(f"gdelt q{i}: {e}")
    if not a.no_rss:
        try:
            got = mining_weekly()
            print(f"mining weekly: {len(got)}", file=sys.stderr)
            fresh += got
        except Exception as e:
            errors.append(f"mining weekly: {e}")
        for f in FEEDS:
            try:
                got = rss(f)
                print(f"rss {f}: {len(got)}", file=sys.stderr)
                fresh += got
            except Exception as e:
                errors.append(f"rss {f}: {e}")
    for e in errors:
        print("warn:", e, file=sys.stderr)

    by_url, by_title = {}, {}
    now = dt.datetime.now(dt.timezone.utc)
    for art in existing + fresh:
        if not art.get("url") or not art.get("title"):
            continue
        if not art["url"].startswith(("https://", "http://")):
            continue
        if not art.get("key") and not art.get("company") and not relevant(art["title"], art.get("desc", "")):
            continue
        try:
            d = dt.datetime.fromisoformat(art["date"].replace("Z", "+00:00"))
        except Exception:
            continue
        if ((now - d).days > MAX_DAYS and not art.get("key")) or d > now + dt.timedelta(days=1):
            continue
        topics, projects = classify(art["title"], art.get("desc", ""))
        if art.get("company") and "companies" not in topics:
            topics = [t for t in topics if t != "general"] + ["companies"]
        art["topics"], art["projects"] = topics, projects
        key = norm_key(art["title"])
        prev = by_url.get(art["url"]) or by_title.get(key)
        if prev:
            if art.get("key"):
                prev["key"] = True
            # keep earliest date, fill in a missing image, count syndication
            if not prev.get("image") and art.get("image"):
                prev["image"] = art["image"]
            if art["source"] != prev["source"]:
                also = set(prev.get("also", [])) | {art["source"]}
                prev["also"] = sorted(also - {prev["source"]})[:6]
            continue
        by_url[art["url"]] = art
        by_title[key] = art

    arts = sorted(by_url.values(), key=lambda x: x["date"], reverse=True)[:MAX_ITEMS]
    with open(os.path.join(ROOT, "data", "news-notes.json"), encoding="utf-8") as fh:
        notes = json.load(fh)
    for x in arts:
        x.pop("via", None)
        x.pop("note", None)
        if x["url"] in notes:
            x["note"] = notes[x["url"]]
        if "desc" in x and not x["desc"]:
            x.pop("desc")
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump({"updated": now.isoformat().replace("+00:00", "Z"), "count": len(arts),
                   "articles": arts}, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"wrote {len(arts)} articles ({len(fresh)} fetched, {len(errors)} source errors)", file=sys.stderr)
    # exit non-zero only if every source failed AND we had nothing before
    if not fresh and not existing:
        sys.exit(1)


if __name__ == "__main__":
    main()
