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

## Design

Screens and tokens come from `../design/alerta-animal/` (OpenPencil briefs).
