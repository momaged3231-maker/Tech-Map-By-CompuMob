-- Apply the document storage bucket to a live Supabase project.
--
-- Paste this whole file into the Supabase SQL editor, signed in as the project
-- owner, for the project that the API uses. It is idempotent: run it twice and the
-- second run changes nothing.
--
-- Why it is not just a migration: the bucket lives in the `storage` schema, which
-- the migration runner's role does not own, so this is the owner path, exactly like
-- the grant migrations.

-- 1. Bucket. public = false, 25 MiB (26214400 bytes, the same binary number the API
--    default uses), and the four types the API allowlist lists.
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

-- 2. Policies. Without them storage.objects denies every client request, because
--    Supabase enables RLS on it and grants the client roles access.
alter table storage.objects enable row level security;

drop policy if exists techmap_documents_select on storage.objects;
drop policy if exists techmap_documents_insert on storage.objects;

create policy techmap_documents_select on storage.objects
  for select to authenticated
  using (bucket_id = 'asset-documents' and split_part(name, '/', 1) = public.current_tenant_id()::text);

create policy techmap_documents_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'asset-documents' and split_part(name, '/', 1) = public.current_tenant_id()::text);

-- 3. Checks. Every row should read PASS.
select 'bucket exists' as check,
       case when count(*) = 1 then 'PASS' else 'FAIL' end as result,
       coalesce(max(id), 'missing') as detail
  from storage.buckets where id = 'asset-documents'
union all
select 'bucket is private',
       case when bool_and(not public) then 'PASS' else 'FAIL' end,
       coalesce(max(public::text), 'missing')
  from storage.buckets where id = 'asset-documents'
union all
select 'size limit is 26214400',
       case when bool_and(file_size_limit = 26214400) then 'PASS' else 'FAIL' end,
       coalesce(max(file_size_limit::text), 'missing')
  from storage.buckets where id = 'asset-documents'
union all
select 'mime list matches the API allowlist',
       case when bool_and(allowed_mime_types @> array['application/pdf','image/png','image/jpeg','image/webp']
                          and array_length(allowed_mime_types, 1) = 4) then 'PASS' else 'FAIL' end,
       coalesce(max(array_to_string(allowed_mime_types, ',')), 'missing')
  from storage.buckets where id = 'asset-documents'
union all
select 'two storage policies exist',
       case when count(*) = 2 then 'PASS' else 'FAIL' end,
       coalesce(string_agg(policyname, ', '), 'missing')
  from pg_policies where schemaname = 'storage' and tablename = 'objects'
   and policyname like 'techmap_documents_%';

-- 4. Behavioural probe, rolled back: a tenant may write inside its own prefix and
--    not outside it. Replace the tenant id with a real one from `tenants` if the
--    project has any; the policy only compares strings.
begin;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub', '00000000-0000-0000-0000-000000000001',
    'tenant_id', (select id::text from tenants order by created_at limit 1),
    'role', 'authenticated',
    'aal', 'aal2'
  )::text,
  true
);

-- Expected: INSERT 0 1
insert into storage.objects (bucket_id, name)
values ('asset-documents', (select id::text from tenants order by created_at limit 1) || '/probe-document');

-- Expected: ERROR row-level security policy
savepoint before_cross_tenant;
insert into storage.objects (bucket_id, name)
values ('asset-documents', '00000000-0000-0000-0000-0000000000ff/probe-document');
rollback to savepoint before_cross_tenant;

rollback;
