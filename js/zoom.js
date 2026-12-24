// Mouse-wheel zoom: one zoom step per wheel notch, centered on the mouse pointer.
// Scroll distance is added up and turned into whole notches, so:
//  - a mouse that sends a burst of small events (or one big event) for one notch still zooms just one step,
//  - scrolling continuously zooms step after step, with no pause.
// The step follows the map's zoomSnap: a whole level on maps that snap to whole levels, half a level otherwise.
(function () {
  var snap = map.options.zoomSnap;
  var STEP = snap > 0 ? Math.max(snap, 0.5) : 0.5;   // zoom change per notch
  var NOTCH = 100;           // scroll distance (pixels) that counts as one notch
  var RESET_MS = 250;        // forget leftover scroll after this much quiet time
  var acc = 0, lastEvent = 0;
  var target = null, anchor = null;   // where we are heading, and the mouse point to zoom around

  map.scrollWheelZoom.disable();

  function apply() {
    if (target === null || map._animatingZoom) return;      // wait for the running animation to finish
    if (Math.abs(map.getZoom() - target) < 0.01) { target = null; return; }
    map.setZoomAround(anchor, target);
  }
  map.on('zoomend', apply);                                  // continue with any notches that queued up

  map.getContainer().addEventListener('wheel', function (e) {
    e.preventDefault();                                     // keep the page from scrolling over the map
    var now = Date.now();
    if (now - lastEvent > RESET_MS) acc = 0;                // a new gesture starts fresh
    lastEvent = now;

    // normalise to pixels (some browsers report lines or pages)
    var dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 800 : e.deltaY;
    acc += dy;

    var notches = acc > 0 ? Math.floor(acc / NOTCH) : Math.ceil(acc / NOTCH);
    if (notches === 0) return;
    acc -= notches * NOTCH;

    var from = target !== null ? target : map.getZoom();
    target = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), from - notches * STEP));
    anchor = map.mouseEventToContainerPoint(e);
    apply();
  }, { passive: false });
})();
