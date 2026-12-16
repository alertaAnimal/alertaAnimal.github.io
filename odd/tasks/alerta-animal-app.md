# AlertaAnimal app

Mobile-first PWA for animal rescuers: report lost-animal sightings on a live map with photos and comment threads.
Stack: Vite + React + TypeScript PWA, MapLibre GL + OpenFreeMap, Supabase (Postgres + PostGIS, Auth, Storage, Realtime). New app lives in `app/`; the old prototype in `alertaAnimal/` stays as reference.

## Specs

- S1: "La app debe permitirle a los usuarios registrar entradas en un mapa, con su ubicacion actual (o ingresando manualmente una direccion) en la que hayan avistado algun animal perdido."
- S2: "Deben poder adjuntar una o mas fotografias que tomen desde la app con la camara (o pueden tambien sumarlas de galeria)."
- S3: "El mismo y otros usuarios deben poder agregar comentarios en un hilo de conversacion, y responder a otros mensajes del hilo."
- S4: "El mapa debe estar integrado en la app y mostrar en tiempo real los registros de datos de todos los usarios."
- S5: "Las entradas de animal perdido deben registrarse en una base de datos."
- S6: "Los usuarios deben tener una opcion para registrarse con un nombre para identificarlos, o como opcion extra, con google." — user accepted that a name-only account is lost when the device/browser data changes (L3).
- S7: "La app esta pensada para ser utilizada en la calle, con el celular, asi que debe ser totalmente responsive."
- S8: "Agrega un modo oscuro para la aplicacion."
- S9: Approved map proposal (L2): MapLibre + OpenFreeMap; load sightings for the visible area (debounced, capped at 500); live inserts/updates/closures via Supabase Realtime merged into one store keyed by id; clustering; pin color by status (lost orange, injured red, seen teal, rescued green), faded after 72 h; tap pin → bottom sheet (mobile) / popup (desktop); blue user dot with accuracy circle, GPS watched only while visible; filters by species, status and age applied client-side; reload visible area after reconnect with a "Reconectando…" notice; report location by GPS (confirm when accuracy > ~50 m), fixed-center pin, address search with Georef AR, reverse lookup with Nominatim once per report; non-authors see the location rounded to ~50 m; OSM/OpenMapTiles attribution.

## Tasks

| ID | Specs | Route | Status | Commit |
| --- | --- | --- | --- | --- |
| T1 | S7, S8 | inline | done, awaiting user commit | — |
| T2 | S4, S9 (map, store, geolocation, filters, list) | inline | pending | — |
| T3 | S5, S6 (schema, PostGIS, RLS, auth) — high risk, plan needs user approval before code | inline | pending (plan) | — |
| T4 | S1, S2, S9 (report flow, photos, geocoding) | inline | pending | — |
| T5 | S3 (comment thread with replies) | inline | pending | — |
| T6 | S9 polish, abuse limits, deploy (deploy needs approval) | inline | pending | — |

T1: scaffold `app/` (strict TS, Vitest, PWA manifest + service worker), app shell (top bar, responsive layout), theme system (system/light/dark, persisted) wired to CSS tokens (map style hookup moves to T2), project `AGENTS.md`, `README.md` documenting the env vars, CI (types, lint, tests, build; no deploy).

## Log

- L1 (user, original request): "Necesito una webapp dedicada a ayudar a rescatistas de animales. Para trabajar con esto, vamos a trabajar sobre el repositorio de AlertaAnimal. --- Requerimientos: La app debe permitirle a los usuarios registrar entradas en un mapa, con su ubicacion actual (o ingresando manualmente una direccion) en la que hayan avistado algun animal perdido. Deben poder adjuntar una o mas fotografias que tomen desde la app con la camara (o pueden tambien sumarlas de galeria). El mismo y otros usuarios deben poder agregar comentarios en un hilo de conversacion, y responder a otros mensajes del hilo. El mapa debe estar integrado en la app y mostrar en tiempo real los registros de datos de todos los usarios. Las entradas de animal perdido deben registrarse en una base de datos. Los usuarios deben tener una opcion para registrarse con un nombre para identificarlos, o como opcion extra, con google. La app esta pensada para ser utilizada en la calle, con el celular, asi que debe ser totalmente responsive. --- Inicialmente, dame una propuesta tecnica de como resolverias todo esto. Instala la aplicacion OpenPencil para trabajar e iterar sobre el posible diseño de la pagina y dame los primeros briefs hechos en la app."
- L2 (user): "que propuesta tenes para el mapa integrado en la aplicacion?" → map proposal delivered (S9).
- L3 (user): "me convence la propuesta completa. Avanza con las implementaciones de acuerdo al plan. Utiliza supabase segun la sugerencia. No hay problema con que el ingreso por nombre se pierda, quien utilize la app seguido probablemente se registre. Agrega un modo oscuro para la aplicacion."
- L4 (decision): Drizzle dropped; schema, PostGIS functions and RLS live as Supabase SQL migrations (they are SQL either way, Drizzle would add a layer with no use). No Docker on this machine → no local Supabase; data access is tested through pure modules and checked against the hosted project once the user creates it.
- L5 (decision): user's global rules forbid agent commits; each work unit ends with changed files, test results and a commit message, then waits for the user's commit.
- L6 (evidence T1): typecheck, lint, 12 tests and build pass. Independent verify: S7 pass, S8 pass. Native review lineage review-8239d7eb9431ed6f (package-lock excluded after lens_context_budget_exceeded) blocked: no model configured for the review-risk reviewer (user configuration). The safety policy blocks writing env example files; env vars are documented in app/README.md instead. Light muted text darkened to #56606d for AA contrast on the map area.
