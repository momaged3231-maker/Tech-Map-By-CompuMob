-- Reversal: put the bucket back to the four types the API accepted before this change.
--
-- A file already stored with one of the added types stays readable: the bucket's
-- allowed_mime_types governs new uploads, not what is already there.

do $$
begin
  if not exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    raise notice 'storage schema not present: skipping bucket setup';
    return;
  end if;

  update storage.buckets
     set allowed_mime_types = array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
   where id = 'asset-documents';
end;
$$;
