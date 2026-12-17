-- Storage removals need a SELECT policy as well as DELETE: without it, storage.remove()
-- succeeds with an empty result and the file stays publicly reachable by URL.
-- Public reads keep going through the public bucket URL; this only lets signed-in
-- users list/select objects inside their own folder (needed for remove()).
-- Checked by app/src/db/rls.test.ts ("lets the author remove their own file ...").
create policy "sighting photos: owner selects own folder"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'sighting-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
