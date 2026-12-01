// PixelInventor static site build.
// Reads content/**.md + content/site.json, renders build/templates/*.html, writes dist/.
// Adding a post or project = adding one Markdown file. Nothing else to edit.
// All visible words come from content/ (site.json, about.md, posts, projects); templates contain none.
import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync, readdirSync, existsSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { marked } from "marked";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CONTENT = join(ROOT, "content");
const TEMPLATES = join(ROOT, "build", "templates");
const STATIC = join(ROOT, "website");
const DIST = join(ROOT, "dist");

const site = JSON.parse(readFileSync(join(CONTENT, "site.json"), "utf8"));
site.lang = site.lang || "en";

const errors = [];
const fail = (file, msg) => errors.push(`${file}: ${msg}`);

/* ---------- helpers ---------- */

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const templateCache = {};
function tpl(name, vars = {}) {
  templateCache[name] ??= readFileSync(join(TEMPLATES, name + ".html"), "utf8");
  return templateCache[name].replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in vars)) throw new Error(`template "${name}" uses {{${key}}} but it was not provided`);
    return vars[key];
  });
}

function parseValue(raw) {
  const v = raw.trim();
  if (v === "true") return true;
  if (v === "false") return false;
  if (v.startsWith("[") && v.endsWith("]")) return v.slice(1, -1).split(",").map((s) => parseValue(s)).filter((s) => s !== "");
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) return v.slice(1, -1);
  return v;
}

function parseFront(text, file) {
  const m = text.replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) { fail(file, "missing front matter block (--- ... ---)"); return { data: {}, body: text }; }
  const data = {};
  for (const line of m[1].split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const i = line.indexOf(":");
    if (i < 0) { fail(file, `bad front matter line: "${line}"`); continue; }
    data[line.slice(0, i).trim()] = parseValue(line.slice(i + 1));
  }
  return { data, body: m[2] };
}

const plainText = (html) => html.replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();

function fmtDate(iso, lang) {
  try { return new Date(iso + "T12:00:00Z").toLocaleDateString(lang, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); }
  catch { return iso; }
}

function load(kind, urlOf, { needDate }) {
  const dir = join(CONTENT, kind);
  if (!existsSync(dir)) return [];
  const items = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".md")).sort()) {
    const file = `content/${kind}/${f}`;
    const { data, body } = parseFront(readFileSync(join(dir, f), "utf8"), file);
    if (data.draft === true) continue;
    if (!data.title) fail(file, "front matter needs a title");
    if (needDate && !/^\d{4}-\d{2}-\d{2}$/.test(String(data.date || ""))) fail(file, "front matter needs date: YYYY-MM-DD");
    if (data.date && !/^\d{4}-\d{2}-\d{2}$/.test(String(data.date))) fail(file, "date must be YYYY-MM-DD");
    const slug = basename(f, ".md");
    const html = marked.parse(body, { gfm: true });
    const text = plainText(html);
    const lang = data.lang || site.lang;
    items.push({
      slug, lang, html,
      title: String(data.title || slug),
      pageTitle: String(data.pageTitle || data.title || slug),
      date: data.date ? String(data.date) : "",
      // what the reader sees as the date: dateText wins (free text like "A long time ago"), else a formatted date
      dateLabel: data.dateText ? String(data.dateText) : data.date ? fmtDate(String(data.date), lang) : "",
      metaText: data.metaText ? String(data.metaText) : "",
      tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
      link: data.link || "", repo: data.repo || "",
      cover: data.cover || "", coverAlt: data.coverAlt || "",
      excerpt: String(data.excerpt || (text.length > 170 ? text.slice(0, 167).replace(/\s+\S*$/, "") + "..." : text)),
      url: urlOf(slug),
    });
  }
  return items;
}

/* ---------- content ---------- */

const posts = load("posts", (s) => `/blog/${s}.html`, { needDate: true });
const projects = load("projects", (s) => `/stuff/${s}/`, { needDate: false });

posts.sort((a, b) => (a.date < b.date ? -1 : 1));          // oldest first, so neighbours are easy to find
const newestPosts = [...posts].reverse();
projects.sort((a, b) => (b.date || "").localeCompare(a.date || "") || a.title.localeCompare(b.title));

const aboutFile = join(CONTENT, "about.md");
const about = existsSync(aboutFile) ? parseFront(readFileSync(aboutFile, "utf8"), "content/about.md") : null;

if (errors.length) {
  console.error("Build failed:\n  " + errors.join("\n  "));
  process.exit(1);
}

/* ---------- partials ---------- */

const tagWords = (tags) => tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("");
const langAttr = (p) => (p.lang !== site.lang ? ` lang="${esc(p.lang)}"` : "");
const dateHtml = (p) => (p.date ? `<time datetime="${p.date}">${esc(p.dateLabel)}</time>` : esc(p.dateLabel));

const row = (p) => tpl("row", {
  tags: esc(p.tags.join("|")), url: p.url, langAttr: langAttr(p),
  date: dateHtml(p), title: esc(p.title), tagWords: tagWords(p.tags),
});

const feature = (p) => tpl("feature", {
  url: p.url, langAttr: langAttr(p), date: dateHtml(p), title: esc(p.title), excerpt: esc(p.excerpt),
  cover: p.cover ? `<img class="feature-cover" src="${esc(p.cover)}" alt="${esc(p.coverAlt)}" width="512" height="512">` : "",
  tagWords: tagWords(p.tags),
});

const entry = (p) => tpl("entry", {
  url: p.url, title: esc(p.title), date: dateHtml(p), excerpt: esc(p.excerpt),
  cover: p.cover ? `<img class="entry-cover" src="${esc(p.cover)}" alt="${esc(p.coverAlt)}" width="512" height="512">` : "",
});

const byYear = (items) => {
  const years = [...new Set(items.map((p) => p.date.slice(0, 4)))];
  return years.map((y) => `<section class="year"><h2>${y}</h2><ul class="index">\n${items.filter((p) => p.date.startsWith(y)).map(row).join("\n")}\n</ul></section>`).join("\n");
};

const nav = (cur) => site.nav.map((n) => `<li><a href="${esc(n.href)}"${n.key === cur ? ' aria-current="page"' : ""}>${esc(n.label)}</a></li>`).join("\n        ");
const SCRIPTS = (extra = []) => ["/js/field.js", ...extra, "/js/main.js"].map((s) => `  <script src="${s}" defer></script>`).join("\n");

function layout({ title, description, path, cur = "", field = "calm", main, ascii = false, headExtra = "", pre = "", lang = site.lang }) {
  const fullTitle = title === site.name ? site.name : `${title} - ${site.name}`;
  return tpl("layout", {
    lang, title: esc(fullTitle), description: esc(description || site.description),
    canonical: esc(site.url + path), site_name: esc(site.name), head_extra: headExtra,
    scripts: SCRIPTS(ascii ? ["/js/ascii.js"] : []), field, pre, nav: nav(cur),
    github: esc(site.github), year: new Date().getFullYear(), main,
  });
}

function write(rel, html) {
  const out = join(DIST, rel);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, html);
}

/* ---------- output ---------- */

rmSync(DIST, { recursive: true, force: true });
cpSync(STATIC, DIST, { recursive: true });

// home: the original greeting, then the newest post as a featured entry and a compact index of the rest
const latest = [...newestPosts.map((p) => ({ ...p, kind: "post" })), ...projects.map((p) => ({ ...p, kind: "project" }))];
const [first, ...rest] = latest;
const featured = first && first.kind === "post" ? first : null;
const indexRows = (featured ? rest : latest).slice(0, Math.max(0, (site.home.latest ?? 6) - (featured ? 1 : 0)));
write("index.html", layout({
  title: site.name, path: "/", cur: "home", field: "plasma", ascii: true,
  main: tpl("home", {
    site_name: esc(site.name), tagline: esc(site.home.tagline), heading: esc(site.home.heading), text: esc(site.home.text),
    latestTitle: esc(site.home.latestTitle),
    feature: featured ? feature(featured) : "",
    index: indexRows.length ? `<ul class="index">\n${indexRows.map(row).join("\n")}\n</ul>` : "",
    more: `<a class="more" href="${esc(site.home.moreHref)}">${esc(site.home.moreLabel)}</a>`,
  }),
}));

// blog index, grouped by year
write("blog/index.html", layout({
  title: site.pages.blog.title, path: "/blog/", cur: "blog", field: "rain",
  main: tpl("list", {
    title: esc(site.pages.blog.title),
    filters: '<div class="filters" id="filters" role="group" hidden></div>',
    list: posts.length ? `<div data-filterable>${byYear(newestPosts)}</div>` : "",
  }),
}));

// posts
for (const p of posts) {
  const i = posts.indexOf(p), older = posts[i - 1], newer = posts[i + 1];
  const link = (q, cls) => (q ? `<a class="${cls}" href="${q.url}"${langAttr(q)}>${esc(q.title)}</a>` : "");
  const url = site.url + p.url;
  const head = [
    `<meta name="author" content="${esc(site.author || site.name)}">`,
    `<meta property="og:type" content="article">`, `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:title" content="${esc(p.title)}">`, `<meta property="og:description" content="${esc(p.excerpt)}">`,
    p.cover ? `<meta property="og:image" content="${esc(site.url + p.cover)}">` : "",
    `<meta property="article:published_time" content="${p.date}">`,
    `<meta name="twitter:card" content="${p.cover ? "summary_large_image" : "summary"}">`,
  ].filter(Boolean).map((l) => "  " + l + "\n").join("");
  write(`blog/${p.slug}.html`, layout({
    title: p.title, description: p.excerpt, path: p.url, cur: "blog", field: "calm", headExtra: head,
    pre: '  <div id="progress" aria-hidden="true"></div>\n',
    main: tpl("post", {
      back: esc(site.pages.backPost), backHref: "/", lang: esc(p.lang), title: esc(p.title), date: dateHtml(p), tagWords: tagWords(p.tags),
      cover: p.cover ? `<img class="cover" src="${esc(p.cover)}" alt="${esc(p.coverAlt)}" width="512" height="512">` : "",
      body: p.html, older: link(older, "post-nav-link"), newer: link(newer, "post-nav-link is-newer"),
    }),
  }));
}

// projects index + pages
write("stuff.html", layout({
  title: site.pages.projects.title, path: "/stuff.html", cur: "projects", field: "lattice",
  main: tpl("projects", { title: esc(site.pages.projects.title), list: projects.length ? `<ul class="entries">\n${projects.map(entry).join("\n")}\n</ul>` : "" }),
}));

for (const p of projects) {
  const links = [p.link && `<a href="${esc(p.link)}">${esc(p.link)}</a>`, p.repo && `<a href="${esc(p.repo)}">${esc(p.repo)}</a>`].filter(Boolean).join(" ");
  write(`stuff/${p.slug}/index.html`, layout({
    title: p.pageTitle, description: p.excerpt, path: p.url, cur: "projects", field: "calm",
    main: tpl("project", {
      back: esc(site.pages.backProject), backHref: "/stuff.html", lang: esc(p.lang), title: esc(p.pageTitle),
      meta: [p.metaText && esc(p.metaText), links].filter(Boolean).join(" ") ? `<p class="meta">${[p.metaText && esc(p.metaText), links].filter(Boolean).join(" ")}</p>` : "",
      body: p.html,
    }),
  }));
}

// about
if (about) {
  write("about.html", layout({
    title: about.data.title || "About", path: "/about.html", cur: "about",
    main: tpl("page", { title: esc(about.data.title || "About"), body: marked.parse(about.body, { gfm: true }) }),
  }));
}

// 404
write("404.html", layout({
  title: site.pages.notFound.title, path: "/404.html", field: "glitch", ascii: true,
  main: tpl("notfound", { text: esc(site.pages.notFound.text), cta: esc(site.pages.notFound.cta) }),
}));

// data + feeds
write("posts.json", JSON.stringify(newestPosts.map(({ slug, url, title, date, lang, tags, excerpt }) => ({ slug, url, title, date, lang, tags, excerpt })), null, 2) + "\n");

const xml = esc;
write("rss.xml", `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>${xml(site.name)}</title><link>${xml(site.url)}</link><description>${xml(site.description)}</description>
${newestPosts.map((p) => `<item><title>${xml(p.title)}</title><link>${xml(site.url + p.url)}</link><guid>${xml(site.url + p.url)}</guid><pubDate>${new Date(p.date + "T12:00:00Z").toUTCString()}</pubDate><description>${xml(p.excerpt)}</description></item>`).join("\n")}
</channel></rss>
`);

const urls = ["/", "/blog/", "/stuff.html", about ? "/about.html" : null, ...posts.map((p) => p.url), ...projects.map((p) => p.url)].filter(Boolean);
write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `<url><loc>${xml(site.url + u)}</loc></url>`).join("\n")}
</urlset>
`);

console.log(`Built ${posts.length} post(s), ${projects.length} project(s) -> dist/`);
