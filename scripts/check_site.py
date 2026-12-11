#!/usr/bin/env python3
"""Checks the static site in website/ before it goes live.

Production serves website/ as-is (no build step), so anything broken here is
broken on pixelinventor.com. This catches the usual mistakes:

- pages missing <!DOCTYPE html>, lang, charset, viewport or <title>
- links, scripts, styles and images pointing at files that don't exist
- data/projects.json that isn't valid JSON or points at missing pages/images

Usage: python3 scripts/check_site.py   (exit code 1 when something is wrong)
"""

import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "website"
errors = []


def error(where, message):
    errors.append(f"{where}: {message}")


def resolve(url, page):
    """Map a site URL to a file in website/, or None for external URLs."""
    if re.match(r"^[a-z][a-z0-9+.-]*:", url, re.I) or url.startswith("//"):
        return None  # http:, https:, mailto:, data:, ...
    path = url.split("#", 1)[0].split("?", 1)[0]
    if not path:
        return None  # pure #fragment or ?query
    target = ROOT / path.lstrip("/") if path.startswith("/") else page.parent / path
    if path.endswith("/") or target.is_dir():
        target = target / "index.html"
    return target


class PageParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.refs = []
        self.html_lang = None
        self.has_charset = False
        self.has_viewport = False
        self.has_title = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "html":
            self.html_lang = a.get("lang")
        elif tag == "meta":
            if "charset" in a:
                self.has_charset = True
            if a.get("name") == "viewport":
                self.has_viewport = True
        elif tag == "title":
            self.has_title = True
        for attr in ("href", "src"):
            if a.get(attr):
                self.refs.append((tag, a[attr]))


def check_page(page):
    rel = page.relative_to(ROOT)
    text = page.read_text(encoding="utf-8")
    if not text.lstrip().lower().startswith("<!doctype html>"):
        error(rel, "missing <!DOCTYPE html>")
    parser = PageParser()
    parser.feed(text)
    if not parser.html_lang:
        error(rel, "<html> has no lang attribute")
    if not parser.has_charset:
        error(rel, "no <meta charset>")
    if not parser.has_viewport:
        error(rel, "no viewport <meta>")
    if not parser.has_title:
        error(rel, "no <title>")
    for tag, url in parser.refs:
        if url == "#":
            error(rel, f'<{tag}> points at "#" (dead link)')
            continue
        target = resolve(url, page)
        if target is not None and not target.is_file():
            error(rel, f"<{tag}> points at {url}, which does not exist")


def check_projects():
    path = ROOT / "data" / "projects.json"
    if not path.exists():
        return
    try:
        projects = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        error("data/projects.json", f"invalid JSON: {e}")
        return
    if not isinstance(projects, list):
        error("data/projects.json", "must be a list of projects")
        return
    for i, project in enumerate(projects, 1):
        where = f"data/projects.json, project {i}"
        if not isinstance(project, dict):
            error(where, "must be an object")
            continue
        for key in ("title", "url"):
            if not project.get(key):
                error(where, f'"{key}" is missing')
        for key in ("url", "image"):
            if project.get(key):
                target = resolve(project[key], ROOT / "index.html")
                if target is not None and not target.is_file():
                    error(where, f'"{key}" points at {project[key]}, which does not exist')


def main():
    pages = sorted(ROOT.rglob("*.html"))
    for page in pages:
        check_page(page)
    check_projects()
    for line in errors:
        print(f"ERROR {line}")
    print(f"Checked {len(pages)} pages: {len(errors)} problem(s).")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
