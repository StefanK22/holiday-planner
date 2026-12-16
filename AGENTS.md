# AGENTS.md

Context for AI coding agents working on this repository. Read this before opening source files.

## What this is

A small personal web app for planning a winter holiday in Copenhagen (30 Dec 2026 – 3 Jan 2027). Single-user, no authentication, no database: all data is stored in a local JSON file. UI text is European Portuguese (`pt-PT`); code, identifiers and file names are English.

Three tabs:
- **Sugestões** — saved places grouped by category, filterable by category and zone; add places from a Google Maps link, coordinates, or a name search.
- **Roteiro** — itinerary for the 5 fixed holiday days; each day lists items (custom activities or linked to a saved place) with optional time and notes.
- **Mapa** — Leaflet map (OpenStreetMap tiles) with category pins, popups, sidebar list, and draggable markers.

## Stack and commands

- Node.js >= 18 (uses global `fetch`, `AbortSignal.timeout`; developed on Node 20), ESM (`"type": "module"`).
- Express 4 only runtime dependency. Frontend is vanilla ES modules with no build step.
- Leaflet 1.9.4 loaded from unpkg CDN in `public/index.html` (SRI hashes pinned); Google Fonts (Fraunces + Nunito Sans).
- Public deployment uses a PHP 8.2 mirror of the backend: `public/api.php` + `public/lib/*.php` (Técnico web hosting: PHP/CGI runs as `ist199123`, outbound HTTP works, no Node process). Frontend calls `api.php?route=...`; `server.js` aliases `/api.php` to the Express routes so `npm start` keeps working.
- Commands (run from repo root):
  - `npm install`
  - `npm start` — server on `http://localhost:3000` (`PORT` env overrides; default 3000).
  - `npm run dev` — `node --watch server.js`.
  - `npm run seed` — populate starter suggestions if `data/holiday.json` does not exist.
  - `npm run seed -- --force` — replace `places` with the 11 starter suggestions, clear `itinerary`, keep nothing else. Calls live Nominatim/Wikimedia, takes ~20 s.
  - `npm run refresh-images` (or `node scripts/refresh-images.js --force`) — re-fetch missing images (or all with `--force`) for existing places, using OSM search then stored website.

No automated test suite or linter configured. Verify changes by running the server and exercising the UI/API (Playwright with system Chrome is a practical option; do not add test deps to the project without being asked).

## Repository layout

```
server.js               Express app: static files + REST API + validation
src/config.js           HOLIDAY days, CATEGORIES, MAP center/zoom, publicConfig()
src/store.js            readData/writeData/mutateData for data/holiday.json (atomic temp+rename)
src/lookup.js           Google Maps link parsing, Nominatim search/reverse, image discovery
scripts/seed.js         Seeds starter places (idempotent unless --force)
scripts/refresh-images.js Backfills images/websites for places missing them
data/holiday.json       Persisted app state (tracked in git: places + itinerary)
public/index.html       Shell: header, tabs, view containers, modal/toast roots, Leaflet CDN
public/styles.css       Full theme (warm cream/pine/red/gold) and responsive layout
public/js/api.js        fetch wrappers for all API endpoints
public/js/ui.js         Shared UI helpers: icons, image block, modals, dialogs, toasts, day picker
public/js/suggestions.js "Sugestões" view: add/resolve flow, filters, cards
public/js/itinerary.js  "Roteiro" view: day cards, item rows, add/edit/delete
public/js/map.js        "Mapa" view: Leaflet setup, markers, popups, sidebar, focus()
public/js/app.js        State, view instances, tab switching, init, ctx.actions
public/api.php          PHP API router for Técnico hosting (?route=holiday|resolve|places|itinerary)
public/lib/config.php   PHP copy of days/categories/map config
public/lib/store.php    PHP state read/write for public/data/holiday.php
public/lib/lookup.php   PHP port of lookup.js (Nominatim, Google links, image discovery)
```

## Data model (`data/holiday.json`)

```json
{
  "places": [{
    "id": "p_xxxxxxxxxx",
    "name": "string",
    "category": "one of CATEGORIES ids",
    "location": "zone/neighbourhood, e.g. Indre By",
    "city": "e.g. Copenhaga",
    "address": "display name from Nominatim",
    "lat": 55.0, "lng": 12.0,
    "image": "https url or null",
    "website": "https url or null",
    "notes": "string",
    "sourceUrl": "original Google Maps link or null",
    "createdAt": "ISO timestamp"
  }],
  "itinerary": [{
    "id": "i_xxxxxxxxxx",
    "day": "day id, e.g. 2026-12-31",
    "title": "string",
    "placeId": "place id or null (null => free/custom activity)",
    "time": "HH:MM or empty string",
    "note": "string",
    "createdAt": "ISO timestamp"
  }]
}
```

- Category ids: `atracao, museu, restaurante, cafe, bar, padaria, parque, miradouro, compras, mercado, atividade, atividade_extra, alojamento, outro` (labels/emoji/colors in `src/config.js`; `atividade_extra` is labelled `Atividade 👀👀` with emoji ❤️; `publicConfig()` sends days/categories/map to the client via `GET /api/holiday`).
- Day ids are fixed dates: `2026-12-30` … `2027-01-03`.
- Deleting a place cascades: itinerary items with `placeId` pointing to it are also removed.
- `data/holiday.json` is intentionally committed. Reset with `npm run seed -- --force` (or restore from git) if polluted by tests. Do not commit `.tmp` files.
- On Técnico, PHP persists state in `public/data/holiday.php` (prefix `<?php exit; ?>\n` before JSON so direct requests print nothing; `public/data/` is gitignored). If that file is missing, PHP reads `data/holiday.json` from the repo root as the initial state; the first mutation writes `public/data/holiday.php`.

## API (`server.js` + PHP mirror)

The frontend calls `api.php?route=holiday`, `api.php?route=resolve`, `api.php?route=places[&id=...]`, `api.php?route=itinerary[&id=...]`. `public/api.php` serves those on Técnico; `server.js` rewrites `/api.php?route=...&id=...` to the `/api/...` Express routes. `public/lib/*.php` mirrors `src/config.js`, `src/store.js` and `src/lookup.js` — keep both implementations in sync when changing API payloads, validation, config or lookup behaviour.

All errors are JSON `{ "error": "<pt-PT message>" }` with proper status codes (400 validation, 404 missing, 502 lookup failure).

- `GET /api/holiday` → `{ places, itinerary, config }`.
- `POST /api/resolve` `{ input }` → `{ kind: "place", place } | { kind: "candidates", candidates } | { kind: "none" }`. `place`/`candidate` objects match the place fields (without id/createdAt). Resolution order: coordinates (`lat, lng`) → URL (Google Maps long/short links, other URLs followed via redirects) → Nominatim name search (up to 6).
- `POST /api/places` — validates fields; requires `name`; assigns id/createdAt. If `image` is empty and `website` is set, tries to fetch an image from the website before saving.
- `PATCH /api/places/:id` — partial update, same validation. If resulting image is empty and resulting website exists and either `image` or `website` was in the body, tries to fetch an image from the website.
- `DELETE /api/places/:id` — removes place and cascades itinerary items.
- `POST /api/itinerary` `{ day, title?, placeId?, time?, note? }` — `title` is required unless `placeId` references an existing place (title then defaults to the place name).
- `PATCH /api/itinerary/:id`, `DELETE /api/itinerary/:id`.
- Field limits: name 120, location/city 80, address 300, notes/note 500, title 120, day must be a configured day id, time must be `HH:MM` or empty, URLs must be `http(s)`.

## Lookup pipeline (`src/lookup.js`)

- **Nominatim** (`nominatim.openstreetmap.org`): `/search` with `extratags=1`, `addressdetails=1`, viewbox biased to greater Copenhagen (`12.15,55.90,12.95,55.45`, `bounded=0`), `accept-language=pt`; `/reverse` zoom 18. User-Agent `CopenhagaFerias/1.0 (caderno de ferias pessoal)`. Retries once after 1.2 s on HTTP 429. Respect Nominatim's ~1 req/s when adding loops/scripts (seed/refresh use `sleep(1100)`).
- **Google Maps links**: parses `/maps/place/<name>`, `/maps/search/<name>`, pin coords `!3d<lat>!4d<lng>` first, then `@lat,lng`, then query params (`q`, `query`, `destination`, `center`, `ll`, `daddr`). Short links (`maps.app.goo.gl`, `goo.gl/maps`, `g.co`) are expanded with `redirect: manual` and an iPhone Safari UA; redirects stop as soon as the URL matches `/maps/(place|search)`. If a page is returned instead of redirect, `extractMapsUrlFromHtml` scans for a Maps URL. Coordinates are resolved via forward-geocoding the URL name (accepted if within 400 m), else reverse geocoding. `sourceUrl` preserves the original link. For Google Maps links, `googlePlaceMeta` also fetches the desktop Maps page (with `CONSENT=...` cookie), follows its `/maps/preview/place?...` link and reads the preview JSON: website (`[7][0]`), formatted address (`[39]`/`[18]`) and first non-avatar photo (`[51]`/`[72]`/`[37]`/`[175]`), resized to `=w1200-h1200-k-no`; this overrides the Nominatim address/website/image when available, and failures silently fall back to Nominatim data.
- **Category detection**: ordered rules — explicit OSM class/type map → `extratags.tourism` map → natural feature map → `shop` fallback (`compras`) → class fallback → `outro`. `fast_food` maps to `restaurante`; natural water/beach/bay and Nyhavn-style attractions are `atracao`.
- **Image discovery** (`findImage(tags, { name, lat, lng })`), first hit wins:
  1. `wikipedia` tag → Wikipedia REST summary (uses original image if width < 500, else rewrites thumbnail width to 500px).
  2. `wikidata` tag → Wikidata P18 → Commons `Special:FilePath?width=640`.
  3. `wikimedia_commons` tag → `File:` direct, `Category:` via Commons API pageimages thumbnail or first category member.
  4. `image` tag → direct URL or Commons file.
  5. Commons name search (`commonsSearchImage`): full-text `generator=search` in File namespace (namespace 6) with `prop=coordinates`, falling back to `list=prefixsearch`; tokens from the place name (diacritics transliterated, stopwords/generic venue words dropped) must all appear in the file title. Single-token names need file coordinates within 1 km (or are skipped if < 5 chars); files with coordinates > 1 km from the place are rejected. Results cached in-process by normalized name.
  6. OSM `website` / `contact:website` / `url` → `websiteImage`: fetch homepage HTML (desktop Chrome UA, 9 s timeout, ≤800 KB parsed), accept `og:image`/`twitter:image` (reject if declared aspect > 2.4 or dims < 300×200), otherwise first usable `<img>` or CSS `background(-image): url(...)` in document order. Rejects svg/gif/data URIs, URL pathnames matching logo/icon/banner/payment/etc., and URLs encoding banner dimensions in filenames (`WIDTHxHEIGHT` with aspect > 2.4).
- **Wikimedia Commons API** (`commonsGetJson`): single shared helper with 429 cooldown (30 s) and one retry on CirrusSearch `too-busy`; image lookups must degrade to `null` rather than throw. Commons search was intermittently rate-limiting/busy during development — keep request volume low, reuse the cache, and never parallel-hammer the API.
- `placeFromNominatim` attaches `website` from OSM tags so resolved places can be saved with it.

## Frontend conventions

- Each view is created once by `create<Name>View()` and exposes `render(root, ctx)`; `app.js` keeps state `{ places, itinerary, config }` and re-renders only the active tab after any mutation (`ctx.actions.*` call the API then `reload()`). Inactive views are hidden, not destroyed; reset any view state when an item disappears (e.g. active filters).
- Views build HTML strings with `esc()` from `ui.js`; event listeners are re-bound on each render. `itinerary.js` uses event delegation on a container whose listener is assigned on first render to avoid duplicate listeners.
- `imageBlock(place, config)` renders a category-colored placeholder emoji behind an `<img>` that removes itself on error. Images are hotlinked remote URLs; no server-side caching/proxy.
- Dialogs/modals: `openModal`, `openPlaceDialog`, `openDayPicker`, `openItemDialog`, `confirmDialog` in `ui.js`. One modal at a time; closes on Esc/overlay/cancel. Form errors are shown inline (`.form-error`), not as toasts. Toasts are capped at two and have a `detail` second line for hints.
- Place edit/create dialog includes optional `website` and `image` URL fields; a hint explains that the website is used to fetch an image when no image URL is given.
- Map: OSM standard tiles (`https://tile.openstreetmap.org/{z}/{x}/{y}.png`; CARTO needs an API key — do not reintroduce); center/zoom from config (no `fitBounds`, which zoomed out too far because of Humlebæk); warm CSS filter on `.leaflet-tile-pane`; custom `divIcon` pins colored via `--pin-color`; markers draggable with `dragend` patching `lat`/`lng` and toasting "Localização atualizada."; popups are DOM-built and include an "add to day" day picker with an optional time field (`openDayPicker`, shared with suggestion cards). `focus(placeId)` opens the relevant marker popup (used by "Ver no mapa" from cards/sidebar). Leaflet is loaded from CDN; if unavailable show a fallback message rather than crashing.
- Styling: all in `public/styles.css` using CSS variables for the palette and fonts; responsive breakpoints ensure no horizontal overflow on ~390 px mobile. UI copy is `pt-PT`, informal "tu" form; dates use European format. Keep new UI strings in Portuguese and new code identifiers in English.
- No comments in source unless essential; existing code is comment-free (aside from this doc).
- `public/index.html` and `public/js/api.js` use relative URLs (`styles.css`, `js/app.js`, `api.php?...`) so the app works both at `/` locally and under `/~ist199123/holiday-planner/public/` on Técnico. Do not reintroduce leading-slash asset/API paths.

## Gotchas

- `data/holiday.json` is live data; when testing mutations, back it up or restore afterwards (e.g. `cp data/holiday.json` to a temp location before API tests).
- Nominatim and Wikimedia may return 429 or transient "too busy" errors; all lookup/image failures should return `null`/an empty result, never crash the request. Adding a place must still work with no image or no website.
- Coordinates can be `null` for manually added places without coords; map/sidebar must skip or handle them; `PATCH` coordinates must be sent as a lat/lng pair.
- When changing API payloads for places, update all three places: `cleanPlaceFields`/POST/PATCH in `server.js`, the field list in `openPlaceDialog` (`public/js/ui.js`), and candidate-to-place flow in `public/js/suggestions.js` (candidates are posted as-is).
- `.gitignore` ignores `node_modules/`, temp files (`data/*.tmp`), remote state (`public/data/`), logs and env files. `data/holiday.json` is tracked; `package-lock.json` is intentionally ignored so each fresh clone generates its own on `npm install`.
- PHP tests can run locally with Docker if available: `docker run --rm -v "$PWD":/app -w /app php:8.2-cli php -l public/api.php` for lint, or `docker run --rm -d --name cope-php -v "$PWD":/app -w /app -p 8123:8123 php:8.2-cli php -S 0.0.0.0:8123 -t public` for the PHP site at `http://localhost:8123/` (remove `public/data/` afterwards; it is ignored state). No PHP binary is installed on the macOS host by default.
- Técnico deployment: activate CGI in self-service; repo lives at `~/web/holiday-planner`; URL `https://web.tecnico.ulisboa.pt/~ist199123/holiday-planner/public/`; PHP runs as `ist199123` and can write inside `~/web` but not outside it.
