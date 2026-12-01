/* PixelInventor ascii field: a full-page, reactive character background.
 *
 * Pattern (CPU, one value per character cell)  ->  renderer (WebGL2 glyph atlas, or 2D canvas fallback).
 * Moods come from <body data-field="plasma|rain|lattice|glitch|calm">.
 * Reacts to: the cursor (lens, push, fading trail), clicks (a ring and a block that pixelates and dissolves),
 * scroll (drift, streaks, and a slow shift from ink 2 to ink 1), and hovered rows.
 * Colours come from the stylesheet (--ink1, --ink2). Respects prefers-reduced-motion (one still frame).
 */
(function () {
  "use strict";

  var cv = document.getElementById("field");
  if (!cv) return;

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var MOODS = { plasma: 0, rain: 1, lattice: 2, glitch: 3, calm: 4 };
  var M = MOODS[document.body.getAttribute("data-field")];
  if (M === undefined) M = 4;

  var MONO = '"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace';
  var GLYPHS = " .:-=+*#%@01o|";                          // 0-9 brightness ramp, 10/11 binary, 12 node, 13 line
  var NG = GLYPHS.length;
  var PIXEL_GLYPHS = [7, 5, 4, 3];                         // # = - . : what a pixelated block is made of

  /* two inks from the stylesheet: tint 0 = ink 2 (cool), tint 1 = ink 1 (warm) */
  var css = getComputedStyle(document.documentElement);
  function hex(n, fallback) { return (css.getPropertyValue(n).trim() || fallback); }
  var INK1 = hex("--ink1", "#ff7a3d"), INK2 = hex("--ink2", "#4fc3b0");
  function rgb(h) { var n = parseInt(h.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }
  var C_COOL = rgb(INK2), C_WARM = rgb(INK1);

  var gl = null, ctx2 = null, prog = null, fieldTex = null, atlasTex = null, uni = {};
  var dpr = 1, CW = 10, CH = 18, cols = 0, rows = 0, cwD = 10, chD = 18;
  var data = null, atlas = null;
  var running = false, raf = 0, last = 0, start = performance.now(), ema = 0, ticks = 0, frames = 0;
  var INTERVAL = 1000 / 30;

  /* ---------- tiny deterministic noise ---------- */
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
  function fbm(x, y) { return noise(x, y) * 0.55 + noise(x * 2.03 + 17.1, y * 2.03 + 3.7) * 0.3 + noise(x * 4.1 + 5.2, y * 4.1 + 9.1) * 0.15; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* ---------- interaction state ---------- */
  var ptr = { x: -9999, y: -9999, tx: -9999, ty: -9999, nx: 0, ny: 0, px: 0, py: 0 };
  var trail = [];                                         // {x, y, s}
  var waves = [];                                         // {x, y, t0}: the expanding ring
  var blocks = [];                                        // {x, y, t0}: the pixelate-and-dissolve block
  var sv = 0, lastScrollY = window.scrollY;               // smoothed scroll velocity
  var hoverEl = null;
  var frameL = 0, frameR = 0, heroT = 0, heroB = 0, heroEl = null, frameEl = null;
  var leaveTimer = 0;
  var HOVER = ".row, .feature a, .entry a";
  var BLOCK_R = 96, BLOCK_LIFE = 1.15;

  function measureLayout() {
    frameEl = frameEl || document.querySelector(".frame");
    heroEl = heroEl || document.querySelector(".hero");
    if (frameEl) { var r = frameEl.getBoundingClientRect(); frameL = r.left; frameR = r.right; }
    else { frameL = frameR = -1; }
  }

  /* ---------- the pattern: fills data[] with (glyph, brightness, tint) per cell ---------- */
  function compute(t) {
    var sy = (window.scrollY * 0.35) / CH;                // the field scrolls slower than the page
    var svAbs = Math.min(40, Math.abs(sv));
    var maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    var pct = clamp(window.scrollY / maxScroll, 0, 1);    // 0 at the top of the page, 1 at the bottom
    var R = 150, R2 = R * R;
    var inner = window.innerWidth < 900 ? 0.5 : 0.38;     // intensity inside the content column
    var o1x = ptr.px * 3, o1y = ptr.py * 2, o2x = -ptr.px * 7, o2y = -ptr.py * 4;   // two parallax layers
    var burst = M === 3 && hash(Math.floor(t * 0.8), 7) > 0.8 && (t * 0.8) % 1 < 0.28;
    var heroOn = M === 0 && heroEl;
    if (heroOn) { var hr = heroEl.getBoundingClientRect(); heroT = hr.top; heroB = hr.bottom; }
    var hv = hoverEl ? hoverEl.getBoundingClientRect() : null;
    var nW = waves.length, nB = blocks.length;
    var plasmaHue = pct * 0.95;                           // plasma drifts from ink 2 to ink 1 as you scroll
    var blockTint = pct < 0.5 ? 1 : 0;                    // the block uses whichever ink the plasma is not

    for (var y = 0; y < rows; y++) {
      var wy = y + sy, cy = (y + 0.5) * CH;
      var rowSeed = M === 3 ? hash(y, Math.floor(t * 7)) : 0;
      for (var x = 0; x < cols; x++) {
        var cx = (x + 0.5) * CW, i = (y * cols + x) * 4;
        var v = 0, g = -1, tint = 0, plasmaMood = false;

        /* cursor influence */
        var dx = cx - ptr.x, dy = cy - ptr.y, d2 = dx * dx + dy * dy;
        var infl = d2 < R2 ? 1 - Math.sqrt(d2) / R : 0;
        var dm = infl > 0 ? Math.sqrt(d2) || 1 : 1;

        /* base pattern per mood */
        if (M === 1) {                                    // binary rain, streams bend away from the cursor
          var x2 = x - (infl > 0 ? (dx < 0 ? -1 : 1) * Math.round(infl * 4) : 0);
          var h = hash(x2, 91), len = 5 + hash(x2, 17) * 16;
          var speed = (4 + h * 9) * (1 + svAbs * 0.04);
          var period = rows + len + 6 + h * 24;
          var head = (t * speed + hash(x2, 3) * period) % period;
          var d = head - y;
          if (d >= 0 && d < len) { v = Math.pow(1 - d / len, 1.5); if (d < 1) { v = 1; tint = 1; } else if (v > 0.75) tint = 0.5; }
          else v = 0;
          g = 10 + (hash(x2, y * 7 + Math.floor(t * (2 + h * 6))) > 0.5 ? 1 : 0);
        } else if (M === 2) {                             // lattice of nodes and wires with travelling pulses
          var nodeX = x % 6 === 0, nodeY = y % 3 === 0;
          var pulse = Math.max(0, Math.sin(t * 1.1 - (x / 6 + y / 3) * 0.85)); pulse = Math.pow(pulse, 8);
          if (nodeX && nodeY) { g = 12; v = 0.32 + pulse * 0.6; }
          else if (nodeY) { g = 3; v = 0.14 + pulse * 0.35; }
          else if (nodeX) { g = 13; v = 0.14 + pulse * 0.35; }
          else { g = 0; v = 0; }
          if (v > 0.6) tint = 1;
        } else if (M === 3) {                             // glitch: dim plasma with corrupted rows and bursts
          var base = fbm(x * 0.05 + t * 0.03, wy * 0.08);
          v = clamp((base - 0.45) * 1.6, 0, 0.5);
          var hit = burst ? rowSeed > 0.45 : rowSeed > 0.94;
          if (hit && hash(x >> 3, y + Math.floor(t * 7)) > 0.3) {
            v = 0.55 + hash(x, y) * 0.45; g = hash(x + 3, y) > 0.5 ? 10 + (hash(x, y + 1) > 0.5 ? 1 : 0) : 7 + ((hash(x, y + 2) * 3) | 0); tint = 1;
          }
        } else {                                          // plasma (home) and calm (everywhere else), pushed aside by the cursor
          plasmaMood = true;
          var calm = M === 4;
          var k = calm ? 0.5 : 1;
          var sx = x - (infl > 0 ? (dx / dm) * infl * 7 : 0);                 // the push: sample from nearer the cursor
          var swy = wy - (infl > 0 ? (dy / dm) * infl * 4 : 0) + (svAbs > 2 ? sv * 0.1 * hash(x, 9) : 0);
          var n1 = fbm(sx * 0.04 + t * 0.07 * k + o1x, swy * 0.07 + t * 0.04 * k + o1y);
          var n2 = fbm(sx * 0.09 - t * 0.05 * k + o2x, swy * 0.12 + 11 - t * 0.03 * k + o2y);
          v = clamp(((n1 * 0.65 + n2 * 0.35) - 0.34) * 2.1, 0, 1) * (calm ? 0.7 : 1);
        }

        /* reactions */
        if (infl > 0) { v += infl * 0.7; if (!plasmaMood && infl > 0.45) tint = 1; }
        for (var k2 = 0; k2 < trail.length; k2++) {
          var tp = trail[k2], tx = cx - tp.x, ty = cy - tp.y, td = tx * tx + ty * ty;
          if (td < 12100) { v += tp.s * (1 - Math.sqrt(td) / 110) * 0.7; if (!plasmaMood && tp.s > 0.4) tint = 1; }
        }
        for (var w = 0; w < nW; w++) {
          var wv = waves[w], age = (t - wv.t0), life = 1.7;
          if (age < 0 || age > life) continue;
          var wr = age * 560, wx = cx - wv.x, wyy = cy - wv.y;
          var diff = Math.abs(Math.sqrt(wx * wx + wyy * wyy) - wr);
          if (diff < 46) { v += (1 - diff / 46) * (1 - age / life) * 1.1; if (!plasmaMood) tint = 1; }
        }
        if (svAbs > 1) v += Math.min(0.35, svAbs * 0.02) * hash(x, 5);
        if (hv) {
          var ddx = cx < hv.left ? hv.left - cx : cx > hv.right ? cx - hv.right : 0;
          var ddy = cy < hv.top ? hv.top - cy : cy > hv.bottom ? cy - hv.bottom : 0;
          var dd = Math.sqrt(ddx * ddx + ddy * ddy);
          if (dd > 0 && dd < 90) { v += (1 - dd / 90) * 0.45; if (!plasmaMood) tint = 1; }
        }

        /* intensity profile: full in the gutters, quiet behind the text column */
        var e = Math.min(clamp((cx - frameL) / 20, 0, 1), clamp((frameR - cx) / 20, 0, 1));
        var mult = 1 - (1 - inner) * e;
        if (heroOn && e > 0 && cy > heroT && cy < heroB) mult = Math.max(mult, 0.62);
        v = clamp(v, 0, 1);

        /* glyph + brightness + tint */
        if (g < 0) {
          g = Math.min(9, Math.floor(v * 10));
          if (infl > 0.3 && v > 0.15) g = 5 + ((hash(x, y + Math.floor(t * 10)) * 5) | 0);   // the cursor reshuffles glyphs
          if (svAbs > 4 && v > 0.25 && hash(x, y + (t * 4 | 0)) > 0.55) g = 13;                // scroll streaks
          tint = plasmaMood ? clamp(plasmaHue + (v - 0.6) * 1.2, 0, 1) : tint === 0 ? clamp((v - 0.6) * 2.5, 0, 1) : tint;
        }

        /* the click block: collapse into pixels, then dissolve back into whatever was there */
        var br = v;
        for (var b = 0; b < nB; b++) {
          var bk = blocks[b], bage = t - bk.t0;
          if (bage < 0 || bage > BLOCK_LIFE) continue;
          var bx = cx - bk.x, by = cy - bk.y, bd = Math.sqrt(bx * bx + by * by);
          if (bd > BLOCK_R) continue;
          var q = bage < 0.28 ? 0 : (bage - 0.28) / (BLOCK_LIFE - 0.28);       // 0 = fully pixelated, 1 = gone
          var order = (bd / BLOCK_R) * 0.65 + hash(x, y) * 0.35;                // dissolves from the middle out
          if (q < order) {
            g = PIXEL_GLYPHS[(hash(x + 5, y + 2) * PIXEL_GLYPHS.length) | 0];
            br = 0.95 - q * 0.45; tint = blockTint; mult = Math.max(mult, 0.9);
          }
        }

        data[i] = g;
        data[i + 1] = g === 0 || br < 0.03 ? 0 : Math.round(clamp(0.28 + br * 0.8, 0, 1) * mult * 255);
        data[i + 2] = Math.round(clamp(tint, 0, 1) * 255);
        data[i + 3] = 255;
      }
    }
  }

  /* ---------- glyph atlas: two colour rows (ink 2, ink 1) ---------- */
  function buildAtlas() {
    atlas = atlas || document.createElement("canvas");
    atlas.width = NG * cwD;
    atlas.height = chD * 2;
    var c = atlas.getContext("2d");
    c.clearRect(0, 0, atlas.width, atlas.height);
    c.font = "500 " + Math.round(chD * 0.8) + "px " + MONO;
    c.textAlign = "center";
    c.textBaseline = "middle";
    [INK2, INK1].forEach(function (col, row) {
      c.fillStyle = col;
      for (var g = 1; g < NG; g++) c.fillText(GLYPHS.charAt(g), g * cwD + cwD / 2, row * chD + chD / 2 + chD * 0.03);
    });
    if (gl && atlasTex) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    }
  }

  /* ---------- renderers ---------- */
  var VERT = "#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.0-1.0,0.0,1.0);}";
  var FRAG = "#version 300 es\nprecision highp float;\n" +
    "uniform sampler2D uField;uniform sampler2D uAtlas;uniform vec2 uCell;uniform float uResY;uniform float uN;uniform vec3 uA;uniform vec3 uB;out vec4 o;\n" +
    "void main(){vec2 f=vec2(gl_FragCoord.x,uResY-gl_FragCoord.y);vec2 c=floor(f/uCell);vec2 l=fract(f/uCell);\n" +
    "vec4 d=texelFetch(uField,ivec2(c),0);float g=floor(d.r*255.0+0.5);\n" +
    "float a=texture(uAtlas,vec2((g+l.x)/uN,l.y*0.5)).a*d.g;o=vec4(mix(uA,uB,d.b)*a,a);}";

  function shader(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  function initGL() {
    try {
      gl = cv.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false });
      if (!gl) return false;
      prog = gl.createProgram();
      gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      ["uField", "uAtlas", "uCell", "uResY", "uN", "uA", "uB"].forEach(function (n) { uni[n] = gl.getUniformLocation(prog, n); });
      fieldTex = gl.createTexture(); atlasTex = gl.createTexture();
      [fieldTex, atlasTex].forEach(function (t, i) {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      });
      gl.uniform1i(uni.uField, 0); gl.uniform1i(uni.uAtlas, 1);
      gl.uniform1f(uni.uN, NG);
      gl.uniform3fv(uni.uA, C_COOL); gl.uniform3fv(uni.uB, C_WARM);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      cv.addEventListener("webglcontextlost", function (e) { e.preventDefault(); useFallback(); }, false);
      return true;
    } catch (err) {
      return false;
    }
  }

  function useFallback() {                                // a canvas that had a webgl context can't become 2d: swap it
    var n = cv.cloneNode(false);
    cv.parentNode.replaceChild(n, cv);
    cv = n; gl = null; atlasTex = fieldTex = null;
    ctx2 = cv.getContext("2d");
    resize();
  }

  function draw() {
    if (gl) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, fieldTex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.viewport(0, 0, cv.width, cv.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(uni.uCell, cwD, chD);
      gl.uniform1f(uni.uResY, cv.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    } else if (ctx2) {
      ctx2.clearRect(0, 0, cv.width, cv.height);
      for (var y = 0; y < rows; y++) for (var x = 0; x < cols; x++) {
        var i = (y * cols + x) * 4, g = data[i], b = data[i + 1];
        if (!g || !b) continue;
        ctx2.globalAlpha = b / 255;
        ctx2.drawImage(atlas, g * cwD, data[i + 2] > 127 ? chD : 0, cwD, chD, x * cwD, y * chD, cwD, chD);
      }
      ctx2.globalAlpha = 1;
    }
  }

  /* ---------- sizing ---------- */
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = cv.clientWidth || window.innerWidth, H = cv.clientHeight || window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cwD = Math.max(4, Math.round(CW * dpr)); chD = Math.max(6, Math.round(CH * dpr));
    cols = Math.ceil(cv.width / cwD); rows = Math.ceil(cv.height / chD);
    data = new Uint8Array(cols * rows * 4);
    buildAtlas();
    measureLayout();
    if (reduced) { compute(12); draw(); }
  }

  /* ---------- loop ---------- */
  function tick(now) {
    if (!running) return;
    raf = requestAnimationFrame(tick);
    if (now - last < INTERVAL) return;
    last = now;
    var c0 = performance.now(), t = (now - start) / 1000;

    ptr.x += (ptr.tx - ptr.x) * 0.4; ptr.y += (ptr.ty - ptr.y) * 0.4;
    ptr.px += (ptr.nx - ptr.px) * 0.08; ptr.py += (ptr.ny - ptr.py) * 0.08;
    for (var i = trail.length - 1; i >= 0; i--) { trail[i].s *= 0.9; if (trail[i].s < 0.04) trail.splice(i, 1); }
    for (var j = waves.length - 1; j >= 0; j--) if (t - waves[j].t0 > 1.7) waves.splice(j, 1);
    for (var m = blocks.length - 1; m >= 0; m--) if (t - blocks[m].t0 > BLOCK_LIFE) blocks.splice(m, 1);
    var dy = window.scrollY - lastScrollY; lastScrollY = window.scrollY;
    sv = sv * 0.85 + dy * 0.5;
    measureLayout();

    compute(t); draw(); frames++;

    ema = ema * 0.9 + (performance.now() - c0) * 0.1;           // too slow? use bigger cells
    if (++ticks % 45 === 0 && ema > 14 && CW < 22) { CW = Math.round(CW * 1.25); CH = Math.round(CH * 1.25); resize(); ema = 0; }
  }

  function play() { if (running || reduced || document.hidden) return; running = true; raf = requestAnimationFrame(tick); }
  function pause() { running = false; cancelAnimationFrame(raf); }

  /* ---------- events ---------- */
  function setPointer(e) {
    var moved = Math.abs(e.clientX - ptr.tx) + Math.abs(e.clientY - ptr.ty);
    if (ptr.tx < -999) { ptr.x = e.clientX; ptr.y = e.clientY; }
    ptr.tx = e.clientX; ptr.ty = e.clientY;
    ptr.nx = e.clientX / window.innerWidth - 0.5; ptr.ny = e.clientY / window.innerHeight - 0.5;
    if (moved > 10) { trail.push({ x: e.clientX, y: e.clientY, s: 1 }); if (trail.length > 24) trail.shift(); }
  }

  function bind() {
    window.addEventListener("pointermove", function (e) {
      clearTimeout(leaveTimer); setPointer(e);
      if (e.pointerType === "touch") leaveTimer = setTimeout(function () { ptr.tx = ptr.ty = -9999; ptr.x = ptr.y = -9999; }, 700);
    }, { passive: true });
    document.addEventListener("pointerleave", function () { ptr.tx = ptr.ty = ptr.x = ptr.y = -9999; });
    window.addEventListener("pointerdown", function (e) {
      setPointer(e);
      var now = (performance.now() - start) / 1000;
      waves.push({ x: e.clientX, y: e.clientY, t0: now });
      blocks.push({ x: e.clientX, y: e.clientY, t0: now });
      if (waves.length > 8) waves.shift();
      if (blocks.length > 6) blocks.shift();
    }, { passive: true });
    document.addEventListener("pointerover", function (e) { var p = e.target.closest && e.target.closest(HOVER); hoverEl = p || null; });
    document.addEventListener("pointerout", function (e) { if (e.target.closest && e.target.closest(HOVER) && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest(HOVER))) hoverEl = null; });
    document.addEventListener("visibilitychange", function () { document.hidden ? pause() : play(); });
  }

  /* ---------- start ---------- */
  if (!initGL()) { if (gl) { useFallback(); } else { ctx2 = cv.getContext("2d"); } }
  var timer;
  window.addEventListener("resize", function () { clearTimeout(timer); timer = setTimeout(resize, 150); });
  window.addEventListener("load", function () { measureLayout(); });
  resize();
  if (document.fonts && document.fonts.load) {
    document.fonts.load("500 16px " + MONO).then(function () { buildAtlas(); if (reduced) { compute(12); draw(); } }, function () {});
  }
  window.PXField = {
    mode: function () { return gl ? "webgl2" : "2d"; },
    cell: function () { return [CW, CH]; },
    frameMs: function () { return ema; },
    frames: function () { return frames; },
    blocks: function () { return blocks.length; },
    /* test hook: compute one frame at time t with a temporary pointer / block / scroll velocity, return a copy of the cell data */
    probe: function (t, st) {
      st = st || {};
      var keep = { x: ptr.x, y: ptr.y, sv: sv, blocks: blocks.slice(), trail: trail.slice(), waves: waves.slice() };
      ptr.x = st.ptr ? st.ptr.x : -9999; ptr.y = st.ptr ? st.ptr.y : -9999;
      sv = st.sv || 0; blocks = st.block ? [st.block] : []; trail = []; waves = [];
      measureLayout(); compute(t);
      var out = { cols: cols, rows: rows, cw: CW, ch: CH, data: Array.prototype.slice.call(data) };
      ptr.x = keep.x; ptr.y = keep.y; sv = keep.sv; blocks = keep.blocks; trail = keep.trail; waves = keep.waves;
      return out;
    }
  };
  if (!reduced) { bind(); play(); }
})();
