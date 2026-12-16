# AlertaAnimal

Mobile-first PWA for animal rescuers: report lost-animal sightings on a live map, with photos and comment threads.
Feature tracking: `../odd/tasks/alerta-animal-app.md`.

## Stack
Vite 8 + React 19 + TypeScript 7 (strict), PWA via vite-plugin-pwa, Vitest + Testing Library.
Planned: MapLibre GL + OpenFreeMap, Supabase (Postgres + PostGIS, Auth, Storage, Realtime). Schema and RLS live as SQL migrations.

## Commands (run inside `app/`)
- Tests: `npm test`
- Types: `npm run typecheck`
- Lint: `npm run lint`
- Run: `npm run dev`
- Build: `npm run build`

## High risk in this project
- Database migrations, RLS policies and auth (Supabase): plan and user approval before code.
- Deploy and CI changes.
