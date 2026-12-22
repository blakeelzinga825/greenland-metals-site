/* History timeline + mineral guide */
(function () {
  "use strict";
  const { GROUPS, esc, fmt, getJSON, photo } = window.GM;
  const ERAS = [
    { id: "ancient", label: "Ancient and Norse", photos: ["tl-1818"] },
    { id: "colonial", label: "Colonial era", photos: [] },
    { id: "industrial", label: "Industrial age", photos: ["tl-1854", "tl-1897"] },
    { id: "modern", label: "Post-war", photos: ["proj-kvanefjeld"] },
    { id: "selfrule", label: "Self-rule era", photos: ["hero-news"] }
  ];
  /* minerals shown with a photo, by name in data/minerals-guide.json */
  const PLATES = {
    "Rare earth elements": "min-rare-earth-elements", "Gold": "min-gold", "Graphite": "min-graphite",
    "Cryolite": "min-cryolite", "Tugtupite": "min-tugtupite"
  };
  const NEWS_TOPIC = { critical: "rare-earths", precious: "gold-precious", gem: "gold-precious", energy: "uranium" };
  const $ = id => document.getElementById(id);

  const event = t => `<li><time>${esc(t.year)}</time><p><b>${esc(t.title)}.</b> ${esc(t.text)}${t.place ? ` <a class="nw" href="index.html#project=${encodeURIComponent(t.place)}">See it on the map</a>` : ""}</p></li>`;

  function mineral(m, n) {
    return `<h3>${esc(m.name)}</h3><p class="cls">${esc(GROUPS[m.group].label)}${n ? `, ${fmt(n)} mapped` : ""}</p>
      <p>${esc(m.what)}</p><p><b>Used for:</b> ${esc(m.uses)}</p><p><b>In Greenland:</b> ${esc(m.greenland)}</p>
      <p class="go">${n ? `<a href="index.html#mineral=${encodeURIComponent(m.filter)}">${n === 1 ? "Show it" : "Show all " + fmt(n)} on the map</a>` : ""}${m.project ? `<a href="index.html#project=${encodeURIComponent(m.project)}">Key site</a>` : ""}<a href="news.html?topic=${NEWS_TOPIC[m.group] || "critical-minerals"}">News</a></p>`;
  }

  Promise.all([
    getJSON("data/timeline.json"),
    getJSON("data/minerals-guide.json"),
    getJSON("data/occurrences.json").catch(() => []),
    getJSON("data/projects.json").catch(() => ({ projects: [] })),
    getJSON("data/licences.geojson").catch(() => ({ features: [] })),
    getJSON("data/images.json").catch(() => ({}))
  ]).then(([tl, guide, occ, proj, lic, images]) => {
    tl.sort((a, b) => a.sort - b.sort);
    $("tl").innerHTML = ERAS.map(e => `<div class="era"><div><h3>${esc(e.label)}</h3><aside>${e.photos.map(k => photo(images, k)).join("")}</aside></div>
      <ol>${tl.filter(t => t.era === e.id).map(event).join("")}</ol></div>`).join("");

    const counts = new Map();
    occ.forEach(o => o.c.forEach(c => counts.set(c, (counts.get(c) || 0) + 1)));
    const n = m => m.filter ? counts.get(m.filter) || 0 : 0;
    $("plates").innerHTML = guide.filter(m => PLATES[m.name]).map(m => `<article class="min">${photo(images, PLATES[m.name])}<div>${mineral(m, n(m))}</div></article>`).join("");
    $("mlist").innerHTML = guide.filter(m => !PLATES[m.name]).map(m => `<article class="min">${mineral(m, n(m))}</article>`).join("");

    /* the counts in the map key follow the daily data update */
    const licences = k => lic.features.filter(f => f.properties.kind === k).length;
    if (occ.length) $("n-occ").textContent = fmt(occ.length);
    if (proj.projects.length) $("n-mines").textContent = proj.projects.filter(p => p.status === "operating").length;
    if (lic.features.length) { $("n-explor").textContent = licences("exploration"); $("n-mining").textContent = licences("exploitation"); }
  }).catch(e => console.error(e));
})();
