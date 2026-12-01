/* PixelInventor: typed intro, tag filter, scramble labels, boot screen, ruler and reading progress.
 * Content (posts, projects, listings) is rendered at build time from content/*.md. Nothing is listed here. */
(function () {
  "use strict";

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------- typed intro ---------- */
  function typed() {
    $$("[data-typed]").forEach(function (el) {
      var lines = el.getAttribute("data-typed").split("|");
      if (reduced) { el.textContent = lines[0]; return; }
      var li = 0, ci = 0, dir = 1;
      el.textContent = "";
      (function tick() {
        var line = lines[li];
        ci += dir;
        el.textContent = line.slice(0, ci);
        var delay = 55 + Math.random() * 60;
        if (dir === 1 && ci === line.length) { dir = -1; delay = 1900; }
        else if (dir === -1 && ci === 0) { dir = 1; li = (li + 1) % lines.length; delay = 350; }
        else if (dir === -1) delay = 28;
        setTimeout(tick, delay);
      })();
    });
  }

  /* ---------- tag filter: works on the cards the build already rendered ---------- */
  function filters() {
    var list = $("ul[data-filterable]"), bar = $("#filters"), status = $("#filter-status");
    if (!list || !bar) return;
    var items = $$("li[data-tags]", list), fillers = $$("li.empty-cell", list);
    var tags = [];
    items.forEach(function (li) {
      li.getAttribute("data-tags").split("|").forEach(function (t) { if (t && tags.indexOf(t) < 0) tags.push(t); });
    });
    if (tags.length < 2) return;
    var active = null;

    function apply() {
      var shown = 0;
      items.forEach(function (li) {
        var ok = !active || li.getAttribute("data-tags").split("|").indexOf(active) >= 0;
        li.hidden = !ok;
        if (ok) shown++;
      });
      fillers.forEach(function (f) { f.hidden = !!active; });
      status.textContent = shown + (shown === 1 ? " post" : " posts") + (active ? " tagged " + active : "");
      $$("button", bar).forEach(function (b) { b.setAttribute("aria-pressed", String((b.getAttribute("data-tag") || null) === active)); });
    }

    ["All"].concat(tags).forEach(function (t) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = t;
      if (t !== "All") b.setAttribute("data-tag", t);
      b.addEventListener("click", function () { active = t === "All" ? null : t; apply(); });
      bar.appendChild(b);
    });
    bar.hidden = false;
    apply();
  }

  /* ---------- scramble-resolve on hover for short mono labels ---------- */
  function scramble() {
    if (reduced) return;
    var noise = "01#%@/<>=+*";
    function run(el) {
      if (el.__scrambling) return;
      var text = el.__orig || (el.__orig = el.textContent);
      if (el.children.length) return;                       // only plain-text labels
      el.__scrambling = true;
      var frame = 0, total = 14;
      (function step() {
        var resolved = Math.floor((frame / total) * text.length), out = "";
        for (var i = 0; i < text.length; i++) {
          var ch = text.charAt(i);
          out += i < resolved || !/[A-Za-z0-9]/.test(ch) ? ch : noise.charAt((Math.random() * noise.length) | 0);
        }
        el.textContent = out;
        if (frame++ < total) setTimeout(step, 28); else { el.textContent = text; el.__scrambling = false; }
      })();
    }
    $$(".site-nav a, .hdr-cta, .btn, .go, .bar a, .back").forEach(function (el) {
      el.addEventListener("mouseenter", function () { run(el); });
      el.addEventListener("focus", function () { run(el); });
    });
  }

  /* ---------- boot screen: once per session, home page only ---------- */
  function boot() {
    if (reduced || document.body.getAttribute("data-field") !== "plasma") return;
    try { if (sessionStorage.getItem("px-booted")) return; sessionStorage.setItem("px-booted", "1"); } catch (e) { return; }

    var el = document.createElement("div");
    el.className = "boot";
    el.setAttribute("role", "presentation");
    var name = ($(".brand span") || {}).textContent || "pixelinventor";
    var lines = ["> " + name, "> waking the ascii field ......... <b>ok</b>"];
    var out = document.createElement("div");
    el.appendChild(out);
    var hint = document.createElement("small");
    hint.textContent = "click or press any key to skip";
    el.appendChild(hint);
    document.body.appendChild(el);

    var done = false;
    function finish() {
      if (done) return;
      done = true;
      el.classList.add("out");
      setTimeout(function () { el.remove(); }, 500);
    }
    el.addEventListener("pointerdown", finish);
    window.addEventListener("keydown", finish, { once: true });

    function show(extra) {
      var all = lines.concat(extra || []), i = 0;
      out.innerHTML = "";
      (function next() {
        if (done) return;
        if (i < all.length) { out.innerHTML += (i ? "\n" : "") + all[i++]; setTimeout(next, 170); }
        else setTimeout(finish, 450);
      })();
    }

    // real numbers from the generated index, so the boot log is never hardcoded either
    fetch("/posts.json").then(function (r) { return r.json(); }).then(function (all) {
      show(["> reading posts .............. <b>" + all.length + "</b>", "> ready"]);
    }).catch(function () { show(["> ready"]); });
  }

  /* ---------- ruler readout and reading progress ---------- */
  function scrollReadouts() {
    var bar = $("#progress"), mark = $("#ruler-mark"), label = mark && $("span", mark), ruler = $(".ruler");
    if (!bar && !mark) return;
    function upd() {
      var h = document.documentElement.scrollHeight - innerHeight;
      var pct = h > 0 ? Math.min(100, (scrollY / h) * 100) : 0;
      if (bar) bar.style.width = pct + "%";
      if (mark && ruler.offsetHeight) {
        mark.style.top = Math.round((pct / 100) * (ruler.offsetHeight - 22)) + "px";
        label.textContent = ("00" + Math.round(pct)).slice(-3) + "%";
      }
    }
    addEventListener("scroll", upd, { passive: true });
    addEventListener("resize", upd);
    upd();
  }

  typed();
  filters();
  scramble();
  boot();
  scrollReadouts();
})();
