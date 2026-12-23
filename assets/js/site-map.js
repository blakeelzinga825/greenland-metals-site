/* The small map on project pages and company profiles.
 * <div class="co-map" data-site-map='{"licences": ["MIN 2020-54"], "points": [[60.87, -45.88, "Tanbreez"]]}'> */
(function () {
  "use strict";
  const { esc, getJSON, wheelZoom, limitMap } = window.GM;
  const DATA = new URL("../../data/", document.currentScript.src).href;   // works from any folder

  function draw(el) {
    const { licences, points } = JSON.parse(el.dataset.siteMap);
    const map = L.map(el, { scrollWheelZoom: false, zoomSnap: 0.25, maxZoom: 13 }).setView([72, -40], 3);
    wheelZoom(map, { pageScrolls: true });
    limitMap(map);
    map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    map.createPane("landPane").style.zIndex = 300;
    getJSON(DATA + "basemap-dark.geojson").then(gj => L.geoJSON(gj, {
      renderer: L.canvas({ pane: "landPane", padding: 0.5 }), interactive: false,
      attribution: 'Coastline &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, ice: Natural Earth, GEUS',
      style: f => f.properties.id === "ice" ? { color: "#8fa5a9", weight: 0.7, fillOpacity: 1, fillColor: "#fbfcfb" } : { color: "#3a4a52", weight: 0.8, fillOpacity: 1, fillColor: "#d9d5c6" }
    }).addTo(map)).catch(console.error);

    const bounds = L.latLngBounds([]);
    points.forEach(([lat, lon, name]) => {
      L.circleMarker([lat, lon], { radius: 5, color: "#192b35", weight: 2.5, fillColor: "#f8faf9", fillOpacity: 1 }).bindTooltip(esc(name)).addTo(map);
      bounds.extend([lat, lon]);
    });
    const fit = () => { if (bounds.isValid()) map.fitBounds(bounds, { padding: [28, 28], maxZoom: 8.5 }); };
    fit();
    if (licences.length) getJSON(DATA + "licences.geojson").then(gj => {
      const outlines = L.geoJSON({ type: "FeatureCollection", features: gj.features.filter(f => licences.includes(f.properties.code)) }, {
        style: f => f.properties.kind === "exploitation" ? { color: "#8a4522", weight: 2.5, fillOpacity: 0.3 } : { color: "#1f4c60", weight: 1.6, fillOpacity: 0.2 },
        onEachFeature: (f, l) => l.bindTooltip(esc(f.properties.code))
      }).addTo(map);
      outlines.bringToBack();
      if (outlines.getLayers().length) { bounds.extend(outlines.getBounds()); fit(); }
    }).catch(console.error);
  }
  document.querySelectorAll("[data-site-map]").forEach(draw);
})();
