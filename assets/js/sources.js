/* Sources page: class counts, bibliography and photo credits */
(function () {
  "use strict";
  const { SIGNIFICANCE, esc, safeUrl, fmt, getJSON, scrollToHash } = window.GM;
  const MEANING = {
    indication: "A sign that a mineral may be present, such as raised metal in a stream sediment or a single rock sample.",
    showing: "The mineral can be seen in rock at the surface, but little is known about how much there is.",
    prospect: "A showing or group of showings that someone has explored, for example by trenching or drilling.",
    deposit: "A body of mineralised rock large enough to have been outlined. It may or may not have a resource estimate, and it may never be worth mining.",
    "mine-closed": "Material was once extracted here. Some were trial workings of a few tonnes.",
    "mine-open": "In production."
  };
  const KINDS = [["science", "Geology and deposits"], ["history", "History"], ["data", "Databases"], ["code", "Reporting codes"], ["law", "Law"]];
  const $ = id => document.getElementById(id);
  const link = (url, text) => `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener">${text}</a>`;

  Promise.all([getJSON("data/occurrences.json"), getJSON("data/references.json"), getJSON("data/images.json")]).then(([occ, refs, images]) => {
    const n = k => occ.filter(o => o.s === k).length;
    $("classes").innerHTML = Object.keys(MEANING).map(k => `<tr><th scope="row">${esc(SIGNIFICANCE[k].label)}</th><td class="num">${fmt(n(k))}</td><td>${esc(MEANING[k])}</td></tr>`).join("");
    $("refs").innerHTML = KINDS.map(([kind, label]) => `<h3>${esc(label)}</h3><ul class="refs">${Object.entries(refs).filter(([, r]) => r.kind === kind)
      .map(([id, r]) => `<li id="ref-${esc(id)}">${esc(r.text)}${r.url ? ` ${link(r.url, /doi\.org/.test(r.url) ? esc(r.url.replace("https://", "")) : /\.pdf$/.test(r.url) ? "PDF" : "Link")}` : ""}</li>`).join("")}</ul>`).join("");
    $("credits").innerHTML = Object.values(images).map(i => `<tr><td>${link(i.source, esc(i.alt))}</td><td>${esc(i.date || "Not given")}</td><td>${esc(i.author)}${i.held ? `, ${esc(i.held)}` : ""}</td><td>${i.licenseUrl ? link(i.licenseUrl, esc(i.license)) : esc(i.license)}</td></tr>`).join("");
    scrollToHash();
  }).catch(e => {
    console.error(e);
    $("refs").innerHTML = `<p class="load-note">The bibliography and photo credits could not be loaded. Please refresh the page.</p>`;
  });
})();
