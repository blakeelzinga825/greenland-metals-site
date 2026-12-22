/* Greenland Metals — shared helpers (no dependencies) */
(function (global) {
  "use strict";

  const GROUPS = {
    precious:   { label: "Precious metals",            short: "Precious metals", color: "#d9a520", shape: "circle",   examples: "Gold, silver, platinum, palladium" },
    base:       { label: "Base metals",                short: "Base metals",     color: "#e76624", shape: "square",   examples: "Copper, zinc, lead, nickel" },
    ferro:      { label: "Iron & alloy metals",        short: "Iron & alloys",   color: "#eb6263", shape: "triangle", examples: "Iron, titanium, molybdenum, tungsten" },
    critical:   { label: "Critical & rare metals",     short: "Critical metals", color: "#9887ef", shape: "diamond",  examples: "Rare earths, niobium, tantalum, zirconium" },
    energy:     { label: "Energy minerals",            short: "Energy",          color: "#0aac23", shape: "hexagon",  examples: "Uranium, coal, helium" },
    industrial: { label: "Industrial minerals & rocks", short: "Industrial",     color: "#00a888", shape: "tridown",  examples: "Graphite, cryolite, anorthosite, olivine, marble" },
    gem:        { label: "Precious gemstones",         short: "Gemstones",       color: "#e24d8b", shape: "star",     examples: "Ruby, sapphire, diamond" },
    semigem:    { label: "Semi-precious gemstones",    short: "Semi-precious",   color: "#338ced", shape: "sparkle",  examples: "Tourmaline, opal, nuummite, lapis lazuli" }
  };

  const SIGNIFICANCE = {
    "mine-open":   { label: "Operating mine",         r: 9,   rank: 6 },
    "mine-closed": { label: "Historic / closed mine", r: 8,   rank: 5 },
    "deposit":     { label: "Deposit (resource defined)", r: 7, rank: 4 },
    "prospect":    { label: "Prospect",               r: 5.5, rank: 3 },
    "showing":     { label: "Showing",                r: 4.3, rank: 2 },
    "indication":  { label: "Indication",             r: 3.4, rank: 1 }
  };

  const STATUS = {
    operating:   { label: "Operating mine",            color: "#2fd17a", desc: "Producing today" },
    development: { label: "Licensed / in development", color: "#4aa8ff", desc: "Holds a 30-year exploitation licence or approved plan" },
    advanced:    { label: "Advanced exploration",      color: "#b49bff", desc: "Defined resource, active studies or drilling" },
    dormant:     { label: "Suspended / on hold",       color: "#9aa4b2", desc: "Licensed or defined but stalled, blocked or revoked" },
    historic:    { label: "Historic mine & heritage",  color: "#d9a066", desc: "Past mining and cultural history" }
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

  /* Shape path for canvas (centered at x,y, radius r) */
  function shapePath(ctx, shape, x, y, r) {
    ctx.beginPath();
    switch (shape) {
      case "square": { const s = r * 0.86; ctx.rect(x - s, y - s, s * 2, s * 2); break; }
      case "diamond": ctx.moveTo(x, y - r * 1.2); ctx.lineTo(x + r * 1.05, y); ctx.lineTo(x, y + r * 1.2); ctx.lineTo(x - r * 1.05, y); ctx.closePath(); break;
      case "triangle": ctx.moveTo(x, y - r * 1.2); ctx.lineTo(x + r * 1.1, y + r * 0.8); ctx.lineTo(x - r * 1.1, y + r * 0.8); ctx.closePath(); break;
      case "tridown": ctx.moveTo(x, y + r * 1.2); ctx.lineTo(x + r * 1.1, y - r * 0.8); ctx.lineTo(x - r * 1.1, y - r * 0.8); ctx.closePath(); break;
      case "hexagon": for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i + Math.PI / 6; const px = x + r * 1.05 * Math.cos(a), py = y + r * 1.05 * Math.sin(a); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); break;
      case "star": for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + Math.PI / 5 * i; const rr = i % 2 ? r * 0.55 : r * 1.35; const px = x + rr * Math.cos(a), py = y + rr * Math.sin(a); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); break;
      case "sparkle": for (let i = 0; i < 8; i++) { const a = -Math.PI / 2 + Math.PI / 4 * i; const rr = i % 2 ? r * 0.42 : r * 1.35; const px = x + rr * Math.cos(a), py = y + rr * Math.sin(a); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); break;
      default: ctx.arc(x, y, r, 0, Math.PI * 2);
    }
  }

  /* Same shapes as inline SVG (for legends, chips, cards) */
  function shapeSvg(shape, color, size, stroke) {
    size = size || 14;
    const c = size / 2, r = size * 0.36;
    let d = "";
    const pts = (arr) => "M" + arr.map(p => p[0].toFixed(2) + "," + p[1].toFixed(2)).join("L") + "Z";
    switch (shape) {
      case "square": { const s = r * 0.86; d = pts([[c - s, c - s], [c + s, c - s], [c + s, c + s], [c - s, c + s]]); break; }
      case "diamond": d = pts([[c, c - r * 1.2], [c + r * 1.05, c], [c, c + r * 1.2], [c - r * 1.05, c]]); break;
      case "triangle": d = pts([[c, c - r * 1.2], [c + r * 1.1, c + r * 0.8], [c - r * 1.1, c + r * 0.8]]); break;
      case "tridown": d = pts([[c, c + r * 1.2], [c + r * 1.1, c - r * 0.8], [c - r * 1.1, c - r * 0.8]]); break;
      case "hexagon": { const a = []; for (let i = 0; i < 6; i++) { const t = Math.PI / 3 * i + Math.PI / 6; a.push([c + r * 1.05 * Math.cos(t), c + r * 1.05 * Math.sin(t)]); } d = pts(a); break; }
      case "star": { const a = []; for (let i = 0; i < 10; i++) { const t = -Math.PI / 2 + Math.PI / 5 * i; const rr = i % 2 ? r * 0.55 : r * 1.35; a.push([c + rr * Math.cos(t), c + rr * Math.sin(t)]); } d = pts(a); break; }
      case "sparkle": { const a = []; for (let i = 0; i < 8; i++) { const t = -Math.PI / 2 + Math.PI / 4 * i; const rr = i % 2 ? r * 0.42 : r * 1.35; a.push([c + rr * Math.cos(t), c + rr * Math.sin(t)]); } d = pts(a); break; }
      default: return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${c}" cy="${c}" r="${r}" fill="${color}" stroke="${stroke || "#14191c"}" stroke-width="1"/></svg>`;
    }
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><path d="${d}" fill="${color}" stroke="${stroke || "#14191c"}" stroke-width="1" stroke-linejoin="round"/></svg>`;
  }

  /* a small map sheet: Greenland's dark coastal strip around the white ice */
  const LOGO = `<svg viewBox="0 0 78 116" aria-hidden="true"><rect x="2" y="2" width="74" height="112" fill="#9fcbd8" stroke="#14191c" stroke-width="4"/><path fill="#14191c" d="M43 8L58 13L55 26L63 47L66 60L54 74L41 86L36 103L32 108L23 99L18 79L22 48L17 33L11 27L13 22L26 12Z"/><path fill="#fff" d="M42 19L47 24L46 38L53 52L52 61L42 71L33 83L30 92L26 78L31 50L26 34L22 28L30 20Z"/></svg>`;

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

  /* Photo with caption and licence credit. key = an entry in data/images.json */
  function photo(images, key, cls) {
    const i = images[key];
    if (!i) return "";
    const licence = i.licenseUrl ? `<a href="${esc(safeUrl(i.licenseUrl))}" target="_blank" rel="noopener">${esc(i.license)}</a>` : esc(i.license);
    return `<figure class="${cls || ""}"><img class="photo-${esc(key)}" src="assets/img/photos/${esc(i.file)}" alt="${esc(i.alt)}" loading="lazy">
      <figcaption>${esc(i.alt)} Photo: <a href="${esc(safeUrl(i.source))}" target="_blank" rel="noopener">${esc(i.author)}</a>, ${licence}.</figcaption></figure>`;
  }

  global.GM = { GROUPS, SIGNIFICANCE, STATUS, esc, safeUrl, fmt, shapePath, shapeSvg, initNav, getJSON, timeAgo, photo, LOGO };
  document.addEventListener("DOMContentLoaded", initNav);
})(window);
