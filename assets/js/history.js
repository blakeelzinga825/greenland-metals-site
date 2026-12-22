/* History page: timeline with dated photographs and citations */
(function () {
  "use strict";
  const { esc, getJSON, photo, cite, scrollToHash } = window.GM;
  const ERAS = [
    { id: "ancient", label: "Before colonisation", years: "2500 BCE to 1720", photos: ["cape-york-woman"] },
    { id: "colonial", label: "Early surveys and trials", years: "1721 to 1853", photos: ["giesecke"] },
    { id: "industrial", label: "Cryolite, copper, coal", years: "1854 to 1945", photos: ["ivittuut-1861", "ivittuut-1890", "qaarsuarsuk-coal", "tl-1854"] },
    { id: "modern", label: "Post-war mining", years: "1946 to 2009", photos: ["nalunaq-vein", "hero-history"] },
    { id: "selfrule", label: "Self-government", years: "2010 to today", photos: ["proj-kvanefjeld"] }
  ];
  const $ = id => document.getElementById(id);
  /* links written before the geology page existed */
  if (["#minerals", "#geology"].includes(location.hash)) location.replace("geology.html" + (location.hash === "#minerals" ? "#minerals" : ""));

  const event = refs => t => `<li><time>${esc(t.year)}</time><div><h4>${esc(t.title)}</h4><p>${esc(t.text)}${cite(refs, t.refs)}</p>${t.place ? `<a class="nw" href="index.html#project=${encodeURIComponent(t.place)}">On the map</a>` : ""}</div></li>`;

  Promise.all([getJSON("data/timeline.json"), getJSON("data/images.json").catch(() => ({})), getJSON("data/references.json").catch(() => ({}))]).then(([tl, images, refs]) => {
    tl.sort((a, b) => a.sort - b.sort);
    $("lead").innerHTML = photo(images, "ivittuut-quarry");
    $("tl").innerHTML = ERAS.map(e => `<section class="era"><header><h3>${esc(e.label)}</h3><p>${esc(e.years)}</p></header>
      <ol>${tl.filter(t => t.era === e.id).map(event(refs)).join("")}</ol>
      <aside>${e.photos.map(k => photo(images, k)).join("")}</aside></section>`).join("");
    scrollToHash();
  }).catch(e => {
    console.error(e);
    $("tl").innerHTML = `<p class="load-note">The timeline could not be loaded. Please refresh the page.</p>`;
  });
})();
