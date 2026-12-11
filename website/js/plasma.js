// Plasma background: slowly drifting noise drawn as pixel-font characters
// ( .:-=+*#%@ from dim to bright) in the site palette. The cursor brightens
// and pushes it aside; the field scrolls slower than the page.
// Runs on a fixed canvas behind everything; one still frame when the visitor
// prefers reduced motion; stops drawing while the tab is hidden.

(function () {
  "use strict";

  var canvas = document.createElement("canvas");
  if (!canvas.getContext) return;
  var ctx = canvas.getContext("2d");
  if (!ctx) return;

  canvas.className = "plasma";
  canvas.setAttribute("aria-hidden", "true");
  document.body.insertBefore(canvas, document.body.firstChild);
  document.documentElement.classList.add("has-plasma");

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var GLYPHS = " .:-=+*#%@";
  var LEVELS = GLYPHS.length - 1; // level 0 is blank and never drawn
  // dim -> bright: indigo, violet, logo violet, coral, yellow
  var STOPS = [[55, 17, 191], [124, 77, 255], [157, 123, 255], [242, 75, 75], [255, 204, 0]];
  var FPS = 24;

  var dpr = 1, cell = 16, cols = 0, rows = 0, atlas = null;
  var ptr = { x: -9999, y: -9999, sx: -9999, sy: -9999 };
  var start = performance.now(), last = 0, raf = 0;

  // --- value noise ---
  function hash(x, y) {
    var h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function noise(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    var a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y) {
    return noise(x, y) * 0.55 + noise(x * 2.03 + 17.1, y * 2.03 + 3.7) * 0.3 + noise(x * 4.1 + 5.2, y * 4.1 + 9.1) * 0.15;
  }

  function colorAt(t) {
    var p = t * (STOPS.length - 1), i = Math.min(STOPS.length - 2, Math.floor(p)), f = p - i;
    var a = STOPS[i], b = STOPS[i + 1];
    return "rgb(" + Math.round(a[0] + (b[0] - a[0]) * f) + "," + Math.round(a[1] + (b[1] - a[1]) * f) + "," + Math.round(a[2] + (b[2] - a[2]) * f) + ")";
  }

  // Pre-draw every glyph in its colour once; each frame only copies tiles.
  function buildAtlas() {
    var size = cell * dpr;
    atlas = document.createElement("canvas");
    atlas.width = size * LEVELS;
    atlas.height = size;
    var a = atlas.getContext("2d");
    a.font = Math.round(size * 0.5) + 'px "Press Start 2P", monospace';
    a.textAlign = "center";
    a.textBaseline = "middle";
    for (var i = 1; i <= LEVELS; i++) {
      a.fillStyle = colorAt((i - 1) / (LEVELS - 1));
      a.fillText(GLYPHS[i], (i - 1) * size + size / 2, size / 2 + 1);
    }
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cell = window.innerWidth < 600 ? 14 : 16;
    var w = window.innerWidth, h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    cols = Math.ceil(w / cell);
    rows = Math.ceil(h / cell);
    ctx.imageSmoothingEnabled = false;
    buildAtlas();
  }

  function draw(now) {
    var t = (now - start) / 1000;
    var size = cell * dpr;
    var scroll = (window.scrollY * 0.35) / cell;
    var R = 140, R2 = R * R;

    // ease the cursor so the push glides instead of jumping
    // (but snap when it enters or leaves the window)
    if (ptr.x < -9000 || ptr.sx < -9000) { ptr.sx = ptr.x; ptr.sy = ptr.y; }
    else {
      ptr.sx += (ptr.x - ptr.sx) * 0.2;
      ptr.sy += (ptr.y - ptr.sy) * 0.2;
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (var y = 0; y < rows; y++) {
      var cy = (y + 0.5) * cell, wy = y + scroll;
      for (var x = 0; x < cols; x++) {
        var cx = (x + 0.5) * cell;
        var dx = cx - ptr.sx, dy = cy - ptr.sy, d2 = dx * dx + dy * dy;
        var sx = x, sy = wy, push = 0;
        if (d2 < R2) {
          var d = Math.sqrt(d2) || 1;
          push = 1 - d / R;
          sx -= (dx / d) * push * 6;
          sy -= (dy / d) * push * 4;
        }
        var n1 = fbm(sx * 0.045 + t * 0.07, sy * 0.075 + t * 0.04);
        var n2 = fbm(sx * 0.09 - t * 0.05, sy * 0.12 + 11 - t * 0.03);
        var v = ((n1 * 0.65 + n2 * 0.35) - 0.41) * 2.4 + push * 0.6;
        var level = Math.round(v * LEVELS);
        if (level < 1) continue;
        if (level > LEVELS) level = LEVELS;
        ctx.drawImage(atlas, (level - 1) * size, 0, size, size, x * size, y * size, size, size);
      }
    }
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (now - last < 1000 / FPS) return;
    last = now;
    draw(now);
  }

  function run() {
    if (reduced) { draw(performance.now()); return; }
    if (!raf && !document.hidden) raf = requestAnimationFrame(loop);
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; }

  window.addEventListener("resize", function () { resize(); if (reduced) draw(performance.now()); });
  window.addEventListener("pointermove", function (e) { ptr.x = e.clientX; ptr.y = e.clientY; }, { passive: true });
  document.addEventListener("pointerleave", function () { ptr.x = ptr.y = -9999; });
  document.addEventListener("visibilitychange", function () { if (document.hidden) stop(); else run(); });
  if (reduced) window.addEventListener("scroll", function () { draw(performance.now()); }, { passive: true });

  function begin() { resize(); run(); }
  if (document.fonts && document.fonts.load) {
    document.fonts.load('16px "Press Start 2P"').then(begin, begin);
  } else {
    begin();
  }
})();
