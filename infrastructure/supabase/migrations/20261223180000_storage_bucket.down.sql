-- Rollback for 20261223180000_storage_bucket.
--
-- The bucket is removed only when it is empty: a rollback must not delete customer
-- documents. The storage policies belong to the storage owner, so this file tries to
-- drop them and says so rather than failing when it cannot.

do $$
begin
  if not exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    return;
  end if;

  begin
    drop policy if exists techmap_documents_select on storage.objects;
    drop policy if exists techmap_documents_insert on storage.objects;
  exception
    when insufficient_privilege then
      raise notice 'storage policies are owned by supabase_storage_admin: remove them in the dashboard';
  end;

  delete from storage.buckets b
   where b.id = 'asset-documents'
     and not exists (select 1 from storage.objects o where o.bucket_id = b.id);
end;
$$;
