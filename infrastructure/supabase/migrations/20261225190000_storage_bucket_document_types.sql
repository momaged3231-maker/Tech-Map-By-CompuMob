-- Widen the document bucket to the types the API now accepts.
--
-- Why a second migration: 20261223180000 already ran on the live project, and a
-- migration that has run is never re-run. Editing it would only help a fresh
-- database, so the live bucket is widened here instead. Both files must agree with
-- DOCUMENT_ALLOWED_MIME_TYPES in packages/contracts; `npm run db:verify` compares the
-- bucket to the contract and fails when they drift.
--
-- The added types are the ones a site handover actually arrives as: a delivery note
-- in DOCX, a cable schedule in XLSX, a plain text note, a CSV export. Idempotent: the
-- bucket is upserted on its id. Guarded so it is a no-op without the storage schema.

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
