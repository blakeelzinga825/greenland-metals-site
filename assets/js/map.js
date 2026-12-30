/* Greenland Metals: interactive map
 * Leaflet 1.9 + a custom canvas layer for the 1,276 GEUS occurrences.
 */
(function () {
  "use strict";
  const { GROUPS, SIGNIFICANCE, STATUS, esc, safeUrl, fmt, drawSymbol, shapeSvg, mineSvg, shortName, projectUrl, companyUrl, getJSON, photo } = window.GM;
  let images = {}, references = {};

  const CURRENT_YEAR = new Date().getFullYear();
  const GL_BOUNDS = L.latLngBounds([59.2, -74], [83.8, -11]);
  const DATA = "data/";

  const state = {
    occ: [], projects: [], tours: [], timeline: [], details: null, detailsPromise: null,
    groups: new Set(Object.keys(GROUPS)),
    sig: new Set(Object.keys(SIGNIFICANCE)),
    commodities: new Set(),
    region: "",
    statusFilter: new Set(Object.keys(STATUS)),
    visible: [],
    selected: null,          // {type:'occ'|'project', id}
    hover: null,
    time: { on: false, year: 1950, playing: false, timer: null },
    tour: null,
    layers: {}
  };

  /* ---------------- map + basemaps ---------------- */
  const map = L.map("map", {
    zoomControl: false, maxZoom: 15, worldCopyJump: false,
    zoomSnap: 0.25, zoomDelta: 0.5,
    attributionControl: true
  });
  window.GM.wheelZoom(map, { surface: document.querySelector(".map-wrap") });
  window.GM.limitMap(map, { top: 100 });
  L.control.zoom({ position: "bottomright" }).addTo(map);
  L.control.scale({ position: "bottomright", imperial: false }).addTo(map);
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');

  const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/";
  // Drawn from a file on this site, so it needs no tile provider or API key.
  let darkLayer = null;
  function darkBasemap() {
    if (darkLayer) return darkLayer;
    const layer = darkLayer = L.geoJSON(null, {
      renderer: L.canvas({ pane: "tilePane", padding: 0.5 }), interactive: false,
      attribution: 'Coastline &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, ice: Natural Earth, <a href="https://www.geus.dk">GEUS</a>',
      style: f => ({ stroke: false, fillOpacity: 1, fillColor: f.properties.id === "ice" ? "#36404d" : "#252d38" })
    });
    getJSON(DATA + "basemap-dark.geojson").then(gj => layer.addData(gj))
      .catch(err => { darkLayer = null; console.error(err); });   // choosing Dark again retries
    return layer;
  }
  // The printed-map background: rock provinces, ice and sea, all from files on this site.
  let geologyBase = null;
  const NO_PROVINCE = "#d9d5c6";
  const range = (from, to, step) => Array.from({ length: (to - from) / step + 1 }, (_, i) => from + i * step);
  const MERIDIANS = range(-180, 180, 10), PARALLELS = range(-85, 85, 5);
  const GRATICULE = { type: "Feature", properties: { id: "graticule" }, geometry: { type: "MultiLineString", coordinates:
    MERIDIANS.map(lon => [[lon, -85], [lon, 85]]).concat(PARALLELS.map(lat => [[-180, lat], [180, lat]])) } };
  /* degrees along the map edge, beside the lines above */
  const gridLabels = L.DomUtil.create("div", "grid-labels", document.querySelector(".map-wrap"));
  gridLabels.setAttribute("aria-hidden", "true");
  function drawGridLabels() {
    const size = map.getSize(), at = (lat, lon) => map.latLngToContainerPoint([lat, lon]);
    // zoomed out, label every second or third line so the numbers do not run into each other
    const perDegree = at(0, 1).x - at(0, 0).x, step = (sizes, gap) => sizes.find(d => d * perDegree >= gap) || sizes[sizes.length - 1];
    const lonStep = step([10, 20, 30], 44), latStep = step([5, 10, 20], 18);
    gridLabels.innerHTML = MERIDIANS.filter(lon => lon % lonStep === 0).map(lon => ({ lon, x: at(70, lon).x })).filter(m => m.x > 40 && m.x < size.x - 30).map(m => `<span class="lon" style="left:${m.x}px">${Math.abs(m.lon)}°${m.lon % 180 === 0 ? "" : m.lon < 0 ? "W" : "E"}</span>`).join("")
      + PARALLELS.filter(lat => lat % latStep === 0).map(lat => ({ lat, y: at(lat, -40).y })).filter(p => p.y > 60 && p.y < size.y - 30).map(p => `<span class="lat" style="top:${p.y}px">${Math.abs(p.lat)}°${p.lat < 0 ? "S" : p.lat > 0 ? "N" : ""}</span>`).join("");
  }
  map.on("move resize", () => { if (geologyBase && map.hasLayer(geologyBase)) drawGridLabels(); });
  function geologyBasemap() {
    if (geologyBase) return geologyBase;
    const layer = geologyBase = L.geoJSON(null, {
      renderer: L.canvas({ pane: "tilePane", padding: 0.5 }), interactive: false,
      attribution: 'Coastline &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, geology: <a href="https://www.geus.dk">GEUS</a>, simplified, ice: Natural Earth',
      style: f => f.properties.id === "graticule" ? { color: "#aebcbd", weight: 0.8 } : f.properties.id === "ice" ? { color: "#8fa5a9", weight: 0.7, fillOpacity: 1, fillColor: "#fbfcfb" }
        : f.properties.id === "land" ? { color: "#3a4a52", weight: 0.8, fillOpacity: 1, fillColor: NO_PROVINCE }
        : { color: "#6d6a5c", weight: 0.4, fillOpacity: 1, fillColor: f.color }
    });
    Promise.all([getJSON(DATA + "basemap-dark.geojson"), getJSON(DATA + "geology.geojson"), getJSON(DATA + "geology-guide.json")]).then(([base, geo, guide]) => {
      const color = new Map(guide.provinces.map(p => [p.id, p.color]));
      layer.addData(GRATICULE);
      layer.addData({ type: "FeatureCollection", features: base.features.filter(f => f.properties.id === "land") });
      layer.addData({ type: "FeatureCollection", features: geo.features.filter(f => color.has(f.properties.id)).map(f => ({ ...f, color: color.get(f.properties.id) })) });
      layer.addData({ type: "FeatureCollection", features: geo.features.filter(f => f.properties.id === "ice") });
    }).catch(err => { geologyBase = null; console.error(err); });   // choosing Geology again retries
    return layer;
  }
  const BASEMAPS = {
    geology: { label: "Geology", light: true, layers: () => [geologyBasemap()] },
    satellite: {
      label: "Satellite",
      layers: () => [
        L.tileLayer(ESRI + "World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 18, maxNativeZoom: 17, attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics" }),
        L.tileLayer(ESRI + "Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", { maxZoom: 18, maxNativeZoom: 16, opacity: 0.75, pane: "labelsPane" })
      ]
    },
    terrain: {
      label: "Terrain", light: true,
      layers: () => [L.tileLayer(ESRI + "World_Topo_Map/MapServer/tile/{z}/{y}/{x}", { maxZoom: 18, maxNativeZoom: 17, attribution: "Basemap &copy; Esri, HERE, Garmin, USGS, NGA" })]
    },
    ocean: {
      label: "Ocean", light: true,
      layers: () => [
        L.tileLayer(ESRI + "Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}", { maxZoom: 16, maxNativeZoom: 13, attribution: "Basemap &copy; Esri, GEBCO, NOAA, Garmin" }),
        L.tileLayer(ESRI + "Ocean/World_Ocean_Reference/MapServer/tile/{z}/{y}/{x}", { maxZoom: 16, maxNativeZoom: 13, pane: "labelsPane" })
      ]
    },
    dark: {
      label: "Dark",
      layers: () => [darkBasemap()]
    }
  };
  map.createPane("labelsPane").style.zIndex = 420;
  map.getPane("labelsPane").style.pointerEvents = "none";
  map.createPane("icePane").style.zIndex = 360;
  map.createPane("provincePane").style.zIndex = 370;
  map.createPane("tractPane").style.zIndex = 380;
  map.createPane("licencePane").style.zIndex = 390;
  map.createPane("occPane").style.zIndex = 450;
  map.getPane("occPane").style.pointerEvents = "none";
  map.createPane("townPane").style.zIndex = 455;
  map.getPane("townPane").style.pointerEvents = "none";

  let onLight = false, baseLayers = [];
  function setBasemap(key) {
    baseLayers.forEach(l => map.removeLayer(l));
    baseLayers = BASEMAPS[key].layers();
    baseLayers.forEach(l => l.addTo(map));
    // light backgrounds need dark labels and lines, photographic ones need light labels and lines
    onLight = !!BASEMAPS[key].light;
    map.getContainer().classList.toggle("light-map", onLight);
    map.getContainer().classList.toggle("base-geology", key === "geology");
    gridLabels.hidden = key !== "geology";
    if (key === "geology") drawGridLabels();
    Object.entries(licLayers).forEach(([kind, l]) => l.setStyle(licStyle(kind)));
    if (map.hasLayer(occLayer)) occLayer.redraw();
    document.querySelectorAll("#basemaps button").forEach(b => b.setAttribute("aria-checked", b.dataset.key === key));
  }
  const bmWrap = document.getElementById("basemaps");
  Object.entries(BASEMAPS).forEach(([k, v]) => {
    const b = document.createElement("button");
    b.type = "button"; b.dataset.key = k; b.setAttribute("role", "radio"); b.textContent = v.label;
    b.addEventListener("click", () => {
      setBasemap(k); renderLegend();
      try { localStorage.setItem("gm-background", k); } catch (e) {}
    });
    bmWrap.appendChild(b);
  });
  // phones: one button opens the map backgrounds and the legend together
  const optsBtn = document.getElementById("btn-mapopts"), mapWrap = document.querySelector(".map-wrap");
  function setMapOpts(open) { mapWrap.classList.toggle("opts-open", open); optsBtn.setAttribute("aria-expanded", open); }
  optsBtn.addEventListener("click", () => setMapOpts(!mapWrap.classList.contains("opts-open")));
  map.on("click movestart", () => setMapOpts(false));
  fitGreenland(false);

  function fitGreenland(animate) {
    map.fitBounds(GL_BOUNDS, { animate: !!animate, paddingTopLeft: [20, 60], paddingBottomRight: [20, 80] });
  }

  /* ---------------- canvas occurrence layer ---------------- */
  const OccLayer = L.Layer.extend({
    onAdd(m) {
      this._map = m;
      this._canvas = L.DomUtil.create("canvas", "occ-canvas");
      this._ctx = this._canvas.getContext("2d");
      m.getPane("occPane").appendChild(this._canvas);
      m.on("move resize zoomend viewreset", this._redraw, this);
      // hide only while Leaflet scales the map with CSS; wheel, pinch and fly-to redraw every frame
      m.on("zoomanim", () => { this._canvas.style.opacity = 0; }, this);
      m.on("zoomend", () => { this._canvas.style.opacity = 1; }, this);
      this._redraw();
    },
    onRemove(m) {
      L.DomUtil.remove(this._canvas);
      m.off("move resize zoomend viewreset", this._redraw, this);
      this._pts = [];
    },
    redraw() { if (this._map) this._redraw(); },
    _redraw() {
      const m = this._map, size = m.getSize(), dpr = window.devicePixelRatio || 1;
      const c = this._canvas, ctx = this._ctx;
      if (c.width !== size.x * dpr || c.height !== size.y * dpr) {
        c.width = size.x * dpr; c.height = size.y * dpr;
        c.style.width = size.x + "px"; c.style.height = size.y + "px";
      }
      L.DomUtil.setPosition(c, m.containerPointToLayerPoint([0, 0]));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size.x, size.y);
      const z = m.getZoom();
      const scale = z < 3.5 ? 0.78 : z < 5 ? 0.92 : z < 7 ? 1.08 : 1.25;
      const pts = [];
      const pad = 20;
      const timeOn = state.time.on, Y = state.time.year;
      for (const o of state.visible) {
        const p = m.latLngToContainerPoint([o.lat, o.lon]);
        if (p.x < -pad || p.y < -pad || p.x > size.x + pad || p.y > size.y + pad) continue;
        const sig = SIGNIFICANCE[o.s];
        const r = sig.r * scale;
        let alpha = o.s === "indication" ? 0.78 : 0.95;
        let active = false;
        if (timeOn) {
          active = !!(o.act && o.act.some(a => a.from <= Y && (a.to == null ? CURRENT_YEAR : a.to) >= Y));
          alpha = active ? 1 : 0.16;
        }
        pts.push({ o, x: p.x, y: p.y, r, alpha, active });
      }
      // draw small first, big last
      for (const q of pts) {
        const g = GROUPS[q.o.g];
        ctx.globalAlpha = q.alpha;
        drawSymbol(ctx, g.shape, g.color, q.x, q.y, q.r);
        if (q.o.s === "mine-open" || q.o.s === "mine-closed") {
          ctx.lineWidth = 1.6;
          ctx.strokeStyle = onLight ? "#192b35" : "#ffffff";
          ctx.setLineDash(q.o.s === "mine-closed" ? [2.5, 2] : []);
          ctx.beginPath(); ctx.arc(q.x, q.y, q.r + 4, 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash([]);
        }
        if (q.active) {
          ctx.lineWidth = 2; ctx.strokeStyle = onLight ? "#8a4522" : "#f0b08c";
          ctx.beginPath(); ctx.arc(q.x, q.y, q.r + 7, 0, Math.PI * 2); ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      const hl = (o, color, w, extra) => {
        const q = pts.find(t => t.o === o); if (!q) return;
        ctx.lineWidth = w; ctx.strokeStyle = color;
        ctx.beginPath(); ctx.arc(q.x, q.y, q.r + extra, 0, Math.PI * 2); ctx.stroke();
      };
      if (state.hover && state.hover.type === "occ") hl(state.hover.o, onLight ? "#192b35" : "#ffffff", 2, 5);
      if (state.selected && state.selected.type === "occ") {
        const o = state.occById.get(state.selected.id);
        if (o) hl(o, onLight ? "#8a4522" : "#f0b08c", 3.5, 6);
      }
      this._pts = pts;
    },
    hit(cp) {
      if (!this._pts) return null;
      let best = null, bd = Infinity;
      for (let i = this._pts.length - 1; i >= 0; i--) {
        const q = this._pts[i];
        if (state.time.on && !q.active && q.alpha < 0.2) continue;
        const d = Math.hypot(q.x - cp.x, q.y - cp.y);
        const tol = Math.max(q.r + 3, 7);
        if (d <= tol && d < bd) { bd = d; best = q.o; }
      }
      return best;
    }
  });
  const occLayer = new OccLayer();
  const licLayers = {};

  /* ---------------- helpers ---------------- */
  /* element or mineral printed beside each mine symbol, as on a mineral map */
  const PROJECT_CODE = {
    nalunaq: "Au", "white-mountain": "anorthosite", tanbreez: "REE, Zr", malmbjerg: "Mo", amitsoq: "graphite", "gam-anorthosite": "anorthosite",
    dundas: "Ti", citronen: "Zn, Pb", aappaluttoq: "ruby", kvanefjeld: "REE, U", skaergaard: "Pd, Au", sarfartoq: "REE",
    "black-angel": "Zn, Pb", disko: "Ni, Cu", kangerluarsuk: "Zn, Pb", isua: "Fe", motzfeldt: "Nb, Ta", storo: "Au", nanoq: "Au",
    ivittuut: "cryolite", qullissat: "coal", blyklippen: "Pb, Zn", josva: "Cu", frederik7: "Cu", "maarmorilik-marble": "marble",
    akuliaruseq: "graphite", seqi: "olivine", qaarsut: "coal", "cape-york": "Fe", uiffaq: "Fe", norse: "Fe"
  };

  function distKm(a, b, c, d) {
    const R = 6371, toR = Math.PI / 180;
    const dLat = (c - a) * toR, dLon = (d - b) * toR;
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(a * toR) * Math.cos(c * toR) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  function fmtCoord(lat, lon) {
    return `${Math.abs(lat).toFixed(3)}°${lat >= 0 ? "N" : "S"}, ${Math.abs(lon).toFixed(3)}°${lon >= 0 ? "E" : "W"}`;
  }
  function groupBadge(g) {
    const G = GROUPS[g];
    return `<span class="badge">${shapeSvg(G.shape, G.color, 14)}${esc(G.label)}</span>`;
  }
  function statusBadge(st) {
    const S = STATUS[st];
    return `<span class="badge">${mineSvg(st, 18)}${esc(S.label)}</span>`;
  }

  /* ---------------- project pins ---------------- */
  const pinLayer = L.layerGroup();
  const pinMarkers = new Map();
  function pinIcon(p, extraClass) {
    return L.divIcon({
      className: "pin-icon",
      iconSize: [24, 24], iconAnchor: [12, 12],
      html: `<div class="pin ${p.status} ${extraClass || ""}">${mineSvg(p.status, 24)}<div class="pin-label">${esc(shortName(p.name))} <i>${esc(PROJECT_CODE[p.id] || "")}</i></div></div>`
    });
  }

  function buildPins() {
    state.projects.forEach(p => {
      const m = L.marker([p.lat, p.lon], { icon: pinIcon(p), riseOnHover: true, keyboard: true, title: p.name, zIndexOffset: p.status === "operating" ? 1000 : p.status === "development" ? 800 : 0 });
      m.on("click", () => select({ type: "project", id: p.id }, true));
      m.on("mouseover", (e) => showTip(e.containerPoint || map.latLngToContainerPoint(m.getLatLng()), `<div class="ht-name">${esc(p.name)}</div><div class="ht-sub">${esc(STATUS[p.status].label)}, ${esc(p.commodities.slice(0, 3).join(", "))}</div>`));
      m.on("mouseout", hideTip);
      pinMarkers.set(p.id, m);
      pinLayer.addLayer(m);
    });
  }
  function refreshPins() {
    const Y = state.time.year;
    state.projects.forEach(p => {
      const m = pinMarkers.get(p.id);
      let cls = "", show = state.statusFilter.has(p.status);
      if (state.time.on) {
        const active = (p.periods || []).some(([a, b]) => a <= Y && (b == null ? CURRENT_YEAR : b) >= Y);
        const ended = (p.periods || []).length && (p.periods || []).every(([a, b]) => b != null && b < Y);
        const planned = p.planned && Y >= p.planned.year;
        if (active) cls = "";
        else if (planned) cls = "planned";
        else if (ended) cls = "dim";
        else show = false;
      }
      if (state.selected && state.selected.type === "project" && state.selected.id === p.id) cls += " sel";
      m.setIcon(pinIcon(p, cls));
      if (show && !pinLayer.hasLayer(m)) pinLayer.addLayer(m);
      if (!show && pinLayer.hasLayer(m)) pinLayer.removeLayer(m);
    });
  }

  /* ---------------- licences / tracts / towns ---------------- */
  const LICENCES = {
    exploitation: { legend: "Mining licence", label: "Mining (exploitation) licences", desc: "The right to build and run a mine, for up to 30 years", light: "#8a4522", dark: "#ffb48c", weight: 2.4, fillOpacity: 0.28 },
    exploration:  { legend: "Exploration licence", label: "Exploration licences", desc: "The right to look for minerals in an area", light: "#192b35", dark: "#ffffff", weight: 1.2, fillOpacity: 0.05, dashArray: "5 3" },
    "small-scale": { legend: "Small-scale licence", label: "Small-scale licences", desc: "Held by residents of Greenland", light: "#8c2350", dark: "#ff9cc4", weight: 1.6, fillOpacity: 0.2 },
    application:  { legend: "Pending", label: "Pending applications", desc: "Not yet granted", light: "#505c5e", dark: "#d8e0df", weight: 1.4, fillOpacity: 0.05, dashArray: "2 4" }
  };
  function licStyle(kind) {
    const l = LICENCES[kind], color = onLight ? l.light : l.dark;
    return { color, fillColor: color, weight: l.weight, fillOpacity: l.fillOpacity, dashArray: l.dashArray };
  }
  function buildLicences(gj) {
    Object.keys(LICENCES).forEach(kind => {
      licLayers[kind] = L.geoJSON({ type: "FeatureCollection", features: gj.features.filter(f => f.properties.kind === kind) }, {
        pane: "licencePane",
        style: () => licStyle(kind),
        onEachFeature: (f, layer) => {
          const p = f.properties;
          layer.bindPopup(() => `<h4>${esc(p.owner || "Pending applicant")}</h4>
            <dl><dt>Licence</dt><dd>${esc(p.code || "–")}</dd><dt>Type</dt><dd>${esc(LICENCES[kind].label.replace(/s$/, ""))}</dd>
            <dt>Status</dt><dd>${esc(p.status)}</dd><dt>Area</dt><dd>${p.area ? esc(Number(p.area).toLocaleString("en-US")) + " km²" : "–"}</dd>
            ${p.granted ? `<dt>Granted</dt><dd>${esc(p.granted)}</dd>` : ""}${p.expires ? `<dt>Expires</dt><dd>${esc(p.expires)}</dd>` : ""}
            ${!p.granted && p.applied ? `<dt>Applied</dt><dd>${esc(p.applied)}</dd>` : ""}</dl>`, { maxWidth: 300 });
          layer.on("mouseover", () => layer.setStyle({ weight: LICENCES[kind].weight + 1.5, fillOpacity: LICENCES[kind].fillOpacity + 0.15 }));
          layer.on("mouseout", () => layer.setStyle(licStyle(kind)));
        }
      });
    });
  }
  const TRACT_GROUP = { "Rare Earth Element": "critical", "Nickel": "base", "Gold": "precious", "Zinc": "base", "Copper": "base", "Tungsten": "ferro" };
  let tractLayer = null;
  function buildTracts(gj) {
    tractLayer = L.geoJSON(gj, {
      pane: "tractPane",
      style: f => { const c = GROUPS[TRACT_GROUP[f.properties.workshop] || "industrial"].color; return { color: c, weight: 1, opacity: 0.8, fillColor: c, fillOpacity: 0.12 }; },
      onEachFeature: (f, layer) => {
        const p = f.properties;
        layer.bindPopup(`<h4>${esc(p.workshop)} assessment, tract ${esc(p.tract)}</h4>
          <dl><dt>Deposit type</dt><dd>${esc(p.type || "–")}</dd><dt>Assessed</dt><dd>${esc(p.year)} GEUS workshop</dd>
          <dt>Known deposits</dt><dd>${esc(Math.round(Number(p.known) || 0))}</dd><dt>Undiscovered, estimated</dt><dd>${esc(Math.round(Number(p.undiscovered) || 0))}</dd></dl>
          <p style="margin:8px 0 0;color:var(--muted);font-size:12px">An area whose geology GEUS judged could hold deposits of this type. The number of undiscovered deposits is an expert estimate, not a discovery.</p>
          ${p.report ? `<p style="margin:6px 0 0"><a href="${esc(safeUrl(p.report))}" target="_blank" rel="noopener">GEUS Geology &amp; Ore report</a></p>` : ""}`, { maxWidth: 300 });
      }
    });
  }

  /* ---------------- geology: provinces + ice (loaded the first time either is switched on) ---------------- */
  const GEO_CREDIT = 'Geology: <a href="https://www.geus.dk">GEUS</a>';
  const ICE_COLOR = "#c3d8dc", ICEFREE_COLOR = "#b36b45";
  let geology = null, geologyPromise = null;
  function loadGeology() {
    if (!geologyPromise) geologyPromise = Promise.all([getJSON(DATA + "geology.geojson"), getJSON(DATA + "geology-guide.json")])
      .then(([gj, guide]) => (geology = buildGeology(gj, guide)))
      .catch(err => { geologyPromise = null; throw err; });
    return geologyPromise;
  }
  // Keep popups clear of the buttons along the top of the map (two rows on small screens).
  const geoPopup = () => ({ maxWidth: 300, className: "geo-popup", autoPanPaddingTopLeft: [12, window.innerWidth < 900 ? 104 : 60], autoPanPaddingBottomRight: [12, 12] });
  function provincePopup(p, guide) {
    const projects = p.projects.map(id => state.projectById.get(id)).filter(Boolean);
    return `<h4>${esc(p.name)}</h4><div class="gp-age">${esc(p.age)}</div><p>${esc(p.text)}</p>
      ${projects.length ? `<div class="gp-projects">${projects.map(x => `<button type="button" class="chip" data-geo-project="${esc(x.id)}">${esc(shortName(x.name))}</button>`).join("")}</div>` : ""}
      <p class="gp-note">${esc(guide.note)} Source: ${guide.sources.map(s => `<a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener">${esc(s.title)}</a>`).join(", ")}</p>`;
  }
  function buildGeology(gj, guide) {
    const info = new Map(guide.provinces.map(p => [p.id, p]));
    const isIce = f => f.properties.id === "ice";
    const provStyle = f => { const c = info.get(f.properties.id).color; return { color: c, weight: 1, opacity: 0.9, fillColor: c, fillOpacity: 0.5 }; };
    // With both layers on, the province colours already mark the ice-free land.
    const iceStyle = f => {
      const c = isIce(f) ? ICE_COLOR : ICEFREE_COLOR, hide = !isIce(f) && map.hasLayer(provinces);
      return { color: c, weight: 0.6, opacity: hide ? 0 : 0.6, fillColor: c, fillOpacity: hide ? 0 : isIce(f) ? 0.4 : 0.55 };
    };
    const provinces = L.geoJSON(gj, {
      pane: "provincePane", attribution: GEO_CREDIT, filter: f => !isIce(f) && info.has(f.properties.id), style: provStyle,
      onEachFeature: (f, layer) => {
        layer.bindPopup(() => provincePopup(info.get(f.properties.id), guide), geoPopup());
        layer.on("mouseover", () => layer.setStyle({ weight: 2, fillOpacity: 0.68 }));
        layer.on("mouseout", () => layer.setStyle(provStyle(f)));
      }
    });
    const ice = L.geoJSON(gj, {
      pane: "icePane", attribution: 'Ice: Natural Earth, <a href="https://www.geus.dk">GEUS</a>',
      style: iceStyle,
      onEachFeature: (f, layer) => {
        const t = isIce(f) ? guide.ice : guide.icefree;
        layer.bindPopup(`<h4>${esc(t.name)}</h4><p>${esc(t.text)}</p>`, geoPopup());
      }
    });
    provinces.on("add remove", () => ice.setStyle(iceStyle));
    return { guide, provinces, ice };
  }
  // The layers arrive after a short download, so check the box is still ticked before showing them.
  function toggleGeology(key, on) {
    const d = LAYER_DEFS.find(x => x.key === key);
    if (!on) { if (geology) map.removeLayer(geology[key]); renderGeologyKey(d, false); return; }
    d.note.textContent = "Loading…";
    loadGeology().then(g => {
      d.note.textContent = d.desc;
      if (!d.cb.checked) return;
      g[key].addTo(map);
      renderGeologyKey(d, true); renderLegend();
    }).catch(err => {
      console.error(err);
      d.cb.checked = false; d.on = false; renderLegend();
      d.note.textContent = "Could not load. Tick to try again.";
    });
  }
  function renderGeologyKey(d, on) {
    if (d.key !== "provinces") return;
    if (!d.keyEl) {
      d.keyEl = document.createElement("div"); d.keyEl.className = "geo-key";
      d.cb.closest(".layer-row").after(d.keyEl);
      d.keyEl.addEventListener("click", e => { const b = e.target.closest("[data-prov]"); if (b) showProvince(b.dataset.prov); });
    }
    d.keyEl.hidden = !on;
    if (on) d.keyEl.innerHTML = geology.guide.provinces.map(p => `<button type="button" data-prov="${esc(p.id)}"><span class="lsw" style="background:${p.color}"></span>${esc(p.name)}</button>`).join("");
  }
  function showProvince(id) {
    const p = geology.guide.provinces.find(x => x.id === id);
    if (window.innerWidth < 900 && !sidebar.classList.contains("collapsed")) sbt.click();
    closeDrawer(); map.closePopup();
    map.setView([p.view[0], p.view[1]], p.view[2], { animate: false });
    L.popup(geoPopup()).setLatLng([p.view[0], p.view[1]]).setContent(provincePopup(p, geology.guide)).openOn(map);
  }
  map.getContainer().addEventListener("click", e => {
    const b = e.target.closest("[data-geo-project]"); if (!b) return;
    map.closePopup(); select({ type: "project", id: b.dataset.geoProject }, true);
  });

  const townLayer = L.layerGroup();
  function buildTowns(gj) {
    gj.features.forEach(f => {
      const p = f.properties; if (!p.name) return;
      const big = /Town/.test(p.type);
      if (!big && !/Settlement > 200|Airfield|Station/.test(p.type)) return;
      const [lon, lat] = f.geometry.coordinates;
      const m = L.marker([lat, lon], {
        pane: "townPane", interactive: false, keyboard: false,
        icon: L.divIcon({ className: "", iconSize: [6, 6], iconAnchor: [3, 3], html: `<div class="town-dot"></div><div class="town-label ${big ? "city" : ""}" style="position:absolute;left:8px;top:-6px">${esc(p.name)}</div>` })
      });
      m._big = big;
      townLayer.addLayer(m);
    });
  }
  function updateTownVisibility() {
    const z = map.getZoom();
    townLayer.eachLayer(m => { const el = m.getElement(); if (el) el.style.display = (m._big ? z >= 4 : z >= 6.5) ? "" : "none"; });
  }

  /* ---------------- layer list ---------------- */
  const LAYER_DEFS = [
    { key: "occ", label: "Mineral occurrences (GEUS)", desc: "Every site in the GEUS database, from indications to mines", sw: "linear-gradient(90deg,#d9a92b 0 25%,#c8774a 0 50%,#7c6bb0 0 75%,#6b9445 0)", on: true, add: () => occLayer.addTo(map), remove: () => map.removeLayer(occLayer) },
    { key: "pins", label: "Mines and projects", desc: "Operating, planned, suspended and closed", sw: "#192b35", on: true, add: () => pinLayer.addTo(map), remove: () => map.removeLayer(pinLayer) },
    ...["exploitation", "exploration", "small-scale", "application"].map(key => {
      const l = LICENCES[key];
      return { key, label: l.label, desc: l.desc, sw: `${l.light}33;border:2px ${l.dashArray ? "dashed" : "solid"} ${l.light}`, on: key === "exploitation" };
    }),
    { key: "tracts", label: "Mineral assessment areas", desc: "Where GEUS judged that undiscovered deposits are possible", sw: "repeating-linear-gradient(45deg,#7c6bb0 0 2px,transparent 2px 5px)", on: false, add: () => tractLayer && tractLayer.addTo(map), remove: () => tractLayer && map.removeLayer(tractLayer) },
    { key: "provinces", label: "Geological provinces", desc: "Click a region to read its age and origin", sw: "linear-gradient(90deg,#d8b3a8 0 25%,#dcc98c 0 50%,#93b5ab 0 75%,#b3a6c4 0)", on: false, add: () => toggleGeology("provinces", true), remove: () => toggleGeology("provinces", false) },
    { key: "ice", label: "Ice cover and ice-free land", desc: "Where rock is exposed and where ice hides it", sw: `linear-gradient(90deg,${ICE_COLOR} 0 50%,${ICEFREE_COLOR} 0)`, on: false, add: () => toggleGeology("ice", true), remove: () => toggleGeology("ice", false) },
    { key: "towns", label: "Towns and settlements", desc: "", sw: "#ffffff", on: true, add: () => { townLayer.addTo(map); updateTownVisibility(); }, remove: () => map.removeLayer(townLayer) }
  ];
  function buildLayerList() {
    const wrap = document.getElementById("layer-list");
    LAYER_DEFS.forEach(d => {
      if (!d.add) { d.add = () => licLayers[d.key] && licLayers[d.key].addTo(map); d.remove = () => licLayers[d.key] && map.removeLayer(licLayers[d.key]); }
      const row = document.createElement("label");
      row.className = "layer-row";
      row.innerHTML = `<input type="checkbox" ${d.on ? "checked" : ""}><span class="lsw" style="background:${d.sw}"></span><span>${esc(d.label)}${d.desc ? `<span class="ld">${esc(d.desc)}</span>` : ""}</span>`;
      const cb = row.querySelector("input");
      cb.addEventListener("change", () => { cb.checked ? d.add() : d.remove(); d.on = cb.checked; renderLegend(); });
      d.cb = cb; d.note = row.querySelector(".ld");
      wrap.appendChild(row);
      if (d.on) d.add();
    });
  }
  function setLayer(key, on) {
    const d = LAYER_DEFS.find(x => x.key === key); if (!d || d.on === on) return;
    d.cb.checked = on; on ? d.add() : d.remove(); d.on = on; renderLegend();
  }

  /* ---------------- filters ---------------- */
  function passes(o, ignore) {
    if (ignore !== "group" && !state.groups.has(o.g)) return false;
    if (ignore !== "sig" && !state.sig.has(o.s)) return false;
    if (ignore !== "region" && state.region && o.a !== state.region) return false;
    if (ignore !== "commodity" && state.commodities.size && !o.c.some(c => state.commodities.has(c))) return false;
    return true;
  }
  function applyFilters() {
    state.visible = state.occ.filter(o => passes(o));
    state.visible.sort((a, b) => SIGNIFICANCE[a.s].rank - SIGNIFICANCE[b.s].rank);
    occLayer.redraw();
    updateCounts();
    renderStats();
    writeHash();
  }

  function buildGroupFilters() {
    const wrap = document.getElementById("group-filters");
    wrap.innerHTML = Object.entries(GROUPS).map(([k, g]) =>
      `<button type="button" class="gbtn" data-g="${k}" aria-pressed="true" title="${esc(g.examples)}">${shapeSvg(g.shape, g.color, 16)}<span class="gl">${esc(g.label)}</span><span class="gc" data-gc="${k}"></span></button>`).join("");
    wrap.addEventListener("click", e => {
      const b = e.target.closest(".gbtn"); if (!b) return;
      const k = b.dataset.g;
      if (e.altKey || e.metaKey) { state.groups = new Set([k]); }
      else state.groups.has(k) ? state.groups.delete(k) : state.groups.add(k);
      syncGroupButtons(); renderCommodityList(); applyFilters();
    });
  }
  function syncGroupButtons() {
    document.querySelectorAll(".gbtn").forEach(b => b.setAttribute("aria-pressed", state.groups.has(b.dataset.g)));
  }
  function buildSigFilters() {
    const wrap = document.getElementById("sig-filters");
    wrap.innerHTML = Object.entries(SIGNIFICANCE).slice().map(([k, s]) => {
      const d = Math.round(s.r * 2);
      const ring = k === "mine-open" ? "box-shadow:0 0 0 2px #f8faf9,0 0 0 3.5px #192b35;" : k === "mine-closed" ? "outline:1.5px dashed #192b35;outline-offset:2px;" : "";
      return `<label class="sig-row"><input type="checkbox" data-s="${k}" checked><span class="sz"><i style="width:${d}px;height:${d}px;${ring}"></i></span><span>${esc(s.label)}</span><span class="n" data-sc="${k}"></span></label>`;
    }).join("");
    wrap.addEventListener("change", e => {
      const k = e.target.dataset.s; if (!k) return;
      e.target.checked ? state.sig.add(k) : state.sig.delete(k);
      renderCommodityList(); applyFilters();
    });
  }
  function syncSig() { document.querySelectorAll("[data-s]").forEach(i => { i.checked = state.sig.has(i.dataset.s); }); }

  document.querySelectorAll("[data-all],[data-none]").forEach(b => b.addEventListener("click", () => {
    const which = b.dataset.all || b.dataset.none, all = !!b.dataset.all;
    if (which === "groups") { state.groups = new Set(all ? Object.keys(GROUPS) : []); syncGroupButtons(); }
    if (which === "sig") { state.sig = new Set(all ? Object.keys(SIGNIFICANCE) : []); syncSig(); }
    renderCommodityList(); applyFilters();
  }));

  function renderCommodityList() {
    const q = document.getElementById("commodity-search").value.trim().toLowerCase();
    const counts = new Map();
    state.occ.forEach(o => { if (!passes(o, "commodity")) return; o.c.forEach(c => counts.set(c, (counts.get(c) || 0) + 1)); });
    state.commodities.forEach(c => { if (!counts.has(c)) counts.set(c, 0); });
    const items = [...counts.entries()].filter(([c]) => !q || c.toLowerCase().includes(q)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const wrap = document.getElementById("commodity-list");
    wrap.classList.toggle("has-selection", state.commodities.size > 0);
    wrap.innerHTML = items.length ? items.map(([c, n]) =>
      `<button type="button" class="chip" data-c="${esc(c)}" aria-pressed="${state.commodities.has(c)}">${esc(c)} <span class="count">${n}</span></button>`).join("")
      : `<span class="muted tiny">No matches in the current filters.</span>`;
    document.getElementById("clear-commodity").hidden = state.commodities.size === 0;
  }
  document.getElementById("commodity-list").addEventListener("click", e => {
    const b = e.target.closest("[data-c]"); if (!b) return;
    const c = b.dataset.c;
    state.commodities.has(c) ? state.commodities.delete(c) : state.commodities.add(c);
    renderCommodityList(); applyFilters();
  });
  document.getElementById("commodity-search").addEventListener("input", renderCommodityList);
  document.getElementById("clear-commodity").addEventListener("click", () => { state.commodities.clear(); renderCommodityList(); applyFilters(); });
  document.getElementById("region-filter").addEventListener("change", e => { state.region = e.target.value; renderCommodityList(); applyFilters(); });

  function updateCounts() {
    const gc = {}, sc = {};
    state.occ.forEach(o => {
      if (passes(o, "group")) gc[o.g] = (gc[o.g] || 0) + 1;
      if (passes(o, "sig")) sc[o.s] = (sc[o.s] || 0) + 1;
    });
    document.querySelectorAll("[data-gc]").forEach(el => { el.textContent = fmt(gc[el.dataset.gc] || 0); });
    document.querySelectorAll("[data-sc]").forEach(el => { el.textContent = fmt(sc[el.dataset.sc] || 0); });
    const pill = document.getElementById("count-pill");
    const filtered = state.visible.length !== state.occ.length;
    if (filtered) hideStart();
    pill.innerHTML = state.time.on
      ? `<b>${state.time.year}</b>: mines working that year are ringed`
      : `Showing <b>${fmt(state.visible.length)}</b> of ${fmt(state.occ.length)} occurrences${filtered ? ` <button class="linkbtn" id="reset-filters">Reset filters</button>` : ""}`;
    const rb = document.getElementById("reset-filters");
    if (rb) rb.addEventListener("click", resetFilters);
  }
  function resetFilters() {
    state.groups = new Set(Object.keys(GROUPS)); state.sig = new Set(Object.keys(SIGNIFICANCE));
    state.commodities.clear(); state.region = "";
    document.getElementById("region-filter").value = "";
    syncGroupButtons(); syncSig(); renderCommodityList(); applyFilters();
  }

  /* ---------------- legend ---------------- */
  function renderLegend() {
    const el = document.getElementById("legend");
    const min = el.classList.contains("min");
    const iceOn = geology && LAYER_DEFS.some(d => d.key === "ice" && d.on);
    const swatch = (color, label) => `<div class="lg-item"><span class="lg-sw" style="background:${color}"></span>${esc(label)}</div>`;
    const licOn = LAYER_DEFS.filter(d => LICENCES[d.key] && d.on);
    el.innerHTML = `<div class="lg-title"><span>Legend</span><button class="linkbtn" id="lg-toggle">${min ? "Show" : "Hide"}</button></div>
      <div class="lg-body">
        <div class="lg-grid">${Object.values(GROUPS).map(g => `<div class="lg-item">${shapeSvg(g.shape, g.color, 15)}${esc(g.short)}</div>`).join("")}</div>
        <div class="lg-note">Larger symbols are more advanced sites, from indication to mine.</div>
        <div class="lg-sec lg-grid">${Object.entries(STATUS).map(([k, s]) => `<div class="lg-item">${mineSvg(k, 17)}${esc(s.short)}</div>`).join("")}</div>
        ${licOn.length ? `<div class="lg-sec lg-grid">${licOn.map(d => `<div class="lg-item"><span class="lg-sw" style="background:${d.sw}"></span>${esc(LICENCES[d.key].legend)}</div>`).join("")}</div>` : ""}
        ${iceOn ? `<div class="lg-sec lg-grid">${swatch(ICE_COLOR, "Ice")}${map.hasLayer(geology.provinces) ? "" : swatch(ICEFREE_COLOR, "Ice-free land")}</div>` : ""}
        ${geologyBase && map.hasLayer(geologyBase) ? `<div class="lg-sec">Background colours show the age of the rock. <a href="geology.html#provinces">Key to the provinces</a></div>` : ""}
      </div>`;
    el.querySelector("#lg-toggle").addEventListener("click", () => { el.classList.toggle("min"); renderLegend(); });
  }

  /* ---------------- projects tab ---------------- */
  function buildProjectTab() {
    const sf = document.getElementById("status-filters");
    sf.innerHTML = Object.entries(STATUS).map(([k, s]) => {
      const n = state.projects.filter(p => p.status === k).length;
      return `<button type="button" class="chip" data-st="${k}" aria-pressed="true" title="${esc(s.desc)}">${mineSvg(k, 18)}${esc(s.label)} <span class="count">${n}</span></button>`;
    }).join("");
    sf.addEventListener("click", e => {
      const b = e.target.closest("[data-st]"); if (!b) return;
      const k = b.dataset.st;
      state.statusFilter.has(k) ? state.statusFilter.delete(k) : state.statusFilter.add(k);
      b.setAttribute("aria-pressed", state.statusFilter.has(k));
      renderProjectList(); refreshPins();
    });
    renderProjectList();
  }
  const STATUS_ORDER = ["operating", "development", "advanced", "dormant", "historic"];
  function renderProjectList() {
    const list = document.getElementById("project-list");
    const items = state.projects.filter(p => state.statusFilter.has(p.status))
      .sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status));
    list.innerHTML = items.map(p => {
      const S = STATUS[p.status];
      const yrs = (p.periods || []).map(([a, b]) => `${a}–${b == null ? "today" : b}`).join(", ");
      return `<button type="button" class="pcard" data-pid="${esc(p.id)}">
        ${mineSvg(p.status, 24)}<span><span class="pc-name">${esc(p.name)}</span>
        <span class="pc-com">${esc(p.commodities.slice(0, 4).join(", "))}</span>
        <span class="pc-sub">${esc(S.label)}. ${esc(p.region)}.${yrs ? ` Worked ${esc(yrs)}.` : ""}${p.planned ? ` Planned start ${esc(p.planned.year)}.` : ""}</span></span>
      </button>`;
    }).join("");
  }
  document.getElementById("project-list").addEventListener("click", e => {
    const b = e.target.closest("[data-pid]"); if (b) select({ type: "project", id: b.dataset.pid }, true);
  });

  /* ---------------- stats tab ---------------- */
  let licenceData = null;
  function hbars(el, rows, max) {
    max = max || Math.max(1, ...rows.map(r => r.v));
    el.innerHTML = rows.map(r => `<div class="hbar" title="${esc(r.label)}: ${fmt(r.v)}${r.tip ? " – " + esc(r.tip) : ""}">
      <span class="hl">${r.icon || ""}${esc(r.label)}</span><span class="ht"><span class="hf" style="display:block;width:${(r.v / max * 100).toFixed(1)}%;background:${r.color || "var(--accent)"}"></span></span><span class="hv">${fmt(r.v)}</span></div>`).join("");
  }
  function renderStats() {
    const vis = state.visible;
    const lic = licenceData ? licenceData.features : [];
    const nExploit = lic.filter(f => f.properties.kind === "exploitation").length;
    const nExplor = lic.filter(f => f.properties.kind === "exploration").length;
    const nRes = vis.filter(o => o.res).length;
    document.getElementById("kpis").innerHTML = [
      [fmt(vis.length), "occurrences shown"],
      [fmt(nRes), "with a listed resource or reserve"],
      [fmt(nExploit), "mining licences"],
      [fmt(nExplor), "exploration licences"]
    ].map(([v, l]) => `<div class="kpi"><div class="v">${v}</div><div class="l">${l}</div></div>`).join("");
    const gc = {};
    vis.forEach(o => { gc[o.g] = (gc[o.g] || 0) + 1; });
    const grows = Object.entries(GROUPS).map(([k, g]) => ({ label: g.short, v: gc[k] || 0, color: g.color, icon: shapeSvg(g.shape, g.color, 14), tip: g.examples })).sort((a, b) => b.v - a.v);
    hbars(document.getElementById("chart-groups"), grows);
    const cc = new Map();
    vis.forEach(o => o.c.forEach(c => cc.set(c, (cc.get(c) || 0) + 1)));
    const crows = [...cc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([c, v]) => ({ label: c, v, color: "var(--accent)" }));
    hbars(document.getElementById("chart-commodities"), crows);
    const oc = new Map();
    lic.filter(f => f.properties.kind === "exploration" || f.properties.kind === "exploitation").forEach(f => { const o = f.properties.owner || "Unknown"; oc.set(o, (oc.get(o) || 0) + 1); });
    const orows = [...oc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([c, v]) => ({ label: c.replace(/ (A\/S|ApS|Ltd\.?|Limited|Inc\.?)$/i, ""), v, color: "#8a4522" }));
    hbars(document.getElementById("chart-owners"), orows);
    document.getElementById("stats-table").innerHTML = `<table><thead><tr><th>Category</th><th class="num">Occurrences</th></tr></thead><tbody>${grows.map(r => `<tr><td>${esc(r.label)}</td><td class="num">${fmt(r.v)}</td></tr>`).join("")}</tbody></table>
      <table><thead><tr><th>Commodity</th><th class="num">Occurrences</th></tr></thead><tbody>${crows.map(r => `<tr><td>${esc(r.label)}</td><td class="num">${fmt(r.v)}</td></tr>`).join("")}</tbody></table>`;
  }

  /* ---------------- tabs + sidebar ---------------- */
  document.querySelectorAll(".tabs [role=tab]").forEach(t => t.addEventListener("click", () => showTab(t.dataset.tab)));
  function showTab(name) {
    document.querySelectorAll(".tabs [role=tab]").forEach(t => t.setAttribute("aria-selected", t.dataset.tab === name));
    document.querySelectorAll(".tab-panel").forEach(p => { p.hidden = p.dataset.panel !== name; });
  }
  const sidebar = document.getElementById("sidebar"), sbt = document.getElementById("sidebar-toggle");
  sbt.addEventListener("click", () => {
    const c = sidebar.classList.toggle("collapsed");
    sbt.setAttribute("aria-expanded", !c);
    setTimeout(() => map.invalidateSize(), 280);
  });
  if (window.innerWidth < 900) { sidebar.classList.add("collapsed"); sbt.setAttribute("aria-expanded", "false"); }
  // On small screens the open panel lies over the map and its own button: close it with ✕, Escape or a tap on the map beside it
  const sidebarCovers = () => window.innerWidth <= 900 && !sidebar.classList.contains("collapsed");
  document.getElementById("sidebar-close").addEventListener("click", () => { sbt.click(); sbt.focus(); });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && sidebarCovers() && drawer.hidden && e.target.id !== "search") { sbt.click(); sbt.focus(); }
  });
  mapWrap.addEventListener("click", e => {
    if (!sidebarCovers() || sbt.contains(e.target)) return;
    e.stopPropagation(); e.preventDefault();
    sbt.click();
  }, true);

  document.getElementById("btn-reset").addEventListener("click", () => { closeDrawer(); fitGreenland(true); });
  document.getElementById("btn-fullscreen").addEventListener("click", () => {
    const el = document.querySelector(".atlas");
    if (!document.fullscreenElement) (el.requestFullscreen || el.webkitRequestFullscreen || (() => {})).call(el);
    else (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  });
  document.addEventListener("fullscreenchange", () => setTimeout(() => map.invalidateSize(), 120));

  /* ---------------- "Start here" panel ---------------- */
  // Closing it is remembered. Using the map (a site, tour, filter, year or area report) only puts it away until the next visit.
  const startBox = document.getElementById("start-here"), START_KEY = "gm-start-closed";
  function showStart() {
    let closed = null;
    try { closed = localStorage.getItem(START_KEY); } catch (e) {}
    if (!startBox || closed) return;
    startBox.hidden = false;
    mapWrap.classList.add("start-on");
  }
  function hideStart() {
    if (!startBox) return;
    startBox.hidden = true;
    mapWrap.classList.remove("start-on");
  }
  if (startBox) {
    const toggle = document.getElementById("start-toggle");
    toggle.addEventListener("click", () => toggle.setAttribute("aria-expanded", startBox.classList.toggle("open")));
    document.getElementById("start-close").addEventListener("click", () => {
      hideStart();
      try { localStorage.setItem(START_KEY, "1"); } catch (e) {}
    });
    startBox.addEventListener("click", e => {
      const b = e.target.closest("[data-start-tab]"); if (!b) return;
      if (sidebar.classList.contains("collapsed")) sbt.click();
      showTab(b.dataset.startTab);
      hideStart();
      document.querySelector(`.tabs [data-tab="${b.dataset.startTab}"]`).focus();
    });
  }

  /* ---------------- hover / click on canvas ---------------- */
  const tip = document.getElementById("hover-tip");
  function showTip(cp, html) { tip.innerHTML = html; tip.style.left = cp.x + "px"; tip.style.top = cp.y + "px"; tip.hidden = false; }
  function hideTip() { tip.hidden = true; }
  map.on("mousemove", e => {
    if (!map.hasLayer(occLayer)) return;
    const o = occLayer.hit(e.containerPoint);
    const prev = state.hover && state.hover.o;
    if (o) {
      state.hover = { type: "occ", o };
      map.getContainer().style.cursor = "pointer";
      const G = GROUPS[o.g];
      showTip(e.containerPoint, `<div class="ht-name">${esc(o.n)}</div><div class="ht-sub">${esc(SIGNIFICANCE[o.s].label)}, ${esc(o.c.slice(0, 3).join(", "))}</div><div class="ht-sub">${esc(G.label)}</div>`);
    } else {
      state.hover = null;
      map.getContainer().style.cursor = "";
      hideTip();
    }
    if (prev !== (o || null)) occLayer.redraw();
  });
  map.on("zoomstart", hideTip);
  map.on("mouseout", () => { state.hover = null; hideTip(); occLayer.redraw(); });
  map.on("click", e => {
    if (!map.hasLayer(occLayer)) return;
    const o = occLayer.hit(e.containerPoint);
    if (o) { L.DomEvent.stop(e); map.closePopup(); select({ type: "occ", id: o.id }, false); }
  });
  map.on("zoomend", () => {
    updateTownVisibility();
    map.getContainer().classList.toggle("hide-pin-labels", map.getZoom() < 4.75);
    map.getContainer().classList.toggle("small-pins", map.getZoom() < 4);
  });

  /* ---------------- selection + drawer ---------------- */
  const drawer = document.getElementById("drawer"), drawerBody = document.getElementById("drawer-body");
  document.getElementById("drawer-close").addEventListener("click", closeDrawer);
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !drawer.hidden) closeDrawer(); });
  function closeDrawer() {
    if (drawer.hidden) return;
    drawer.hidden = true;
    document.querySelector(".atlas").classList.remove("drawer-open");
    map.invalidateSize({ pan: false });
    const had = state.selected; state.selected = null;
    if (had) { occLayer.redraw(); refreshPins(); }
    writeHash();
  }
  function loadDetails() {
    if (state.details) return Promise.resolve(state.details);
    if (!state.detailsPromise) state.detailsPromise = getJSON(DATA + "occurrence-details.json").then(d => (state.details = d)).catch(() => (state.details = {}));
    return state.detailsPromise;
  }

  function select(sel, fly) {
    hideStart();
    state.selected = sel;
    let lat, lon, zoom;
    if (sel.type === "project") {
      const p = state.projectById.get(sel.id); if (!p) return;
      lat = p.lat; lon = p.lon; zoom = 8;
      renderProjectDrawer(p);
    } else {
      const o = state.occById.get(sel.id); if (!o) return;
      lat = o.lat; lon = o.lon; zoom = 9;
      renderOccDrawer(o);
      // make sure it is visible even if filters hide it
      if (!state.visible.includes(o)) { state.visible.push(o); }
    }
    drawer.hidden = false; drawer.scrollTop = 0;
    document.querySelector(".atlas").classList.add("drawer-open");
    refreshPins(); occLayer.redraw(); writeHash();
    if (fly) flyToOffset(lat, lon, Math.max(map.getZoom(), zoom));
  }
  function flyToOffset(lat, lon, zoom) {
    // keep the point visible to the left of the drawer
    map.invalidateSize({ pan: false });
    map.flyTo([lat, lon], zoom, { duration: 1.1 });
  }

  function nearbyHtml(lat, lon, excludeId) {
    const near = state.occ.map(o => ({ o, d: distKm(lat, lon, o.lat, o.lon) }))
      .filter(x => x.o.id !== excludeId && x.d < 30).sort((a, b) => a.d - b.d).slice(0, 8);
    if (!near.length) return "";
    return `<div class="d-sec"><h3>Nearby occurrences</h3><div class="nearby">${near.map(({ o, d }) =>
      `<button type="button" data-occ="${o.id}">${shapeSvg(GROUPS[o.g].shape, GROUPS[o.g].color, 12)}<span>${esc(o.n)} <span class="muted tiny">${esc(o.c[0] || "")}</span></span><span class="km">${d.toFixed(1)} km</span></button>`).join("")}</div></div>`;
  }
  function periodsHtml(periods, planned) {
    if ((!periods || !periods.length) && !planned) return "";
    const min = 1840, max = 2035, span = max - min;
    const bars = (periods || []).map(([a, b]) => { const s = Math.max(a, min), e = b == null ? CURRENT_YEAR : b; return `<i style="left:${((s - min) / span * 100).toFixed(1)}%;width:${Math.max(1, (e - s) / span * 100).toFixed(1)}%"></i>`; }).join("")
      + (planned ? `<i style="left:${((planned.year - min) / span * 100).toFixed(1)}%;width:${((max - planned.year) / span * 100).toFixed(1)}%;background:repeating-linear-gradient(90deg,var(--st-development) 0 4px,transparent 4px 7px)"></i>` : "");
    const txt = (periods || []).map(([a, b]) => `${a < 1800 ? "c. " + a : a}–${b == null ? "today" : b}`).join(", ") + (planned ? `${periods && periods.length ? ", " : ""}planned start ${planned.year}` : "");
    return `<div class="d-sec"><h3>Mining periods</h3><div>${esc(txt)}</div>${periods && periods.some(p => p[0] < 1840) ? "" : `<div class="d-period"><span class="yr">1840</span><div class="bar">${bars}</div><span class="yr">2035</span></div>`}${planned && planned.note ? `<p class="muted tiny" style="margin-top:6px">${esc(planned.note)}</p>` : ""}</div>`;
  }
  function resourcesHtml(d) {
    if (!d || (!d.resources && !d.reserves)) return "";
    const rows = [].concat((d.reserves || []).map(r => ({ ...r, k: "Reserve" })), (d.resources || []).map(r => ({ ...r, k: "Resource" })));
    return `<div class="d-sec"><h3>Resources and reserves</h3><table class="d-res">${rows.map(r => `<tr><td>${esc(r.text || "–")}</td><td>${esc(r.k)}, ${esc(r.code)}</td></tr>`).join("")}</table>
      <p class="muted small" style="margin-top:8px">As listed by GEUS. A resource is rock that might be mined. A reserve is the part that a study has shown can be mined at a profit. Estimates marked “historic” were not made to today’s reporting codes and should not be relied on. <a href="sources.html#terms">What the terms mean</a></p></div>`;
  }
  function geologyHtml(d) {
    if (!d || !d.text) return "";
    return `<div class="d-sec d-acc"><h3>Geology, from the GEUS record</h3>${d.text.map(([k, v], i) => `<details ${i === 0 ? "open" : ""}><summary>${esc(k)}</summary><p>${esc(v)}</p></details>`).join("")}</div>`;
  }

  function renderProjectDrawer(p) {
    const o = p.geusId ? state.occById.get(p.geusId) : null, co = state.companyByProject.get(p.id);
    drawerBody.innerHTML = `${photo(images, p.photo, "d-photo")}
      <div class="d-hero">
        <div class="d-badges">${statusBadge(p.status)}${groupBadge(p.group)}</div>
        <h2>${esc(p.name)}</h2>
        ${p.local ? `<div class="d-local">${esc(p.local)}</div>` : ""}
        <div class="facts-row">${esc(p.commodities.join(", "))}</div>
      </div>
      <div class="d-sec"><p>${esc(p.summary)}</p><p><a href="${esc(projectUrl(p))}">${p.page ? "Full deposit profile" : "Project page"}</a></p></div>
      ${p.facts && p.facts.length ? `<div class="d-sec"><h3>Key facts</h3><ul class="d-facts">${p.facts.map(f => `<li>${esc(f)}</li>`).join("")}</ul></div>` : ""}
      <div class="d-sec"><h3>At a glance</h3><dl class="d-meta">
        <dt>Location</dt><dd>${esc(p.region)}</dd>
        <dt>Coordinates</dt><dd>${fmtCoord(p.lat, p.lon)}${p.approx ? " (approx.)" : ""}</dd>
        ${p.operator ? `<dt>Company</dt><dd>${esc(p.operator)}${co ? `<br><a href="${companyUrl(co.id)}">Company profile and contacts</a>` : ""}</dd>` : ""}
        ${p.licence ? `<dt>Licence</dt><dd>${esc(p.licence)}</dd>` : ""}
        ${o ? `<dt>Deposit type</dt><dd>${esc(o.m || "–")}</dd>` : ""}
      </dl></div>
      ${periodsHtml(p.periods, p.planned)}
      <div id="d-geus"></div>
      ${p.sources && p.sources.length ? `<div class="d-sec"><h3>Sources</h3><div class="d-sources">${p.sources.map(s => `<a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener">${esc(s.title)}</a>`).join("")}${(p.refs || []).filter(id => references[id]).map(id => `<a href="sources.html#ref-${esc(id)}">${esc(references[id].short)}, in the bibliography</a>`).join("")}</div></div>` : ""}
      ${nearbyHtml(p.lat, p.lon, p.geusId)}
      <div class="d-actions"><button class="btn small" data-zoom>Zoom here</button>${o ? `<button class="btn small" data-occ="${o.id}">Open GEUS record</button>` : ""}<button class="btn small" data-share>Copy link</button><a class="btn small" href="${reportUrl(p.lat, p.lon)}">Area report</a></div>`;
    if (o && o.d) loadDetails().then(d => {
      if (!state.selected || state.selected.id !== p.id) return;
      const el = document.getElementById("d-geus");
      if (el) el.innerHTML = resourcesHtml(d[o.id]) + geologyHtml(d[o.id]);
    });
    wireDrawer(p.lat, p.lon);
  }
  function renderOccDrawer(o) {
    const G = GROUPS[o.g];
    const proj = state.projects.find(p => p.geusId === o.id);
    drawerBody.innerHTML = `
      <div class="d-hero">
        <div class="d-badges">${groupBadge(o.g)}<span class="badge">GEUS class:&nbsp;<a href="sources.html#terms">${esc(SIGNIFICANCE[o.s].label.toLowerCase())}</a></span></div>
        <h2>${esc(o.n)}</h2>
        ${o.p && o.p !== o.n ? `<div class="d-local">Part of ${esc(o.p)}</div>` : ""}
        <div class="d-chips">${o.c.map(c => `<button type="button" class="chip" data-filter-c="${esc(c)}" title="Show all ${esc(c)} occurrences">${esc(c)}</button>`).join("")}</div>
      </div>
      ${proj ? `<div class="d-sec"><p>More about this site: <button class="linkbtn" data-project="${esc(proj.id)}">${esc(proj.name)}</button></p></div>` : ""}
      <div class="d-sec"><dl class="d-meta">
        <dt>Category</dt><dd>${esc(G.label)}</dd>
        <dt>Region</dt><dd>${esc(o.a)}${o.r && o.r !== o.a ? ", " + esc(o.r) : ""}</dd>
        <dt>Coordinates</dt><dd>${fmtCoord(o.lat, o.lon)}</dd>
        ${o.m ? `<dt>Deposit type</dt><dd>${esc(o.m)}</dd>` : ""}
        ${o.act ? `<dt>Mining activity</dt><dd>${o.act.map(a => esc(`${a.from}${a.to && a.to !== a.from ? "–" + a.to : a.to == null ? "–present" : ""}${a.tonnage ? " (" + a.tonnage + ")" : ""}`)).join("<br>")}</dd>` : ""}
      </dl></div>
      <div id="d-geus">${o.d ? `<div class="d-sec"><span class="spinner" style="display:inline-block;vertical-align:middle"></span> <span class="muted small">Loading GEUS geology…</span></div>` : `<div class="d-sec"><p class="muted small">GEUS records the location and commodity of this site but publishes no description.</p></div>`}</div>
      ${nearbyHtml(o.lat, o.lon, o.id)}
      <div class="d-actions"><button class="btn small" data-zoom>Zoom here</button><button class="btn small" data-share>Copy link</button><a class="btn small" href="${reportUrl(o.lat, o.lon)}">Area report</a>
      <a class="btn small" href="https://data.geus.dk/greenlanddb/webresources/mineral-resources/geolfeatureid/${encodeURIComponent(o.id)}" target="_blank" rel="noopener">GEUS database</a></div>
      <div class="d-sec tiny muted" style="border:0">Source: GEUS, Greenland Mineral Occurrence Map (GMOM).</div>`;
    if (o.d) loadDetails().then(d => {
      if (!state.selected || state.selected.id !== o.id) return;
      const el = document.getElementById("d-geus");
      if (el) el.innerHTML = resourcesHtml(d[o.id]) + geologyHtml(d[o.id]) || "";
    });
    wireDrawer(o.lat, o.lon);
  }
  function wireDrawer(lat, lon) {
    drawerBody.querySelectorAll("[data-occ]").forEach(b => b.addEventListener("click", () => select({ type: "occ", id: Number(b.dataset.occ) }, true)));
    drawerBody.querySelectorAll("[data-project]").forEach(b => b.addEventListener("click", () => select({ type: "project", id: b.dataset.project }, true)));
    drawerBody.querySelectorAll("[data-filter-c]").forEach(b => b.addEventListener("click", () => {
      state.commodities = new Set([b.dataset.filterC]); renderCommodityList(); applyFilters(); showTab("explore");
      if (sidebar.classList.contains("collapsed")) sbt.click();
    }));
    const z = drawerBody.querySelector("[data-zoom]"); if (z) z.addEventListener("click", () => flyToOffset(lat, lon, 11));
    const s = drawerBody.querySelector("[data-share]");
    if (s) s.addEventListener("click", () => {
      const url = location.href;
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(() => { s.textContent = "Link copied"; }, () => { s.textContent = "Copy failed"; });
    });
  }

  /* ---------------- search ---------------- */
  const searchInput = document.getElementById("search"), searchBox = document.getElementById("search-results");
  let searchItems = [], activeIdx = -1;
  function norm(s) { return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ø/g, "o").replace(/æ/g, "ae").replace(/å/g, "a"); }
  // an exact place name comes first, then places starting with the search text
  function townScore(t, q) {
    const names = [norm(t.name), norm(t.danish || "")];
    return names.includes(q) ? -1 : names.some(n => n.startsWith(q)) ? 0.6 : 2.5;
  }
  function runSearch() {
    const q = norm(searchInput.value.trim());
    if (q.length < 2) { searchBox.hidden = true; return; }
    const res = [];
    state.projects.forEach(p => {
      const hay = norm([p.name, p.local || "", p.region, p.operator || "", p.commodities.join(" ")].join(" "));
      if (hay.includes(q)) res.push({ score: norm(p.name).startsWith(q) ? 0 : 1, kind: "project", p });
    });
    const comms = new Map();
    state.occ.forEach(o => o.c.forEach(c => { if (norm(c).includes(q)) comms.set(c, (comms.get(c) || 0) + 1); }));
    [...comms.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).forEach(([c, n]) => res.push({ score: norm(c).startsWith(q) ? 0.5 : 1.5, kind: "commodity", c, n }));
    state.occ.forEach(o => { const n = norm(o.n); if (n.includes(q)) res.push({ score: (n.startsWith(q) ? 2 : 3) - SIGNIFICANCE[o.s].rank / 10, kind: "occ", o }); });
    (state.towns || []).forEach(t => { if (norm(t.name).includes(q) || norm(t.danish || "").includes(q)) res.push({ score: townScore(t, q), kind: "town", t }); });
    res.sort((a, b) => a.score - b.score);
    searchItems = res.slice(0, 14); activeIdx = -1;
    searchBox.innerHTML = searchItems.length ? searchItems.map((r, i) => {
      if (r.kind === "project") return `<button type="button" role="option" data-i="${i}">${mineSvg(r.p.status, 18)}<span><div class="sr-title">${esc(r.p.name)}</div><div class="sr-sub">${esc(STATUS[r.p.status].label)}, ${esc(r.p.region)}</div></span></button>`;
      if (r.kind === "commodity") return `<button type="button" role="option" data-i="${i}"><span style="width:14px;text-align:center;color:var(--accent)">⚲</span><span><div class="sr-title">Show all ${esc(r.c)}</div><div class="sr-sub">${fmt(r.n)} occurrences. Filters the map</div></span></button>`;
      if (r.kind === "town") return `<button type="button" role="option" data-i="${i}"><span class="town-dot" style="flex:none"></span><span><div class="sr-title">${esc(r.t.name)}</div><div class="sr-sub">${esc(r.t.type || "Place")}</div></span></button>`;
      const G = GROUPS[r.o.g];
      return `<button type="button" role="option" data-i="${i}">${shapeSvg(G.shape, G.color, 13)}<span><div class="sr-title">${esc(r.o.n)}</div><div class="sr-sub">${esc(SIGNIFICANCE[r.o.s].label)}, ${esc(r.o.c.slice(0, 3).join(", "))}</div></span></button>`;
    }).join("") : `<div class="sr-empty">Nothing found for “${esc(searchInput.value)}”.</div>`;
    searchBox.hidden = false;
  }
  function pickSearch(i) {
    const r = searchItems[i]; if (!r) return;
    searchBox.hidden = true;
    if (r.kind === "project") select({ type: "project", id: r.p.id }, true);
    else if (r.kind === "occ") select({ type: "occ", id: r.o.id }, true);
    else if (r.kind === "town") map.flyTo([r.t.lat, r.t.lon], 9, { duration: 1 });
    else if (r.kind === "commodity") { state.commodities = new Set([r.c]); renderCommodityList(); applyFilters(); showTab("explore"); searchInput.value = ""; }
  }
  searchInput.addEventListener("input", runSearch);
  searchInput.addEventListener("focus", runSearch);
  searchInput.addEventListener("keydown", e => {
    const btns = searchBox.querySelectorAll("button");
    if (e.key === "ArrowDown") { activeIdx = Math.min(btns.length - 1, activeIdx + 1); e.preventDefault(); }
    else if (e.key === "ArrowUp") { activeIdx = Math.max(0, activeIdx - 1); e.preventDefault(); }
    else if (e.key === "Enter") { pickSearch(activeIdx < 0 ? 0 : activeIdx); e.preventDefault(); return; }
    else if (e.key === "Escape") { searchBox.hidden = true; return; }
    else return;
    btns.forEach((b, i) => b.classList.toggle("active", i === activeIdx));
    if (btns[activeIdx]) btns[activeIdx].scrollIntoView({ block: "nearest" });
  });
  searchBox.addEventListener("click", e => { const b = e.target.closest("[data-i]"); if (b) pickSearch(Number(b.dataset.i)); });
  document.addEventListener("click", e => { if (!e.target.closest(".search")) searchBox.hidden = true; });

  /* ---------------- time travel ---------------- */
  const timeBtn = document.getElementById("time-toggle"), timeCtl = document.querySelector(".time-controls");
  const slider = document.getElementById("time-slider"), yearEl = document.getElementById("time-year"), capEl = document.getElementById("time-caption"), playBtn = document.getElementById("time-play");
  timeBtn.addEventListener("click", () => setTime(!state.time.on));
  function setTime(on) {
    if (on) hideStart();
    state.time.on = on;
    timeBtn.setAttribute("aria-pressed", on);
    timeCtl.hidden = !on;
    document.getElementById("timebar").classList.toggle("on", on);
    if (!on) stopPlay();
    if (on) setLayer("pins", true);
    setYear(Number(slider.value));
  }
  function setYear(y) {
    state.time.year = y; slider.value = y; yearEl.textContent = y;
    const active = state.projects.filter(p => (p.periods || []).some(([a, b]) => a <= y && (b == null ? CURRENT_YEAR : b) >= y)).map(p => shortName(p.name));
    const planned = y > CURRENT_YEAR ? state.projects.filter(p => p.planned && p.planned.year <= y).map(p => shortName(p.name)) : [];
    const ev = state.timeline.filter(t => t.sort <= y).slice(-1)[0];
    capEl.innerHTML = active.length || planned.length
      ? `<b>Mining in ${y}:</b> ${esc(active.join(", ") || "—")}${planned.length ? `<br><span style="color:var(--st-development)">Planned: ${esc(planned.join(", "))}</span>` : ""}`
      : ev ? `<b>${esc(ev.year)}:</b> ${esc(ev.title)}` : "";
    refreshPins(); occLayer.redraw(); updateCounts();
  }
  slider.addEventListener("input", () => setYear(Number(slider.value)));
  playBtn.addEventListener("click", () => state.time.playing ? stopPlay() : startPlay());
  function startPlay() {
    if (Number(slider.value) >= 2030) setYear(1850);
    state.time.playing = true; playBtn.textContent = "❚❚"; playBtn.setAttribute("aria-label", "Pause");
    state.time.timer = setInterval(() => {
      const y = Number(slider.value) + 1;
      if (y > 2030) { stopPlay(); return; }
      setYear(y);
    }, 120);
  }
  function stopPlay() {
    state.time.playing = false; playBtn.textContent = "▶"; playBtn.setAttribute("aria-label", "Play");
    clearInterval(state.time.timer);
  }

  /* ---------------- tours ---------------- */
  const tourCard = document.getElementById("tour-card");
  function buildTours() {
    document.getElementById("tour-list").innerHTML = state.tours.map(t =>
      `<button type="button" class="tour-item" data-tour="${esc(t.id)}"><h4>${esc(t.title)}</h4><p>${esc(t.blurb)}</p><div class="tsteps">${t.steps.length} stops</div></button>`).join("");
    document.getElementById("tour-list").addEventListener("click", e => { const b = e.target.closest("[data-tour]"); if (b) startTour(b.dataset.tour); });
    document.getElementById("tour-close").addEventListener("click", endTour);
    document.getElementById("tour-prev").addEventListener("click", () => tourGo(state.tour.i - 1));
    document.getElementById("tour-next").addEventListener("click", () => { if (state.tour.i >= state.tour.t.steps.length - 1) { endTour(); fitGreenland(true); } else tourGo(state.tour.i + 1); });
  }
  function startTour(id) {
    hideStart();
    if (state.time.on) setTime(false);
    const t = state.tours.find(x => x.id === id); if (!t) return;
    state.tour = { t, i: 0 };
    closeDrawer();
    if (window.innerWidth < 900 && !sidebar.classList.contains("collapsed")) sbt.click();
    tourCard.hidden = false; tourGo(0);
  }
  function tourGo(i) {
    const t = state.tour.t; i = Math.max(0, Math.min(t.steps.length - 1, i)); state.tour.i = i;
    const s = t.steps[i];
    const p = s.project ? state.projectById.get(s.project) : null;
    document.getElementById("tour-kicker").textContent = t.title;
    document.getElementById("tour-title").textContent = s.title || (p ? p.name : "");
    document.getElementById("tour-text").textContent = s.text;
    document.getElementById("tour-step").textContent = `${i + 1} / ${t.steps.length}`;
    document.getElementById("tour-prev").disabled = i === 0;
    document.getElementById("tour-next").textContent = i === t.steps.length - 1 ? "Finish" : "Next";
    const lat = p ? p.lat : s.lat, lon = p ? p.lon : s.lon;
    if (p) { state.selected = { type: "project", id: p.id }; refreshPins(); }
    map.flyTo([lat, lon], s.zoom || 8, { duration: 1.6 });
  }
  function endTour() { tourCard.hidden = true; state.tour = null; state.selected = null; refreshPins(); }

  /* ---------------- licence links (from company profiles) ---------------- */
  function showLicences(codes) {
    const found = [];
    Object.keys(licLayers).forEach(kind => licLayers[kind].eachLayer(l => { if (codes.includes(l.feature.properties.code)) found.push({ kind, l }); }));
    if (!found.length) return;
    const b = L.latLngBounds([]);
    found.forEach(({ kind, l }) => { setLayer(kind, true); l.setStyle({ weight: 3, fillOpacity: 0.35 }); b.extend(l.getBounds()); });
    map.fitBounds(b, { paddingTopLeft: [40, 70], paddingBottomRight: [40, 90], maxZoom: 9 });
    if (found.length === 1) found[0].l.openPopup();
  }

  /* ---------------- area report: pick a spot, then open report.html for it ---------------- */
  const reportUrl = (lat, lon) => `report.html?lat=${+lat.toFixed(4)}&lon=${+lon.toFixed(4)}`;
  const pickBtn = document.getElementById("report-pick");
  function setPicking(on) {
    if (on) {
      hideStart();
      if (state.time.on) setTime(false);
      if (state.tour) endTour();
      closeDrawer(); map.closePopup();
      if (window.innerWidth < 900 && !sidebar.classList.contains("collapsed")) sbt.click();
    }
    state.picking = on;
    pickBtn.setAttribute("aria-pressed", on);
    mapWrap.classList.toggle("picking", on);
    document.getElementById("pick-note").hidden = !on;
  }
  pickBtn.addEventListener("click", () => setPicking(!state.picking));
  document.getElementById("pick-cancel").addEventListener("click", () => setPicking(false));
  document.addEventListener("keydown", e => { if (e.key === "Escape" && state.picking) setPicking(false); });
  // caught before the markers and licences see it, so any spot can be picked
  map.getContainer().addEventListener("click", e => {
    if (!state.picking || e.target.closest(".leaflet-control") || map.dragging.moved()) return;
    e.stopPropagation(); e.preventDefault();
    const spot = map.mouseEventToLatLng(e);
    setPicking(false);
    location.href = reportUrl(spot.lat, spot.lng);
  }, true);

  /* ---------------- URL hash ---------------- */
  let hashLock = false;
  function writeHash() {
    if (hashLock) return;
    const parts = [];
    if (state.selected) parts.push((state.selected.type === "project" ? "project=" : "site=") + encodeURIComponent(state.selected.id));
    if (state.commodities.size) parts.push("mineral=" + encodeURIComponent([...state.commodities].join("|")));
    if (state.groups.size !== Object.keys(GROUPS).length) parts.push("groups=" + [...state.groups].join(","));
    const h = parts.length ? "#" + parts.join("&") : "";
    if (h !== location.hash) history.replaceState(null, "", location.pathname + location.search + h);
  }
  function readHash() {
    const h = new URLSearchParams(location.hash.replace(/^#/, ""));
    hashLock = true;
    if (h.get("mineral")) { state.commodities = new Set(h.get("mineral").split("|")); }
    if (h.get("groups")) { state.groups = new Set(h.get("groups").split(",").filter(g => GROUPS[g])); syncGroupButtons(); }
    renderCommodityList(); applyFilters();
    hashLock = false;
    if (h.get("licence")) showLicences(h.get("licence").split("|"));
    else if (h.get("project")) select({ type: "project", id: h.get("project") }, true);
    else if (h.get("site")) select({ type: "occ", id: Number(h.get("site")) }, true);
    else if (h.has("at") || h.has("pick")) {
      const [lat, lon] = (h.get("at") || h.get("pick")).split(",").map(parseFloat);
      if (isFinite(lat) && isFinite(lon)) map.setView([lat, lon], 8, { animate: false });
      if (h.has("pick")) setPicking(true);
      writeHash();
    }
    else writeHash();
  }

  /* ---------------- boot ---------------- */
  const veil = document.createElement("div");
  veil.className = "loading-veil"; veil.innerHTML = '<span class="spinner"></span> Loading Greenland’s mineral data…';
  document.querySelector(".map-wrap").appendChild(veil);

  let savedBase = null;
  try { savedBase = localStorage.getItem("gm-background"); } catch (e) {}
  setBasemap(BASEMAPS[savedBase] ? savedBase : "geology");

  Promise.all([
    getJSON(DATA + "occurrences.json"),
    getJSON(DATA + "projects.json"),
    getJSON(DATA + "licences.geojson").catch(() => ({ features: [] })),
    getJSON(DATA + "tracts.geojson").catch(() => ({ features: [] })),
    getJSON(DATA + "towns.geojson").catch(() => ({ features: [] })),
    getJSON(DATA + "meta.json").catch(() => ({})),
    getJSON(DATA + "tours.json").catch(() => []),
    getJSON(DATA + "timeline.json").catch(() => []),
    getJSON(DATA + "companies.json").catch(() => ({ companies: [] })),
    getJSON(DATA + "images.json").catch(() => ({})),
    getJSON(DATA + "references.json").catch(() => ({}))
  ]).then(([occ, projects, lic, tracts, towns, meta, tours, timeline, companies, photos, refs]) => {
    images = photos; references = refs;
    state.occ = occ;
    state.occById = new Map(occ.map(o => [o.id, o]));
    state.projects = projects.projects;
    state.companyByProject = new Map(companies.companies.flatMap(c => c.projects.map(id => [id, c])));
    state.projectById = new Map(state.projects.map(p => [p.id, p]));
    state.tours = tours; state.timeline = timeline.sort((a, b) => a.sort - b.sort);
    state.towns = towns.features.filter(f => f.properties.name).map(f => ({ name: f.properties.name, danish: f.properties.danish, type: f.properties.type, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] }));
    licenceData = lic;
    document.getElementById("stat-total").textContent = fmt(occ.length);
    document.getElementById("stat-projects").textContent = state.projects.length;
    if (meta.geusSnapshot) document.getElementById("geus-date").textContent = new Date(meta.geusSnapshot).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
    const regions = [...new Set(occ.map(o => o.a).filter(Boolean))].sort();
    document.getElementById("region-filter").insertAdjacentHTML("beforeend", regions.map(r => `<option>${esc(r)}</option>`).join(""));

    buildPins(); buildLicences(lic); buildTracts(tracts); buildTowns(towns);
    buildGroupFilters(); buildSigFilters(); buildLayerList(); buildProjectTab(); buildTours();
    if (window.innerHeight < 950 || window.innerWidth < 1200) document.getElementById("legend").classList.add("min");
    renderLegend();
    map.fire("zoomend");
    if (!location.hash) showStart();   // a link to one site, licence or filter goes straight to it
    readHash();
    veil.remove();
  }).catch(err => {
    console.error(err);
    veil.innerHTML = "Sorry, the map data could not be loaded. Please refresh the page.";
  });

  window.addEventListener("hashchange", () => { if (!hashLock) { if (location.hash) hideStart(); readHash(); } });
})();
