/* PixelInventor wordmark: a 5x7 pixel font drawn with the letters of the name.
 * Rains in once on load, then just reacts to the cursor. No dependencies. */
(function () {
  "use strict";

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var MONO = '"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace';
  var NAME = "PIXELINVENTOR";

  /* colours come from the stylesheet so there is one source of truth */
  var css = getComputedStyle(document.documentElement);
  function token(n, fallback) { return css.getPropertyValue(n).trim() || fallback; }
  var TEXT = token("--text", "#ece6da"), INK1 = token("--ink1", "#ff7a3d");

  /* only the letters this site spells */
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

  function wordmark(cv) {
    var lines = (cv.getAttribute("data-text") || "PIXEL|INVENTOR").split("|");
    var note = cv.getAttribute("data-note") ? document.querySelector(cv.getAttribute("data-note")) : null;
    var maxCell = parseInt(cv.getAttribute("data-max-cell") || "12", 10);
    var ctx = cv.getContext("2d");
    var parts = [], W = 0, H = 0, cw = 0, ch = 0, dpr = 1;
    var t0 = 0, last = 0, running = false, visible = true, settled = false;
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
      ctx.font = "600 " + Math.max(8, Math.round(cw / 0.55)) + "px " + MONO;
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
      var n = 0;
      for (var y = 0; y < rows; y++) for (var x = 0; x < cols; x++) {
        if (!lit[y][x]) continue;
        var hx = x * cw + cw / 2, hy = y * ch + ch / 2;
        parts.push({
          hx: hx, hy: hy,
          x: hx + (Math.random() - 0.5) * 240,
          y: -20 - Math.random() * H * 0.9,
          vx: 0, vy: 0,
          delay: (hx / W) * 700 + Math.random() * 350,
          ch: NAME.charAt(n++ % NAME.length)
        });
      }
      settled = false;
      layoutNote(bc, br);
      if (reduced) settle();
    }

    function layoutNote(bc, br) {
      if (!note) return;
      var left = (lineWidth(lines[0]) + 2) * bc * cw;
      var height = 7 * br * ch;
      if (lines.length > 1 && W - left >= 300 && height >= 120) {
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
      parts.forEach(function (p) { p.x = p.hx; p.y = p.hy; p.vx = p.vy = 0; p.delay = 0; });
      draw(9999);
    }

    function draw(now) {
      var t = now - t0;
      ctx.clearRect(0, 0, W, H);
      var R = 120, moving = 0;
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        if (t < p.delay) { moving++; continue; }
        if (!reduced) {
          var dx = p.x - mouse.x, dy = p.y - mouse.y, d = Math.sqrt(dx * dx + dy * dy);
          if (d < R && d > 0.1) {
            var f = (1 - d / R); f = f * f * 7;
            p.vx += (dx / d) * f; p.vy += (dy / d) * f;
          }
          p.vx = (p.vx + (p.hx - p.x) * 0.05) * 0.84;
          p.vy = (p.vy + (p.hy - p.y) * 0.05) * 0.84;
          p.x += p.vx; p.y += p.vy;
        }
        var off = Math.abs(p.x - p.hx) + Math.abs(p.y - p.hy);
        if (off > 0.4 || Math.abs(p.vx) + Math.abs(p.vy) > 0.05) moving++;
        if (off < 6) {                                      // a faint mass keeps the letter shapes readable
          ctx.globalAlpha = 0.16;
          ctx.fillStyle = TEXT;
          ctx.fillRect(p.x - cw / 2, p.y - ch / 2, cw + 0.6, ch + 0.6);
          ctx.globalAlpha = 1;
        }
        ctx.fillStyle = off > 5 ? INK1 : TEXT;
        ctx.fillText(p.ch, p.x, p.y);
      }
      return moving;
    }

    function loop(now) {
      if (!running) return;
      if (now - last > 15) {
        last = now;
        var moving = draw(now);
        if (!moving && mouse.x < -999) { running = false; settled = true; return; }   // at rest: stop drawing
      }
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
    if (reduced) { settle(); }
    else {
      cv.addEventListener("pointermove", function (e) {
        var r = cv.getBoundingClientRect();
        mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top;
        start();
      }, { passive: true });
      cv.addEventListener("pointerleave", function () { mouse.x = mouse.y = -9999; start(); });
      cv.addEventListener("pointerdown", function () {      // tap to blow the word apart again
        parts.forEach(function (p) { p.vx += (Math.random() - 0.5) * 30; p.vy += (Math.random() - 0.7) * 30; });
        start();
      });
      if ("IntersectionObserver" in window) {
        new IntersectionObserver(function (e) { visible = e[0].isIntersecting; visible ? start() : stop(); }).observe(cv);
      }
      document.addEventListener("visibilitychange", function () { document.hidden ? stop() : start(); });
      start();
    }
    window.addEventListener("resize", function () { clearTimeout(timer); timer = setTimeout(rebuild, 150); });
    window.PXWordmark = { running: function () { return running; }, settled: function () { return settled; } };
  }

  function init() {
    var wm = document.getElementById("wordmark");
    if (wm) wordmark(wm);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
