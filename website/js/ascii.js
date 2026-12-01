/* PixelInventor ascii engine: pixel-font wordmark, drifting ascii rings, post tiles. No dependencies. */
(function () {
  "use strict";

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var MONO = '"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace';
  var redraw = [];                                         // callbacks to run when the theme changes

  /* ---------- theme colours come from CSS so light and dark both work ---------- */
  var C = { ink: "#121218", paper: "#eceef1", accent: "#ff4d1f", dim: "#585c6d" };
  function readTheme() {
    var cs = getComputedStyle(document.documentElement);
    ["ink", "paper", "accent", "dim"].forEach(function (k) { C[k] = cs.getPropertyValue("--" + k).trim() || C[k]; });
    redraw.forEach(function (f) { f(); });
  }
  window.addEventListener("pxtheme", readTheme);
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function () { setTimeout(readTheme, 0); });

  /* ---------- 5x7 pixel font (only the letters this site spells) ---------- */
  var FONT = {
    P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
    I: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"],
    X: ["#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"],
    E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
    L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
    N: ["#...#", "##..#", "##..#", "#.#.#", "#..##", "#..##", "#...#"],
    V: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
    T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
    O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
    R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
    "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
    "0": [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."]
  };

  function lineWidth(s) { return s.length * 6 - 1; }

  /* ---------- wordmark: solid ink pixels with tiny 0/1 digits inside ---------- */
  function wordmark(cv) {
    var lines = (cv.getAttribute("data-text") || "PIXEL|INVENTOR").split("|");
    var note = cv.getAttribute("data-note") ? document.querySelector(cv.getAttribute("data-note")) : null;
    var maxCell = parseInt(cv.getAttribute("data-max-cell") || "12", 10);
    var ctx = cv.getContext("2d");
    var parts = [], W = 0, H = 0, cw = 0, ch = 0, dpr = 1;
    var t0 = 0, last = 0, running = false, visible = true;
    var mouse = { x: -9999, y: -9999 };

    function build() {
      var boxW = cv.parentElement.clientWidth;
      var widest = 0;
      lines.forEach(function (l) { widest = Math.max(widest, lineWidth(l)); });
      var big = boxW >= 720;
      var bc = big ? 3 : 1, br = big ? 2 : 1;           // cells per font pixel (across, down)
      cw = Math.max(3, Math.min(maxCell, Math.floor(boxW / (widest * bc))));
      ch = Math.round(cw * 1.7);
      var rowsPx = lines.length * 7 + (lines.length - 1);
      W = boxW;
      H = rowsPx * br * ch;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = W * dpr;
      cv.height = H * dpr;
      cv.style.width = W + "px";
      cv.style.height = H + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = "600 " + Math.max(8, Math.round(cw / 0.6)) + "px " + MONO;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      var cols = widest * bc, rows = rowsPx * br;
      var lit = [];
      for (var r = 0; r < rows; r++) lit.push(new Array(cols).fill(false));
      lines.forEach(function (text, li) {
        var y0 = li * 8;
        text.split("").forEach(function (chr, ci) {
          var g = FONT[chr];
          if (!g) return;
          for (var gy = 0; gy < 7; gy++) for (var gx = 0; gx < 5; gx++) {
            if (g[gy].charAt(gx) !== "#") continue;
            for (var j = 0; j < br; j++) for (var i = 0; i < bc; i++) {
              lit[(y0 + gy) * br + j][(ci * 6 + gx) * bc + i] = true;
            }
          }
        });
      });

      parts = [];
      for (var y = 0; y < rows; y++) for (var x = 0; x < cols; x++) {
        if (!lit[y][x]) continue;
        var edge = !(lit[y - 1] && lit[y - 1][x]) || !(lit[y + 1] && lit[y + 1][x]) || !lit[y][x - 1] || !lit[y][x + 1];
        var hx = x * cw + cw / 2, hy = y * ch + ch / 2;
        parts.push({
          hx: hx, hy: hy,
          x: hx + (Math.random() - 0.5) * 240,
          y: -20 - Math.random() * H * 0.9,
          vx: 0, vy: 0,
          delay: (hx / W) * 700 + Math.random() * 350,
          edge: edge,
          ch: Math.random() < 0.5 ? "0" : "1"
        });
      }
      layoutNote(bc, br);
      if (reduced) settle();
    }

    function layoutNote(bc, br) {
      if (!note) return;
      var left = (lineWidth(lines[0]) + 2) * bc * cw;
      var height = 7 * br * ch;
      if (lines.length > 1 && W - left >= 340 && height >= 130) {
        note.classList.add("is-overlay");
        note.style.left = left + "px";
        note.style.right = "0";
        note.style.height = height + "px";
      } else {
        note.classList.remove("is-overlay");
        note.style.left = note.style.right = note.style.height = "";
      }
    }

    function settle() {
      parts.forEach(function (p) { p.x = p.hx; p.y = p.hy; p.delay = 0; });
      draw(9999);
    }

    function draw(now) {
      var t = now - t0;
      ctx.clearRect(0, 0, W, H);
      var sweep = ((t - 2600) % 9000) / 9000;            // an accent band crosses the word every 9s
      var band = sweep >= 0 && t > 2600 ? sweep * (W + H) * 1.3 - H * 0.3 : -999;
      var R = 120;
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        if (t < p.delay) continue;
        if (!reduced) {
          var dx = p.x - mouse.x, dy = p.y - mouse.y, d = Math.sqrt(dx * dx + dy * dy);
          if (d < R && d > 0.1) {
            var f = (1 - d / R); f = f * f * 7;
            p.vx += (dx / d) * f; p.vy += (dy / d) * f;
          }
          p.vx = (p.vx + (p.hx - p.x) * 0.05) * 0.84;
          p.vy = (p.vy + (p.hy - p.y) * 0.05) * 0.84;
          p.x += p.vx; p.y += p.vy;
          if (Math.random() < 0.004) p.ch = p.ch === "0" ? "1" : "0";
        }
        var off = Math.abs(p.x - p.hx) + Math.abs(p.y - p.hy);
        var inBand = Math.abs((p.hx + p.hy * 0.6) - band) < 38;
        if (off < 6) {                                      // settled: a solid ink cell with a paper digit
          ctx.fillStyle = inBand ? C.accent : C.ink;
          ctx.fillRect(p.x - cw / 2, p.y - ch / 2, cw + 0.6, ch + 0.6);
          ctx.fillStyle = inBand ? "#121218" : C.paper;
          ctx.globalAlpha = p.edge ? 0.55 : 0.9;
          ctx.fillText(p.edge ? "#" : p.ch, p.x, p.y);
        } else {                                            // loose: a bare accent digit
          ctx.fillStyle = C.ink;
          ctx.globalAlpha = 0.85;
          ctx.fillText(p.ch, p.x, p.y);
        }
        ctx.globalAlpha = 1;
      }
    }

    function loop(now) {
      if (!running) return;
      if (now - last > 15) { last = now; draw(now); }
      requestAnimationFrame(loop);
    }
    function start() {
      if (running || reduced || !visible || document.hidden) return;
      running = true;
      requestAnimationFrame(loop);
    }
    function stop() { running = false; }

    var timer;
    function rebuild() { t0 = performance.now() - 5000; build(); if (!reduced) start(); }

    build();
    t0 = performance.now();
    redraw.push(function () { if (reduced) settle(); });
    if (reduced) { settle(); }
    else {
      cv.addEventListener("pointermove", function (e) {
        var r = cv.getBoundingClientRect();
        mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top;
      }, { passive: true });
      cv.addEventListener("pointerleave", function () { mouse.x = mouse.y = -9999; });
      cv.addEventListener("pointerdown", function () {      // tap to blow the word apart again
        parts.forEach(function (p) { p.vx += (Math.random() - 0.5) * 30; p.vy += (Math.random() - 0.7) * 30; });
      });
      if ("IntersectionObserver" in window) {
        new IntersectionObserver(function (e) { visible = e[0].isIntersecting; visible ? start() : stop(); }).observe(cv);
      }
      document.addEventListener("visibilitychange", function () { document.hidden ? stop() : start(); });
      start();
    }
    window.addEventListener("resize", function () { clearTimeout(timer); timer = setTimeout(rebuild, 150); });
  }

  /* ---------- rings: concentric circles of characters drifting behind the hero ---------- */
  function rings(cv) {
    var ctx = cv.getContext("2d");
    var W = 0, H = 0, dpr = 1, last = 0, running = false, visible = true;
    var mouse = { x: -9999, y: -9999 };
    var glyphs = ".:+o";

    function size() {
      W = cv.clientWidth; H = cv.clientHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = W * dpr; cv.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = "500 12px " + MONO;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      draw(0);
    }

    function draw(ms) {
      var t = ms / 1000;
      ctx.clearRect(0, 0, W, H);
      var cx = W * 0.62, cy = H * 0.46;
      var reach = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
      ctx.fillStyle = C.dim;
      for (var k = 1; k * 64 < reach + 64; k++) {
        var r0 = k * 64, step = 15;
        var n = Math.max(12, Math.floor((2 * Math.PI * r0) / step));
        var spin = (k % 2 ? 1 : -1) * t * 0.06 / (k * 0.6);
        for (var i = 0; i < n; i++) {
          var a = (i / n) * Math.PI * 2 + spin;
          var r = r0 + Math.sin(t * 0.8 - k * 0.7 + i * 0.05) * 2.5;
          var x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
          var d = Math.hypot(x - mouse.x, y - mouse.y);
          var near = d < 140 ? 1 - d / 140 : 0;
          ctx.globalAlpha = 0.22 + near * 0.6;
          ctx.fillText(near > 0.5 ? "o" : glyphs.charAt((i + k) % glyphs.length), x, y);
        }
      }
      ctx.globalAlpha = 1;
    }

    function loop(now) {
      if (!running) return;
      if (now - last > 50) { last = now; draw(now); }
      requestAnimationFrame(loop);
    }
    function start() { if (running || reduced || !visible || document.hidden) return; running = true; requestAnimationFrame(loop); }
    function stop() { running = false; }

    size();
    redraw.push(function () { draw(performance.now()); });
    if (!reduced) {
      var host = cv.parentElement;
      host.addEventListener("pointermove", function (e) {
        var r = cv.getBoundingClientRect();
        mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top;
      }, { passive: true });
      host.addEventListener("pointerleave", function () { mouse.x = mouse.y = -9999; });
      if ("IntersectionObserver" in window) {
        new IntersectionObserver(function (e) { visible = e[0].isIntersecting; visible ? start() : stop(); }).observe(cv);
      }
      document.addEventListener("visibilitychange", function () { document.hidden ? stop() : start(); });
      start();
    }
    var timer;
    window.addEventListener("resize", function () { clearTimeout(timer); timer = setTimeout(size, 150); });
  }

  /* ---------- post tiles: a coloured tile with a tiny procedural ascii scene ---------- */
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  var TILES = ["#ff8a5c", "#ffd23f", "#6ee7a8", "#7fa2ff", "#ff8fc7"];

  function thumb(cv) {
    var seed = hash(cv.getAttribute("data-seed") || "x");
    var kind = seed % 3;
    var ctx = cv.getContext("2d");
    var w = 0, h = 0, cols = 0, rows = 0, raf = 0, start = 0;
    var cw = 8, ch = 13, ramp = " .:-=+*#%@";
    cv.parentElement.style.background = TILES[(seed >>> 4) % TILES.length];

    function layout() {
      w = cv.clientWidth || 300; h = cv.clientHeight || 150;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = w * dpr; cv.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.ceil(w / cw); rows = Math.ceil(h / ch);
      ctx.font = "500 13px " + MONO;
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      frame(2);
    }

    function value(x, y, t) {
      if (kind === 0) {                                   // waves
        return (Math.sin(x * 0.28 + t) + Math.sin(y * 0.55 - t * 0.7) + Math.sin((x + y) * 0.16 + t * 1.3) + 3) / 6;
      }
      if (kind === 1) {                                   // binary rain
        var s = ((x * 2654435761 + seed) >>> 0) % 997 / 997;
        var head = ((t * (0.7 + s * 1.4) + s * 40) % (rows + 10)) - 5;
        var d = head - y;
        return d >= 0 && d < 7 ? 1 - d / 7 : 0.05;
      }
      var dx = x - cols / 2, dy = (y - rows / 2) * 1.7;   // ripple
      return (Math.sin(Math.sqrt(dx * dx + dy * dy) * 0.8 - t * 2) + 1) / 2;
    }

    function frame(t) {
      ctx.clearRect(0, 0, w, h);
      for (var y = 0; y < rows; y++) for (var x = 0; x < cols; x++) {
        var v = value(x, y, t);
        var i = Math.min(ramp.length - 1, Math.floor(v * ramp.length));
        if (i < 1) continue;
        ctx.fillStyle = "rgba(18,18,24," + (0.2 + v * 0.75).toFixed(2) + ")";
        ctx.fillText(kind === 1 ? ((x + y + (t | 0)) & 1 ? "1" : "0") : ramp.charAt(i), x * cw + cw / 2, y * ch + ch / 2);
      }
    }

    function tick(now) { frame((now - start) / 1000 + 2); raf = requestAnimationFrame(tick); }
    function play() { if (reduced || raf) return; start = performance.now(); raf = requestAnimationFrame(tick); }
    function pause() { cancelAnimationFrame(raf); raf = 0; frame(2); }

    layout();
    var host = cv.closest(".post");
    if (host && !reduced) {
      host.addEventListener("mouseenter", play);
      host.addEventListener("mouseleave", pause);
      host.addEventListener("focus", play);
      host.addEventListener("blur", pause);
    }
    var timer;
    window.addEventListener("resize", function () { clearTimeout(timer); timer = setTimeout(layout, 150); });
  }

  function thumbs(root) {
    Array.prototype.forEach.call((root || document).querySelectorAll("canvas.thumb"), function (cv) {
      if (!cv.__thumb) { cv.__thumb = true; thumb(cv); }
    });
  }

  window.PX = { thumbs: thumbs };

  function init() {
    readTheme();
    var wm = document.getElementById("wordmark");
    if (wm) wordmark(wm);
    var rg = document.getElementById("rings");
    if (rg) rings(rg);
    thumbs(document);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
