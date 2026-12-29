# Greenland Metals

A complete, static website for **greenlandmetals.com** with these pages:

| Page | File | What it does |
|---|---|---|
| **Mineral Map** | `index.html` | Interactive map of Greenland with all 1,276 official GEUS mineral occurrences (metals, minerals, gemstones, energy minerals, industrial rocks), 31 featured mines and projects (operating, licensed, advanced, suspended, historic), every current mining/exploration licence, GEUS mineral-potential zones, towns, search, filters, statistics, a "time travel" slider (1850–2030) and guided tours. |
| **In the News** | `news.html` | Auto-updating headline desk: topics (rare earths, critical minerals, gold & gems, uranium, geopolitics, licences, companies, environment), search, project tags that link to the map, coverage chart. |
| **Geology** | `geology.html` | Geological map, the ten provinces with ages and sources, a time scale, redrawn sections of Black Angel, Ilímaussaq and Skaergaard, and a table of 16 commodities. |
| **Gemstones** | `gemstones.html` | Ten gemstones and where they are found, stone art and craft, who may collect, how to apply, export, field safety and contacts, and the holders of small-scale licences (read from the licence register). In the menu. |
| **Training and careers** | `careers.html` | Routes into mining and geology: the mining school in Sisimiut, short courses, engineering and geology degrees, support, jobs and contacts. In the footer, not in the menu. Linked from the Companies, Geology and Gemstones pages. |
| **Deposit profiles** | `kvanefjeld.html` | One in-depth page per deposit: geology, resource, history, ownership, law, disputes and sources. New ones reuse `assets/css/deposit.css`. |
| **History** | `history.html` | A timeline from about 2500 BCE with citations and dated photographs, how licensing works, common questions. |
| **Project pages** | `projects/<id>.html` | One page for each mine or project without a deposit profile: facts, resource estimates, licence, geology, headlines and sources. Written by `scripts/build_pages.py` from the data files. |
| **Companies** | `companies.html`, `company/<id>.html` | Register of the companies, with a profile for each, written by the same script. Old `company.html?id=` links are sent on. |
| **Sources and methods** | `sources.html` | What occurrence, deposit, resource and reserve mean, how the data are processed, where published sources disagree, bibliography, photo credits. In the footer, not in the menu. |
| **Resource table** | `resources.html` | Published resource and reserve estimates side by side, with class, date, code, cut-off and source. Downloads as CSV. |
| **Area report** | `report.html?lat=…&lon=…&r=…` | One printable page about any spot: occurrences, projects and licences within 10 to 100 km, the rock province, GEUS assessments and the closest towns. Opened from the map (*Area report*) or by typing coordinates. Reads the same data files as the map, so it needs no upkeep of its own. |
| **Licence tracker** | `tracker.html` | Licences near their end date and what happened to them, a log of register changes (granted, extended, expired, new holder), and the stage and licence of every current project. |
| **Contact** | `contact.html` | Contact form delivered by Formspree (the form ID is in the form's `action`), plus a LinkedIn link. `?topic=advertise`, `domain`, `correction` or `company` preselects the subject. |

No database, no server-side code. The project pages, company profiles and company table are written by a script and saved in the repository, so search engines can read them without JavaScript. It runs on any static web host.

---

## 1. Put it online (recommended: GitHub Pages, free)

GitHub Pages hosts the site for free **and** runs the included robot that refreshes the news every 3 hours, the licence register daily and the GEUS map data weekly.

1. Create a free account at github.com and a new **public** repository, e.g. `greenlandmetals-site`.
2. Upload everything in this folder (including the hidden `.github` folder, `.nojekyll` and `CNAME`).
   *Easiest:* on the repository page click **Add file → Upload files** and drag the folder contents in.
3. In the repository go to **Settings → Pages**: Source = *Deploy from a branch*, Branch = `main`, folder `/ (root)`. Save.
4. In **Settings → Actions → General → Workflow permissions**, choose **Read and write permissions** (lets the robot save new headlines).
5. Go to the **Actions** tab, open *Update news and map data* and click **Run workflow** once to fill the news archive.
6. Point your domain at it (GoDaddy, since greenlandmetals.com is currently a GoDaddy parked page):
   - GoDaddy → My Products → greenlandmetals.com → **DNS**.
   - Remove the existing "Parked" `A` record(s) for `@`.
   - Add four `A` records for `@`: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`.
   - Add a `CNAME` record: name `www`, value `<your-github-username>.github.io`.
   - Back in GitHub **Settings → Pages**, enter `greenlandmetals.com` as the custom domain and tick **Enforce HTTPS** once it becomes available (can take up to an hour).

### Alternatives
* **Netlify / Cloudflare Pages:** drag-and-drop the folder. The site works immediately; for automatic news updates connect it to the GitHub repo above (the Action commits fresh data and the host redeploys).
* **GoDaddy hosting / cPanel / any web host:** upload the files to `public_html`. To keep headlines fresh, add a cron job: `cd /path/to/site && python3 scripts/update_news.py` every 3 hours (Python 3, no extra packages).
* **Wix / Squarespace / Shopify:** host this site as above (e.g. on `map.greenlandmetals.com`) and link to it, or embed a page with an `<iframe src="https://map.greenlandmetals.com/">`.

Even without any automation the news page still shows fresh stories: each visitor's browser checks the GDELT news index for the past week's headlines when the page opens.

---

## 2. Updating content

| What | Where |
|---|---|
| Featured mines/projects (text, status, facts, sources) | `data/projects.json` |
| Timeline events | `data/timeline.json` |
| Commodity table on the geology page | `data/minerals-guide.json`. An optional `page` links a row to more about it |
| Gemstones page | `gemstones.html`. Its site counts and licence holders update by themselves. Holder websites and phone numbers are in `data/small-scale-holders.json`. Recheck the rules, fee, forms and contacts at least once a year |
| Training and careers page | `careers.html`. Short courses are marked as finished after their date (`data-ends`). Replace them when the school publishes the next year, and recheck deadlines, support rules, vacancies and contacts at least once a year. If a project starts or stops mining, update its table, counts and map |
| Bibliography (a project, timeline entry or page cites an entry by its id) | `data/references.json` |
| Resource table | `data/resources.json`. Type figures from the source document, not from a summary or the GEUS database, which has errors. Update `checked`, and the matching facts in `data/projects.json` and `data/companies.json` |
| Company profiles | `data/companies.json`. Each statement in `about` and `facts` lists the keys of its `sources`. `kind` is `company` for the company's own statements, `independent` for news reports, `partner` or `register`. Update `sourcesChecked` after rechecking them |
| Deposit profiles | The page itself, e.g. `kvanefjeld.html`. Update the “Checked against sources” date with it. Its map is drawn by `scripts/build_deposit_map.py`, and `page` in `data/projects.json` links it from the map |
| Note under a headline | `data/news-notes.json`, keyed by the story's address. Then run `update_news.py` and `build_pages.py` |
| Guided map tours | `data/tours.json` |
| Geological provinces: text, colours (also used by both maps), linked projects | `data/geology-guide.json` |
| Hand-picked "key story" headlines (always kept) | `data/news-seed.json` |
| Google sitemap (add a line for every new page; project pages and company profiles are added by the script) | `sitemap.xml` |
| Menu and footer | Every page has its own copy. Project pages and company profiles take theirs from `companies.html` when `scripts/build_pages.py` runs |
| Photos, captions and photo credits | `data/images.json`, files in `assets/img/photos/` |
| Colours, fonts and shared styles | top of `assets/css/site.css` |
| Link preview pictures (1200 × 630) | `assets/img/share/` |
| News search terms and RSS feeds | top of `scripts/update_news.py` (`GDELT_QUERIES`, `FEEDS`) |

Project `status` values: `operating`, `development`, `advanced`, `dormant`, `historic`. A project's `licenceCodes` lists the licences covering it, which the tracker page looks up in the register. A project's optional `history` holds dated events and yearly production (year, ore in dry tonnes, grade in g/t, ounces), which its page shows as a timeline and a chart, and `updated` overrides the date shown on that page. A project's `geusId` links it to the official GEUS record so the geology and resource tables appear in its panel.

Refresh official data manually any time:

```bash
python3 scripts/build_geus_data.py     # GEUS occurrences, zones, towns
python3 scripts/update_licences.py     # licence register and tracker change log
python3 scripts/update_news.py         # headlines
```

After changing a `checked` date in `data/companies.json` or `data/resources.json`, run `python3 scripts/stamp_dates.py`. It writes the date into the page, so it shows without JavaScript. The update workflow also runs it.

After changing projects, companies, resources, photos or references, run `python3 scripts/build_pages.py` and commit the pages it writes in `projects/` and `company/`. Don't edit those pages by hand: the update workflow rewrites them.

The geology layers (`data/geology.geojson`) do not change over time. Rebuild them only to change the borders, with `scripts/build_geology_layers.py` (the extra Python packages are listed at the top of the file).

The map picture on the Geology page (`data/survey-map.svg`) is redrawn by those first two scripts, or by hand with `python3 scripts/build_survey_map.py`.

The tracker compares each check with the newest file in `data/licence-snapshots/`, so keep that folder. The GEUS server sometimes answers with the wrong layer; the script checks every reply and leaves the old data in place if it can't get a clean one. If more than 40% of licences disappear at once it stops, and `--force` accepts the result. Tests: `python3 -m unittest discover tests`.

To preview locally: `python3 -m http.server 8000` in this folder, then open http://localhost:8000 (opening the HTML file directly won't load the data).

Writing rules: call a site an occurrence, prospect or deposit as GEUS classes it. Use resource and reserve only for figures reported under a code such as JORC or CIM, and give the code and year. Cite the original publication. Commodity symbols and mine symbols are defined once, in `GROUPS` and `STATUS` in `assets/js/common.js`.

---

## 3. Data sources & credits

* **Mineral occurrences, mineral-potential tracts, licences, towns:** Geological Survey of Denmark and Greenland (GEUS), Greenland Mineral Resources Portal / Greenland Mineral Occurrence Map (GMOM), and the Government of Greenland licence register, via `data.geus.dk`. Keep the attribution on the map page.
* **Geological provinces:** simplified from the GEUS geological map of Greenland 1:500,000 (Kokfelt et al. 2013), with basement borders following Henriksen et al. 2009, GEUS Bulletin 18. **Ice cover:** Natural Earth 1:10m (public domain), adjusted where GEUS maps exposed rock.
* **Project information:** company announcements and news reports, cited on each project.
* **Headlines:** the GDELT Project DOC 2.0 API and publisher RSS feeds. Only titles and links are shown; every story links to its publisher.
* **Geology basemap (default):** drawn from `data/geology.geojson` and `data/basemap-dark.geojson`, with no outside tiles.
* **Map tiles:** Esri World Imagery / Topographic / Ocean basemaps. Esri basemaps require attribution and are subject to Esri's terms of use; for a commercial or high-traffic site, consider an Esri developer account, MapTiler or Stadia Maps (change the URLs at the top of `assets/js/map.js`).
* **Dark basemap:** `data/basemap-dark.geojson`, hosted with the site and built by `scripts/build_dark_basemap.py`. Coastline © OpenStreetMap contributors, under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/); keep the attribution on the map page. Ice and distant land: Natural Earth (public domain) and GEUS.
* **Libraries & fonts (bundled):** Leaflet 1.9.4 (BSD-2), Besley and Libre Franklin (SIL Open Font License).
* **Photos:** Wikimedia Commons. Each one keeps its author and licence in `data/images.json` and shows them in its caption. Several licences require this, so keep the credits.

The site is educational and not investment advice. Project statuses were current as of December 2026; review `data/projects.json` periodically.
