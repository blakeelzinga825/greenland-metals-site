/* Keeps a Leaflet map on the world: every part of it can be reached, but not the empty space around it.
 * Leaflet's own maxBounds jumps when the window shows more than the bounds, so this limits the
 * centre of the view instead, and stops zooming out once the world just fills the window.
 *
 * GM.limitMap(map, { top: 100 })   top = empty pixels allowed above the world, so that northern
 *                                  Greenland can sit clear of buttons along the top of the map
 */
(function () {
  "use strict";
  const WORLD = L.latLngBounds([-85.0511, -180], [85.0511, 180]);   // all that a web map can show

  window.GM.limitMap = function (map, opts) {
    const { top = 0 } = opts || {};
    const limitAxis = (value, min, max) => min > max ? (min + max) / 2 : Math.max(min, Math.min(max, value));
    // p = centre of the view in projected pixels at this zoom
    function limitPoint(p, zoom) {
      const nw = map.project(WORLD.getNorthWest(), zoom), se = map.project(WORLD.getSouthEast(), zoom), half = map.getSize().divideBy(2);
      return L.point(limitAxis(p.x, nw.x + half.x, se.x - half.x), limitAxis(p.y, nw.y - top + half.y, se.y - half.y));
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
      map.options.minZoom = 0;                     // or getBoundsZoom would not go below the old limit
      map.setMinZoom(map.getBoundsZoom(WORLD, true));
      if (map._loaded && limitOffset([0, 0]).round().distanceTo([0, 0])) map.panBy([0, 0], { animate: false });
    }
    map.on("resize", onResize);
    onResize();
  };
})();
