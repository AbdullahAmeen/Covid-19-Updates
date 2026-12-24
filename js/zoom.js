// Mouse-wheel zoom, one whole level at a time, towards the pointer.
// Load after leaflet.js and before the map is created.
//  - classic wheel: one level per click; quick clicks are queued, never lost
//  - touchpad or smooth-scrolling mouse: one level per flick; the fading tail of the flick adds nothing
//  - touchpad pinch: one level per PINCH pixels, for as long as the pinch goes on
(function () {
  var GAP = 260;     // ms of quiet that ends a scroll
  var PINCH = 60;
  var P = L.Map.ScrollWheelZoom.prototype;

  P._onWheelScroll = function (e) {
    L.DomEvent.stop(e);
    var map = this._map, now = performance.now();
    // distance in screen pixels, positive = zoom in; one classic wheel click is about 100
    var d = -e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 400 : 1 / (window.devicePixelRatio || 1));
    if (!d) return;
    var a = Math.abs(d), dir = d > 0 ? 1 : -1, g = this._gesture, steps = 0;

    if (!g || now - g.last > GAP || dir !== g.dir) {
      g = this._gesture = { dir: dir, kind: e.deltaMode !== 0 || a >= 50 ? 'click' : 'stream', unit: a, sum: 0, zoomed: false, at: 0, min: Infinity };
    }
    g.last = now;

    if (g.kind === 'click') {
      var k = a / g.unit, n = Math.round(k);
      if (n >= 1 && Math.abs(k - n) < 0.2 * n) steps = n;    // the browser may merge several clicks into one event
      else { g.kind = 'stream'; g.min = a; }                 // uneven steps: not a classic wheel after all
    } else if (!g.zoomed) {
      g.sum += a;
      if (g.sum >= 12) { steps = 1; g.sum = 0; }
    } else if (e.ctrlKey) {
      g.sum += a;
      if (g.sum >= PINCH) { steps = 1; g.sum = 0; }
    } else {
      g.min = Math.min(g.min, a);                            // steps growing again = a new flick
      if (now - g.at > 280 && a >= 8 && a > g.min * 3) steps = 1;
    }
    if (!steps) return;
    g.zoomed = true; g.at = now; g.min = a;

    this._point = map.mouseEventToContainerPoint(e);
    var from = map._animatingZoom && this._target != null ? this._target : map.getZoom();
    var target = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), from + dir * steps));
    if (target === from) return;
    this._target = target;
    if (!this._wired) { this._wired = true; map.on('zoomend', this._step, this); }
    this._step();
  };

  // One animation to the target; levels added meanwhile follow straight after it.
  P._step = function () {
    var map = this._map, t = this._target;
    if (t == null || map._animatingZoom) return;
    if (map.getZoom() === t || this._asked === t) { this._target = this._asked = null; return; }
    this._asked = t;
    map.setZoomAround(this._point, t);
  };
})();
