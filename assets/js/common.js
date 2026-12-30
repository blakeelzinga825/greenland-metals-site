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
  const INK = "#192b35", PAPER = "#f8faf9";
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

  /* Samsung Internet's dark mode recolours inline SVG, which hides the detail in the symbols, but leaves canvas
     alone. There only, each symbol is swapped for the same drawing on a canvas, with a pale edge so that it
     still stands out if the browser has darkened the page behind it. */
  function svgToCanvas(svg) {
    const c = document.createElement("canvas"), ctx = c.getContext("2d"), box = svg.viewBox.baseVal;
    const w = +svg.getAttribute("width"), h = +svg.getAttribute("height"), dpr = Math.max(2, window.devicePixelRatio || 1);
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    c.style.width = w + "px"; c.style.height = h + "px";
    c.className = svg.getAttribute("class"); c.setAttribute("aria-hidden", "true");
    ctx.scale(c.width / box.width, c.height / box.height); ctx.translate(-box.x, -box.y);
    ctx.scale(0.9, 0.9);
    ctx.lineJoin = "round";
    const outline = el => {
      if (el.tagName === "path") return new Path2D(el.getAttribute("d"));
      const o = new Path2D(); o.arc(0, 0, +el.getAttribute("r"), 0, Math.PI * 2); return o;
    };
    ctx.strokeStyle = PAPER; ctx.lineWidth = 4.4; ctx.stroke(outline(svg.firstElementChild));
    const draw = (el, from) => {
      const get = k => el.getAttribute(k) || from[k];
      const style = { fill: get("fill"), stroke: get("stroke"), "stroke-width": get("stroke-width"), "stroke-dasharray": get("stroke-dasharray") };
      if (el.tagName === "g") {
        const turn = /rotate\((-?[\d.]+)\)/.exec(el.getAttribute("transform") || "");
        ctx.save();
        if (turn) ctx.rotate(turn[1] * Math.PI / 180);
        [...el.children].forEach(x => draw(x, style));
        ctx.restore();
        return;
      }
      const o = outline(el);
      if (style.fill !== "none") { ctx.fillStyle = style.fill || "#000"; ctx.fill(o); }
      if (style.stroke && style.stroke !== "none") {
        ctx.strokeStyle = style.stroke; ctx.lineWidth = +(style["stroke-width"] || 1);
        ctx.setLineDash((style["stroke-dasharray"] || "").split(" ").filter(Boolean).map(Number));
        ctx.stroke(o);
      }
    };
    [...svg.children].forEach(x => draw(x, {}));
    return c;
  }
  if (/SamsungBrowser/i.test(navigator.userAgent)) {
    /* symbols nested in a larger drawing, as on the area report's map, have to stay SVG */
    const swap = () => document.querySelectorAll("svg.sym, svg.mine").forEach(s => { if (!s.ownerSVGElement) s.replaceWith(svgToCanvas(s)); });
    new MutationObserver(swap).observe(document.documentElement, { childList: true, subtree: true });
    swap();
  }

  /* Greenland's coastline, islands and fjords simplified, on a disc the colour of ore. Same drawing as favicon.svg. */
  const LOGO = `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="31" fill="#c67a50"/><path transform="translate(32 32)" fill="#fff" d="M2.5 -27.0L3.7 -26.8L5.6 -25.8L6.0 -25.3L6.1 -24.1L6.8 -23.6L7.4 -23.6L8.7 -24.4L9.3 -24.3L9.7 -23.9L9.7 -23.3L9.3 -21.9L9.1 -19.4L9.2 -18.2L9.2 -16.8L9.5 -16.3L10.2 -15.6L11.3 -14.0L11.4 -13.6L11.0 -12.8L11.0 -12.5L12.3 -10.4L12.5 -9.4L13.0 -8.3L12.8 -7.4L12.9 -6.2L12.3 -5.1L12.3 -4.7L12.7 -3.8L12.7 -2.6L13.0 -2.1L14.1 -0.7L14.4 -0.0L14.4 0.4L14.0 1.0L13.6 1.1L13.1 1.0L12.2 0.4L11.8 0.6L11.8 1.2L12.0 1.6L13.6 1.8L14.0 2.4L13.7 3.1L12.5 5.1L11.2 6.2L9.2 7.6L8.1 8.0L7.5 8.5L7.0 9.3L6.6 10.8L6.2 11.6L4.5 13.5L3.8 13.9L2.6 14.1L2.0 14.4L1.1 15.3L0.8 16.2L0.5 18.7L-1.0 21.2L-1.2 22.9L-2.2 26.4L-2.6 26.8L-3.0 27.0L-3.5 27.0L-4.1 26.7L-5.6 25.3L-6.3 24.9L-7.3 24.7L-8.0 24.1L-8.9 22.4L-10.4 18.0L-10.7 15.9L-10.7 14.4L-11.4 12.0L-11.1 9.2L-10.6 7.4L-10.1 6.6L-9.6 6.3L-8.5 6.1L-8.0 5.4L-8.0 4.7L-8.2 4.4L-8.6 4.4L-9.2 4.6L-9.7 4.6L-10.2 4.3L-10.5 3.8L-10.4 2.8L-9.8 1.8L-9.4 1.4L-8.5 1.4L-8.3 1.2L-8.3 0.9L-8.5 0.4L-8.9 0.1L-9.8 -0.3L-10.1 -0.8L-9.8 -3.1L-9.3 -5.4L-9.2 -7.8L-9.6 -8.9L-9.8 -10.2L-10.4 -11.3L-10.9 -11.8L-11.5 -12.1L-13.4 -12.6L-14.1 -13.1L-14.3 -13.5L-14.4 -15.3L-13.5 -16.3L-13.9 -17.6L-13.7 -18.3L-13.3 -18.7L-12.9 -18.8L-10.4 -19.0L-9.6 -19.4L-9.3 -19.9L-9.5 -21.3L-9.0 -21.9L-8.1 -22.4L-7.2 -22.7L-5.8 -24.0L-5.1 -24.2L-4.4 -24.2L-3.7 -24.0L-2.4 -24.2L-2.0 -24.4L-1.0 -25.6L-0.1 -26.0L1.3 -26.7Z"/></svg>`;

  function initNav() {
    document.querySelectorAll("[data-logo]").forEach(el => { el.innerHTML = LOGO; });
    document.querySelectorAll("[data-mine]").forEach(el => { el.innerHTML = mineSvg(el.dataset.mine, 20); });
    const t = document.querySelector(".nav-toggle"), l = document.querySelector(".nav-links");
    if (!t || !l) return;
    const setMenu = o => { l.classList.toggle("open", o); t.setAttribute("aria-expanded", o); t.textContent = o ? "Close" : "Menu"; };
    const isOpen = () => l.classList.contains("open");
    t.addEventListener("click", () => setMenu(!isOpen()));
    /* a tap anywhere else closes it too; capture, because the map keeps some clicks to itself */
    document.addEventListener("click", e => { if (isOpen() && !t.contains(e.target) && !l.contains(e.target)) setMenu(false); }, true);
    document.addEventListener("keydown", e => { if (e.key === "Escape" && isOpen()) { setMenu(false); t.focus(); } });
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

  /* Addresses of the pages written by scripts/build_pages.py */
  const projectUrl = p => p.page || `projects/${encodeURIComponent(p.id)}.html`;
  const companyUrl = id => `company/${encodeURIComponent(id)}.html`;

  /* "Tanbreez" for "Tanbreez Rare Earth Project", for labels on maps */
  function shortName(n) { return n.replace(/ (Rare Earth|Gold|Molybdenum|Graphite|Anorthosite|Ilmenite|Zinc|Ruby|Iron Ore|Coal|Copper|Lead-Zinc|Olivine|Marble|Niobium-Tantalum|Nickel-Copper-PGE|PGM–Gold|Zinc-Lead-Silver).*$/, "").replace(/\s*\(.*\)$/, ""); }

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

  global.GM = { GROUPS, SIGNIFICANCE, STATUS, esc, safeUrl, fmt, drawSymbol, shapeSvg, mineSvg, shortName, projectUrl, companyUrl, initNav, getJSON, timeAgo, photo, cite, scrollToHash };
  document.addEventListener("DOMContentLoaded", initNav);
})(window);
