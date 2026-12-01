/* PixelInventor ascii engine: wordmark made of a 5x7 pixel font, plus post thumbnails. No dependencies. */
(function () {
  "use strict";

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var MONO = '"Martian Mono", ui-monospace, Menlo, Consolas, monospace';
  var YELLOW = "#ffd23f", SOFT = "#fff1a8", LILAC = "#a99bff";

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

  /* ---------- wordmark ---------- */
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
      ctx.font = "700 " + Math.max(8, Math.round(cw / 0.6)) + "px " + MONO;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      // lit map at cell resolution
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

      layoutNote(bc, cw, ch, br);
      if (reduced) settle();
    }

    function layoutNote(bc, cw_, ch_, br) {
      if (!note) return;
      var left = (lineWidth(lines[0]) + 2) * bc * cw_;
      var height = 7 * br * ch_;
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
      var sweep = ((t - 2600) % 9000) / 9000;            // a bright band crosses the word every 9s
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
        var chr = p.edge && off < 3 ? "#" : p.ch;
        if (off < 6) {                                      // faint solid mass so letters read as shapes
          ctx.fillStyle = inBand ? "rgba(255,255,255,0.3)" : "rgba(255,210,63,0.2)";
          ctx.fillRect(p.x - cw / 2, p.y - ch / 2, cw, ch);
        }
        ctx.fillStyle = inBand ? "#ffffff" : off > 5 ? LILAC : p.edge ? SOFT : YELLOW;
        ctx.globalAlpha = off > 5 ? 0.8 : 1;
        ctx.fillText(chr, p.x, p.y);
      }
      ctx.globalAlpha = 1;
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

  /* ---------- thumbnails: tiny procedural ascii scenes, one per post ---------- */
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  function thumb(cv) {
    var seed = hash(cv.getAttribute("data-seed") || "x");
    var kind = seed % 3, warm = (seed >> 3) % 2 === 0;
    var ctx = cv.getContext("2d");
    var w = cv.clientWidth || 176, h = cv.clientHeight || 110;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = w * dpr; cv.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var cw = 8, ch = 13, cols = Math.ceil(w / cw), rows = Math.ceil(h / ch);
    ctx.font = "13px " + MONO;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    var ramp = " .:-=+*#%@";
    var base = warm ? "255,210,63" : "169,155,255";
    var raf = 0;

    function value(x, y, t) {
      if (kind === 0) {                                   // waves
        return (Math.sin(x * 0.32 + t) + Math.sin(y * 0.55 - t * 0.7) + Math.sin((x + y) * 0.18 + t * 1.3) + 3) / 6;
      }
      if (kind === 1) {                                   // rain
        var s = ((x * 2654435761 + seed) >>> 0) % 997 / 997;
        var head = ((t * (0.7 + s * 1.4) + s * 40) % (rows + 10)) - 5;
        var d = head - y;
        return d >= 0 && d < 7 ? 1 - d / 7 : 0.04;
      }
      var dx = x - cols / 2, dy = (y - rows / 2) * 1.7;   // ripple
      return (Math.sin(Math.sqrt(dx * dx + dy * dy) * 0.9 - t * 2) + 1) / 2;
    }

    function frame(t) {
      ctx.clearRect(0, 0, w, h);
      for (var y = 0; y < rows; y++) for (var x = 0; x < cols; x++) {
        var v = value(x, y, t);
        var i = Math.min(ramp.length - 1, Math.floor(v * ramp.length));
        if (i < 1) continue;
        if (kind === 1 && v > 0.9) { ctx.fillStyle = "#ffffff"; }
        else ctx.fillStyle = "rgba(" + base + "," + (0.18 + v * 0.8).toFixed(2) + ")";
        ctx.fillText(kind === 1 ? ((x + y + (t | 0)) & 1 ? "1" : "0") : ramp.charAt(i), x * cw + cw / 2, y * ch + ch / 2);
      }
    }

    var start = 0;
    function tick(now) { frame((now - start) / 1000 + 2); raf = requestAnimationFrame(tick); }
    function play() { if (reduced || raf) return; start = performance.now(); raf = requestAnimationFrame(tick); }
    function pause() { cancelAnimationFrame(raf); raf = 0; frame(2); }

    frame(2);
    var host = cv.closest(".post");
    if (host && !reduced) {
      host.addEventListener("mouseenter", play);
      host.addEventListener("mouseleave", pause);
      host.addEventListener("focus", play);
      host.addEventListener("blur", pause);
    }
  }

  function thumbs(root) {
    Array.prototype.forEach.call((root || document).querySelectorAll("canvas.thumb"), function (cv) {
      if (!cv.__thumb) { cv.__thumb = true; thumb(cv); }
    });
  }

  window.PX = { thumbs: thumbs };

  function init() {
    var wm = document.getElementById("wordmark");
    if (wm) wordmark(wm);
    thumbs(document);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
