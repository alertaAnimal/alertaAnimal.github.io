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
| T1 | S7, S8 | inline | done | 08af71a |
| T2 | S4, S8, S9 (map, store, geolocation, filters, list, map theme) | worker (context backstop) | done | 1d5d562 |
| T3 | S5, S6 (schema, PostGIS, RLS, auth) — high risk, plan approved (L10) | worker (context backstop) | done, awaiting user commit | — |
| T4 | S1, S2, S9 (report flow, photos, geocoding) | inline | pending | — |
| T5 | S3 (comment thread with replies) | inline | pending | — |
| T6 | S9 polish, abuse limits, deploy (deploy needs approval) | inline | pending | — |

T1: scaffold `app/` (strict TS, Vitest, PWA manifest + service worker), app shell (top bar, responsive layout), theme system (system/light/dark, persisted) wired to CSS tokens (map style hookup moves to T2), project `AGENTS.md`, `README.md` documenting the env vars, CI (types, lint, tests, build; no deploy).

T2: live read-only map in `app/`. MapLibre GL with OpenFreeMap styles (`https://tiles.openfreemap.org/styles/liberty` light, `.../styles/dark` dark, switching with the app theme from T1). Data contract shared with T3 (T3 must create exactly this):
- Table `public.sightings` columns: `id uuid`, `author_id uuid`, `species text` ('dog' | 'cat' | 'other'), `status text` ('lost' | 'injured' | 'with_me' | 'rescued'), `description text`, `address text | null`, `lat double precision`, `lng double precision` (already rounded to ~50 m), `created_at timestamptz`, `updated_at timestamptz`, `closed_at timestamptz | null`.
- RPC `sightings_in_bbox(min_lng, min_lat, max_lng, max_lat, max_rows int default 500)` returns open sightings (`closed_at is null`) with those columns, newest first.
- Realtime: `postgres_changes` on `public.sightings` (INSERT, UPDATE, DELETE); a row with `closed_at` set or a DELETE removes the pin.
- Rows from the network are validated (Zod) before entering the store; invalid rows are dropped.
Supabase client reads `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`; when missing, the app still shows the map and a clear notice that data is not configured. Data access sits behind an app-owned `SightingsSource` interface so tests use a fake.
T3 (approved plan, L10): one SQL migration in `supabase/migrations/` (repo root) plus the auth UI in `app/`.
- Tables: `profiles` (display name 2–40 chars, created automatically on sign-up from the chosen name or Google's name; everyone reads, each user edits their own); `sightings` (exactly the T2 contract; public location rounded to ~50 m; GiST index on the point; everyone reads, including signed-out visitors; signed-in users create; only the author edits or closes); `sighting_locations` (exact location, only the author reads/writes); `sighting_photos` (everyone reads, the sighting's author writes); `comments` (`parent_id` reply to a comment of the same sighting, one level only; everyone reads, signed-in users write; deleting hides the text instead of removing the row).
- Exact location lives in a separate table so Realtime works under RLS and others only ever receive the rounded location.
- Photos: public-read storage bucket; each user uploads only into their own folder; max 5 MB; WebP or JPEG only.
- `sightings_in_bbox` returns open sightings in the visible area, max 500 (T2 contract).
- Login: Supabase anonymous sign-in with the display name in the profile; Google as an option (the user configures the Google keys in the Supabase dashboard). Captcha (Turnstile) and hourly posting limits are T6.
- Statuses: lost, injured, with_me, rescued ("avistado" dropped).
- Tests of the RLS rules run against a second Supabase project used only for tests; they are skipped when its connection env vars are absent. The user creates both projects and applies the migration.

Status labels (es-AR): lost "Perdido", injured "Herido", with_me "Lo tiene alguien", rescued "Rescatado"; species: dog "Perro", cat "Gato", other "Otro". Pending user approval with the T3 plan.

## Log

- L1 (user, original request): "Necesito una webapp dedicada a ayudar a rescatistas de animales. Para trabajar con esto, vamos a trabajar sobre el repositorio de AlertaAnimal. --- Requerimientos: La app debe permitirle a los usuarios registrar entradas en un mapa, con su ubicacion actual (o ingresando manualmente una direccion) en la que hayan avistado algun animal perdido. Deben poder adjuntar una o mas fotografias que tomen desde la app con la camara (o pueden tambien sumarlas de galeria). El mismo y otros usuarios deben poder agregar comentarios en un hilo de conversacion, y responder a otros mensajes del hilo. El mapa debe estar integrado en la app y mostrar en tiempo real los registros de datos de todos los usarios. Las entradas de animal perdido deben registrarse en una base de datos. Los usuarios deben tener una opcion para registrarse con un nombre para identificarlos, o como opcion extra, con google. La app esta pensada para ser utilizada en la calle, con el celular, asi que debe ser totalmente responsive. --- Inicialmente, dame una propuesta tecnica de como resolverias todo esto. Instala la aplicacion OpenPencil para trabajar e iterar sobre el posible diseño de la pagina y dame los primeros briefs hechos en la app."
- L2 (user): "que propuesta tenes para el mapa integrado en la aplicacion?" → map proposal delivered (S9).
- L3 (user): "me convence la propuesta completa. Avanza con las implementaciones de acuerdo al plan. Utiliza supabase segun la sugerencia. No hay problema con que el ingreso por nombre se pierda, quien utilize la app seguido probablemente se registre. Agrega un modo oscuro para la aplicacion."
- L4 (decision): Drizzle dropped; schema, PostGIS functions and RLS live as Supabase SQL migrations (they are SQL either way, Drizzle would add a layer with no use). No Docker on this machine → no local Supabase; data access is tested through pure modules and checked against the hosted project once the user creates it.
- L5 (decision): user's global rules forbid agent commits; each work unit ends with changed files, test results and a commit message, then waits for the user's commit.
- L6 (evidence T1): typecheck, lint, 12 tests and build pass. Independent verify: S7 pass, S8 pass. Native review lineage review-8239d7eb9431ed6f (package-lock excluded after lens_context_budget_exceeded) blocked: no model configured for the review-risk reviewer (user configuration). The safety policy blocks writing env example files; env vars are documented in app/README.md instead. Light muted text darkened to #56606d for AA contrast on the map area.
- L7 (user): "dame el commit message en ingles para commitear T1 a DV" / "hecho el commit" → commit 08af71a landed on feat/alerta-animal-app (includes design/ and docs/). "continua con T2".
- L8 (user): "cuando necesites configurar la base de datos, avisame para que cree la que vamos a usar".
- L9 (evidence T2): worker implementation; parent found in a real browser that tiles never loaded (maplibre worker URL broken by Vite pre-bundling, and the production build did not emit the worker) → fixed with `?url` import + `setWorkerUrl` (app/src/map/MapView.tsx), regression test app/src/map/worker.test.ts; checked tiles render in dev and in the production build, light and dark. Independent verify: S4, S8, S9 pass; defect setUserData before style load (crash) fixed with isStyleLoaded guard + test. typecheck, lint, 136 tests (`--no-file-parallelism`; parallel run can time out starting workers on this machine) and build pass. Native review not run: the review-risk reviewer still has no model configured. Not verified live: pins/realtime (no database yet, T3).
- L11 (user): "me parecen correctas las dos decisiones. el testeo de correr la query dio Succes. No rows returned. Corre el testeo en power shell por tu cuenta" → author cannot delete sightings (only close); deleted comments become "[comentario eliminado]"; migration applied OK on the test project. Test project credentials are loaded from a git-ignored local file the user creates (Vitest `loadEnv('test', …, 'TEST_SUPABASE_')`), never pasted in chat.
- L13 (evidence T3): storage fix applied on the test project; `npm run test:db` 28/28. On the main project the initial migration was already present (re-run stopped at "relation profiles already exists", nothing duplicated) and the storage fix applied OK; the app loads `sightings_in_bbox` with 200, shows "En vivo", and name sign-in creates the session (avatar, name, Salir) and signs out. typecheck, lint, 178 app tests, build pass. Not verified: Google sign-in (provider not configured), Realtime payloads under RLS with real inserts (T4 creates sightings).
- L12 (evidence T3): `npm run test:db` 24/24 against the test project (after forcing the node test environment: jsdom Blob hung storage uploads). Independent verify: S5, S6 pass, no blockers. Added plan-hardening DB tests; one failed against the real project: the author could not remove their own photo (storage.remove() needs a SELECT policy) → fix in `supabase/migrations/20261216100000_storage_owner_select.sql`, pending apply on the test project. `npm test` now excludes src/db (only `npm run test:db` hits the database). Carried to T4: reverse geocoding must use the rounded coordinates (a public street number would reveal the exact spot) and photos must be re-encoded to strip EXIF GPS. Carried to T6: closed_at chosen by the client, MIME checked only by declared Content-Type, abuse limits, disable the Email provider if unused.
- L10 (user): "hecho el commit de T2. Apruebo el t3" → T2 commit 1d5d562; T3 plan approved as presented (tables, RLS, rounded location, photos bucket, anonymous + Google login, four statuses, separate test project).
