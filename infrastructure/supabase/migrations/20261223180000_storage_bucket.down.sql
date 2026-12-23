-- Rollback for 20261223180000_storage_bucket.
--
-- The bucket is removed only when it is empty: a rollback must not delete customer
-- documents. If objects remain, the bucket stays and only the policies go.

do $$
begin
  if not exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    return;
  end if;

  drop policy if exists techmap_documents_select on storage.objects;
  drop policy if exists techmap_documents_insert on storage.objects;

  delete from storage.buckets b
   where b.id = 'asset-documents'
     and not exists (select 1 from storage.objects o where o.bucket_id = b.id);
end;
$$;
