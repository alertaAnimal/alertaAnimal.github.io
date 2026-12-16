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

The "Ingresar" button in the top bar opens the sign-in sheet: a name (2 to 40 characters) creates a Supabase anonymous account and the name becomes the public profile name; "Continuar con Google" signs in with Google. Signed in, the top bar shows the initials, the name and "Salir". A name-only account lives in that browser: it is lost if the browser data is cleared or the user signs out. Code is in `src/auth/` (`AuthService` interface, Supabase implementation in `auth.ts`, fake in `testing.ts`).

## Checks

```bash
npm test           # Vitest
npm run typecheck  # TypeScript
npm run lint       # oxlint
npm run build      # production build + service worker in dist/
```

## Theme

The toggle in the top bar cycles **system → light → dark**. The choice is saved in `localStorage` (`alertaanimal.theme`); "system" follows the phone's setting. A small script in `index.html` applies the saved theme before the first paint so the screen never flashes white at night.

## Map and live data

- The map is MapLibre GL with OpenFreeMap styles (liberty in light, dark in dark), following the app theme. Default view: Buenos Aires.
- Sightings come from the Supabase RPC `sightings_in_bbox` (visible area plus a margin, at most 500, reloaded 300 ms after the map stops moving) and from Realtime `postgres_changes` on `public.sightings`, merged in one store keyed by id. A row with `closed_at` or a delete removes the pin. After a reconnection the visible area is reloaded and "Reconectando…" shows meanwhile. The table and function are created by the database work (T3); the contract is in `../odd/tasks/alerta-animal-app.md`.
- Pins are colored by status and fade after 72 h; nearby pins cluster. Filters (species, status, age) apply on the client to pins and to the "Cerca tuyo" list.
- The "Mi ubicación" button starts the location watch (it stops while the page is hidden). The list is sorted by distance once the position is known, newest first before that.

## Reporting a sighting

- **"Reportar avistamiento"** is a floating button over the map on phones and a button in the top bar on desktop (≥ 900 px). Signed-out visitors get the sign-in sheet first and continue to the form once signed in. The form is `src/report/ReportDialog.tsx`; the full-screen page on phones is a centered card on desktop.
- **Location**: one GPS reading when the form opens. If its accuracy is worse than ~50 m (`ACCURACY_CONFIRM_M` in `src/report/gps.ts`) the user must confirm it ("Usar esta ubicación") or move the map. A small map with a fixed center pin adjusts the spot (only moves made by the user count). The address box searches Georef AR (`apis.datos.gob.ar/georef/api/direcciones`, debounced 400 ms, 3 characters minimum); streets without a number have no point and show no suggestion.
- **Address**: Nominatim reverse geocoding runs **once per report**, at publish time, with the coordinates **rounded to the same ~50 m grid as `create_sighting`** (`src/report/rounding.ts`), so a street number never reveals the exact spot. A retry reuses the result. If Nominatim fails the report is published without address. Requests are plain GETs without custom headers (no CORS preflight); there is no autocomplete on Nominatim.
- **Photos**: from the camera (`capture="environment"`) or the gallery, at most `MAX_PHOTOS` per report (6, `src/report/photos.ts`). Each is re-encoded in the browser (canvas): longest side 1600 px, WebP with JPEG fallback, ≤ 5 MB, which also strips EXIF/GPS. Files go to `sighting-photos/<uid>/<sightingId>/<uuid>.<ext>` after `create_sighting`, followed by their `sighting_photos` rows. The re-encoding itself needs a real browser (canvas); the tests use a fake codec.
- **Never losing a report**: the sighting is created first. If a photo fails, the form says the report is already on the map and offers "Reintentar subida" (only the missing files and rows are sent). If the sighting cannot be created, the form keeps its data and the same button retries with what the form holds at that moment (edits are never discarded; the address is looked up again only if the ~50 m cell changed). Every Supabase call ends within 30 s (`REQUEST_TIMEOUT_MS` in `src/sightings/supabaseActions.ts`), so a hung connection becomes the same error/retry path. A GPS fix worse than 50 m (also from "Usar mi ubicación") clears the report location until the user confirms it or moves the map.
- **Closing**: the author sees "Cerrar avistamiento" in the detail; it sets `status = 'rescued'` and `closed_at` (the pin leaves every map through Realtime and locally). There is no delete.
- Code: pure modules (`rounding`, `validation`, `photos`, `geocoding`, `publish`, `gps`), components, and the app-owned `SightingsActions` interface (`src/sightings/actions.ts`) with the Supabase implementation in `supabaseActions.ts`. Georef, Nominatim and Supabase answers are validated with Zod.

## Comments

The detail of a sighting (bottom sheet on phones, card on desktop) ends with its comment thread (`src/comments/`, design brief 03).

- **Reading**: comments oldest first, with the author's display name (from `profiles`, embedded in the same request) and relative time. Replies sit under their parent, one level only. The count ("3 comentarios") does not include deleted comments. Signed-out visitors read the thread and see "Ingresar para comentar", which opens the sign-in sheet; the detail stays open and shows the composer once signed in.
- **Writing**: the composer is pinned to the bottom of the detail. Text is trimmed and must have 1 to 1000 characters (Zod, `src/comments/schema.ts`, same rule as the database); the counter shows "n/1000". "Responder" appears on top-level comments only and shows the "Respondiendo a X ×" chip (× cancels).
- **Deleting**: authors see "Eliminar" on their own comments; after confirmation the row is soft-deleted (`deleted_at`; the database replaces the text with "[comentario eliminado]"). Replies stay. A deleted comment has no "Responder" button.
- **Live**: Realtime `postgres_changes` on `public.comments` filtered by `sighting_id`, INSERT and UPDATE, merged by id (no duplicates; a deleted comment never comes back). The author name of a live row is looked up in `profiles` once per author (no thread refetch). After a lost connection comes back the thread is reloaded and merged.
- **Phones**: "Expandir detalle" makes the sheet full height. The sheet lifts itself above the on-screen keyboard using the Visual Viewport API (`src/useKeyboardInset.ts`, CSS variable `--keyboard-inset`).
- **Code**: data access sits behind the app-owned `CommentsSource` (`list`, `add`, `softDelete`, `subscribe`; `source.ts`) with the Supabase implementation in `supabaseSource.ts` (same 30 s bounded requests as the actions) and a fake in `testing.ts`. Pure modules: `schema.ts` (types, Zod, body rule), `thread.ts` (ordering, replies, merge, count), `labels.ts`. Rows from the network, including Realtime payloads, are validated with Zod and dropped when invalid.
- **Limits**: the thread loads with a plain select (PostgREST returns at most 1000 rows per request, no pagination yet).

## Design

Screens and tokens come from `../design/alerta-animal/` (OpenPencil briefs).
