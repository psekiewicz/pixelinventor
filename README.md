# PixelInventor (pixelinventor.com)

Statyczna strona z plików w `website/`, serwowana przez Nginx w Dockerze.  
Traefik robi routing po domenach i HTTPS (Let’s Encrypt). Deploy jest automatyczny przez GitHub Actions.

## Adresy
- DEV: `https://dev.pixelinventor.com` (branch `test`)
- PROD: `https://pixelinventor.com` + `https://www.pixelinventor.com` (branch `main`)

## Edycja strony
- **Nowy projekt**: dopisz go na górze `website/data/projects.json` (`title`, `date`, `description`, `url`, opcjonalnie `icon` albo `image`). Karty na stronie głównej (3 najnowsze) i w `stuff.html` generują się z tego pliku, nic nie jest już wpisane na sztywno w HTML.
- **Zmiana CSS/JS**: po edycji `css/style.css` albo `js/projects.js` podbij numer `?v=` w tagach `<link>`/`<script>` na stronach. Serwer każe przeglądarkom trzymać CSS/JS przez 7 dni, więc bez nowego numeru odwiedzający zobaczą starą wersję.
- **Tło (plazma)**: `website/js/plasma.js` rysuje animowaną plazmę ze znaków na `<canvas>` za treścią (kursor ją rozpycha; przy „ograniczonym ruchu” w systemie jest nieruchoma). Bez JavaScriptu zostaje kropkowana siatka z CSS.
- **Font** Press Start 2P jest w `website/fonts/` (licencja SIL OFL, `fonts/OFL.txt`), bez Google Fonts.
- **Sprawdzenie przed pushem**: `python3 scripts/check_site.py` (brakujące pliki, martwe linki, zły JSON). To samo uruchamia GitHub Actions („Check site”) przy każdym pushu.

## Lokalnie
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

## Uwaga: jak naprawdę działa produkcja (stan na 2026-12-11)
- `pixelinventor.com` serwuje Nginx 1.22 zainstalowany bezpośrednio na VPS (nie obraz z Dockera), z katalogu `website/` brancha `main`. Zmiany pojawiają się kilka minut po pushu.
- Krok „Deploy on VPS” w GitHub Actions od dawna kończy się błędem `Permission denied (publickey)`: klucz z sekretu `VPS_SSH_KEY` nie jest w `authorized_keys` na serwerze. Obraz Dockera buduje się poprawnie, ale nie trafia na serwer.
- Konfiguracja w `docker/nginx/` (nagłówki bezpieczeństwa, cache, prawdziwe 404, adresy bez `.html`) działa więc tylko w obrazie Dockera. Nginx na VPS ma własną konfigurację, np. dla nieistniejących adresów zwraca stronę główną zamiast 404.
