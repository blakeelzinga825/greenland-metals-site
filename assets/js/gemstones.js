/* Gemstones page: commodity symbols, site counts and the holders of small-scale licences */
(function () {
  "use strict";
  const { GROUPS, esc, fmt, getJSON, shapeSvg, scrollToHash } = window.GM;
  const $ = id => document.getElementById(id);
  const NEAR_KM = 1;
  const isGem = o => o.g === "gem" || o.g === "semigem";
  const year = iso => iso ? new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "–";

  document.querySelectorAll("[data-group]").forEach(el => { const g = GROUPS[el.dataset.group]; el.innerHTML = shapeSvg(g.shape, g.color, 19); });

  function km(a, b) {
    const r = Math.PI / 180, h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(h));
  }
  /* middle of the box around a licence: they are about 1 km across, so this is close enough */
  function centre(geometry) {
    const pts = geometry.coordinates.flat(geometry.type === "MultiPolygon" ? 2 : 1), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    return { lon: (Math.min(...xs) + Math.max(...xs)) / 2, lat: (Math.min(...ys) + Math.max(...ys)) / 2 };
  }

  /* what the business does, its website and phone number, where it publishes them itself */
  /* a mistake in one contact must not hide the whole table */
  const contact = c => {
    if (!c || !c.url) return "";
    try {
      const phone = c.phone ? `<br><a href="tel:${esc(c.phone.replace(/ /g, ""))}">${esc(c.phone)}</a>` : "";
      return `<span class="holder-contact">${esc(c.about || "")}<br><a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.label || new URL(c.url).hostname)}</a>${phone}</span>`;
    } catch (e) { console.error(e); return ""; }
  };

  getJSON("data/occurrences.json").then(occ => {
    $("n-gem").textContent = fmt(occ.filter(isGem).length);
    document.querySelectorAll("[data-sites]").forEach(a => {
      const names = a.dataset.sites.split("|"), n = occ.filter(o => o.c.some(c => names.includes(c))).length;
      a.textContent = a.textContent.replace(/^\d+ recorded sites?/, `${fmt(n)} recorded site${n === 1 ? "" : "s"}`);
    });
    return occ;
  }).catch(e => { console.error(e); return []; }).then(occ => Promise.all([getJSON("data/licences.geojson"), getJSON("data/towns.geojson"), getJSON("data/small-scale-holders.json").catch(() => null)]).then(([lic, places, contacts]) => {
    const towns = places.features.filter(f => f.properties.name && /^(Town|Settlement)/.test(f.properties.type))
      .map(f => ({ name: f.properties.name, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));
    const holders = new Map();
    lic.features.filter(f => f.properties.kind === "small-scale").forEach(f => {
      const p = f.properties, c = centre(f.geometry);
      const town = towns.map(t => ({ name: t.name, d: km(c, t) })).sort((a, b) => a.d - b.d)[0];
      const gems = [...new Set(occ.filter(o => isGem(o) && km(c, o) <= NEAR_KM).flatMap(o => o.c))];
      if (!holders.has(p.owner)) holders.set(p.owner, []);
      holders.get(p.owner).push({ code: p.code, expires: p.expires, town, gems });
    });
    const total = [...holders.values()].reduce((n, l) => n + l.length, 0);
    $("n-lic").textContent = $("n-lic2").textContent = total;
    $("n-own").textContent = holders.size;
    $("holders-list").innerHTML = [...holders].sort((a, b) => a[0].localeCompare(b[0], "da")).map(([owner, list]) =>
      list.sort((a, b) => a.code.localeCompare(b.code)).map((l, i) => `<tr${i ? "" : ' class="first"'}>${i ? "" : `<th scope="rowgroup" rowspan="${list.length}">${esc(owner)}${contact(contacts?.holders?.[owner])}</th>`}
        <td><a href="index.html#licence=${encodeURIComponent(l.code)}">${esc(l.code)}</a></td>
        <td>${l.town ? `${esc(l.town.name)}, ${Math.round(l.town.d)} km` : "–"}</td>
        <td${l.gems.length ? "" : ' class="none"'}>${l.gems.length ? esc(l.gems.join(", ").replace(/ gemstone/g, "")) : "None"}</td>
        <td class="end">${year(l.expires)}</td></tr>`).join("")).join("");
  })).catch(e => {
    console.error(e);
    $("holders-note").innerHTML = `<p class="load-note">The licence register could not be loaded. Please refresh the page.</p>`;
  }).then(scrollToHash);
})();
