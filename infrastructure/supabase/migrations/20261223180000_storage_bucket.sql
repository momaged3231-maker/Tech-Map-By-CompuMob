-- Storage bucket for documents, and the access rules that go with it.
--
-- The bucket is created here rather than by hand so a fresh environment is
-- reproducible from the migrations. The API's own default is the source of truth
-- for both limits: `DOCUMENT_MAX_BYTES` defaults to 26214400 in
-- packages/contracts, and `DOCUMENT_ALLOWED_MIME_TYPES` defaults to the four types
-- below. Change them in packages/contracts first, then here, then redeploy the API;
-- `GET /api/v1/documents/storage-policy` prints what the API is enforcing so the
-- two can be compared without reading code.
--
-- 26214400 bytes is 25 MiB, not 25 MB (25000000). The API measures bytes and its
-- message says MiB, so the bucket uses the same binary number; a decimal limit
-- would silently refuse the last 1.2 MB of what the API accepts.
--
-- Supabase enables RLS on storage.objects by default and grants the client roles
-- access to it, so without these policies every upload fails with a permission
-- error rather than a clear refusal. The API uploads with the service role, which
-- bypasses RLS; the policies exist so a signed-in member using their own token can
-- only read or write inside their tenant's prefix.
--
-- Idempotent: the bucket is upserted, the policies are dropped and recreated.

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
    array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
  )
  on conflict (id) do update
    set public = false,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

  alter table storage.objects enable row level security;

  drop policy if exists techmap_documents_select on storage.objects;
  drop policy if exists techmap_documents_insert on storage.objects;

  -- The first path segment is the tenant id; the API writes every object as
  -- `<tenant_id>/<document_id>` and nothing else.
  create policy techmap_documents_select on storage.objects
    for select to authenticated
    using (bucket_id = 'asset-documents' and split_part(name, '/', 1) = public.current_tenant_id()::text);

  create policy techmap_documents_insert on storage.objects
    for insert to authenticated
    with check (bucket_id = 'asset-documents' and split_part(name, '/', 1) = public.current_tenant_id()::text);
end;
$$;
