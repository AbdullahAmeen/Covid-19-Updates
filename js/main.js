(function () {
  // Low to high. On the dark map high values are the bright ones, so they stand out there too.
  var RAMPS = {
    light: ['#feebe2', '#fcc5c0', '#fa9fb5', '#f768a1', '#dd3497', '#ae017e', '#7a0177'],
    dark: ['#4d1f4a', '#73206b', '#9c1f83', '#c72c93', '#ea5aa6', '#f896bd', '#fdd0d5']
  };
  var root = document.documentElement;
  var isDark = function () { return root.dataset.theme === 'dark'; };
  var colors = function () { return RAMPS[isDark() ? 'dark' : 'light']; };
  var $ = function (id) { return document.getElementById(id); };
  var whole = function (n) { return Math.round(n).toLocaleString('en-US'); };
  var tenth = function (n) { return n.toFixed(1); };

  // What the map can show.
  var METRICS = {
    deaths: {
      button: 'Death rate', title: 'Deaths per 100,000 people', format: whole,
      value: function (p) { return Math.round(p.MortalityR); }
    },
    cases: {
      button: 'Case rate', title: 'Reported cases per 100 people', format: tenth,
      value: function (p) { return Math.round(p.Covid19Cas / p.TotalPop * 1000) / 10; }
    },
    fatality: {
      button: 'Deaths per case', title: 'Deaths per 100 reported cases', format: function (n) { return n.toFixed(2); },
      value: function (p) { return Math.round(p.DethTotal / p.Covid19Cas * 10000) / 100; }
    }
  };

  // The two maps: all states, and the counties of Wisconsin.
  // `from` lists the lowest value of each colour class; metrics without it are split into seven groups of about the same size.
  var SETS = {
    states: {
      data: statepopulation2, one: 'state', many: 'states', suffix: '', zoom: 5,
      heading: 'COVID-19 in the United States', subheading: 'Deaths and cases by state, 2020–2022',
      from: { deaths: [124, 213, 271, 321, 339, 366, 399] }, fixed: true,
      source: 'Data: <a href="https://www.worldometers.info/coronavirus/country/us/" target="_blank" rel="noopener">Worldometer</a> (December 28, 2022) and ' +
        '<a href="https://www.census.gov/data/tables/time-series/demo/popest/2020s-state-total.html" target="_blank" rel="noopener">U.S. Census Bureau</a>. ' +
        'Totals cover the 50 states; Washington, D.C. and the territories are not included.'
    },
    counties: {
      data: wisconsinCounties, one: 'county', many: 'counties', suffix: ' County', zoom: 8,
      heading: 'COVID-19 in Wisconsin', subheading: 'Deaths and cases by county',
      from: {},
      source: 'Data: Wisconsin Department of Health Services. Totals differ slightly from the Wisconsin figures on the national map, which come from another source. ' +
        'Colors compare counties with each other, not with other states.'
    }
  };
  Object.keys(SETS).forEach(function (name) {
    var s = SETS[name];
    s.rows = s.data.features.map(function (f) { return f.properties; });
    s.layers = {};
    s.max = {};
    Object.keys(METRICS).forEach(function (key) {
      var v = s.rows.map(METRICS[key].value).sort(function (a, b) { return a - b; });
      s.max[key] = v[v.length - 1];
      s.from[key] = s.from[key] || RAMPS.light.map(function (c, i) { return v[Math.floor(i * v.length / 7)]; });
    });
  });

  var set = SETS.states, key = 'deaths', metric = METRICS.deaths, highestFirst = true, selected = null;

  function classOf(p) {
    var v = metric.value(p), i = 6;
    while (i > 0 && v < set.from[key][i]) i--;
    return i;
  }

  /* ── Map ── */
  var VIEWS = {
    'Lower 48': [[24.5, -124.8], [49.4, -66.9]],
    'Alaska': [[52, -170], [71.4, -130]],
    'Hawaii': [[18.9, -160.3], [22.3, -154.8]]
  };
  // A larger drawing area keeps the states from being cut off at the edges while zooming and dragging.
  var map = L.map('map', { minZoom: 2, maxZoom: 12, renderer: L.svg({ padding: 0.5 }) });
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  map.fitBounds(VIEWS['Lower 48']);

  map.createPane('labels');
  map.getPane('labels').style.zIndex = 450;
  map.getPane('labels').style.pointerEvents = 'none';

  // The plain basemap comes in a light and a dark version and follows the theme.
  var grayUrl = function (part) {
    return 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_' + (isDark() ? 'Dark' : 'Light') + '_Gray_' + part + '/MapServer/tile/{z}/{y}/{x}';
  };
  var esri = 'Basemap &copy; Esri, HERE, Garmin, OpenStreetMap contributors';
  var plain = L.tileLayer(grayUrl('Base'), { attribution: esri }).addTo(map);
  var satellite = L.tileLayer('https://{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', {
    subdomains: ['mt0', 'mt1', 'mt2', 'mt3'], attribution: 'Imagery &copy; Google'
  });
  var streets = L.tileLayer('https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key=cKCnQalXEAt2mhner6ln', {
    tileSize: 512, zoomOffset: -1, crossOrigin: true,
    attribution: '&copy; <a href="https://www.maptiler.com/copyright/">MapTiler</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  });
  var labels = L.tileLayer(grayUrl('Reference'), { pane: 'labels', attribution: esri });     // off until asked for

  var strong = function () { return isDark() ? '#ffffff' : '#2b1029'; };
  function style(feature) {
    var on = selected === feature.properties.NAME;
    return {
      weight: on ? 3 : 1, color: on ? strong() : isDark() ? '#171116' : '#ffffff',
      fillOpacity: 0.85, fillColor: colors()[classOf(feature.properties)]
    };
  }

  function popup(p) {
    var line = function (name, value) { return '<tr><th scope="row">' + name + '</th><td>' + value + '</td></tr>'; };
    return '<h3>' + p.NAME + set.suffix + '</h3><p class="big"><b>' + whole(p.MortalityR) + '</b> deaths per 100,000 people</p><table>' +
      line('Deaths', whole(p.DethTotal)) +
      line('Reported cases', whole(p.Covid19Cas)) +
      ('Recovered' in p ? line('Recovered', p.Recovered ? whole(p.Recovered) : 'Not reported') : '') +
      line('Cases per 100 people', tenth(METRICS.cases.value(p))) +
      line('Deaths per 100 cases', METRICS.fatality.format(METRICS.fatality.value(p))) +
      line('Population', whole(p.TotalPop)) + '</table><div class="popup-links">' +
      '<button type="button" class="link" data-compare="' + p.NAME + '">Compare</button>' +
      (set === SETS.states && p.NAME === 'Wisconsin' ? '<button type="button" class="link" data-counties>See its counties</button>' : '') + '</div>';
  }

  function areasOf(s) {
    var group = L.geoJSON(s.data, {
      onEachFeature: function (feature, layer) {
        var p = feature.properties;
        s.layers[p.NAME] = layer;
        layer.bindPopup(function () { return popup(p); }, { minWidth: 220, maxWidth: 260 });
        layer.bindTooltip(function () {
          return '<b>' + p.NAME + s.suffix + '</b><br>' + metric.format(metric.value(p)) + ' ' + metric.title.toLowerCase();
        }, { sticky: true });
        layer.on({
          mouseover: function () { layer.setStyle({ weight: 3, color: strong() }).bringToFront(); },
          mouseout: function () { layer.setStyle(style(feature)); },
          tooltipopen: function () { if (selected === p.NAME) setTimeout(function () { layer.closeTooltip(); }); },
          popupopen: function () { layer.closeTooltip(); select(p.NAME); },
          popupclose: function () { if (selected === p.NAME) select(null); }
        });
      }
    });
    return group;
  }
  SETS.states.group = areasOf(SETS.states);
  SETS.counties.group = areasOf(SETS.counties);
  var areas = L.layerGroup([set.group]).addTo(map);     // holds the map that is on show

  /* ── Names on the map: state abbreviations, or county names once there is room ── */
  map.createPane('names');
  map.getPane('names').style.zIndex = 460;
  map.getPane('names').style.pointerEvents = 'none';
  var names = L.layerGroup().addTo(map);

  // States too small to hold their letters get them alongside, joined by a line.
  var BESIDE = {
    VT: [46.3, -73.9], NH: [42.9, -67.6], MA: [41.9, -67.2], RI: [40.9, -67.6],
    CT: [39.9, -68.5], NJ: [38.9, -70.2], DE: [37.9, -71.4], MD: [36.9, -72.4]
  };

  // The roomiest point inside an area, and how much room there is, in pixels at zoom 0.
  function roomiest(feature) {
    var g = feature.geometry, best = { room: 0 };
    (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).forEach(function (poly) {
      var pts = poly[0].map(function (c) { return map.project([c[1], c[0]], 0); });
      var box = L.bounds(pts), size = box.getSize(), N = 24;
      for (var ix = 1; ix < N; ix++) for (var iy = 1; iy < N; iy++) {
        var q = L.point(box.min.x + size.x * ix / N, box.min.y + size.y * iy / N), inside = false, room = Infinity;
        for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          var a = pts[i], b = pts[j];
          if ((a.y > q.y) !== (b.y > q.y) && q.x < (b.x - a.x) * (q.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
          room = Math.min(room, L.LineUtil.pointToSegmentDistance(q, a, b));
        }
        if (inside && room > best.room) best = { room: room, at: map.unproject(q, 0) };
      }
    });
    return best;
  }

  // Dark or white letters, whichever reads better on the fill.
  function inkOn(hex) {
    var c = [1, 3, 5].map(function (i) { return parseInt(hex.substr(i, 2), 16); });
    return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] > 140 ? '#2b1029' : '#ffffff';
  }

  function drawNames() {
    names.clearLayers();
    var z = map.getZoom(), scale = Math.pow(2, z);
    var put = function (at, text, cls, color) {
      L.marker(at, {
        pane: 'names', interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'area-name ' + cls, iconSize: null, html: '<span' + (color ? ' style="color:' + color + '"' : '') + '>' + text + '</span>' })
      }).addTo(names);
    };
    set.rows.forEach(function (p) {
      var layer = set.layers[p.NAME], text = p.STUSPS || p.NAME;
      var spot = layer.spot = layer.spot || roomiest(layer.feature);
      var wide = p.STUSPS ? 8 : text.length * 3 + 2;       // half the width of the text
      if (spot.room * scale >= wide) put(spot.at, text, 'inside', inkOn(colors()[classOf(p)]));
      else if (BESIDE[p.STUSPS] && z >= 4) {
        L.polyline([spot.at, BESIDE[p.STUSPS]], { pane: 'names', interactive: false, weight: 1, color: isDark() ? '#b8a5b5' : '#6d5a6b' }).addTo(names);
        put(BESIDE[p.STUSPS], text, 'beside');
      }
    });
  }
  map.on('zoomend', drawNames);

  L.control.layers({ 'Plain': plain, 'Satellite': satellite, 'Streets': streets },
    { 'COVID-19 data': areas, 'State and county names': names, 'City names': labels }).addTo(map);
  L.control.scale().addTo(map);
  var north = L.control({ position: 'bottomleft' });
  north.onAdd = function () {
    var img = L.DomUtil.create('img', 'north');
    img.src = 'images/north-arrow.png';
    img.alt = 'North is up';
    return img;
  };
  north.addTo(map);

  function select(name) {
    selected = name;
    set.group.setStyle(style);
    if (name) set.layers[name].bringToFront();
    [].forEach.call(document.querySelectorAll('#list button'), function (b) {
      b.setAttribute('aria-pressed', b.dataset.name === name);
    });
  }

  // Middle of a state's largest piece, so popups never point at open water between islands.
  function middle(layer) {
    var g = layer.feature.geometry, best = null, size = -1;
    (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).forEach(function (poly) {
      var b = L.latLngBounds(L.GeoJSON.coordsToLatLngs(poly[0]));
      var s = (b.getEast() - b.getWest()) * (b.getNorth() - b.getSouth());
      if (s > size) { size = s; best = b; }
    });
    return best.getCenter();
  }

  function show(name) {
    var layer = set.layers[name];
    map.stop().closePopup();
    if (!map.hasLayer(areas)) areas.addTo(map);
    if (window.innerWidth < 900) $('map').scrollIntoView({ block: 'center' });
    map.setView(middle(layer), name === 'Alaska' ? 4 : set.zoom, { animate: false });
    layer.openPopup(middle(layer));
  }

  /* ── Buttons ── */
  function button(parent, text, click) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', click);
    parent.appendChild(b);
    return b;
  }

  // The area asked for last. It stays fitted when the window changes size, until the visitor moves the map.
  var home = VIEWS['Lower 48'];
  function go(name, bounds) {
    map.stop().closePopup();
    if (set !== SETS[name]) {
      areas.clearLayers();
      set = SETS[name];
      selected = null;
      $('search').value = '';
      areas.addLayer(set.group);
      $('list').scrollTop = 0;
      drawAll();
    }
    if (!map.hasLayer(areas)) areas.addTo(map);
    map.fitBounds(bounds);
    home = bounds;
  }
  var goWisconsin = function () { go('counties', SETS.counties.group.getBounds()); };
  Object.keys(VIEWS).forEach(function (name) {
    button($('views'), name, function () { go('states', VIEWS[name]); });
  });
  var wisconsin = button($('views'), 'Wisconsin counties', goWisconsin);
  $('back').addEventListener('click', function () { go('states', VIEWS['Lower 48']); });

  var moved = function () { home = null; };
  map.on('dragstart popupopen', moved);
  map.on('popupopen popupclose', function (e) { $('map').classList.toggle('has-popup', e.type === 'popupopen'); });
  $('map').addEventListener('wheel', moved, { passive: true });
  $('map').addEventListener('pointerdown', moved);
  new ResizeObserver(function () {
    map.invalidateSize({ animate: false });
    if (home) map.fitBounds(home, { animate: false });
  }).observe($('map'));

  Object.keys(METRICS).forEach(function (k) {
    METRICS[k].el = button($('metrics'), METRICS[k].button, function () { key = k; metric = METRICS[k]; draw(); });
  });
  button($('metrics'), 'Compare two', function () { compare(selected); }).setAttribute('aria-haspopup', 'dialog');
  $('map').addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.popup-links button');
    if (!b) return;
    if (b.dataset.compare) compare(b.dataset.compare); else goWisconsin();
  });
  $('order').addEventListener('click', function () { highestFirst = !highestFirst; drawList(); });
  $('search').addEventListener('input', drawList);

  /* ── Legend: point at a class to see only its areas ── */
  function drawLegend() {
    $('legend-title').textContent = metric.title;
    $('legend').innerHTML = '';
    var from = set.from[key];
    colors().forEach(function (color, i) {
      var inside = set.rows.filter(function (p) { return classOf(p) === i; });
      var v = inside.map(metric.value);
      var item = document.createElement('div');
      item.innerHTML = '<i style="background:' + color + '"></i><span>' +
        (v.length ? metric.format(set.fixed && metric === METRICS.deaths ? from[i] : Math.min.apply(null, v)) + '–<wbr>' +
          metric.format(set.fixed && metric === METRICS.deaths && i < 6 ? from[i + 1] - 1 : Math.max.apply(null, v)) : '') + '</span>';
      item.title = inside.length + ' ' + (inside.length === 1 ? set.one : set.many);
      item.addEventListener('mouseenter', function () {
        set.group.eachLayer(function (l) {
          if (classOf(l.feature.properties) !== i) l.setStyle({ fillOpacity: 0.12 });
        });
      });
      item.addEventListener('mouseleave', function () { set.group.setStyle(style); });
      $('legend').appendChild(item);
    });
  }

  /* ── Ranking ── */
  function drawList() {
    var find = $('search').value.trim().toLowerCase();
    var ranked = set.rows.slice().sort(function (a, b) {
      return (metric.value(b) - metric.value(a)) * (highestFirst ? 1 : -1) || a.NAME.localeCompare(b.NAME);
    });
    $('order').textContent = highestFirst ? 'Highest first' : 'Lowest first';
    $('list-note').textContent = metric.title;
    $('list').innerHTML = '';
    ranked.forEach(function (p, i) {
      if (p.NAME.toLowerCase().indexOf(find) < 0) return;
      var li = document.createElement('li'), v = metric.value(p);
      var b = button(li, '', function () { show(p.NAME); });
      b.dataset.name = p.NAME;
      b.setAttribute('aria-pressed', selected === p.NAME);
      b.innerHTML = '<span class="rank">' + (i + 1) + '</span><span class="name">' + p.NAME + '</span><span class="value">' +
        metric.format(v) + '</span><span class="bar"><i style="width:' + v / set.max[key] * 100 + '%;background:' + colors()[classOf(p)] + '"></i></span>';
      $('list').appendChild(li);
    });
    $('empty').hidden = $('list').children.length > 0;
  }

  function draw() {
    Object.keys(METRICS).forEach(function (k) { METRICS[k].el.setAttribute('aria-pressed', METRICS[k] === metric); });
    set.group.setStyle(style);
    drawNames();
    drawLegend();
    drawList();
  }

  /* ── Headline numbers and texts ── */
  function drawAll() {
    var rows = set.rows, counties = set === SETS.counties;
    var sum = function (fn) { return rows.reduce(function (t, p) { return t + fn(p); }, 0); };
    var byRate = rows.slice().sort(function (a, b) { return b.MortalityR - a.MortalityR; });
    var deaths = sum(function (p) { return p.DethTotal; });
    // Same population base as the rates on the map, so the overall figure compares with them.
    var base = sum(function (p) { return p.DethTotal / p.MortalityR; });
    var high = byRate[0], low = byRate[byRate.length - 1];
    $('stats').innerHTML = [
      ['Deaths', whole(deaths)],
      ['Reported cases', whole(sum(function (p) { return p.Covid19Cas; }))],
      ['Deaths per 100,000', whole(deaths / base)],
      ['Highest death rate', high.NAME + ' <small>' + whole(high.MortalityR) + '</small>'],
      ['Lowest death rate', low.NAME + ' <small>' + whole(low.MortalityR) + '</small>']
    ].map(function (s) { return '<div><dt>' + s[0] + '</dt><dd>' + s[1] + '</dd></div>'; }).join('');
    $('heading').textContent = set.heading;
    $('subheading').textContent = set.subheading;
    $('footer').innerHTML = set.source;
    $('list-title').textContent = counties ? 'Counties ranked' : 'States ranked';
    $('search').placeholder = 'Find a ' + set.one;
    $('search').setAttribute('aria-label', 'Find a ' + set.one);
    $('back').hidden = !counties;
    wisconsin.setAttribute('aria-pressed', counties);
    draw();
  }

  /* ── Compare two places ── */
  function compare(first) {
    var names = set.rows.map(function (p) { return p.NAME; }).sort();
    var ranked = set.rows.slice().sort(function (a, b) { return b.MortalityR - a.MortalityR; });
    var a = first || ranked[0].NAME, b = ranked[ranked.length - 1].NAME;
    if (a === b) b = ranked[0].NAME;
    [['pick-a', a], ['pick-b', b]].forEach(function (x) {
      $(x[0]).innerHTML = names.map(function (n) { return '<option>' + n + '</option>'; }).join('');
      $(x[0]).value = x[1];
    });
    $('compare-title').textContent = 'Compare two ' + set.many;
    drawCompare();
    $('compare').showModal();
  }

  function drawCompare() {
    var find = function (id) { return set.layers[$(id).value].feature.properties; };
    var a = find('pick-a'), b = find('pick-b'), hi = a.MortalityR >= b.MortalityR ? a : b, lo = hi === a ? b : a;
    var more = Math.round((hi.MortalityR / lo.MortalityR - 1) * 100);
    $('compare-note').textContent = a === b ? 'Pick two different ' + set.many + ' to compare them.' :
      more < 1 ? 'Their death rates are about the same.' :
      hi.NAME + set.suffix + ' has a death rate ' + (more < 100 ? more + '% higher than ' : tenth(hi.MortalityR / lo.MortalityR) + ' times that of ') + lo.NAME + set.suffix + '.';
    var lines = Object.keys(METRICS).map(function (k) { return [METRICS[k].title, METRICS[k].value, METRICS[k].format]; }).concat([
      ['Deaths', function (p) { return p.DethTotal; }, whole],
      ['Reported cases', function (p) { return p.Covid19Cas; }, whole],
      ['Population', function (p) { return p.TotalPop; }, whole]
    ]);
    $('compare-table').innerHTML = '<thead><tr><td></td><th scope="col">' + a.NAME + '</th><th scope="col">' + b.NAME + '</th></tr></thead><tbody>' +
      lines.map(function (l) {
        var va = l[1](a), vb = l[1](b), top = Math.max(va, vb);
        var cell = function (v, c) { return '<td>' + l[2](v) + '<i class="' + c + '" style="width:' + v / top * 100 + '%"></i></td>'; };
        return '<tr><th scope="row">' + l[0] + '</th>' + cell(va, 'a') + cell(vb, 'b') + '</tr>';
      }).join('') + '</tbody>';
  }
  $('pick-a').addEventListener('change', drawCompare);
  $('pick-b').addEventListener('change', drawCompare);
  $('compare-close').addEventListener('click', function () { $('compare').close(); });
  $('compare').addEventListener('click', function (e) {          // a click outside the box closes it
    var r = this.getBoundingClientRect();
    if (e.target === this && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) this.close();
  });

  /* ── Light and dark ── */
  function themeButton() { $('theme').textContent = isDark() ? 'Light mode' : 'Dark mode'; }
  $('theme').addEventListener('click', function () {
    root.dataset.theme = isDark() ? 'light' : 'dark';
    try { localStorage.setItem('theme', root.dataset.theme); } catch (e) {}
    plain.setUrl(grayUrl('Base'));
    labels.setUrl(grayUrl('Reference'));
    themeButton();
    draw();
  });

  themeButton();
  drawAll();
  window.covidMap = map;
})();
