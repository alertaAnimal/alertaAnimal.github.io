# AlertaAnimal

Mobile-first PWA for animal rescuers: report lost-animal sightings on a live map, with photos and comment threads.
Feature tracking: `../odd/tasks/alerta-animal-app.md`.

## Stack
Vite 8 + React 19 + TypeScript 7 (strict), PWA via vite-plugin-pwa, Vitest + Testing Library.
Map: MapLibre GL + OpenFreeMap (`src/map/`). Data: Supabase (Postgres + PostGIS, Auth, Storage, Realtime); schema, PostGIS functions and RLS live as SQL migrations in `../supabase/migrations/` (written, not yet applied to any project; no Docker here, so they can only be checked against a hosted test project).
Auth is behind the app-owned `AuthService` (`src/auth/auth.ts`); the UI never imports Supabase directly. Data and auth share one client (`src/supabaseClient.ts`).
Database rule tests are in `src/db/` and run only with `TEST_SUPABASE_URL` / `TEST_SUPABASE_ANON_KEY` set (`npm run test:db`); otherwise they are skipped.
Sightings code is in `src/sightings/`: the UI only talks to the `SightingsSource` interface (`source.ts`); `supabaseSource.ts` is the real one, `testing.ts` has the fake. Rows from the network are validated with Zod (`schema.ts`).
Report flow is in `src/report/` (form, pure modules for rounding, validation, photo re-encode decisions, geocoder parsing, publish orchestration); what the user does to sightings (create, photos, close) goes through the app-owned `SightingsActions` (`src/sightings/actions.ts`, fake in `testing.ts`). Georef AR and Nominatim sit behind `AddressSearch` / `ReverseGeocoder` (`report/geocoding.ts`). Nominatim: one request per report, with ROUNDED coordinates, no autocomplete, no custom headers.
Comments are in `src/comments/`: the UI only talks to the app-owned `CommentsSource` (`source.ts`; Supabase in `supabaseSource.ts`, fake in `testing.ts`); thread logic (`thread.ts`), validation and row parsing (`schema.ts`) are pure. Deleting is soft (L11): never hard-delete a comment. Supabase calls reuse `bounded` / `REQUEST_TIMEOUT_MS` from `sightings/supabaseActions.ts`.
Settings ("Configuración") are in `src/settings/`: Perfil (name via `AuthService.updateDisplayName`), Historial (own sightings and comments through the app-owned `HistorySource`, pure mapping in `history.ts`, Supabase reads in `supabaseHistory.ts`) and Sobre la app. "Cerca tuyo" is a function of the user's position only (`src/sightings/nearby.ts`, `useSightings(source, position)`), never of the map view. Theme has two modes, light (default) and dark. Map credits are our own compact `MapAttribution` (the built-in attribution is off).
Tests replace `maplibre-gl` with `src/test/fakeMaplibre.ts` (jsdom has no WebGL); it is registered for every test in `src/test-setup.ts`.

## Commands (run inside `app/`)
- Tests: `npm test` (use `npx vitest run --no-file-parallelism` if workers time out)
- Database tests (test project, env vars in the shell): `npm run test:db`
- Types: `npm run typecheck`
- Lint: `npm run lint`
- Run: `npm run dev`
- Build: `npm run build`

## High risk in this project
- Database migrations, RLS policies and auth (Supabase): plan and user approval before code.
- Deploy and CI changes.
