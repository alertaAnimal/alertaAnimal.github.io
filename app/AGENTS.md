# AlertaAnimal

Mobile-first PWA for animal rescuers: report lost-animal sightings on a live map, with photos and comment threads.
Feature tracking: `../odd/tasks/alerta-animal-app.md`.

## Stack
Vite 8 + React 19 + TypeScript 7 (strict), PWA via vite-plugin-pwa, Vitest + Testing Library.
Map: MapLibre GL + OpenFreeMap (`src/map/`). Data: Supabase (Postgres + PostGIS, Auth, Storage, Realtime); schema, PostGIS functions and RLS live as SQL migrations in `../supabase/migrations/` (written, not yet applied to any project; no Docker here, so they can only be checked against a hosted test project).
Auth is behind the app-owned `AuthService` (`src/auth/auth.ts`); the UI never imports Supabase directly. Data and auth share one client (`src/supabaseClient.ts`).
Database rule tests are in `src/db/` and run only with `TEST_SUPABASE_URL` / `TEST_SUPABASE_ANON_KEY` set (`npm run test:db`); otherwise they are skipped.
Sightings code is in `src/sightings/`: the UI only talks to the `SightingsSource` interface (`source.ts`); `supabaseSource.ts` is the real one, `testing.ts` has the fake. Rows from the network are validated with Zod (`schema.ts`).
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
