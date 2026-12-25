-- The document storage bucket.
--
-- Scope, and why it is only this: `storage.objects` is owned by
-- `supabase_storage_admin`, so an ordinary SQL connection (including the SQL editor,
-- which runs as `postgres`) cannot create policies on it or enable RLS there: both
-- fail with 42501 "must be owner of table objects". What such a connection *can* do
-- is insert into `storage.buckets`, which is what this migration does.
--
-- The two storage policies therefore live in
-- `infrastructure/supabase/scripts/storage-policies.dashboard.sql` and are applied
-- through the dashboard's storage policy editor, which is the supported path. They
-- are not optional: without them a signed-in member cannot read or write a single
-- object. `npm run db:verify` checks that both policies exist, so a forgotten
-- dashboard step is caught rather than assumed.
--
-- The API's constants are the source of truth for the limits. `DOCUMENT_MAX_BYTES`
-- in packages/contracts is 26214400, which is 25 MiB, not 25 MB (25000000): the API
-- measures bytes and its message says MiB, so a decimal limit would silently refuse
-- the last 1.2 MB of what the API accepts. `DOCUMENT_ALLOWED_MIME_TYPES` lists the
-- eight types below. Change the contract first, then this file, then redeploy the API;
-- the migration suite compares the two and fails if they drift.
--
-- Idempotent: the bucket is upserted on its id. Guarded so it is a no-op in an
-- environment without the storage schema.

do $$
begin
  if not exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    raise notice 'storage schema not present: skipping bucket setup';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values (
    'asset-documents',
    'asset-documents',
    false,
    26214400,
    array[
          'application/pdf',
      'image/png',
      'image/jpeg',
      'image/webp',
      'text/plain',
      'text/csv',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ]
  )
  on conflict (id) do update
    set public = false,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;
end;
$$;
