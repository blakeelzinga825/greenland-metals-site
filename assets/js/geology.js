/* Geology page: specimens, commodity table and the counts in the map key */
(function () {
  "use strict";
  const { GROUPS, esc, fmt, getJSON, photo, shapeSvg, scrollToHash } = window.GM;
  /* commodities shown with a Greenland specimen, by name in data/minerals-guide.json */
  const PLATES = [["Rare earth elements", "kakortokite"], ["Gold", "nalunaq-ore"], ["Iron", "isua-bif"], ["Cryolite", "min-cryolite"], ["Native iron", "disko-iron"], ["Tugtupite", "min-tugtupite"]];
  const NEWS_TOPIC = { critical: "rare-earths", precious: "gold-precious", gem: "gold-precious", energy: "uranium" };
  const $ = id => document.getElementById(id);
  const get = (name, empty) => getJSON("data/" + name).catch(() => empty);

  Promise.all([
    getJSON("data/minerals-guide.json"), get("occurrences.json", []), get("licences.geojson", { features: [] }), get("images.json", {})
  ]).then(([guide, occ, lic, images]) => {
    const counts = new Map();
    occ.forEach(o => o.c.forEach(c => counts.set(c, (counts.get(c) || 0) + 1)));
    const sites = m => m.filter ? counts.get(m.filter) || 0 : 0;
    const links = m => [
      sites(m) ? `<a href="index.html#mineral=${encodeURIComponent(m.filter)}">${fmt(sites(m))} site${sites(m) === 1 ? "" : "s"}</a>` : "",
      m.project ? `<a href="index.html#project=${encodeURIComponent(m.project)}">Main site</a>` : "",
      m.page ? `<a href="${esc(m.page)}">About the stone</a>` : "",
      `<a href="news.html?topic=${NEWS_TOPIC[m.group] || "critical-minerals"}">News</a>`
    ].filter(Boolean).join(" ");

    $("ph-skaer").innerHTML = photo(images, "skaergaard-layers");
    $("plates").innerHTML = PLATES.map(([, key]) => photo(images, key, "plate")).join("");
    $("mlist").innerHTML = guide.map(m => `<tr><th scope="row">${shapeSvg(GROUPS[m.group].shape, GROUPS[m.group].color, 17)}<span>${esc(m.name)}<small>${esc(GROUPS[m.group].label)}</small></span></th>
      <td>${esc(m.what)}</td><td>${esc(m.uses)}</td><td>${esc(m.greenland)}</td><td class="go">${links(m)}</td></tr>`).join("");

    /* the counts in the map key follow the daily data update */
    const licences = kind => lic.features.filter(f => f.properties.kind === kind).length;
    if (occ.length) $("n-occ").textContent = fmt(occ.length);
    if (lic.features.length) { $("n-explor").textContent = licences("exploration"); $("n-mining").textContent = licences("exploitation"); }
    scrollToHash();
  }).catch(e => {
    console.error(e);
    $("minerals-note").innerHTML = `<p class="load-note">The commodity table could not be loaded. Please refresh the page.</p>`;
  });
})();
