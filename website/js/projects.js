// Renders project cards from /data/projects.json into every element with
// a data-projects attribute. Add data-limit="3" to show only the newest few.
// Projects are listed newest first: add new ones at the top of the JSON file.

(function () {
  var grids = document.querySelectorAll("[data-projects]");
  if (!grids.length) return;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function card(project) {
    var link = el("a", "stuff-card");
    link.href = project.url || "#";

    var thumb = el("div", "thumb");
    if (project.image) {
      var img = el("img");
      img.src = project.image;
      img.alt = "";
      img.loading = "lazy";
      thumb.appendChild(img);
    } else {
      thumb.appendChild(el("div", "placeholder", project.icon || "?"));
    }
    link.appendChild(thumb);

    link.appendChild(el("h3", "", project.title));
    if (project.date) link.appendChild(el("p", "date", project.date));
    if (project.description) link.appendChild(el("p", "desc", project.description));
    return link;
  }

  fetch("/data/projects.json", { cache: "no-cache" })
    .then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    })
    .then(function (projects) {
      grids.forEach(function (grid) {
        var limit = parseInt(grid.getAttribute("data-limit"), 10);
        var list = limit > 0 ? projects.slice(0, limit) : projects;
        grid.textContent = "";
        list.forEach(function (project) {
          grid.appendChild(card(project));
        });
        grid.setAttribute("aria-busy", "false");
      });
    })
    .catch(function () {
      grids.forEach(function (grid) {
        grid.textContent = "";
        grid.appendChild(el("p", "empty", "Couldn't load the projects list. Try refreshing."));
        grid.setAttribute("aria-busy", "false");
      });
    });
})();
