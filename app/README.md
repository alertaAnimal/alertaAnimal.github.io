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

## Checks

```bash
npm test           # Vitest
npm run typecheck  # TypeScript
npm run lint       # oxlint
npm run build      # production build + service worker in dist/
```

## Theme

The toggle in the top bar cycles **system → light → dark**. The choice is saved in `localStorage` (`alertaanimal.theme`); "system" follows the phone's setting. A small script in `index.html` applies the saved theme before the first paint so the screen never flashes white at night.

## Design

Screens and tokens come from `../design/alerta-animal/` (OpenPencil briefs).
