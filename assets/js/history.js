/* History timeline + mineral guide */
(function () {
  "use strict";
  const { GROUPS, esc, fmt, getJSON } = window.GM;
  const ERAS = [
    { id: "all", label: "All eras" },
    { id: "ancient", label: "Ancient & Norse" },
    { id: "colonial", label: "Colonial era" },
    { id: "industrial", label: "Industrial age" },
    { id: "modern", label: "Post-war" },
    { id: "selfrule", label: "Self-rule era" }
  ];
  const ERA_LABEL = Object.fromEntries(ERAS.map(e => [e.id, e.label]));
  let timeline = [], era = "all";

  function renderTimeline() {
    document.getElementById("eras").innerHTML = ERAS.map(e => `<button type="button" class="chip" data-era="${e.id}" aria-pressed="${era === e.id}">${esc(e.label)}</button>`).join("");
    document.getElementById("tl").innerHTML = timeline.filter(t => era === "all" || t.era === era).map(t => `
      <li class="tl-item"><div class="tl-year">${esc(t.year)}</div><div class="tl-dot"></div>
        <div class="tl-card"><h3>${esc(t.title)}<span class="era">${esc(ERA_LABEL[t.era] || "")}</span></h3><p>${esc(t.text)}</p>
        ${t.place ? `<a class="onmap" href="index.html#project=${encodeURIComponent(t.place)}">On the map →</a>` : ""}</div></li>`).join("");
  }
  document.getElementById("eras").addEventListener("click", e => { const b = e.target.closest("[data-era]"); if (b) { era = b.dataset.era; renderTimeline(); } });

  Promise.all([
    getJSON("data/timeline.json"),
    getJSON("data/minerals-guide.json"),
    getJSON("data/occurrences.json").catch(() => []),
    getJSON("data/projects.json").catch(() => ({ projects: [] })),
    getJSON("data/licences.geojson").catch(() => ({ features: [] }))
  ]).then(([tl, guide, occ, proj, lic]) => {
    timeline = tl.sort((a, b) => a.sort - b.sort);
    renderTimeline();

    const counts = new Map();
    occ.forEach(o => o.c.forEach(c => counts.set(c, (counts.get(c) || 0) + 1)));
    document.getElementById("mgrid").innerHTML = guide.map(m => {
      const g = GROUPS[m.group];
      const n = m.filter ? counts.get(m.filter) || 0 : 0;
      return `<article class="mcard" style="--c:${g.color}">
        <div class="mtop"><div class="sym">${esc(m.symbol)}</div><div><h3>${esc(m.name)}</h3><div class="mgroup">${esc(g.label)}${n ? ` · ${fmt(n)} mapped occurrences` : ""}</div></div></div>
        <p>${esc(m.what)}</p><p><b>Used for:</b> ${esc(m.uses)}</p><p><b>In Greenland:</b> ${esc(m.greenland)}</p>
        <div class="mlinks">${m.filter && n ? `<a class="btn small" href="index.html#mineral=${encodeURIComponent(m.filter)}">${n === 1 ? "Show on map" : "Show all " + fmt(n) + " on map"}</a>` : ""}${m.project ? `<a class="btn small" href="index.html#project=${encodeURIComponent(m.project)}">Key site →</a>` : ""}<a class="btn small" href="news.html?topic=${m.group === "critical" ? "rare-earths" : m.group === "precious" || m.group === "gem" ? "gold-precious" : m.group === "energy" ? "uranium" : "critical-minerals"}">News</a></div>
      </article>`;
    }).join("");

    const P = proj.projects || [];
    const nExploit = lic.features.filter(f => f.properties.kind === "exploitation").length;
    const nExplor = lic.features.filter(f => f.properties.kind === "exploration").length;
    document.getElementById("stats").innerHTML = [
      [fmt(occ.length), "mapped mineral occurrences (GEUS)"],
      [P.filter(p => p.status === "operating").length, "operating mines today"],
      [nExploit, "active 30-year mining licences"],
      [nExplor, "active exploration licences"]
    ].map(([v, l]) => `<div class="stat"><div class="v">${v}</div><div class="l">${esc(l)}</div></div>`).join("");
  }).catch(e => console.error(e));
})();
