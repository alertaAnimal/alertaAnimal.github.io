# AlertaAnimal

Web app (installable PWA) for animal rescuers: report lost-animal sightings on a live map, attach photos and discuss them in a thread. Designed for phones on the street, with light and dark themes.

## Requirements

- Node 22.12+ and npm

## Run it

```bash
cd app
npm install
npm run dev        # http://localhost:5173
```

## Configuration

Create `app/.env.local` (ignored by git through `*.local`) with the values from Supabase → Project Settings → API:

```bash
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon public key>
```

The anon key is public by design; access is enforced by Row Level Security. Never put the `service_role` key in the app.

Without both variables the map still works and the app shows a "Datos no configurados" notice instead of sightings. Tests ignore these variables (`vite.config.ts`).

## Supabase setup

The user creates the projects; the migration is not applied by the app. You need two projects: the real one and a **separate one only for tests** (the database tests below write rows to it).

1. Create the project(s) at supabase.com. Copy the project URL and the anon key (Project Settings → API) as described in Configuration.
2. Authentication → Sign In / Providers → enable **Allow anonymous sign-ins** (needed for the "name only" login).
3. Apply `../supabase/migrations/*_initial_schema.sql` to each project, by either:
   - SQL Editor: paste the file and run it once; or
   - Supabase CLI: `supabase link --project-ref <ref>` then `supabase db push` (run `supabase init` first if `../supabase/config.toml` does not exist).
   The migration is a one-time initial schema (it is not idempotent): do not run it twice on the same project.
4. Optional, for "Continuar con Google": Authentication → Providers → Google, with the Client ID and secret you create in Google Cloud (they live only in the Supabase dashboard). Add the app URL (for example `http://localhost:5173` and the production URL) under Authentication → URL Configuration → Redirect URLs so Google can send people back to the app. Until Google is configured the app shows "El ingreso con Google todavía no está configurado".

Environment variable names: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (app) and `TEST_SUPABASE_URL`, `TEST_SUPABASE_ANON_KEY` (database tests only).

## Database tests

`npm run test:db` checks the Row Level Security rules, the `create_sighting` / `sightings_in_bbox` functions and the photo bucket policies through the public Supabase API, signing in anonymously as two users. They run against the **test project only** and are skipped (reported as skipped, `npm test` stays green) unless both variables are set in your shell:

```bash
export TEST_SUPABASE_URL=https://<test-project-ref>.supabase.co
export TEST_SUPABASE_ANON_KEY=<anon public key of the test project>
npm run test:db
```

Instead of the shell you can put both lines in `app/.env.test.local` (git-ignored through `*.local`); Vitest loads it in test mode. Never write them in a committed file. The tests leave sightings and users behind (clients cannot delete them), so use a disposable project. They do not cover Realtime delivery.

## Sign-in

The "Ingresar" button in the top bar opens the sign-in sheet: a name (2 to 40 characters) creates a Supabase anonymous account and the name becomes the public profile name; "Continuar con Google" signs in with Google. Signed in, the top bar shows the initials and the name (read from `profiles`, so renames show up), and tapping them opens Configuración, where "Salir" lives. A name-only account lives in that browser: it is lost if the browser data is cleared or the user signs out. Code is in `src/auth/` (`AuthService` interface, Supabase implementation in `auth.ts`, fake in `testing.ts`).

Right after the first Google sign-in the app offers a nickname instead of the Google name (`NicknameDialog`, for anonymity; skippable). The answer is remembered in the account's `user_metadata.nickname_offered` (no table); the name stays editable in Configuración › Perfil. Note: until the user answers, the profile still holds the Google name (the database trigger copies it).

## Checks

```bash
npm test           # Vitest
npm run typecheck  # TypeScript
npm run lint       # oxlint
npm run build      # production build + service worker in dist/
```

## Theme

Only two modes: **light** (the default) and **dark**. The toggle in the top bar switches between them and the choice is saved in `localStorage` (`alertaanimal.theme`); the phone's own setting is not followed, and a stored `system` (the old third mode) or any invalid value resolves to light. A small script in `index.html` applies the saved theme before the first paint so the screen never flashes white at night (it mirrors `readTheme()` in `src/theme/theme.ts`).

## Map and live data

- The map is MapLibre GL with OpenFreeMap styles (liberty in light, dark in dark), following the app theme. Default view: Buenos Aires.
- Sightings come from the Supabase RPC `sightings_in_bbox` (visible area plus a margin, at most 500, reloaded 300 ms after the map stops moving) and from Realtime `postgres_changes` on `public.sightings`, merged in one store keyed by id. A row with `closed_at` or a delete removes the pin. After a reconnection the visible area is reloaded and "Reconectando…" shows meanwhile. The table and function are created by the database work (T3); the contract is in `../odd/tasks/alerta-animal-app.md`.
- Pins are colored by status: **injured red, lost yellow (dark outline, so it shows on the light map), with_me blue, rescued green** (`STATUS_COLOR` in `src/map/layers.ts`); the tags and status chips use the same colors with AA text contrast (`--status-*` tokens in `src/index.css`, checked by `src/theme/statusColors.test.ts`). Pins fade after 72 h; nearby pins cluster. Filters (species, status, age) apply on the client to pins and to the "Cerca tuyo" list.
- **"Cerca tuyo" depends only on the user's location, never on the map view** (`src/sightings/nearby.ts`): open sightings at most 2 km from the user, nearest first, filters applied. The area around the user (2.5 km box, at most 500 rows) is loaded with `sightings_in_bbox` as soon as there is a position, asked around the position rounded to a 0.005° (~500 m) grid and enlarged by the rounding margin (`NEARBY_GRID_STEP_DEG`, `NEARBY_GRID_MARGIN_M`), so the server never receives the exact position while the 2 km filter and the sorting use the precise one on the device, and again after the user moves 500 m, and both areas reload after a reconnection; live inserts, updates and closures go through the same store. Panning or zooming the map changes the pins only. Without a position the panel says "Activá tu ubicación para ver los avistamientos cerca tuyo" with a button that asks for it, and "En vivo" shows no count.
- The "Mi ubicación" button starts the location watch (it stops while the page is hidden). On load the app asks the browser (`navigator.permissions.query`) and, if the geolocation permission is already `granted`, starts the watch by itself (user dot and "Cerca tuyo" with no tap; the map is not recentered, only the buttons do that); with `prompt`, `denied` or no Permissions API (some Safari versions) nothing changes and the button is used. A later change of the permission is followed (`granted` starts, `denied` stops and shows the usual message). The permission and the position are never stored.
- **Legend and filters**: the "Referencias" button (top right of the map) opens the legend of status colors and species icons; it uses `STATUS_COLOR`/`STATUS_LABEL` and the glyphs of `src/map/speciesIcons.ts`, the same ones drawn inside the MapLibre pins (dog, cat, other). On narrow screens (< 900 px) the filters collapse into one "Filtros" button with the number of active filters; desktop keeps the bar.
- **Links to a sighting**: `/?avistamiento=<id>` opens that sighting and centers the map on it; an unknown or closed id shows "Ese avistamiento ya no está disponible." (`src/sightings/deepLink.ts`).
- **Credits**: the built-in MapLibre attribution is off; `MapAttribution` (`src/map/MapAttribution.tsx`) shows OpenFreeMap, © OpenMapTiles and OpenStreetMap links when the map loads, folds into the (i) after the first map interaction or 5 s, and the (i) always brings it back (OSMF guideline: it may collapse, it may not be moved away from the map). Full credits are in Configuración › Sobre la app.

## Reporting a sighting

- **"Reportar avistamiento"** is a floating button over the map on phones and a button in the top bar on desktop (≥ 900 px). Signed-out visitors get the sign-in sheet first and continue to the form once signed in. The form is `src/report/ReportDialog.tsx`; the full-screen page on phones is a centered card on desktop.
- **Similar own reports**: before publishing, the form looks for the user's own open sightings of the same species, from the last 24 h and within 300 m (`src/report/similar.ts`). If there are any, each must be confirmed as "Es otro animal", or "Es el mismo → ver ese reporte" opens it and discards the draft. It never blocks: if the lookup fails or takes more than 5 s the report is published.
- **Leaving the form** with text or photos asks "¿Descartar el reporte?" ("Seguir editando" / "Descartar"); an empty form closes without asking.
- **Location**: one GPS reading when the form opens. If its accuracy is worse than ~50 m (`ACCURACY_CONFIRM_M` in `src/report/gps.ts`) the user must confirm it ("Usar esta ubicación") or move the map. A small map with a fixed center pin adjusts the spot (only moves made by the user count). The address box searches Georef AR (`apis.datos.gob.ar/georef/api/direcciones`, debounced 400 ms, 3 characters minimum); streets without a number have no point and show no suggestion. Suggestions are ordered nearest first to the report spot.
- **Address**: Nominatim reverse geocoding runs **once per report**, at publish time, with the coordinates **rounded to the same ~50 m grid as `create_sighting`** (`src/report/rounding.ts`), so a street number never reveals the exact spot. A retry reuses the result. If Nominatim fails the report is published without address. Requests are plain GETs without custom headers (no CORS preflight); there is no autocomplete on Nominatim.
- **Photos**: from the camera (`capture="environment"`) or the gallery, at most `MAX_PHOTOS` per report (6, `src/report/photos.ts`). Each is re-encoded in the browser (canvas): longest side 1600 px, WebP with JPEG fallback, ≤ 5 MB, which also strips EXIF/GPS. Files go to `sighting-photos/<uid>/<sightingId>/<uuid>.<ext>` after `create_sighting`, followed by their `sighting_photos` rows. The re-encoding itself needs a real browser (canvas); the tests use a fake codec.
- **Never losing a report**: the sighting is created first. If a photo fails, the form says the report is already on the map and offers "Reintentar subida" (only the missing files and rows are sent). If the sighting cannot be created, the form keeps its data and the same button retries with what the form holds at that moment (edits are never discarded; the address is looked up again only if the ~50 m cell changed). Every Supabase call ends within 30 s (`REQUEST_TIMEOUT_MS` in `src/sightings/supabaseActions.ts`), photo uploads within 60 s (`PHOTO_UPLOAD_TIMEOUT_MS` in `src/report/services.ts`), so a hung connection becomes the same error/retry path. A GPS fix worse than 50 m (also from "Usar mi ubicación") clears the report location until the user confirms it or moves the map.
- **Closing**: the author sees "Cerrar avistamiento" in the detail; it sets `status = 'rescued'` and `closed_at` (the pin leaves every map through Realtime and locally). There is no delete.
- Code: pure modules (`rounding`, `validation`, `photos`, `geocoding`, `publish`, `gps`), components, and the app-owned `SightingsActions` interface (`src/sightings/actions.ts`) with the Supabase implementation in `supabaseActions.ts`. Georef, Nominatim and Supabase answers are validated with Zod.

## Comments

The detail of a sighting (bottom sheet on phones, card on desktop) ends with its comment thread (`src/comments/`, design brief 03).

- **Reading**: comments oldest first, with the author's display name (from `profiles`, embedded in the same request) and relative time. Replies sit under their parent, one level only. The count ("3 comentarios") does not include deleted comments. Signed-out visitors read the thread and see "Ingresar para comentar", which opens the sign-in sheet; the detail stays open and shows the composer once signed in.
- **Writing**: the composer is pinned to the bottom of the detail. Text is trimmed and must have 1 to 1000 characters (Zod, `src/comments/schema.ts`, same rule as the database); the counter shows "n/1000". "Responder" appears on top-level comments only and shows the "Respondiendo a X ×" chip (× cancels).
- **Deleting**: authors see "Eliminar" on their own comments; after confirmation the row is soft-deleted (`deleted_at`; the database replaces the text with "[comentario eliminado]"). Replies stay. A deleted comment has no "Responder" button.
- **Live**: Realtime `postgres_changes` on `public.comments` filtered by `sighting_id`, INSERT and UPDATE, merged by id (no duplicates; a deleted comment never comes back). The author name of a live row is looked up in `profiles` once per author (no thread refetch). After a lost connection comes back the thread is reloaded and merged.
- **Author names**: the display name the user chose; "Rescatista" when it is missing or blank.
- **Keyboard**: Ctrl+Enter (Cmd+Enter on Mac) sends the comment or reply with the same validation as the button; Enter inserts a new line.
- **Sharing**: the detail has "Compartir" (native share sheet through the Web Share API, or WhatsApp `https://wa.me/?text=…` when it is missing) with status, species, approximate address and the sighting link, never the exact location or author data; and "Cómo llegar", which opens Google Maps directions to the public (~50 m rounded) point in a new tab.
- **Phones**: "Expandir detalle" makes the sheet full height. The sheet lifts itself above the on-screen keyboard using the Visual Viewport API (`src/useKeyboardInset.ts`, CSS variable `--keyboard-inset`).
- **Code**: data access sits behind the app-owned `CommentsSource` (`list`, `add`, `softDelete`, `subscribe`; `source.ts`) with the Supabase implementation in `supabaseSource.ts` (same 30 s bounded requests as the actions) and a fake in `testing.ts`. Pure modules: `schema.ts` (types, Zod, body rule), `thread.ts` (ordering, replies, merge, count), `labels.ts`. Rows from the network, including Realtime payloads, are validated with Zod and dropped when invalid.
- **Limits**: the thread loads with a plain select (PostgREST returns at most 1000 rows per request, no pagination yet).

## Configuración

Opened from the user's avatar and name in the top bar (visitors get a small menu button next to "Ingresar"); `src/settings/SettingsDialog.tsx`, a modal bottom sheet on phones and a card on desktop with three tabs:

- **Perfil**: editable display name (2–40 characters, Zod, updates `profiles.display_name` of the signed-in user through `AuthService.updateDisplayName`), account type (solo nombre / Google), "Salir". Visitors see an invitation to sign in.
- **Historial**: the user's own sightings (open and closed) and own comments (deleted ones shown as such), newest first, the latest 50 of each (`HISTORY_LIMIT`; the list says when it is capped). It reads the existing `sightings` and `comments` tables by `author_id` (both indexed) through the app-owned `HistorySource`; no new tables, no activity tracking. Tapping an open sighting (or a comment on one) closes Configuración and opens it on the map; closed ones are listed but not openable.
- **Sobre la app**: what the app is for, how location privacy works (public point rounded to ~50 m, exact point only for the author, photos re-encoded without GPS data), map credits and the app version (`package.json`).

## Deploy

The app is a static PWA served by Cloudflare Workers static assets (`wrangler.jsonc`, SPA routing).

- **When:** `.github/workflows/app-deploy.yml` runs on every push to `main` that touches `app/` (or by hand from the Actions tab). It runs types, lint, tests and the build, and deploys only if all pass.
- **Secrets (repository secrets):** `CLOUDFLARE_API_TOKEN` (template "Edit Cloudflare Workers": Workers Scripts Edit + Account Settings Read), `CLOUDFLARE_ACCOUNT_ID`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (main project).
- **Security headers:** `public/_headers` (CSP, Permissions-Policy, no-cache for `sw.js`). The CSP allows the theme script in `index.html` by its hash: after editing that script, rebuild and recompute it with `node -e "const h=require('fs').readFileSync('dist/index.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];console.log('sha256-'+require('crypto').createHash('sha256').update(h).digest('base64'))"`. Any new external service must be added to `connect-src`/`img-src`.
- **Check locally:** `npm run build && npx wrangler@4 dev --local` serves `dist/` with the same headers on http://localhost:8787.
- **Rollback:** Cloudflare dashboard → Workers & Pages → `alertaanimal` → Deployments → Rollback, or `npx wrangler rollback` inside `app/`. No database migration is undone by a rollback.
- **Supabase keep-alive:** `.github/workflows/supabase-keep-alive.yml` reads one sighting id from the main project every day (and by hand from the Actions tab), so the free plan never pauses it after 7 idle days. It uses the same two `VITE_SUPABASE_*` secrets and fails if they are missing. GitHub disables scheduled workflows after 60 days without repository activity; re-enable it from the Actions tab if that happens.
- **After the first deploy:** Supabase → Authentication → URL Configuration: Site URL = the production URL; Redirect URLs = the production URL and `http://localhost:5173`.

## Design

Screens and tokens come from `../design/alerta-animal/` (OpenPencil briefs).
