/* PixelInventor: typed intro, post lists, tag filter, reading progress. No dependencies. */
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

  function postItem(post) {
    var li = el("li");
    var a = el("a", "post");
    a.href = post.url;
    if (post.lang) a.lang = post.lang;
    var cv = el("canvas", "thumb");
    cv.setAttribute("data-seed", post.slug);
    cv.setAttribute("aria-hidden", "true");
    var body = el("div", "post-body");
    var meta = el("p", "post-meta");
    var time = el("time", null, fmtDate(post));
    time.setAttribute("datetime", post.date);
    meta.appendChild(time);
    (post.tags || []).forEach(function (t) { meta.appendChild(el("span", "tag", t)); });
    body.appendChild(meta);
    body.appendChild(el("h3", "post-title", post.title));
    if (post.excerpt) body.appendChild(el("p", "post-excerpt", post.excerpt));
    a.appendChild(cv);
    a.appendChild(body);
    li.appendChild(a);
    return li;
  }

  function renderPosts(list, posts) {
    list.textContent = "";
    posts.forEach(function (p) { list.appendChild(postItem(p)); });
    if (window.PX) window.PX.thumbs(list);
  }

  function posts() {
    var lists = $$("[data-posts]");
    if (!lists.length) return;
    fetch("/posts.json").then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    }).then(function (all) {
      all.sort(function (a, b) { return a.date < b.date ? 1 : -1; });
      lists.forEach(function (list) {
        var limit = parseInt(list.getAttribute("data-posts"), 10);
        var shown = limit > 0 ? all.slice(0, limit) : all;
        renderPosts(list, shown);
        if (list.hasAttribute("data-filterable")) filters(list, shown);
      });
    }).catch(function () { /* the static fallback link stays in place */ });
  }

  function filters(list, all) {
    var bar = $("#filters"), status = $("#filter-status");
    if (!bar) return;
    var tags = [];
    all.forEach(function (p) { (p.tags || []).forEach(function (t) { if (tags.indexOf(t) < 0) tags.push(t); }); });
    if (tags.length < 2) { bar.hidden = true; return; }
    var active = null;

    function apply() {
      var shown = active ? all.filter(function (p) { return (p.tags || []).indexOf(active) >= 0; }) : all;
      renderPosts(list, shown);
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

  /* ---------- reading progress ---------- */
  function progress() {
    var bar = $("#progress");
    if (!bar) return;
    function upd() {
      var h = document.documentElement.scrollHeight - innerHeight;
      bar.style.width = (h > 0 ? Math.min(100, (scrollY / h) * 100) : 0) + "%";
    }
    addEventListener("scroll", upd, { passive: true });
    addEventListener("resize", upd);
    upd();
  }

  typed();
  posts();
  progress();
})();
