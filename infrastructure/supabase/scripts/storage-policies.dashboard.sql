-- Storage policies for the document bucket.
--
-- Apply this through the Supabase dashboard: Storage, Policies, on the
-- `asset-documents` bucket, "New policy" in the SQL editor it offers, pasting each
-- block below. It cannot be applied by an ordinary SQL connection, including the
-- SQL editor and the migration runner: `storage.objects` is owned by
-- `supabase_storage_admin`, and creating a policy on it from any other role fails
-- with 42501 "must be owner of table objects".
--
-- Why they matter: Supabase enables row level security on storage.objects and grants
-- the client roles access to it, so without these two policies every client request
-- against the bucket is denied. The API uploads with the service role, which bypasses
-- RLS; these policies are what keeps a signed-in member inside their own tenant.
--
-- The API writes every object as `<tenant_id>/<document_id>` and nothing else, so the
-- first path segment is the tenant. `public.current_tenant_id()` reads the same
-- verified claim the table policies use.
--
-- Both statements are idempotent: drop first, then create.

-- Read: a member sees only objects under their own tenant prefix.
drop policy if exists techmap_documents_select on storage.objects;
create policy techmap_documents_select on storage.objects
  for select to authenticated
  using (bucket_id = 'asset-documents' and split_part(name, '/', 1) = public.current_tenant_id()::text);

-- Write: a member may upload only inside their own tenant prefix.
drop policy if exists techmap_documents_insert on storage.objects;
create policy techmap_documents_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'asset-documents' and split_part(name, '/', 1) = public.current_tenant_id()::text);

-- Check: both should be present. Readable by any role, because pg_policies is a
-- catalog view.
select policyname, cmd
  from pg_policies
 where schemaname = 'storage' and tablename = 'objects'
   and policyname like 'techmap_documents_%'
 order by policyname;
