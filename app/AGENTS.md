# AlertaAnimal

Mobile-first PWA for animal rescuers: report lost-animal sightings on a live map, with photos and comment threads.
Feature tracking: `../odd/tasks/alerta-animal-app.md`.

## Stack
Vite 8 + React 19 + TypeScript 7 (strict), PWA via vite-plugin-pwa, Vitest + Testing Library.
Map: MapLibre GL + OpenFreeMap (`src/map/`). Data: Supabase (Postgres + PostGIS, Auth, Storage, Realtime); schema and RLS live as SQL migrations (not created yet).
Sightings code is in `src/sightings/`: the UI only talks to the `SightingsSource` interface (`source.ts`); `supabaseSource.ts` is the real one, `testing.ts` has the fake. Rows from the network are validated with Zod (`schema.ts`).
Tests replace `maplibre-gl` with `src/test/fakeMaplibre.ts` (jsdom has no WebGL); it is registered for every test in `src/test-setup.ts`.

## Commands (run inside `app/`)
- Tests: `npm test`
- Types: `npm run typecheck`
- Lint: `npm run lint`
- Run: `npm run dev`
- Build: `npm run build`

## High risk in this project
- Database migrations, RLS policies and auth (Supabase): plan and user approval before code.
- Deploy and CI changes.
