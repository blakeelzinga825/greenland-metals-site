/* Greenland Metals: shared helpers (no dependencies) */
(function (global) {
  "use strict";

  /* The colours and symbols of the eight commodity groups. Each symbol can be told apart without colour. */
  const GROUPS = {
    precious:   { label: "Precious metals",            short: "Precious metals", color: "#d9a92b", shape: "ringdot",  examples: "Gold, silver, platinum, palladium" },
    base:       { label: "Base metals",                short: "Base metals",     color: "#c8774a", shape: "halfsquare", examples: "Copper, zinc, lead, nickel" },
    ferro:      { label: "Iron and alloy metals",      short: "Iron and alloys", color: "#a34a3a", shape: "bandtriangle", examples: "Iron, titanium, molybdenum, tungsten" },
    critical:   { label: "Rare earths and rare metals", short: "Rare metals",    color: "#7c6bb0", shape: "diamond",  examples: "Rare earths, niobium, tantalum, zirconium" },
    energy:     { label: "Energy minerals",            short: "Energy",          color: "#6b9445", shape: "hexagon",  examples: "Uranium, coal, helium" },
    industrial: { label: "Industrial minerals and rocks", short: "Industrial",   color: "#f0ead6", shape: "tridown",  examples: "Graphite, cryolite, anorthosite, olivine, marble" },
    gem:        { label: "Precious gemstones",         short: "Gemstones",       color: "#c23a66", shape: "gem",      examples: "Ruby, sapphire, diamond" },
    semigem:    { label: "Semi-precious gemstones",    short: "Semi-precious",   color: "#3f86a8", shape: "star",     examples: "Tourmaline, opal, nuummite, lapis lazuli" }
  };

  /* GEUS's own classes for a recorded site, most to least advanced */
  const SIGNIFICANCE = {
    "mine-open":   { label: "Operating mine", r: 9,   rank: 6 },
    "mine-closed": { label: "Closed mine",    r: 8,   rank: 5 },
    "deposit":     { label: "Deposit",        r: 7,   rank: 4 },
    "prospect":    { label: "Prospect",       r: 5.5, rank: 3 },
    "showing":     { label: "Showing",        r: 4.3, rank: 2 },
    "indication":  { label: "Indication",     r: 3.4, rank: 1 }
  };

  const STATUS = {
    operating:   { label: "Operating mine",              short: "Operating",     color: "#192b35", desc: "Producing today" },
    development: { label: "Licensed, in development",    short: "Licensed",      color: "#4d8a9b", desc: "Holds a mining (exploitation) licence but has not started production" },
    advanced:    { label: "Advanced exploration",        short: "Exploration",   color: "#d9b45a", desc: "Active studies or drilling under an exploration licence" },
    dormant:     { label: "Suspended or blocked",        short: "Suspended",     color: "#8d9795", desc: "Stalled, blocked, or no current licence" },
    historic:    { label: "Closed mine or historic site", short: "Closed",       color: "#a8a18a", desc: "Past mining, or a place where people once used the material" }
  };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function safeUrl(u) {
    try { const x = new URL(u, location.href); return (x.protocol === "https:" || x.protocol === "http:") ? x.href : "#"; }
    catch (e) { return "#"; }
  }
  const nf = new Intl.NumberFormat("en-US");
  function fmt(n) { return nf.format(n); }

  /* Commodity symbols on a 24-unit grid centred on 0,0. "ink" and "paper" are filled details, "line" is drawn. */
  const INK = "#192b35", PAPER = "#f4f2eb";
  const SHAPES = {
    ringdot:      { path: "M9.5 0A9.5 9.5 0 1 1-9.5 0A9.5 9.5 0 1 1 9.5 0Z", ink: "M3 0A3 3 0 1 1-3 0A3 3 0 1 1 3 0Z" },
    halfsquare:   { path: "M-8.5-8.5H8.5V8.5H-8.5Z", ink: "M8.5-8.5V8.5H-8.5Z" },
    bandtriangle: { path: "M0-11L10.5 8.5H-10.5Z", ink: "M-7.3 2.5H7.3L10.5 8.5H-10.5Z" },
    diamond:      { path: "M0-11.5L10.5 0L0 11.5L-10.5 0Z", paper: "M0-4.8L4.4 0L0 4.8L-4.4 0Z" },
    hexagon:      { path: "M0-10.5L9.1-5.2V5.2L0 10.5L-9.1 5.2V-5.2Z", line: "M0 0V-10.5M0 0L9.1 5.2M0 0L-9.1 5.2" },
    tridown:      { path: "M0 11L10.5-8.5H-10.5Z" },
    gem:          { path: "M-6.5-8.5H6.5L11.5-2L0 10.5L-11.5-2Z", line: "M-11.5-2H11.5M-4.5-2L0 10.5L4.5-2" },
    star:         { path: "M0-12L3.4-3.4L12 0L3.4 3.4L0 12L-3.4 3.4L-12 0L-3.4-3.4Z" }
  };
  const canvasPaths = {};
  /* Draw a symbol on a canvas, centred at x,y with radius r. Small symbols leave out the inner detail. */
  function drawSymbol(ctx, shape, color, x, y, r) {
    const p = canvasPaths[shape] || (canvasPaths[shape] = Object.fromEntries(Object.entries(SHAPES[shape]).map(([k, d]) => [k, new Path2D(d)])));
    const k = r / 9.5;
    ctx.save();
    ctx.translate(x, y); ctx.scale(k, k);
    ctx.lineJoin = "round"; ctx.strokeStyle = INK; ctx.lineWidth = 1.1 / k;
    ctx.fillStyle = color; ctx.fill(p.path);
    if (r >= 3.8) {
      if (p.ink) { ctx.fillStyle = INK; ctx.fill(p.ink); }
      if (p.paper) { ctx.fillStyle = PAPER; ctx.fill(p.paper); }
      if (p.line) { ctx.lineWidth = 0.9 / k; ctx.stroke(p.line); ctx.lineWidth = 1.1 / k; }
    }
    ctx.stroke(p.path);
    ctx.restore();
  }
  /* The same symbol as inline SVG, for keys, lists and tables */
  function shapeSvg(shape, color, size) {
    const p = SHAPES[shape];
    return `<svg class="sym" width="${size || 14}" height="${size || 14}" viewBox="-13 -13 26 26" aria-hidden="true" stroke-linejoin="round"><path d="${p.path}" fill="${color}"/>${p.ink ? `<path d="${p.ink}" fill="${INK}"/>` : ""}${p.paper ? `<path d="${p.paper}" fill="${PAPER}"/>` : ""}${p.line ? `<path d="${p.line}" fill="none" stroke="${INK}" stroke-width="1.6"/>` : ""}<path d="${p.path}" fill="none" stroke="${INK}" stroke-width="1.9"/></svg>`;
  }

  /* Mine symbols follow survey maps: crossed hammers for a mine, upside down once it has closed,
     and a part-filled circle for a site being drilled. */
  function mineSvg(status, size) {
    const s = size || 22, on = status === "operating", grey = status === "dormant";
    const ink = on ? PAPER : grey ? "#66716f" : INK;
    const hammers = `<g stroke="${ink}" fill="none"><path d="M-6 6.2L4.4-4.2M6 6.2L-4.4-4.2" stroke-width="1.9"/><path d="M2-6.8L7-1.8M-2-6.8L-7-1.8" stroke-width="3.6"/></g>`;
    const drill = `<circle r="6" fill="${PAPER}" stroke="${INK}" stroke-width="1.6"/><path d="M0-6A6 6 0 0 1 0 6Z" fill="${INK}"/>`;
    return `<svg class="mine" width="${s}" height="${s}" viewBox="-12 -12 24 24" aria-hidden="true"><circle r="10.9" fill="${on ? INK : status === "historic" ? "#d5cfba" : PAPER}" stroke="${grey ? "#66716f" : INK}" stroke-width="1.7"${grey ? ` stroke-dasharray="3 2.2"` : ""}/>${status === "advanced" ? drill : status === "historic" ? `<g transform="rotate(180)">${hammers}</g>` : hammers}</svg>`;
  }

  /* Greenland in outline: dark coastal rock around the inland ice */
  const LOGO = `<svg viewBox="8 5 62 106" aria-hidden="true"><path fill="#b36b45" d="M43 8L58 13L55 26L63 47L66 60L54 74L41 86L36 103L32 108L23 99L18 79L22 48L17 33L11 27L13 22L26 12Z"/><path fill="#d8e0df" d="M42 19L47 24L46 38L53 52L52 61L42 71L33 83L30 92L26 78L31 50L26 34L22 28L30 20Z"/></svg>`;

  function initNav() {
    document.querySelectorAll("[data-logo]").forEach(el => { el.innerHTML = LOGO; });
    const t = document.querySelector(".nav-toggle"), l = document.querySelector(".nav-links");
    if (t && l) t.addEventListener("click", () => { const o = l.classList.toggle("open"); t.setAttribute("aria-expanded", o); });
  }

  async function getJSON(url) {
    const r = await fetch(url, { cache: "no-cache" });
    if (!r.ok) throw new Error(url + " " + r.status);
    return r.json();
  }

  function timeAgo(date) {
    const s = (Date.now() - date.getTime()) / 1000;
    if (s < 3600) return Math.max(1, Math.round(s / 60)) + " min ago";
    if (s < 86400) return Math.round(s / 3600) + " h ago";
    if (s < 86400 * 7) return Math.round(s / 86400) + " d ago";
    return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }

  /* Photo with a caption giving its date, collection, author and licence. key = an entry in data/images.json */
  function photo(images, key, cls, prefix) {
    const i = images[key];
    if (!i) return "";
    const licence = i.licenseUrl ? `<a href="${esc(safeUrl(i.licenseUrl))}" target="_blank" rel="noopener">${esc(i.license)}</a>` : esc(i.license);
    return `<figure class="${cls || ""}"><img class="photo-${esc(key)}" src="assets/img/photos/${esc(i.file)}" alt="${esc(i.alt)}" loading="lazy">
      <figcaption>${prefix ? `<b>${esc(prefix)}</b> ` : ""}${esc(i.alt)} <span class="credit">${i.kind || "Photo"}: <a href="${esc(safeUrl(i.source))}" target="_blank" rel="noopener">${esc(i.author)}</a>${i.date ? `, ${esc(i.date)}` : ""}${i.held ? `, ${esc(i.held)}` : ""}. ${licence}.</span></figcaption></figure>`;
  }

  /* "(Secher 2002)" linked to its entry on the sources page. refs = data/references.json */
  function cite(refs, ids) {
    const list = (ids || []).map(id => refs[id] && `<a href="sources.html#ref-${esc(id)}">${esc(refs[id].short)}</a>`).filter(Boolean);
    return list.length ? ` <span class="cite">(${list.join("; ")})</span>` : "";
  }

  /* For pages that fill themselves in from data: go to the #anchor once it exists */
  function scrollToHash() {
    const el = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (el) el.scrollIntoView();
  }

  global.GM = { GROUPS, SIGNIFICANCE, STATUS, esc, safeUrl, fmt, drawSymbol, shapeSvg, mineSvg, initNav, getJSON, timeAgo, photo, cite, scrollToHash };
  document.addEventListener("DOMContentLoaded", initNav);
})(window);
