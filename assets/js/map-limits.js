/* Keeps a Leaflet map on its subject: it cannot be moved off it or zoomed out past it.
 * Leaflet's own maxBounds jumps when the window shows more than the bounds, which is the
 * normal case here on a wide screen, so this limits the centre of the view instead.
 *
 * GM.limitMap(map, bounds, fit)   fit = the fitBounds options used to show the whole subject
 */
(function () {
  "use strict";
  const EDGE = 0.5;    // zoomed in: the edge of the bounds can come this far in from the side of the window (1 = to the middle)
  const PLAY = 0.25;   // zoomed out: how far the map can always be nudged, as a share of half the window
  const FARTHEST = 2;  // never zoom out further than this, or the drawn map ends inside a short, wide window

  window.GM.limitMap = function (map, bounds, fit) {
    function limitAxis(value, from, to, half) {
      const middle = (from + to) / 2, reach = Math.max((to - from) / 2 - half * EDGE, half * PLAY);
      return Math.max(middle - reach, Math.min(middle + reach, value));
    }
    // p = centre of the view in projected pixels at this zoom
    function limitPoint(p, zoom) {
      const nw = map.project(bounds.getNorthWest(), zoom), se = map.project(bounds.getSouthEast(), zoom), half = map.getSize().divideBy(2);
      return L.point(limitAxis(p.x, nw.x, se.x, half.x), limitAxis(p.y, nw.y, se.y, half.y));
    }
    function limitCenter(center, zoom) {
      const p = map.project(center, zoom), q = limitPoint(p, zoom);
      return p.distanceTo(q) < 0.5 ? center : map.unproject(q, zoom);
    }
    const viewCenter = () => map.getPixelBounds().getCenter();
    function limitOffset(offset) {
      const from = viewCenter();
      return limitPoint(from.add(offset), map.getZoom()).subtract(from);
    }

    // wheel, pinch, fly-to and direct views all end in _move; button and double-click zooms in _animateZoom
    const move = map._move, animateZoom = map._animateZoom, panBy = map.panBy;
    map._move = function (center, zoom, ...rest) {
      return move.call(this, limitCenter(center, zoom === undefined ? this._zoom : zoom), zoom, ...rest);
    };
    map._animateZoom = function (center, zoom, ...rest) { return animateZoom.call(this, limitCenter(center, zoom), zoom, ...rest); };
    // arrow keys, popups and the glide after a flick
    map.panBy = function (offset, options) { return panBy.call(this, limitOffset(L.point(offset)), options); };
    // dragging moves the map pane directly
    map.dragging._draggable.on("predrag", function () {
      const shift = this._newPos.subtract(L.DomUtil.getPosition(this._element));
      this._newPos = this._newPos.subtract(shift).subtract(limitOffset(shift.multiplyBy(-1)));
    });

    function onResize() {
      const size = map.getSize();
      if (!size.x || !size.y) return;
      const pad = L.point(fit.paddingTopLeft || fit.padding).add(fit.paddingBottomRight || fit.padding);
      map.options.minZoom = 0;                     // or getBoundsZoom would not go below the old limit
      map.setMinZoom(Math.max(FARTHEST, map.getBoundsZoom(bounds, false, pad)));
      if (map._loaded && limitOffset([0, 0]).round().distanceTo([0, 0])) map.panBy([0, 0], { animate: false });
    }
    map.on("resize", onResize);
    onResize();
  };
})();
