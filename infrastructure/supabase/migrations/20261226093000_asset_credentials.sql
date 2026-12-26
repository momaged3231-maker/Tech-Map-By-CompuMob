-- Device credentials, so a technician can open a camera or recorder from the app.
--
-- What this table holds: a username in clear, and the secret only as AES-256-GCM
-- ciphertext. The key is never here: it comes from the API environment
-- (TECHMAP_CREDENTIAL_KEYS) and each row records the key version that encrypted it,
-- so a rotation re-encrypts row by row instead of rewriting the table.
--
-- The ciphertext is bound to the tenant and the asset as additional authenticated
-- data, so a row copied to another tenant or another asset fails to decrypt there
-- rather than quietly working.
--
-- This is the one table in the schema with a DELETE grant, and the one place the
-- D-15a "no permanent purge" rule is deliberately broken: a credential a person
-- asked to remove must actually be gone, not flagged. The asset foreign key
-- cascades, so removing an asset removes its credentials with it.

create table asset_credentials (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  asset_id uuid not null,
  label text not null check (length(btrim(label)) between 1 and 80),
  username text not null check (length(btrim(username)) between 1 and 200),
  -- GCM output is the secret plus a 16-byte tag, so 17 is the smallest real value.
  ciphertext bytea not null check (octet_length(ciphertext) between 17 and 4096),
  -- 96-bit nonce, the length AES-GCM is defined for.
  nonce bytea not null check (octet_length(nonce) = 12),
  key_version integer not null check (key_version >= 1),
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references users (id) on delete set null,
  updated_at timestamptz not null default now(),
  last_revealed_at timestamptz,
  last_revealed_by uuid references users (id) on delete set null,
  constraint asset_credentials_asset_fkey foreign key (asset_id, tenant_id)
    references assets (id, tenant_id) on delete cascade,
  constraint asset_credentials_id_tenant_key unique (id, tenant_id),
  constraint asset_credentials_asset_label_key unique (asset_id, label)
);

create index asset_credentials_tenant_asset_idx on asset_credentials (tenant_id, asset_id);

create trigger asset_credentials_set_updated_at before update on asset_credentials
  for each row execute function set_updated_at();

alter table asset_credentials enable row level security;

-- Supabase grants ALL on a new public table by default; remove that before granting
-- exactly what the API uses. Delete is granted here on purpose (see the header).
revoke all on asset_credentials from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on asset_credentials from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on asset_credentials from authenticated';
  end if;
end;
$$;

create policy asset_credentials_select_tenant on asset_credentials
  for select to authenticated using (tenant_id = current_tenant_id());
create policy asset_credentials_insert_tenant on asset_credentials
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy asset_credentials_update_tenant on asset_credentials
  for update to authenticated using (tenant_id = current_tenant_id())
  with check (tenant_id = current_tenant_id());
create policy asset_credentials_delete_tenant on asset_credentials
  for delete to authenticated using (tenant_id = current_tenant_id());

grant select, insert, update, delete on asset_credentials to authenticated;
