/* Smooth scroll-wheel and trackpad zoom for Leaflet maps.
 * Leaflet's own wheel handler ignores wheel movement while a zoom step is animating,
 * so quick scrolling mostly gets lost. This one adds up all movement and glides to it,
 * keeping the point under the cursor in place.
 *
 * GM.wheelZoom(map)                         zoom on any wheel movement over the map
 * GM.wheelZoom(map, { surface: el })        also listen over controls that sit on top of the map
 * GM.wheelZoom(map, { pageScrolls: true })  the wheel scrolls the page; Ctrl/Cmd + wheel or a pinch zooms
 */
(function () {
  "use strict";
  const PX_PER_LEVEL = 130;      // one mouse notch is usually 100 px, about 3/4 of a zoom level
  const PINCH_PX_PER_LEVEL = 69; // browsers report a pinch as 100 * ln(scale), so this follows the fingers
  const MIN_NOTCH = 60;          // some mice, mostly on Macs, report tiny notches
  const GLIDE_MS = 70;
  const isMac = /Mac/.test(navigator.platform);
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");

  // zoom levels asked for by one wheel event (positive = zoom in)
  let lastEvent = 0;
  function levels(e) {
    const steady = e.timeStamp - lastEvent < 30;   // a stream this fast is a trackpad, never raise its steps
    lastEvent = e.timeStamp;
    let px = e.deltaY;
    if (!px) return 0;
    if (e.deltaMode === 1) px *= 33; else if (e.deltaMode === 2) px *= 400;
    const wd = Math.abs(e.wheelDeltaY || 0);
    // trackpads report exactly 3 wheelDelta per pixel, mouse notches come in 120s
    const notch = e.deltaMode !== 0 || (wd >= 120 && wd % 120 === 0 && Math.abs(wd - 3 * Math.abs(e.deltaY)) > 1);
    if (e.ctrlKey && !notch && Math.abs(px) < 50) return -px / PINCH_PX_PER_LEVEL;
    if (notch && !steady) px = Math.sign(px) * Math.max(Math.abs(px), MIN_NOTCH);
    return -px / PX_PER_LEVEL;
  }

  window.GM.wheelZoom = function (map, opts) {
    const { surface = map.getContainer(), pageScrolls = false } = opts || {};
    let frame = 0, last = 0, moving = false, own = false;
    let pending = 0, target = 0, point = null, anchor = null;
    map.scrollWheelZoom.disable();

    function step(now) {
      frame = requestAnimationFrame(step);
      if (map._animatingZoom) return;              // let a button zoom finish first
      if (!moving) {
        map._stop();
        target = map.getZoom();
        anchor = null;
      }
      target = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), target + pending));
      pending = 0;
      const from = map.getZoom(), left = target - from;
      if (Math.abs(left) < 0.004 && !moving) return stop();
      if (!moving) { moving = own = true; map._moveStart(true, false); own = false; last = now - 16; }
      if (!anchor) anchor = map.containerPointToLatLng(point);
      const k = calm.matches ? 1 : 1 - Math.exp(-Math.min(now - last, 100) / GLIDE_MS);
      last = now;
      const done = Math.abs(left) < 0.004;
      const zoom = done ? target : from + left * k;
      const center = map.unproject(map.project(anchor, zoom).subtract(point.subtract(map.getSize().divideBy(2))), zoom);
      map._move(center, zoom, { pinch: true, round: false });
      if (done) stop();
    }
    function stop() {
      cancelAnimationFrame(frame);
      frame = 0; pending = 0;
      if (moving) { moving = false; map._moveEnd(true); }
    }
    // a drag, a button or a fly-to takes over from the wheel
    map.on("zoomstart movestart", () => { if (moving && !own) stop(); });
    map.on("unload", stop);

    surface.addEventListener("wheel", e => {
      if (pageScrolls && !e.ctrlKey && !e.metaKey) { showHint(); return; }
      e.preventDefault();
      const d = levels(e);
      if (!d || (map.dragging && map.dragging.moving())) return;
      const p = map.mouseEventToContainerPoint(e);
      if (!point || !p.equals(point)) { point = p; anchor = null; }
      pending += d;
      if (!frame) frame = requestAnimationFrame(step);
    }, { passive: false });

    let hint = null, hintTimer = 0;
    function showHint() {
      if (!hint) {
        hint = document.createElement("div");
        hint.className = "wheel-hint";
        hint.setAttribute("aria-hidden", "true");
        hint.textContent = `Hold ${isMac ? "⌘" : "Ctrl"} and scroll to zoom the map`;
        map.getContainer().appendChild(hint);
        hint.getBoundingClientRect();              // so the first showing fades in too
      }
      hint.classList.add("on");
      clearTimeout(hintTimer);
      hintTimer = setTimeout(() => hint.classList.remove("on"), 1100);
    }
  };
})();
