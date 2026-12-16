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
