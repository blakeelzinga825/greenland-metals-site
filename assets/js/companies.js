/* Greenland Metals: company directory (companies.html) and profile (company.html?id=…) */
(function () {
  "use strict";
  const { STATUS, mineSvg, esc, safeUrl, fmt, getJSON } = window.GM;
  const DATA = "data/";
  const $ = id => document.getElementById(id);
  const profileUrl = c => "company.html?id=" + encodeURIComponent(c.id);
  const licUrl = codes => "index.html#licence=" + encodeURIComponent(codes.join("|"));
  const stage = (key, label) => `<span class="co-stage">${mineSvg(key, 20)}${esc(label)}</span>`;
  const ext = (url, label, cls) => `<a${cls ? ` class="${cls}"` : ""} href="${esc(safeUrl(url))}" target="_blank" rel="noopener">${label}</a>`;
  const fmtDate = d => new Date(d + (d.length === 10 ? "T12:00:00Z" : "")).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

  const tidy = t => t.replace(/\s+([,.;:!?%)])/g, "$1").replace(/\(\s+/g, "(").replace(/ - (?=[a-z])/g, "-");

  /* every statement in a profile names its sources by key; "kind" says whose statement it is */
  const KIND = { company: "Company", partner: "Partner company", register: "Register", independent: "" };
  const KIND_NOTE = { company: "the company's own statement", partner: "a partner company's statement", register: "government register", independent: "independent site" };
  const srcDate = d => !d ? "" : d.length === 7 ? new Date(d + "-15T12:00:00Z").toLocaleDateString("en-GB", { month: "short", year: "numeric" }) : fmtDate(d);
  const srcLink = (s, label) => /^https?:/.test(s.url) ? ext(s.url, label) : `<a href="${esc(s.url)}">${label}</a>`;
  const cited = c => x => `${esc(x.text.replace(/\.$/, ""))} <span class="cite">(${x.src.map(k => { const s = c.sources[k]; return srcLink(s, esc([KIND[s.kind] || s.title, srcDate(s.date)].filter(Boolean).join(", "))); }).join("; ")})</span>${x.text.endsWith(".") ? "." : ""}`;

  function licencesOf(c, gj) {
    const codes = c.codes || [];
    return gj.features.filter(f => c.owners.includes(f.properties.owner) || codes.includes(f.properties.code))
      .sort((a, b) => (a.properties.kind === "exploitation" ? 0 : 1) - (b.properties.kind === "exploitation" ? 0 : 1) || Number(b.properties.area) - Number(a.properties.area));
  }

  /* ---------------- directory ---------------- */
  function directory(data, lic) {
    const FILTERS = [["all", "All companies"], ["operating", "Producing"], ["development", "Mining licence"], ["advanced", "Exploring"], ["dormant", "Suspended"]];
    let filter = "all", q = "";
    const list = data.companies.map(c => ({ c, n: licencesOf(c, lic).length, text: JSON.stringify([c.name, c.legal, c.tickers, c.tagline, c.about.map(x => x.text), c.extra]).toLowerCase() }));
    function render() {
      $("co-filters").innerHTML = FILTERS.map(([k, l]) => `<button type="button" class="chip" data-f="${k}" aria-pressed="${k === filter}">${esc(l)} <span class="count">${k === "all" ? list.length : list.filter(x => x.c.stage === k).length}</span></button>`).join("");
      const shown = list.filter(x => (filter === "all" || x.c.stage === filter) && x.text.includes(q));
      $("co-grid").innerHTML = !shown.length ? `<p class="muted">No companies match. Try another name, mineral or ticker.</p>`
        : `<div class="wide"><table class="data co-table"><thead><tr><th scope="col">Company</th><th scope="col">Stage in Greenland</th><th scope="col">Holding</th><th scope="col">Listed on</th><th scope="col" class="num">Licences</th><th scope="col">Contact</th></tr></thead><tbody>${shown.map(({ c, n }) => `<tr>
        <th scope="row"><a href="${profileUrl(c)}">${esc(c.name)}</a><span class="co-hq">${esc(c.hq)}</span></th>
        <td>${stage(c.stage, c.stageLabel)}</td>
        <td>${esc(c.tagline)}</td>
        <td class="co-tick">${c.tickers.length ? c.tickers.slice(0, 2).map(esc).join("<br>") : "Private company"}</td>
        <td class="num co-n">${n || "–"}</td>
        <td class="co-quick">${ext(c.website, "Website")}${c.ir ? ext(c.ir, "Investors") : ""}${c.email[0] ? `<a href="mailto:${esc(c.email[0][1])}">Email</a>` : ""}</td></tr>`).join("")}</tbody></table></div>`;
    }
    $("co-filters").addEventListener("click", e => { const b = e.target.closest("[data-f]"); if (b) { filter = b.dataset.f; render(); } });
    $("co-q").addEventListener("input", e => { q = e.target.value.trim().toLowerCase(); render(); });
    render();
  }

  /* ---------------- profile ---------------- */
  function profile(data, lic, projects, news, registerChecked) {
    const c = data.companies.find(x => x.id === new URLSearchParams(location.search).get("id"));
    if (!c) {
      $("co-hero").innerHTML = `<a class="co-back" href="companies.html">All companies</a><h1>Company not found</h1><p class="lede">Pick a company from the full list.</p>`;
      return;
    }
    document.title = `${c.name}: Greenland projects, licences and contacts | Greenland Metals`;
    document.querySelector('meta[name="description"]').content = c.tagline;
    document.head.insertAdjacentHTML("beforeend", `<link rel="canonical" href="https://greenlandmetals.com/${profileUrl(c)}">`);
    const L_ = licencesOf(c, lic), codes = L_.map(f => f.properties.code).filter(Boolean);
    const km2 = Math.round(L_.reduce((s, f) => s + Number(f.properties.area || 0), 0));
    const pending = L_.filter(f => f.properties.kind === "application").length;
    const email = c.email[0];

    $("co-hero").innerHTML = `<a class="co-back" href="companies.html">All companies</a>
      <h1>${esc(c.name)}</h1><div class="co-hq">${esc(c.legal)}, ${esc(c.hq)}</div>
      <p class="lede">${esc(c.tagline)}</p>
      <div class="co-status">${stage(c.stage, c.stageLabel)}<span class="facts-row">${esc(c.tickers.join(", ") || "Private company")}</span></div>
      <div class="actions">${ext(c.website, "Visit website", "btn primary")}${c.ir ? ext(c.ir, "Investor relations", "btn") : ""}${email ? `<a class="btn" href="mailto:${esc(email[1])}">Email the company</a>` : ""}</div>`;

    const own = c.projects.map(id => projects.find(p => p.id === id)).filter(Boolean)
      .map(p => ({ ...p, url: "index.html#project=" + encodeURIComponent(p.id) }))
      .concat(c.extra.map(p => ({ ...p, url: licUrl([p.licence]) })));
    const re = new RegExp(c.match, "i"), seen = new Set();
    const items = c.news.concat(news.filter(a => re.test(a.title)).map(a => ({ date: a.date, title: tidy(a.title), source: a.source, url: a.url })))
      .filter(a => { const k = a.title.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 60); if (seen.has(a.url) || seen.has(k)) return false; seen.add(a.url); seen.add(k); return true; })
      .sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 5);

    $("co-main").innerHTML = `
      <section><h2>About</h2><p>${c.about.map(cited(c)).join(" ")}</p><ul class="co-facts">${c.facts.map(f => `<li>${cited(c)(f)}</li>`).join("")}</ul>
        <p class="co-src">“Company” marks the company's own statements. We checked that the source says this, not that it is correct.</p></section>
      <section><h2>Projects in Greenland</h2><div class="co-projects">${own.map(p => `<article class="co-proj">${stage(p.status, STATUS[p.status].label)}<h3>${esc(p.name)}</h3><div class="muted small">${esc(p.region)}</div>
        <div class="facts-row">${esc(p.commodities.slice(0, 4).join(", "))}</div>
        <a href="${p.url}">Open on the map</a></article>`).join("")}</div></section>
      <section><h2>Licences</h2>${L_.length ? `<p>${L_.length} licence${L_.length === 1 ? "" : "s"} covering about ${fmt(km2)} km²${pending ? `, including ${pending} still listed as pending` : ""}.</p>` : `<p>No active licence is listed for this company in the current register snapshot. The marker shows its project.</p>`}
        <div class="co-map" id="co-map" aria-label="Map of ${esc(c.name)} licences"></div>
        ${L_.length ? licenceTable(L_) : ""}
        ${L_.length ? `<div class="co-more"><a class="btn small" href="${licUrl(codes)}">See ${L_.length === 1 ? "it" : "all " + L_.length} on the mineral map</a></div>` : ""}
        ${registerChecked ? `<p class="co-src">From the government licence register, last checked ${esc(fmtDate(registerChecked))}. <a href="tracker.html">See recent changes</a></p>` : ""}
        ${c.ownerNote ? `<p class="co-src">${cited(c)(c.ownerNote)}</p>` : ""}</section>
      <section><h2>Latest news</h2>${items.length ? `<ul class="co-news">${items.map(a => `<li>${ext(a.url, esc(a.title))}<div>${esc(a.source)}, ${esc(fmtDate(a.date))}</div></li>`).join("")}</ul>` : `<p>No recent headlines.</p>`}</section>
      <section><h2>Sources</h2><ul class="co-sources">${Object.values(c.sources).map(s => `<li>${srcLink(s, esc(s.title))}<div>${esc([srcDate(s.date), KIND_NOTE[s.kind]].filter(Boolean).join(", "))}</div></li>`).join("")}</ul>
        <p class="co-src">Last checked ${esc(fmtDate(data.sourcesChecked))}.</p></section>`;

    const row = (label, html) => `<div><dt>${esc(label)}</dt><dd>${html}</dd></div>`;
    $("co-side").innerHTML = `<div class="co-panel"><h2>Contact</h2><dl class="co-contact">
        ${c.email.map(([l, v]) => row(l + " email", `<a href="mailto:${esc(v)}">${esc(v)}</a>`)).join("")}
        ${c.phone.map(([l, v]) => row(l + " phone", `<a href="tel:${esc(v.replace(/[^+\d]/g, ""))}">${esc(v)}</a>`)).join("")}
        ${c.address.map(([l, v]) => row(l, esc(v))).join("")}</dl>
        <p class="co-src">Checked ${esc(fmtDate(data.checked))} against ${ext(c.contactSource, esc(c.contactSourceLabel || "the company's own published details"))}.</p></div>
      <div class="co-panel"><h2>Useful links</h2><ul class="co-links">
        ${[["Official website", c.website], ["Investor relations", c.ir], ["Contact page", c.contactPage]].concat(c.social.map(s => [s.label, s.url])).filter(x => x[1]).map(([l, u]) => `<li>${ext(u, esc(l))}</li>`).join("")}</ul></div>`;

    miniMap(L_, own);
    const more = document.querySelector("[data-all-lic]");
    if (more) more.addEventListener("click", () => { document.querySelectorAll(".co-lic tr[hidden]").forEach(r => { r.hidden = false; }); more.remove(); });
  }

  function licenceTable(list) {
    const MAX = 6;
    return `<table class="co-lic"><thead><tr><th>Licence</th><th>Type</th><th class="opt">Holder</th><th class="num">Area</th><th class="num">Expires</th></tr></thead><tbody>${list.map((f, i) => {
      const p = f.properties, type = /oil/i.test(p.type) ? "Oil exploration" : p.kind === "exploitation" ? "Mining" : p.kind === "application" ? "Pending" : "Exploration";
      return `<tr${i >= MAX ? " hidden" : ""}><td><a href="${licUrl([p.code])}">${esc(p.code)}</a></td><td>${type}</td><td class="opt">${esc(p.owner || "–")}</td><td class="num">${fmt(Math.round(p.area))} km²</td><td class="num">${esc((p.expires || "–").slice(0, 4))}</td></tr>`;
    }).join("")}</tbody></table>${list.length > MAX ? `<div class="co-more"><button type="button" class="btn small" data-all-lic>Show ${list.length - MAX} more</button></div>` : ""}`;
  }

  function miniMap(list, own) {
    const map = L.map("co-map", { scrollWheelZoom: false, zoomSnap: 0.25, maxZoom: 13 }).setView([72, -40], 3);
    window.GM.wheelZoom(map, { pageScrolls: true });
    window.GM.limitMap(map, L.latLngBounds([59.2, -74], [83.8, -11]), { padding: [10, 10] });
    map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    map.createPane("landPane").style.zIndex = 300;
    getJSON(DATA + "basemap-dark.geojson").then(gj => L.geoJSON(gj, {
      renderer: L.canvas({ pane: "landPane", padding: 0.5 }), interactive: false,
      attribution: 'Coastline &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, ice: Natural Earth, GEUS',
      style: f => f.properties.id === "ice" ? { color: "#8fa5a9", weight: 0.7, fillOpacity: 1, fillColor: "#fbfcfb" } : { color: "#3a4a52", weight: 0.8, fillOpacity: 1, fillColor: "#d9d5c6" }
    }).addTo(map)).catch(console.error);
    const b = L.latLngBounds([]);
    if (list.length) {
      const g = L.geoJSON({ type: "FeatureCollection", features: list }, {
        style: f => f.properties.kind === "exploitation" ? { color: "#8a4522", weight: 2.5, fillOpacity: 0.3 } : { color: "#1f4c60", weight: 1.6, fillOpacity: 0.2 },
        onEachFeature: (f, l) => l.bindTooltip(esc(f.properties.code))
      }).addTo(map);
      b.extend(g.getBounds());
    }
    own.filter(p => p.lat).forEach(p => {
      L.circleMarker([p.lat, p.lon], { radius: 5, color: "#192b35", weight: 2.5, fillColor: "#f8faf9", fillOpacity: 1 }).bindTooltip(esc(p.name)).addTo(map);
      b.extend([p.lat, p.lon]);
    });
    map.fitBounds(b, { padding: [28, 28], maxZoom: 8.5 });
  }

  const isProfile = document.body.dataset.page === "profile";
  Promise.all([
    getJSON(DATA + "companies.json"),
    getJSON(DATA + "licences.geojson").catch(() => ({ features: [] })),
    isProfile ? getJSON(DATA + "projects.json") : { projects: [] },
    isProfile ? getJSON(DATA + "news.json").catch(() => ({ articles: [] })) : { articles: [] },
    isProfile ? getJSON(DATA + "licence-tracker.json").catch(() => ({})) : {}
  ]).then(([data, lic, pr, nw, tracker]) => isProfile ? profile(data, lic, pr.projects, nw.articles, tracker.checked) : directory(data, lic))
    .catch(err => { console.error(err); $(isProfile ? "co-main" : "co-grid").innerHTML = `<p class="muted">Sorry, the company data could not be loaded. Please refresh the page.</p>`; });
})();
