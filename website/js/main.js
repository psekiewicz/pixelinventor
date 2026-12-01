/* PixelInventor: tag filter and reading progress.
 * Content (posts, projects, listings) is rendered at build time from content/*.md. Nothing is listed here. */
(function () {
  "use strict";

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------- tag filter: works on the rows the build already rendered ---------- */
  function filters() {
    var wrap = $("[data-filterable]"), bar = $("#filters");
    if (!wrap || !bar) return;
    var items = $$("li[data-tags]", wrap), years = $$(".year", wrap);
    var tags = [];
    items.forEach(function (li) {
      li.getAttribute("data-tags").split("|").forEach(function (t) { if (t && tags.indexOf(t) < 0) tags.push(t); });
    });
    if (tags.length < 2) return;
    var active = null;

    function apply() {
      items.forEach(function (li) {
        li.hidden = !!active && li.getAttribute("data-tags").split("|").indexOf(active) < 0;
      });
      years.forEach(function (y) { y.hidden = !$("li:not([hidden])", y); });
      $$("button", bar).forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-tag") === active)); });
    }

    tags.forEach(function (t) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = t;
      b.setAttribute("data-tag", t);
      b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", function () { active = active === t ? null : t; apply(); });
      bar.appendChild(b);
    });
    bar.hidden = false;
  }

  /* ---------- reading progress on articles ---------- */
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

  filters();
  progress();
})();
