// PixelInventor static site build.
// Reads content/**.md + content/site.json, renders build/templates/*.html, writes dist/.
// Adding a post or project = adding one Markdown file. Nothing else to edit.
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
const pad3 = (n) => String(n).padStart(3, "0");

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
  if (v.startsWith("[") && v.endsWith("]")) {
    return v.slice(1, -1).split(",").map((s) => parseValue(s)).filter((s) => s !== "");
  }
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

function plainText(html) { return html.replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim(); }

function fmtDate(iso, lang) {
  try { return new Date(iso + "T12:00:00Z").toLocaleDateString(lang, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); }
  catch { return iso; }
}

const LANGS = { pl: "Polski", en: "English", de: "Deutsch", fr: "Français", es: "Español" };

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
      date: data.date ? String(data.date) : "",
      dateLabel: data.date ? fmtDate(String(data.date), lang) : "",
      tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
      status: data.status ? String(data.status) : "",
      link: data.link || "", repo: data.repo || "",
      cover: data.cover || "", coverAlt: data.coverAlt || "",
      excerpt: String(data.excerpt || (text.length > 170 ? text.slice(0, 167).replace(/\s+\S*$/, "") + "..." : text)),
      minutes: Math.max(1, Math.round(text.split(/\s+/).length / 200)),
      url: urlOf(slug),
    });
  }
  return items;
}

/* ---------- content ---------- */

const posts = load("posts", (s) => `/blog/${s}.html`, { needDate: true });
const projects = load("projects", (s) => `/stuff/${s}/`, { needDate: false });

posts.sort((a, b) => (a.date < b.date ? -1 : 1));          // oldest first: numbers follow publication order
posts.forEach((p, i) => { p.number = i + 1; });
const newestPosts = [...posts].reverse();
projects.sort((a, b) => (b.date || "").localeCompare(a.date || "") || a.title.localeCompare(b.title));

const aboutFile = join(CONTENT, "about.md");
const about = existsSync(aboutFile) ? parseFront(readFileSync(aboutFile, "utf8"), "content/about.md") : null;

if (errors.length) {
  console.error("Build failed:\n  " + errors.join("\n  "));
  process.exit(1);
}

/* ---------- partials ---------- */

const chips = (tags) => tags.map((t) => `<span class="chip">${esc(t)}</span>`).join("");

const postCard = (p) => tpl("card-post", {
  tags: esc(p.tags.join("|")), url: p.url,
  langAttr: p.lang !== site.lang ? ` lang="${esc(p.lang)}"` : "",
  number: pad3(p.number), date: p.date, dateLabel: esc(p.dateLabel), slug: esc(p.slug),
  title: esc(p.title), excerpt: esc(p.excerpt), chips: chips(p.tags),
});

const projectCard = (p) => tpl("card-project", {
  url: p.url, status: esc(p.status || "Project"),
  dateHtml: p.date ? `<time datetime="${p.date}">${esc(p.dateLabel)}</time>` : "",
  slug: esc(p.slug), title: esc(p.title), excerpt: esc(p.excerpt),
});

// hatched empty cells finish the last row of the 3-column grid
const fillers = (n) => '<li class="empty-cell" aria-hidden="true"></li>'.repeat((3 - (n % 3)) % 3);
const cardList = (items, card, attrs = "") => `<ul class="posts"${attrs}>\n${items.map(card).join("\n")}\n${fillers(items.length)}\n</ul>`;

const nav = (cur) => site.nav.map((n) => `<li><a href="${esc(n.href)}"${n.key === cur ? ' aria-current="page"' : ""}>${esc(n.label)}</a></li>`).join("\n          ");

const SCRIPTS = (extra = []) => ["/js/field.js", ...extra, "/js/main.js"].map((s) => `  <script src="${s}" defer></script>`).join("\n");

function layout({ title, description, path, cur = "", field = "calm", main, ascii = false, headExtra = "", pre = "", lang = site.lang }) {
  const fullTitle = title === site.name ? site.name : `${title} - ${site.name}`;
  return tpl("layout", {
    lang, title: esc(fullTitle), description: esc(description || site.description),
    canonical: esc(site.url + path), site_name: esc(site.name), head_extra: headExtra,
    scripts: SCRIPTS(ascii ? ["/js/ascii.js"] : []), field, pre, nav: nav(cur),
    github: esc(site.github), main, year: new Date().getFullYear(),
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

// home
const nLatestPosts = site.hero.latestPosts ?? 6, nLatestProjects = site.hero.latestProjects ?? 3;
const latestPosts = newestPosts.slice(0, nLatestPosts);
const latestProjects = projects.slice(0, nLatestProjects);
write("index.html", layout({
  title: site.name, path: "/", field: "plasma", ascii: true,
  main: tpl("home", {
    typed: esc(site.hero.typed.join("|")), typedFirst: esc(site.hero.typed[0]), intro: esc(site.hero.intro),
    site_name: esc(site.name), blogHref: "/blog/", projectsHref: "/stuff.html",
    postsSection: latestPosts.length
      ? `<div class="bar"><h2>Latest posts</h2><a href="/blog/">All posts &#8599;</a></div>\n${cardList(latestPosts, postCard)}` : "",
    projectsSection: latestProjects.length
      ? `<div class="bar"><h2>Projects</h2><a href="/stuff.html">All projects &#8599;</a></div>\n${cardList(latestProjects, projectCard)}` : "",
  }),
}));

// blog index
write("blog/index.html", layout({
  title: site.pages.blog.title, description: site.pages.blog.lead, path: "/blog/", cur: "blog", field: "rain", ascii: true,
  main: tpl("list", {
    title: esc(site.pages.blog.title), lead: esc(site.pages.blog.lead),
    filters: '<div class="filters" id="filters" role="group" aria-label="Filter posts by tag" hidden></div>\n<p class="sr-only" id="filter-status" aria-live="polite"></p>',
    list: posts.length ? cardList(newestPosts, postCard, " data-filterable") : '<p class="empty">No posts yet.</p>',
  }),
}));

// posts (with older/newer links generated from neighbours)
for (const p of posts) {
  const older = posts[p.number - 2], newer = posts[p.number];
  const cell = (q, label, cls) => q
    ? `<a class="${cls}" href="${q.url}"><span class="label">${label}</span><span class="post-nav-title">${esc(q.title)}</span></a>` : `<span class="${cls} is-empty" aria-hidden="true"></span>`;
  const cover = p.cover
    ? `<figure class="article-cover"><img src="${esc(p.cover)}" alt="${esc(p.coverAlt)}" width="512" height="512"></figure>` : "";
  const meta = [
    `<div><dt>Date</dt><dd><time datetime="${p.date}">${esc(p.dateLabel)}</time></dd></div>`,
    `<div><dt>Language</dt><dd>${esc(LANGS[p.lang] || p.lang)}</dd></div>`,
    `<div><dt>Reading time</dt><dd>${p.minutes} min</dd></div>`,
    p.tags.length ? `<div><dt>Tags</dt><dd><span class="chips">${chips(p.tags)}</span></dd></div>` : "",
  ].join("\n        ");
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
      lang: esc(p.lang), title: esc(p.title), meta, cover, body: p.html,
      older: cell(older, "Older", "post-nav-cell"), newer: cell(newer, "Newer", "post-nav-cell is-newer"),
    }),
  }));
}

// projects index + pages
write("stuff.html", layout({
  title: site.pages.projects.title, description: site.pages.projects.lead, path: "/stuff.html", cur: "projects", field: "lattice", ascii: true,
  main: tpl("list", {
    title: esc(site.pages.projects.title), lead: esc(site.pages.projects.lead), filters: "",
    list: projects.length ? cardList(projects, projectCard) : '<p class="empty">No projects yet.</p>',
  }),
}));

for (const p of projects) {
  const links = [p.link && `<a href="${esc(p.link)}">Open</a>`, p.repo && `<a href="${esc(p.repo)}">Source</a>`].filter(Boolean).join(" ");
  const meta = [
    p.status ? `<div><dt>Status</dt><dd>${esc(p.status)}</dd></div>` : "",
    p.date ? `<div><dt>Date</dt><dd><time datetime="${p.date}">${esc(p.dateLabel)}</time></dd></div>` : "",
    links ? `<div><dt>Links</dt><dd>${links}</dd></div>` : "",
  ].filter(Boolean).join("\n        ");
  write(`stuff/${p.slug}/index.html`, layout({
    title: p.title, description: p.excerpt, path: p.url, cur: "projects", field: "calm",
    main: tpl("project", {
      title: esc(p.title), lead: esc(p.excerpt), lang: esc(p.lang),
      meta: meta ? `<dl class="meta-strip">\n        ${meta}\n      </dl>` : "", body: p.html,
    }),
  }));
}

// about
if (about) {
  write("about.html", layout({
    title: about.data.title || "About", description: about.data.lead, path: "/about.html", cur: "about",
    main: tpl("page", { title: esc(about.data.title || "About"), lead: about.data.lead ? `<p class="page-lead">${esc(about.data.lead)}</p>` : "", body: marked.parse(about.body, { gfm: true }) }),
  }));
}

// 404
write("404.html", layout({
  title: site.pages.notFound.title, description: "Page not found.", path: "/404.html", field: "glitch", ascii: true,
  main: tpl("notfound", { text: esc(site.pages.notFound.text), cta: esc(site.pages.notFound.cta) }),
}));

// data + feeds
write("posts.json", JSON.stringify(newestPosts.map(({ slug, url, title, date, lang, tags, excerpt, number }) => ({ slug, url, title, date, lang, tags, excerpt, number })), null, 2) + "\n");

const xml = (s) => esc(s);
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
