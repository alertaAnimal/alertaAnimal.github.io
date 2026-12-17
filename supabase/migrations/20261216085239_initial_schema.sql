-- AlertaAnimal initial schema (Supabase Postgres + PostGIS).
-- Data contract with the app: odd/tasks/alerta-animal-app.md (T2 and T3 paragraphs).
--
-- Security model, in short:
--   * Every table has Row Level Security ON. Policies say WHICH ROWS a role can touch;
--     table/column GRANTs say WHAT it can do. Both must allow an operation.
--   * Supabase grants ALL on new public tables to anon/authenticated by default, so every
--     table starts with `revoke all ... from anon, authenticated` and re-grants only what
--     the app needs (column-level where a user may edit only some columns).
--   * "Anonymous sign-in" users have the Postgres role `authenticated` (with the JWT claim
--     is_anonymous = true), so policies "to authenticated" cover name-only accounts too.
--   * Functions created here are SECURITY INVOKER unless stated; the SECURITY DEFINER ones
--     pin `search_path = ''` and schema-qualify everything, so nobody can shadow objects.
--   * Exact coordinates never live in `sightings` (readable by everyone, and streamed by
--     Realtime). They live in `sighting_locations`, readable only by the sighting's author.

-- ---------------------------------------------------------------------------
-- Extensions
-- ---------------------------------------------------------------------------

create extension if not exists postgis with schema extensions;

-- ---------------------------------------------------------------------------
-- profiles: public display name, one row per auth user
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  -- Stored already trimmed (the trigger trims; a client update must send it trimmed):
  -- this also bounds the total length, which a "length after trim" check would not.
  display_name text not null
    check (display_name = btrim(display_name) and char_length(display_name) between 2 and 40),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Display names are public (shown next to sightings and comments).
create policy "profiles are public"
  on public.profiles for select
  to anon, authenticated
  using (true);

-- Each user edits only their own profile. No insert (the trigger below creates it) and no delete
-- (it goes away with the auth user, via cascade).
create policy "users update their own profile"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to anon, authenticated;
grant update (display_name) on table public.profiles to authenticated;

-- Creates the profile when an auth user is created. SECURITY DEFINER because the new user has
-- no INSERT right on profiles. Name: chosen name (anonymous sign-in sends `display_name`), else
-- Google's `full_name` / `name`, else 'Rescatista'. Trimmed and cut to 40. Never raises on a
-- bad name: a failing trigger would make sign-up impossible, so we fall back instead.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  chosen text;
begin
  chosen := btrim(left(btrim(coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
    'Rescatista'
  )), 40));

  if char_length(chosen) < 2 then
    chosen := 'Rescatista';
  end if;

  insert into public.profiles (id, display_name) values (new.id, chosen);
  return new;
end;
$$;

-- Trigger functions are never called through the API; do not leave them executable by clients.
revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- sightings: public data, coordinates rounded to ~50 m (T2 contract columns + geom)
-- ---------------------------------------------------------------------------

create table public.sightings (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  species text not null check (species in ('dog', 'cat', 'other')),
  status text not null check (status in ('lost', 'injured', 'with_me', 'rescued')),
  description text not null
    check (char_length(btrim(description)) >= 1 and char_length(description) <= 1000),
  address text check (address is null or char_length(address) <= 200),
  -- Already rounded to 0.0005 degrees (~50 m) by create_sighting().
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz,
  -- Derived from lng/lat, so it can never disagree with them and clients cannot write it.
  geom extensions.geometry(Point, 4326)
    generated always as (extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)) stored
);

create index sightings_geom_gix on public.sightings using gist (geom);
create index sightings_created_at_idx on public.sightings (created_at desc);
create index sightings_author_id_idx on public.sightings (author_id);

alter table public.sightings enable row level security;

-- Everyone reads, signed-out visitors included. Closed rows stay readable so Realtime can tell
-- clients that a sighting was closed.
create policy "sightings are public"
  on public.sightings for select
  to anon, authenticated
  using (true);

-- Only the author edits or closes. There is deliberately NO insert policy and NO delete
-- policy: rows are created through create_sighting() and leave the map by being closed.
create policy "authors update their sightings"
  on public.sightings for update
  to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));

revoke all on table public.sightings from anon, authenticated;
grant select on table public.sightings to anon, authenticated;
-- Column-level: an author cannot move a sighting (lat/lng), change its owner or its timestamps.
grant update (status, description, closed_at) on table public.sightings to authenticated;

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.set_updated_at() from public, anon, authenticated;

create trigger sightings_set_updated_at
  before update on public.sightings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- sighting_locations: exact coordinates, visible only to the sighting's author
-- ---------------------------------------------------------------------------

create table public.sighting_locations (
  sighting_id uuid primary key references public.sightings (id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180)
);

alter table public.sighting_locations enable row level security;

create policy "authors read their exact location"
  on public.sighting_locations for select
  to authenticated
  using (
    exists (
      select 1
      from public.sightings s
      where s.id = sighting_locations.sighting_id
        and s.author_id = (select auth.uid())
    )
  );

-- Clients get SELECT only (signed-out visitors get nothing). Rows are written by create_sighting().
revoke all on table public.sighting_locations from anon, authenticated;
grant select on table public.sighting_locations to authenticated;

-- ---------------------------------------------------------------------------
-- create_sighting(): the only way to create a sighting
-- ---------------------------------------------------------------------------

-- SECURITY DEFINER because clients cannot insert into sightings / sighting_locations. It runs as
-- the function owner, so it re-checks everything itself: signed in, valid input, and the author
-- is always auth.uid() (the caller cannot choose it).
create function public.create_sighting(
  species text,
  status text,
  description text,
  address text,
  lat double precision,
  lng double precision
)
returns public.sightings
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_variable
declare
  uid uuid := auth.uid();
  clean_description text := btrim(description);
  clean_address text := nullif(btrim(address), '');
  created public.sightings;
begin
  if uid is null then
    raise exception 'sign in to report a sighting' using errcode = '42501';
  end if;
  if species is null or species not in ('dog', 'cat', 'other') then
    raise exception 'invalid species' using errcode = '22023';
  end if;
  if status is null or status not in ('lost', 'injured', 'with_me', 'rescued') then
    raise exception 'invalid status' using errcode = '22023';
  end if;
  if clean_description is null or char_length(clean_description) not between 1 and 1000 then
    raise exception 'description must have 1 to 1000 characters' using errcode = '22023';
  end if;
  if clean_address is not null and char_length(clean_address) > 200 then
    raise exception 'address must have at most 200 characters' using errcode = '22023';
  end if;
  -- NaN and infinity fail these comparisons too.
  if lat is null or lng is null or not (lat between -90 and 90) or not (lng between -180 and 180) then
    raise exception 'invalid coordinates' using errcode = '22023';
  end if;

  -- Public location: snapped to a 0.0005 degree grid (~55 m north-south). numeric avoids float
  -- noise such as -34.6035000000001. Multiples of 0.0005 stay inside the +-90 / +-180 ranges.
  insert into public.sightings (author_id, species, status, description, address, lat, lng)
  values (
    uid,
    species,
    status,
    clean_description,
    clean_address,
    (round(lat::numeric / 0.0005) * 0.0005)::double precision,
    (round(lng::numeric / 0.0005) * 0.0005)::double precision
  )
  returning * into created;

  insert into public.sighting_locations (sighting_id, lat, lng)
  values (created.id, lat, lng);

  return created;
end;
$$;

-- Signed-out visitors cannot create anything. (Anonymous sign-in users are `authenticated`.)
revoke all on function public.create_sighting(text, text, text, text, double precision, double precision)
  from public, anon;
grant execute on function public.create_sighting(text, text, text, text, double precision, double precision)
  to authenticated;

-- ---------------------------------------------------------------------------
-- sightings_in_bbox(): open sightings in the visible map area (T2 contract)
-- ---------------------------------------------------------------------------

-- SECURITY INVOKER: it reads through the caller's RLS, so it can never show more than a plain
-- select would. Uses the GiST index on geom. At most 500 rows, newest first.
create function public.sightings_in_bbox(
  min_lng double precision,
  min_lat double precision,
  max_lng double precision,
  max_lat double precision,
  max_rows int default 500
)
returns setof public.sightings
language sql
stable
security invoker
set search_path = ''
as $$
  select s.*
  from public.sightings s
  where s.closed_at is null
    and extensions.st_intersects(s.geom, extensions.st_makeenvelope(min_lng, min_lat, max_lng, max_lat, 4326))
  order by s.created_at desc, s.id
  limit greatest(least(coalesce(max_rows, 500), 500), 0)
$$;

revoke all on function public.sightings_in_bbox(double precision, double precision, double precision, double precision, int)
  from public;
grant execute on function public.sightings_in_bbox(double precision, double precision, double precision, double precision, int)
  to anon, authenticated;

-- ---------------------------------------------------------------------------
-- sighting_photos: rows that point to files in the `sighting-photos` bucket
-- ---------------------------------------------------------------------------

create table public.sighting_photos (
  id uuid primary key default gen_random_uuid(),
  sighting_id uuid not null references public.sightings (id) on delete cascade,
  -- No `.` / `..` segments, so a path cannot climb out of the user's folder by name.
  storage_path text not null unique
    check (char_length(storage_path) between 1 and 300 and storage_path !~ '(^|/)\.{1,2}(/|$)'),
  position smallint not null default 0 check ("position" >= 0),
  created_at timestamptz not null default now()
);

create index sighting_photos_sighting_id_idx on public.sighting_photos (sighting_id);

alter table public.sighting_photos enable row level security;

create policy "photos are public"
  on public.sighting_photos for select
  to anon, authenticated
  using (true);

-- Only the sighting's author adds photos, and only paths inside their own folder
-- (`<user id>/...`, the same rule the storage policies enforce on the files themselves).
create policy "authors add photos to their sightings"
  on public.sighting_photos for insert
  to authenticated
  with check (
    split_part(storage_path, '/', 1) = (select auth.uid())::text
    and char_length(storage_path) > char_length((select auth.uid())::text) + 1
    and exists (
      select 1
      from public.sightings s
      where s.id = sighting_photos.sighting_id
        and s.author_id = (select auth.uid())
    )
  );

create policy "authors delete photos of their sightings"
  on public.sighting_photos for delete
  to authenticated
  using (
    split_part(storage_path, '/', 1) = (select auth.uid())::text
    and exists (
      select 1
      from public.sightings s
      where s.id = sighting_photos.sighting_id
        and s.author_id = (select auth.uid())
    )
  );

-- No update: a photo is added or removed, never edited.
revoke all on table public.sighting_photos from anon, authenticated;
grant select on table public.sighting_photos to anon, authenticated;
grant insert (sighting_id, storage_path, position) on table public.sighting_photos to authenticated;
grant delete on table public.sighting_photos to authenticated;

-- ---------------------------------------------------------------------------
-- comments: thread with one level of replies
-- ---------------------------------------------------------------------------

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  sighting_id uuid not null references public.sightings (id) on delete cascade,
  -- Cascade so deleting an account (auth.users -> profiles) is not blocked by its comments.
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  parent_id uuid references public.comments (id) on delete cascade,
  body text not null check (char_length(btrim(body)) >= 1 and char_length(body) <= 1000),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index comments_sighting_id_created_at_idx on public.comments (sighting_id, created_at);
create index comments_parent_id_idx on public.comments (parent_id);
create index comments_author_id_idx on public.comments (author_id);

alter table public.comments enable row level security;

create policy "comments are public"
  on public.comments for select
  to anon, authenticated
  using (true);

-- Signed-in users (name-only accounts included) comment as themselves.
create policy "users comment as themselves"
  on public.comments for insert
  to authenticated
  with check (author_id = (select auth.uid()));

-- The author edits the text or soft-deletes. There is no delete policy or grant: rows only
-- disappear with their sighting or account.
create policy "authors update their comments"
  on public.comments for update
  to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));

revoke all on table public.comments from anon, authenticated;
grant select on table public.comments to anon, authenticated;
grant insert (sighting_id, author_id, parent_id, body) on table public.comments to authenticated;
-- Column-level: an author cannot move a comment to another sighting/thread or change its owner.
grant update (body, deleted_at) on table public.comments to authenticated;

-- A reply must belong to the same sighting as its parent, and the parent must be a top-level
-- comment (one level only). Runs as the caller, who can read every comment.
create function public.comments_check_parent()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  parent public.comments;
begin
  if new.parent_id is null then
    return new;
  end if;

  select * into parent from public.comments c where c.id = new.parent_id;

  if not found or parent.sighting_id <> new.sighting_id then
    raise exception 'a reply must belong to the same sighting as its parent comment'
      using errcode = '23514';
  end if;
  if parent.parent_id is not null then
    raise exception 'replies are limited to one level' using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function public.comments_check_parent() from public, anon, authenticated;

create trigger comments_check_parent
  before insert on public.comments
  for each row execute function public.comments_check_parent();

-- Soft delete. SELECT is public, so merely flagging deleted_at would leave the text readable
-- through the API. When a comment is deleted the text is overwritten with a placeholder (the
-- original is gone) and the timestamp is set by the server. A deleted comment is final.
create function public.comments_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.deleted_at is not null then
    raise exception 'a deleted comment cannot be changed' using errcode = '42501';
  end if;
  if new.deleted_at is not null then
    new.deleted_at := now();
    new.body := '[comentario eliminado]';
  end if;
  return new;
end;
$$;

revoke all on function public.comments_before_update() from public, anon, authenticated;

create trigger comments_before_update
  before update on public.comments
  for each row execute function public.comments_before_update();

-- ---------------------------------------------------------------------------
-- Storage: public-read bucket for photos
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sighting-photos', 'sighting-photos', true, 5242880, array['image/webp', 'image/jpeg']);

-- "public" bucket: files are served by URL without going through these policies, which is the
-- intended read access. There is no select/update policy, so nobody can list the bucket or
-- overwrite files through the API. Upload and delete are limited to the user's own folder:
-- the first path segment must be their user id (anonymous users are `authenticated`).
create policy "users upload photos to their own folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'sighting-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "users delete photos from their own folder"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'sighting-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------

-- Realtime applies each subscriber's RLS: everyone receives sightings and comments (public
-- select policies) and sighting_locations is not published, so exact coordinates never stream.
alter publication supabase_realtime add table public.sightings, public.comments;
