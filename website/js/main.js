/* PixelInventor: theme toggle, typed intro, post grid, tag filter, ruler and reading progress. No dependencies. */
(function () {
  "use strict";

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var root = document.documentElement;

  /* ---------- theme: follows the system until you pick one ---------- */
  function currentTheme() {
    return root.getAttribute("data-theme") || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  }
  function theme() {
    var btn = $("#theme");
    if (!btn) return;
    function label() { btn.setAttribute("aria-label", currentTheme() === "dark" ? "Switch to light theme" : "Switch to dark theme"); }
    label();
    btn.addEventListener("click", function () {
      var next = currentTheme() === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      try { localStorage.setItem("px-theme", next); } catch (e) { /* storage can be blocked */ }
      label();
      window.dispatchEvent(new Event("pxtheme"));
    });
  }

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

  /* ---------- posts ---------- */
  function fmtDate(post) {
    var d = new Date(post.date + "T12:00:00");
    try { return d.toLocaleDateString(post.lang || "en", { day: "numeric", month: "long", year: "numeric" }); }
    catch (e) { return post.date; }
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function pad3(n) { return ("00" + n).slice(-3); }

  function postItem(post, number) {
    var li = el("li");
    var a = el("a", "post");
    a.href = post.url;
    if (post.lang) a.lang = post.lang;

    var top = el("div", "cell-top label");
    top.appendChild(el("span", "badge", pad3(number)));
    var time = el("time", null, fmtDate(post));
    time.setAttribute("datetime", post.date);
    top.appendChild(time);

    var box = el("div", "thumb-box");
    var cv = el("canvas", "thumb");
    cv.setAttribute("data-seed", post.slug);
    cv.setAttribute("aria-hidden", "true");
    box.appendChild(cv);

    var body = el("div", "cell-body");
    body.appendChild(el("h3", "post-title", post.title));
    if (post.excerpt) body.appendChild(el("p", "post-excerpt", post.excerpt));
    var chips = el("div", "chips");
    (post.tags || []).forEach(function (t) { chips.appendChild(el("span", "chip", t)); });
    body.appendChild(chips);
    body.appendChild(el("span", "go", "Read post ↗"));

    a.appendChild(top);
    a.appendChild(box);
    a.appendChild(body);
    li.appendChild(a);
    return li;
  }

  // numbers follow publication order, so a post keeps its number when you filter
  function renderPosts(list, shown, numbers) {
    list.textContent = "";
    shown.forEach(function (p) { list.appendChild(postItem(p, numbers[p.slug])); });
    var fill = (3 - (shown.length % 3)) % 3;               // hatched empty cells finish the last row
    for (var i = 0; i < fill; i++) {
      var li = el("li", "empty-cell");
      li.setAttribute("aria-hidden", "true");
      list.appendChild(li);
    }
    if (window.PX) window.PX.thumbs(list);
  }

  function posts() {
    var lists = $$("[data-posts]");
    if (!lists.length) return;
    fetch("/posts.json").then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    }).then(function (all) {
      var chronological = all.slice().sort(function (a, b) { return a.date > b.date ? 1 : -1; });
      var numbers = {};
      chronological.forEach(function (p, i) { numbers[p.slug] = i + 1; });
      var newest = chronological.slice().reverse();
      lists.forEach(function (list) {
        var limit = parseInt(list.getAttribute("data-posts"), 10);
        var shown = limit > 0 ? newest.slice(0, limit) : newest;
        renderPosts(list, shown, numbers);
        if (list.hasAttribute("data-filterable")) filters(list, shown, numbers);
      });
    }).catch(function () { /* the static fallback link stays in place */ });
  }

  function filters(list, all, numbers) {
    var bar = $("#filters"), status = $("#filter-status");
    if (!bar) return;
    var tags = [];
    all.forEach(function (p) { (p.tags || []).forEach(function (t) { if (tags.indexOf(t) < 0) tags.push(t); }); });
    if (tags.length < 2) return;
    var active = null;

    function apply() {
      var shown = active ? all.filter(function (p) { return (p.tags || []).indexOf(active) >= 0; }) : all;
      renderPosts(list, shown, numbers);
      status.textContent = shown.length + (shown.length === 1 ? " post" : " posts") + (active ? " tagged " + active : "");
      $$("button", bar).forEach(function (b) { b.setAttribute("aria-pressed", String((b.getAttribute("data-tag") || null) === active)); });
    }

    ["All"].concat(tags).forEach(function (t) {
      var b = el("button", null, t);
      b.type = "button";
      if (t !== "All") b.setAttribute("data-tag", t);
      b.addEventListener("click", function () { active = t === "All" ? null : t; apply(); });
      bar.appendChild(b);
    });
    bar.hidden = false;
    apply();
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

  theme();
  typed();
  posts();
  scrollReadouts();
})();
