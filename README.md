# PixelInventor (pixelinventor.com)

Statyczna strona generowana z plików Markdown (`content/`) skryptem `build/build.mjs`, serwowana przez Nginx w Dockerze.  
Traefik robi routing po domenach i HTTPS (Let’s Encrypt). Deploy jest automatyczny przez GitHub Actions.

## Adresy
- DEV: `https://dev.pixelinventor.com` (branch `test`)
- PROD: `https://pixelinventor.com` + `https://www.pixelinventor.com` (branch `main`)

## Dodawanie treści (nic nie jest wpisane na sztywno)
Wystarczy dodać **jeden plik** – listy, numeracja, RSS, sitemap i linki „starszy/nowszy” generują się same.

**Wpis:** `content/posts/moj-wpis.md` (nazwa pliku = adres: `/blog/moj-wpis.html`)
```markdown
---
title: Tytuł wpisu
date: 2026-03-01
tags: [Gry, Pixel art]
lang: pl                       # opcjonalnie (domyślnie en)
excerpt: Krótki opis.          # opcjonalnie (domyślnie początek tekstu)
cover: /img/blog/okladka.svg   # opcjonalnie (obrazek na stronie głównej i we wpisie)
coverAlt: Opis obrazka         # opcjonalnie
draft: true                    # opcjonalnie: pomija wpis w buildzie
---

Treść w Markdownie.
```

**Projekt:** `content/projects/moja-gra.md` (adres: `/stuff/moja-gra/`). Pola: `title` (wymagane), `pageTitle` (inny tytuł na własnej stronie), `dateText` (dowolny tekst zamiast daty, np. „A long time ago”), `metaText`, `excerpt`, `cover`, `coverAlt`, `link`, `repo`.

Inne pliki: `content/about.md` (strona About) i `content/site.json` (nazwa, nawigacja, wszystkie teksty na stronie głównej, 404 i linki „wróć”). Szablony w `build/templates/` nie zawierają żadnych tekstów. Brakujące `title`/`date` przerywają build z czytelnym komunikatem.

## Lokalnie
```bash
npm ci
npm run dev        # build do dist/ + serwer na http://localhost:8080
```
Albo w Dockerze (build odpala się w obrazie):
```bash
docker build -t pixelinventor:local .
docker run --rm -p 8080:80 pixelinventor:local
```
Otwórz: `http://localhost:8080`

## Jak działa deploy
- push na `test` → buduje obraz `:dev` i aktualizuje DEV na VPS
- push/merge na `main` → buduje obraz `:prod` i aktualizuje PROD na VPS

## VPS (info)
Na serwerze projekt jest w `/opt/pixelinventor` i działa przez Docker Compose:
- Traefik: `compose/traefik.yml`
- DEV: `compose/dev.yml`
- PROD: `compose/prod.yml`

Konfiguracja domen/email jest w `.env` (nie commitujemy).

## Awaryjna aktualizacja na VPS
DEV:
```bash
cd /opt/pixelinventor
docker compose -p pixelinventor-dev -f compose/dev.yml --env-file .env pull
docker compose -p pixelinventor-dev -f compose/dev.yml --env-file .env up -d --remove-orphans
```

PROD:
```bash
cd /opt/pixelinventor
docker compose -p pixelinventor-prod -f compose/prod.yml --env-file .env pull
docker compose -p pixelinventor-prod -f compose/prod.yml --env-file .env up -d --remove-orphans
```
