/* Area report (report.html?lat=…&lon=…&r=…): everything the site's data hold about one spot, on one printable page */
(function () {
  "use strict";
  const { GROUPS, SIGNIFICANCE, STATUS, esc, safeUrl, fmt, shapeSvg, mineSvg, shortName, getJSON } = window.GM;
  const $ = id => document.getElementById(id);
  const RADII = [10, 25, 50, 100], ROWS = 25, OUTSIDE_KM = 150, EARTH_KM = 6371;
  /* GEUS still lists Ivittuut as a town, but nobody has lived there since the mine closed */
  const EMPTY_TOWNS = ["Ivittuut"];
  const longDate = d => new Date(d.length === 10 ? d + "T12:00:00Z" : d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const link = (url, title) => `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener">${esc(title)}</a>`;
  const plural = (n, one, many) => `${fmt(n)} ${n === 1 ? one : many || one + "s"}`;
  const km = d => d < 10 ? `${d.toFixed(1)} km` : `${fmt(Math.round(d))} km`;
  const coord = (lat, lon) => `${lat.toFixed(3)}°N, ${Math.abs(lon).toFixed(3)}°W`;

  /* ---------------- geometry: a flat map in km, centred on the spot, true in distance and direction from it ---------------- */
  function projector(lat0, lon0) {
    const rad = Math.PI / 180, s0 = Math.sin(lat0 * rad), c0 = Math.cos(lat0 * rad);
    return ([lon, lat]) => {
      const s = Math.sin(lat * rad), c = Math.cos(lat * rad), dl = (lon - lon0) * rad;
      const cos = Math.max(-1, Math.min(1, s0 * s + c0 * c * Math.cos(dl))), a = Math.acos(cos);
      const k = EARTH_KM * (a < 1e-9 ? 1 : a / Math.sin(a) || 0);
      return [k * c * Math.sin(dl), k * (c0 * s - s0 * c * Math.cos(dl))];
    };
  }
  const polygons = g => g.type === "MultiPolygon" ? g.coordinates : [g.coordinates];
  const flat = (g, project) => polygons(g).map(rings => rings.map(ring => ring.map(project)));
  /* how far the spot (0,0) is from a shape in the flat map: 0 inside it */
  function distanceTo(polys) {
    let best = Infinity;
    for (const rings of polys) {
      let inside = false;
      for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [ax, ay] = ring[j], [bx, by] = ring[i], dx = bx - ax, dy = by - ay;
        if ((ay > 0) !== (by > 0) && 0 < ax - ay * dx / dy) inside = !inside;
        const len = dx * dx + dy * dy, t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
        best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
      }
      if (inside) return 0;
    }
    return best;
  }
  /* cut a ring to the square -h..h, one side at a time */
  function clip(ring, h) {
    for (const [axis, sign] of [[0, 1], [0, -1], [1, 1], [1, -1]]) {
      const out = [], inside = p => p[axis] * sign <= h;
      ring.forEach((b, i) => {
        const a = ring[(i || ring.length) - 1];
        if (inside(a) !== inside(b)) {
          const t = (sign * h - a[axis]) / (b[axis] - a[axis]);
          out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
        }
        if (inside(b)) out.push(b);
      });
      ring = out;
      if (!ring.length) break;
    }
    return ring;
  }
  const POINTS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
  const bearing = ([x, y]) => POINTS[Math.round(((Math.atan2(x, y) * 180 / Math.PI + 360) % 360) / 45) % 8];

  const INITIALS = Object.fromEntries(POINTS.map(w => [w, w.split("-").map(x => x[0].toUpperCase()).join("")]));

  /* ---------------- collect ---------------- */
  function collect(data, lat, lon, r) {
    const project = projector(lat, lon);
    const at = (x, y) => { const p = project([x, y]); return { p, d: Math.hypot(p[0], p[1]) }; };
    const shapes = fc => fc.features.map(f => { const polys = flat(f.geometry, project); return { ...f.properties, polys, d: distanceTo(polys) }; });
    const near = list => list.filter(x => x.d <= r).sort((a, b) => a.d - b.d);

    const geology = shapes(data.geology), guide = new Map(data.guide.provinces.map(p => [p.id, p]));
    const provinces = geology.filter(g => guide.has(g.id)).map(g => ({ ...g, info: guide.get(g.id) })).sort((a, b) => a.d - b.d);
    const licences = new Map();
    near(shapes(data.licences)).forEach(l => { const key = l.code || l.owner + l.applied; if (!licences.has(key)) licences.set(key, { ...l, polys: [...l.polys] }); else licences.get(key).polys.push(...l.polys); });
    const towns = data.towns.features.filter(f => /^Town/.test(f.properties.type) && !EMPTY_TOWNS.includes(f.properties.name))
      .map(f => ({ name: f.properties.name, ...at(...f.geometry.coordinates) })).sort((a, b) => a.d - b.d);
    return {
      lat, lon, r, project, geology, provinces, towns,
      ice: geology.some(g => g.id === "ice" && g.d === 0),
      outside: Math.min(...geology.map(g => g.d)) > OUTSIDE_KM,
      sites: near(data.occ.map(o => ({ ...o, ...at(o.lon, o.lat) }))).map((o, i) => ({ ...o, no: i + 1 })),
      projects: near(data.projects.projects.map(p => ({ ...p, ...at(p.lon, p.lat) }))),
      licences: [...licences.values()],
      tracts: shapes(data.tracts).filter(t => t.d === 0)
    };
  }

  /* ---------------- the map ---------------- */
  const LICENCES = {
    exploitation: { label: "Mining", color: "#8a4522", width: 2.2, fill: 0.25 },
    exploration: { label: "Exploration", color: "#192b35", width: 1.2, fill: 0.05, dash: "5 3" },
    "small-scale": { label: "Small-scale", color: "#8c2350", width: 1.6, fill: 0.2 },
    application: { label: "Pending application", color: "#505c5e", width: 1.4, fill: 0.05, dash: "2 4" }
  };
  const licenceType = l => (/oil/i.test(l.type) ? "Oil exploration" : /SAND/.test(l.type) ? "Sand extraction, pending" : LICENCES[l.kind].label);

  function drawMap(a, land, size) {
    const half = a.r * 1.14, k = size / 2 / half, X = x => size / 2 + x * k, Y = y => size / 2 - y * k;
    const path = polys => polys.flat().map(ring => clip(ring, half * 1.05)).filter(q => q.length > 2)
      .map(q => "M" + q.map(p => `${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join("L") + "Z").join("");
    const shape = (polys, attrs) => { const d = path(polys); return d ? `<path d="${d}" fill-rule="evenodd" ${attrs}/>` : ""; };
    const place = (svg, p, s) => svg.replace("<svg ", `<svg x="${(X(p[0]) - s / 2).toFixed(1)}" y="${(Y(p[1]) - s / 2).toFixed(1)}" `);

    /* labels go beside their symbol wherever there is room, the important ones first */
    const taken = [], labels = [];
    const free = b => b[0] > 3 && b[1] > 3 && b[2] < size - 3 && b[3] < size - 3 && !taken.some(t => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]);
    function label(text, p, gap, font, cls, must) {
      const x = X(p[0]), y = Y(p[1]), w = text.length * font * 0.56, h = font;
      const spots = gap ? [[x + gap, y - h / 2], [x - gap - w, y - h / 2], [x - w / 2, y - gap - h], [x - w / 2, y + gap]] : [[x - w / 2, y - h / 2]];
      const s = spots.find(([l, t]) => free([l, t, l + w, t + h])) || (must && spots[0]);
      if (!s) return;
      taken.push([s[0], s[1], s[0] + w, s[1] + h]);
      labels.push(`<text class="${cls}" x="${(s[0] + w / 2).toFixed(1)}" y="${(s[1] + h * 0.82).toFixed(1)}" font-size="${font}">${esc(text)}</text>`);
    }
    const symbol = o => SIGNIFICANCE[o.s].r * 1.9 + 3;
    taken.push([0, size - 34, 34 + a.r * k, size], [size - 34, 0, size, 48]);
    a.projects.forEach(p => { const x = X(p.p[0]), y = Y(p.p[1]); taken.push([x - 11, y - 11, x + 11, y + 11]); });
    a.projects.forEach(p => label(shortName(p.name), p.p, 14, 13, "ar-l-project"));
    a.towns.filter(t => Math.max(Math.abs(t.p[0]), Math.abs(t.p[1])) < half).forEach(t => label(t.name, t.p, 7, 13, "ar-l-town", true));
    if (a.sites.length <= 150) a.sites.forEach(o => { const x = X(o.p[0]), y = Y(o.p[1]), s = symbol(o) / 2 - 1; taken.push([x - s, y - s, x + s, y + s]); });
    listed(a, false).forEach(o => label(String(o.no), o.p, symbol(o) / 2 + 2, 11, "ar-l-no"));
    a.licences.forEach(l => {
      const q = l.polys.map(rings => clip(rings[0], half)).filter(c => c.length > 2).flat();
      if (l.code && q.length) label(l.code, [0, 1].map(i => (Math.min(...q.map(p => p[i])) + Math.max(...q.map(p => p[i]))) / 2), 0, 11, "ar-l-licence");
    });

    const bar = { 10: 5, 25: 10, 50: 20, 100: 50 }[a.r];
    return `<svg class="ar-map" viewBox="0 0 ${size} ${size}" role="img" aria-label="Map of the area within ${a.r} km of ${coord(a.lat, a.lon)}">
      <rect width="${size}" height="${size}" fill="#d8e0df"/>
      ${shape(land, `fill="#d9d5c6" stroke="#3a4a52" stroke-width=".8"`)}
      ${a.provinces.map(g => shape(g.polys, `fill="${esc(g.info.color)}" stroke="#6d6a5c" stroke-width=".4"`)).join("")}
      ${a.geology.filter(g => g.id === "ice").map(g => shape(g.polys, `fill="#fbfcfb" stroke="#8fa5a9" stroke-width=".7"`)).join("")}
      ${a.licences.map(l => { const s = LICENCES[l.kind]; return shape(l.polys, `fill="${s.color}" fill-opacity="${s.fill}" stroke="${s.color}" stroke-width="${s.width}"${s.dash ? ` stroke-dasharray="${s.dash}"` : ""}`); }).join("")}
      <circle cx="${size / 2}" cy="${size / 2}" r="${a.r * k}" fill="none" stroke="#8a4522" stroke-width="1.6"/>
      ${[...a.sites].reverse().map(o => { const g = GROUPS[o.g], s = symbol(o); return `<a href="index.html#site=${o.id}"><title>${o.no}. ${esc(o.n)}</title>${place(shapeSvg(g.shape, g.color, s), o.p, s)}</a>`; }).join("")}
      ${a.projects.map(p => `<a href="index.html#project=${encodeURIComponent(p.id)}"><title>${esc(p.name)}</title>${place(mineSvg(p.status, 22), p.p, 22)}</a>`).join("")}
      ${a.towns.map(t => Math.max(Math.abs(t.p[0]), Math.abs(t.p[1])) < half ? `<rect x="${X(t.p[0]) - 3.5}" y="${Y(t.p[1]) - 3.5}" width="7" height="7" fill="#fff" stroke="#192b35" stroke-width="1.6"/>` : "").join("")}
      <path d="M${size / 2 - 11} ${size / 2}h22M${size / 2} ${size / 2 - 11}v22" stroke="#fff" stroke-width="5"/><path d="M${size / 2 - 10} ${size / 2}h20M${size / 2} ${size / 2 - 10}v20" stroke="#8a4522" stroke-width="2.4"/>
      ${labels.join("")}
      <path d="M12 ${size - 17}v5h${bar * k}v-5" fill="none" stroke="#192b35" stroke-width="1.6"/><text class="ar-l-town" x="${12 + bar * k / 2}" y="${size - 17}" font-size="12">${bar} km</text>
      <path d="M${size - 18} 12l6 16l-6 -4l-6 4z" fill="#192b35"/><text class="ar-l-town" x="${size - 18}" y="42" font-size="13">N</text>
      <rect x=".5" y=".5" width="${size - 1}" height="${size - 1}" fill="none" stroke="#192b35"/></svg>`;
  }

  /* ---------------- the text ---------------- */
  /* the closest sites, and every one GEUS ranks as a prospect or higher */
  const listed = (a, all) => a.sites.filter((o, i) => all || i < ROWS || SIGNIFICANCE[o.s].rank >= SIGNIFICANCE.prospect.rank);
  const and = list => list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}` : list.join("");
  function tally(sites) {
    return and(Object.entries(SIGNIFICANCE).map(([k, c]) => [sites.filter(o => o.s === k).length, c.label.toLowerCase()]).filter(([n]) => n).map(([n, w]) => plural(n, w)));
  }
  function rockHtml(a) {
    const here = a.provinces.filter(p => p.d === 0), next = a.provinces[0];
    const about = p => `<b>${esc(p.info.name)}</b>. ${esc(p.info.rocks)}. ${esc(p.info.age)}.`;
    if (a.ice) return `Covered by ice, so the rock here is not mapped. The closest mapped province is ${km(next.d)} away: ${about(next)}`;
    if (here.length) return here.map(about).join("<br>");
    return `The spot falls in water or on ground our simplified map leaves out. The closest mapped province is ${km(next.d)} away: ${about(next)}`;
  }
  function holder(l, companies) {
    const c = companies.find(x => x.owners.includes(l.owner) || (x.codes || []).includes(l.code));
    return c ? `<a href="company.html?id=${encodeURIComponent(c.id)}">${esc(l.owner || c.legal)}</a>` : esc(l.owner || "Not named");
  }
  const licenceLink = l => l.code ? `<a href="index.html#licence=${encodeURIComponent(l.code)}">${esc(l.code)}</a>` : "No number yet";

  const figure = n => n == null || n === "" ? "Not given" : esc(n);

  function siteRows(a, all) {
    return listed(a, all).map(o => `<tr><td class="ar-no">${o.no}</td><th scope="row"><a href="index.html#site=${o.id}">${esc(o.n)}</a></th><td>${esc(SIGNIFICANCE[o.s].label)}</td>
      <td class="ar-com">${shapeSvg(GROUPS[o.g].shape, GROUPS[o.g].color, 14)}<span>${esc(o.c.join(", "))}</span></td><td>${esc(o.m || "Not given")}</td><td class="num">${km(o.d)}${o.d < 0.05 ? "" : " " + INITIALS[bearing(o.p)]}</td></tr>`).join("");
  }
  function quote(a, details) {
    const WANTED = ["Geological setting", "Description", "Host rocks"];
    for (const o of a.sites) {
      const text = (details[o.id] || {}).text || [], hit = WANTED.map(w => text.find(t => t[0] === w)).find(Boolean);
      if (!hit) continue;
      let t = hit[1].replace(/\s+/g, " ").trim();
      if (t.length > 700) t = t.slice(0, Math.max(t.lastIndexOf(". ", 700) + 1, 0) || t.lastIndexOf(" ", 700)) + " […]";
      return `<h3>From the closest described site</h3><blockquote class="ar-quote"><p>${esc(t)}</p><footer>GEUS on <a href="index.html#site=${o.id}">${esc(o.n)}</a>, ${km(o.d)} from the spot (“${esc(hit[0])}”).</footer></blockquote>`;
    }
    return "";
  }

  function render(a, data) {
    const companies = data.companies.companies, town = a.towns[0], here = a.licences.filter(l => l.d === 0);
    const held = here.filter(l => l.kind !== "application"), active = a.licences.filter(l => l.kind !== "application"), pending = a.licences.length - active.length;
    const checked = longDate(data.tracker.checked), snapshot = longDate(data.meta.geusSnapshot);
    const count = (n, one, many) => n ? plural(n, one, many) : `no ${many || one + "s"}`, first = t => t[0].toUpperCase() + t.slice(1);
    $("ar-lede").textContent = first(`${count(a.sites.length, "mineral occurrence")}, ${count(a.projects.length, "mine or project", "mines or projects")} and ${count(active.length, "active licence")} lie within ${a.r} km of this spot.`) + ` The closest town is ${town.name}, ${km(town.d)} to the ${bearing(town.p)}.`;
    $("ar-meta").innerHTML = `<b>${coord(a.lat, a.lon)}</b>, radius ${a.r} km. Made ${longDate(new Date().toISOString())} on greenlandmetals.com.`;

    const resources = p => {
      const e = data.resources.tables.flatMap(t => t.estimates).find(x => x.project === p.id || (p.page && (x.page || "").startsWith(p.page)));
      return e ? `<a href="resources.html#${esc(e.id)}">Published estimates of its size</a>` : "";
    };
    const types = new Map();
    a.sites.forEach(o => { if (o.m && o.m !== "Not classified") types.set(o.m, (types.get(o.m) || 0) + 1); });
    const top = [...types].sort((x, y) => y[1] - x[1]).slice(0, 4).map(([t, n]) => `${t.toLowerCase()} (${n})`);

    $("ar-body").innerHTML = `
    <section class="ar-top"><div class="container ar-cols">
      <figure><div id="ar-map"></div>
        <figcaption>The circle marks ${a.r} km. Numbers match the list of occurrences; some are left out where sites crowd together. Background colours show rock provinces, white is ice, and ${a.licences.length ? "outlines are licences" : "no licence outline falls in this area"}. <a href="index.html#at=${a.lat},${a.lon}">Open the full map here</a>. <span class="credit">Coastline © ${link("https://www.openstreetmap.org/copyright", "OpenStreetMap contributors")}, geology: GEUS, simplified, ice: Natural Earth and GEUS.</span></figcaption></figure>
      <div><h2>At this spot</h2><dl class="ar-facts">
        <dt>Rock</dt><dd>${rockHtml(a)}</dd>
        <dt>Licence</dt><dd>${held.length ? held.map(l => `<b>${licenceLink(l)}</b>, ${esc(licenceType(l).toLowerCase())}, held by ${holder(l, companies)}${l.expires ? ` until ${longDate(l.expires)}` : ""}.`).join("<br>") : "No active licence on the register covers this spot. That does not mean the ground is available."}${here.length > held.length ? `<br>${plural(here.length - held.length, "pending application")} also ${here.length - held.length === 1 ? "covers" : "cover"} it.` : ""}</dd>
        <dt>GEUS assessments</dt><dd>${a.tracts.length ? `Inside ${plural(a.tracts.length, "area")} that GEUS assessed for undiscovered deposits. <a href="#assessments">See below</a>.` : "Not inside an area that GEUS assessed for undiscovered deposits."}</dd>
        <dt>Closest towns</dt><dd>${a.towns.slice(0, 2).map(t => `${esc(t.name)}, ${km(t.d)} ${bearing(t.p)}`).join("<br>")}<br><span class="muted small">In a straight line. Smaller settlements may be closer.</span></dd>
      </dl></div></div></section>

    <section><div class="container"><h2>Mines and projects</h2>
      ${a.projects.length ? `<div class="ar-projects">${a.projects.map(p => `<article><h3>${mineSvg(p.status, 22)}<a href="index.html#project=${encodeURIComponent(p.id)}">${esc(p.name)}</a></h3>
        <p class="muted small">${esc(STATUS[p.status].label)}, ${esc(p.commodities.slice(0, 4).join(", "))}. ${km(p.d)} ${bearing(p.p)}${p.approx ? ", position approximate" : ""}.</p>
        <p>${esc(p.summary)}</p>${[p.page ? `<a href="${esc(p.page)}">Full deposit profile</a>` : "", resources(p)].filter(Boolean).map(x => `<p class="small">${x}</p>`).join("")}</article>`).join("")}</div>` : `<p class="intro">None of the ${data.projects.projects.length} mines and projects described on this site lies within ${a.r} km.</p>`}</div></section>

    <section><div class="container"><h2>Licences</h2>
      ${a.licences.length ? `<p class="intro">Every licence whose area reaches within ${a.r} km${pending ? `, with ${plural(pending, "pending application")}` : ""}. Distance is to the closest edge.</p>
      <div class="wide"><table class="data ar-licences"><thead><tr><th scope="col">Licence</th><th scope="col">Type</th><th scope="col">Holder</th><th scope="col">Area</th><th scope="col">End date</th><th scope="col" class="num">Distance</th></tr></thead><tbody>${a.licences.map(l => `<tr><th scope="row">${licenceLink(l)}</th><td>${esc(licenceType(l))}</td><td>${holder(l, companies)}</td><td data-label="Area">${Number(l.area) ? `${fmt(Number(Number(l.area).toFixed(Number(l.area) < 10 ? 1 : 0)))} km²` : "Not given"}</td><td data-label="Ends">${l.expires ? longDate(l.expires) : "Not given"}</td><td class="num"${l.d ? ` data-label="Distance"` : ""}>${l.d === 0 ? "Covers the spot" : km(l.d)}</td></tr>`).join("")}</tbody></table></div>
      <p class="ar-note">Licences can be renewed or extended, so a date that has passed does not prove that a licence has ended. <a href="tracker.html">Recent changes</a></p>` : `<p class="intro">No active licence or pending application on the register reaches within ${a.r} km.</p>`}</div></section>

    <section><div class="container"><h2>Recorded mineral occurrences</h2>
      ${a.sites.length ? `<p class="intro">${tally(a.sites)}, as GEUS classes them. Most records are places where a mineral was seen, not deposits. <a href="sources.html#terms">What the classes mean</a>.${top.length ? ` Most common deposit types: ${esc(top.join(", "))}.` : ""}</p>
      <div class="wide"><table class="data ar-sites"><thead><tr><th scope="col">No.</th><th scope="col">Site</th><th scope="col">Class</th><th scope="col">Commodities</th><th scope="col">Deposit type</th><th scope="col" class="num">Distance</th></tr></thead><tbody id="ar-sites">${siteRows(a, false)}</tbody></table></div>
      ${listed(a, false).length < a.sites.length ? `<p class="ar-note" id="ar-more">Showing the closest ${ROWS} and every prospect, deposit and mine, ${listed(a, false).length} of ${a.sites.length} in all. <button type="button" class="linkbtn">Show all</button></p>` : ""}
      <div id="ar-quote"></div>` : `<p class="intro">GEUS has no occurrence on record within ${a.r} km. Much of Greenland has not been explored in detail, so this does not show that nothing is there.</p>`}</div></section>

    ${a.tracts.length ? `<section id="assessments"><div class="container"><h2>GEUS assessments</h2>
      <p class="intro">Expert panels marked areas whose geology could hold deposits of a given type, and estimated how many are still undiscovered in each. These are estimates for the whole area, not discoveries at this spot, and they can be below one.</p>
      <div class="wide"><table class="data ar-tracts"><thead><tr><th scope="col">Assessed for</th><th scope="col">Deposit type</th><th scope="col">Area</th><th scope="col" class="num">Known</th><th scope="col" class="num">Undiscovered, estimated</th><th scope="col">Source</th></tr></thead><tbody>${a.tracts.map(t => `<tr><th scope="row">${esc(t.workshop)}</th><td>${esc(t.type || "Not given")}</td><td data-label="Area">${esc(t.tract)}</td><td class="num" data-label="Known">${figure(t.known)}</td><td class="num" data-label="Undiscovered, estimated">${figure(t.undiscovered)}</td><td>${t.report ? link(t.report, `GEUS workshop, ${t.year}`) : `GEUS workshop, ${esc(t.year)}`}</td></tr>`).join("")}</tbody></table></div></div></section>` : ""}

    <section><div class="container ar-end"><div><h2>Sources</h2><ul>
        <li><b>Occurrences:</b> GEUS, Greenland Mineral Occurrence Map, copied ${snapshot}.</li>
        <li><b>Licences:</b> Government of Greenland register, through the GEUS portal, checked ${checked}.</li>
        <li><b>Rock:</b> ${data.guide.sources.map(s => link(s.url, s.title)).join(" and ")}. ${esc(data.guide.note)}</li>
        <li><b>Towns:</b> GEUS place list.</li>
        ${a.projects.length ? `<li><b>Mines and projects:</b> sources are listed with each one on the <a href="index.html">map</a>. Last reviewed ${longDate(data.projects.updated)}.</li>` : ""}
      </ul></div>
      <div><h2>What this report does not check</h2><ul>
        <li>Whether you can get a licence here. Protected areas, areas closed to applications and other restrictions are not shown.</li>
        <li>Harbours, airports, roads, sea ice or permission to enter.</li>
        <li>Whether any mineral here could be mined.</li>
      </ul><p>Ask the ${link("https://govmin.gl/", "Mineral Resources Authority")} before you act on this. For information only, not investment advice. <a href="contact.html?topic=correction">Send a correction</a>.</p></div></div></section>`;

    $("ar-map").innerHTML = drawMap(a, flat(data.land, a.project), Math.min(640, Math.max(320, $("ar-map").clientWidth)));
    const more = $("ar-more");
    if (more) more.querySelector("button").addEventListener("click", () => { $("ar-sites").innerHTML = siteRows(a, true); more.remove(); });
    if (a.sites.length) getJSON("data/occurrence-details.json").then(d => { $("ar-quote").innerHTML = quote(a, d); }).catch(console.error);
  }

  /* ---------------- buttons ---------------- */
  function csv(a) {
    const cell = v => /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
    const rows = a.sites.map(o => [o.no, o.n, SIGNIFICANCE[o.s].label, GROUPS[o.g].label, o.c.join("; "), o.m || "", o.lat, o.lon, o.d.toFixed(2), bearing(o.p), `https://greenlandmetals.com/index.html#site=${o.id}`]);
    return "\ufeff" + [["No.", "Site", "GEUS class", "Commodity group", "Commodities", "Deposit type", "Latitude", "Longitude", "Distance (km)", "Direction", "Link"], ...rows].map(r => r.map(cell).join(",")).join("\r\n");
  }
  function wire(a) {
    $("ar-actions").hidden = false;
    $("ar-print").addEventListener("click", () => window.print());
    $("ar-csv").disabled = !a.sites.length;
    $("ar-csv").addEventListener("click", () => {
      const el = document.createElement("a");
      el.href = URL.createObjectURL(new Blob([csv(a)], { type: "text/csv;charset=utf-8" }));
      el.download = `greenland-area-${a.lat}N-${Math.abs(a.lon)}W-${a.r}km.csv`;
      el.click();
      setTimeout(() => URL.revokeObjectURL(el.href), 1000);
    });
    const copy = $("ar-copy");
    copy.addEventListener("click", () => (navigator.clipboard ? navigator.clipboard.writeText(location.href) : Promise.reject()).then(() => { copy.textContent = "Link copied"; }, () => { copy.textContent = "Copy failed"; }));
  }

  /* ---------------- the form: decimal degrees, or degrees, minutes and seconds ---------------- */
  function degrees(text) {
    const n = (text.match(/\d+(?:[.,]\d+)?/g) || []).map(x => Number(x.replace(",", ".")));
    return n.length && n.length < 4 && !n.slice(1).some(x => x >= 60) ? n[0] + (n[1] || 0) / 60 + (n[2] || 0) / 3600 : NaN;
  }
  const inGreenland = (lat, lon) => lat >= 59 && lat <= 84 && lon <= -10 && lon >= -75;
  function fail(text) { $("ar-error").textContent = text; $("ar-error").hidden = false; }
  const RANGE = "Greenland lies between 59 and 84°N, and between 10 and 75°W. Check the coordinates and try again.";
  function submit() {
    const lat = degrees($("ar-lat").value), lon = -degrees($("ar-lon").value);
    if (/s/i.test($("ar-lat").value) || /e/i.test($("ar-lon").value) || !inGreenland(lat, lon)) return fail(RANGE);
    location.search = `?lat=${+lat.toFixed(4)}&lon=${+lon.toFixed(4)}&r=${$("ar-r").value}`;
  }
  $("ar-form").addEventListener("submit", e => { e.preventDefault(); submit(); });

  const query = new URLSearchParams(location.search);
  if (!query.has("lat") || !query.has("lon")) return;
  const lat = parseFloat(query.get("lat")), lon = parseFloat(query.get("lon")), r = RADII.includes(Number(query.get("r"))) ? Number(query.get("r")) : 25;
  $("ar-r").value = r;
  $("ar-r").addEventListener("change", submit);
  if (!inGreenland(lat, lon)) return fail(RANGE);
  $("ar-lat").value = lat; $("ar-lon").value = -lon;
  $("ar-pick").href = `index.html#pick=${lat},${lon}`; $("ar-pick").textContent = "Pick another spot";
  $("ar-lede").textContent = "Putting the report together…";
  document.title = `Area report ${coord(lat, lon)}, ${r} km | Greenland Metals`;

  const FILES = { occ: "occurrences.json", projects: "projects.json", licences: "licences.geojson", tracker: "licence-tracker.json", tracts: "tracts.geojson", towns: "towns.geojson", geology: "geology.geojson", guide: "geology-guide.json", base: "basemap-dark.geojson", companies: "companies.json", resources: "resources.json", meta: "meta.json" };
  /* every file is needed: with one missing the report would say "none" where it means "not loaded" */
  Promise.all(Object.entries(FILES).map(([k, f]) => getJSON("data/" + f).then(d => [k, d]))).then(list => {
    const data = Object.fromEntries(list);
    data.land = data.base.features.find(f => f.properties.id === "land").geometry;
    const a = collect(data, lat, lon, r);
    if (a.outside) {
      $("ar-lede").textContent = `This spot is more than ${OUTSIDE_KM} km from Greenland, so there is nothing to report. Pick one closer to land.`;
      return;
    }
    $("ar-meta").hidden = false;
    render(a, data); wire(a);
  }).catch(e => {
    console.error(e);
    $("ar-lede").textContent = "The report could not be put together because some of the data did not load. Please refresh the page.";
  });
})();
