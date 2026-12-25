-- Apply the document storage bucket to a live Supabase project.
--
-- Paste this file into the Supabase SQL editor, signed in as the project owner. It is
-- idempotent: a second run changes nothing.
--
-- The bucket only. The two storage policies are a separate step and cannot be run
-- here: storage.objects is owned by supabase_storage_admin, and creating a policy on
-- it as postgres fails with 42501 "must be owner of table objects". Apply those
-- through the dashboard, from infrastructure/supabase/scripts/storage-policies.dashboard.sql.
-- Until they exist, uploads and downloads through the storage API are denied.

-- 1. Bucket. public = false, 25 MiB (26214400 bytes, the same binary number the API
--    default uses), and the eight types the API allowlist lists.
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

-- 2. Checks. Every row should read PASS. The last one reads the catalog, so it works
--    from this connection; the first four read storage.buckets, which this role can
--    do, and would say "cannot read" if it could not.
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
select 'two storage policies exist (dashboard step)',
       case when count(*) = 2 then 'PASS' else 'FAIL' end,
       coalesce(string_agg(policyname, ', '), 'missing')
  from pg_policies where schemaname = 'storage' and tablename = 'objects'
   and policyname like 'techmap_documents_%';

-- 3. Behavioural probe, rolled back: with the policies in place, a member can write
--    inside their own tenant prefix and not outside it. Run this after the dashboard
--    step; before it, both statements are refused.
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
