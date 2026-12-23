-- Phase 2 slice B: assets, their network interfaces and the addresses on them.
--
-- Derived from 04-DATA_MODEL.md (assets, asset_interfaces, ip_addresses) and the
-- decisions this slice had to settle: D-04 (asset tags), D-06 (address storage)
-- and D-07 (assignment history). They are recorded, with the alternatives that
-- were rejected, in Documentation/Review/Phase-2-Domain/ADR_SLICE_B_INVENTORY.md.
--
-- ADR-0006 is expressed structurally here rather than left to discipline:
--   * every row carries `provenance` (documented, observed or simulated), so a
--     collected fact and a typed fact are never the same kind of fact;
--   * a tenant request may only write `documented` rows, so the API cannot
--     present an observation as documentation or the other way round;
--   * there is no reachability column at all. An address is documentation that an
--     interface is configured with it, and nothing in this schema says the device
--     is up. Status is a lifecycle state, not a liveness one.
--
-- No DELETE grant on any table (D-15a). Transaction control belongs to the caller.

create sequence if not exists asset_tag_seq as bigint start 1;

create table manufacturers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  name text not null check (length(btrim(name)) > 0),
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint manufacturers_id_tenant_key unique (id, tenant_id)
);
create unique index manufacturers_tenant_name_key on manufacturers (tenant_id, lower(name));

create table device_models (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  manufacturer_id uuid not null,
  name text not null check (length(btrim(name)) > 0),
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint device_models_manufacturer_fkey
    foreign key (manufacturer_id, tenant_id) references manufacturers (id, tenant_id) on delete restrict,
  constraint device_models_id_manufacturer_tenant_key unique (id, manufacturer_id, tenant_id)
);
create unique index device_models_name_key on device_models (manufacturer_id, lower(name));

create table assets (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  site_id uuid not null,
  -- D-04: allocated by the database, never by the caller, and immutable after
  -- insert. The sequence never hands out a value twice, so a tag is never reused.
  asset_tag text not null default ('TM-' || lpad(nextval('asset_tag_seq')::text, 6, '0')),
  name text not null check (length(btrim(name)) > 0),
  status text not null default 'planned'
    check (status in ('planned', 'active', 'maintenance', 'retired')),
  provenance text not null default 'documented'
    check (provenance in ('documented', 'observed', 'simulated')),
  manufacturer_id uuid,
  model_id uuid,
  serial_number text,
  notes text,
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint assets_site_fkey
    foreign key (site_id, tenant_id) references sites (id, tenant_id) on delete restrict,
  constraint assets_model_fkey
    foreign key (model_id, manufacturer_id, tenant_id)
    references device_models (id, manufacturer_id, tenant_id) on delete restrict,
  constraint assets_model_needs_manufacturer check (model_id is null or manufacturer_id is not null),
  constraint assets_tag_key unique (asset_tag),
  constraint assets_tag_format check (asset_tag ~ '^TM-[0-9]{6,}$'),
  constraint assets_id_tenant_key unique (id, tenant_id)
);
create index assets_tenant_site_idx on assets (tenant_id, site_id, created_at desc);

create table network_interfaces (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  asset_id uuid not null,
  name text not null check (length(btrim(name)) > 0),
  mac_address text check (mac_address is null or mac_address ~ '^[0-9a-f]{2}(:[0-9a-f]{2}){5}$'),
  kind text not null default 'ethernet'
    check (kind in ('ethernet', 'wifi', 'virtual', 'other')),
  provenance text not null default 'documented'
    check (provenance in ('documented', 'observed', 'simulated')),
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint network_interfaces_asset_fkey
    foreign key (asset_id, tenant_id) references assets (id, tenant_id) on delete restrict,
  constraint network_interfaces_id_tenant_key unique (id, tenant_id),
  constraint network_interfaces_asset_name_key unique (asset_id, name)
);
create index network_interfaces_tenant_asset_idx on network_interfaces (tenant_id, asset_id);

-- D-06: `inet` does the validation and carries the family, so a v4 and a v6
-- address are stored the same way and neither needs a second column.
-- D-07: one row per current assignment. History is deliberately not modelled yet.
create table interface_addresses (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  interface_id uuid not null,
  address inet not null,
  is_primary boolean not null default false,
  provenance text not null default 'documented'
    check (provenance in ('documented', 'observed', 'simulated')),
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint interface_addresses_interface_fkey
    foreign key (interface_id, tenant_id) references network_interfaces (id, tenant_id) on delete restrict,
  constraint interface_addresses_interface_address_key unique (interface_id, address)
);
create index interface_addresses_tenant_interface_idx on interface_addresses (tenant_id, interface_id);

/** A tenant request records documentation only. Observation comes from a collector. */
create or replace function provenance_guard() returns trigger
language plpgsql
as $$
begin
  if new.provenance <> 'documented' and current_user = 'authenticated' then
    raise exception 'a tenant request may only record documented facts' using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace function assets_tag_immutable() returns trigger
language plpgsql
as $$
begin
  if new.asset_tag <> old.asset_tag then
    raise exception 'asset tag is immutable' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger assets_tag_immutable before update on assets
  for each row execute function assets_tag_immutable();
create trigger assets_provenance_guard before insert or update on assets
  for each row execute function provenance_guard();
create trigger network_interfaces_provenance_guard before insert or update on network_interfaces
  for each row execute function provenance_guard();
create trigger interface_addresses_provenance_guard before insert or update on interface_addresses
  for each row execute function provenance_guard();

create trigger manufacturers_set_updated_at before update on manufacturers
  for each row execute function set_updated_at();
create trigger device_models_set_updated_at before update on device_models
  for each row execute function set_updated_at();
create trigger assets_set_updated_at before update on assets
  for each row execute function set_updated_at();
create trigger network_interfaces_set_updated_at before update on network_interfaces
  for each row execute function set_updated_at();
create trigger interface_addresses_set_updated_at before update on interface_addresses
  for each row execute function set_updated_at();

alter table manufacturers enable row level security;
alter table device_models enable row level security;
alter table assets enable row level security;
alter table network_interfaces enable row level security;
alter table interface_addresses enable row level security;

-- Supabase grants ALL on new tables by default; remove it before granting exactly
-- what the API uses (same tightening as 20261223100000_tighten_grants.sql).
revoke all on manufacturers, device_models, assets, network_interfaces, interface_addresses from public;
revoke all on sequence asset_tag_seq from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on manufacturers, device_models, assets, network_interfaces, interface_addresses from anon';
    execute 'revoke all on sequence asset_tag_seq from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on manufacturers, device_models, assets, network_interfaces, interface_addresses from authenticated';
    execute 'revoke all on sequence asset_tag_seq from authenticated';
  end if;
end;
$$;

create policy manufacturers_select_tenant on manufacturers
  for select to authenticated using (tenant_id = current_tenant_id());
create policy manufacturers_insert_tenant on manufacturers
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy manufacturers_update_tenant on manufacturers
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

create policy device_models_select_tenant on device_models
  for select to authenticated using (tenant_id = current_tenant_id());
create policy device_models_insert_tenant on device_models
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy device_models_update_tenant on device_models
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

create policy assets_select_tenant on assets
  for select to authenticated using (tenant_id = current_tenant_id());
create policy assets_insert_tenant on assets
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy assets_update_tenant on assets
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

create policy network_interfaces_select_tenant on network_interfaces
  for select to authenticated using (tenant_id = current_tenant_id());
create policy network_interfaces_insert_tenant on network_interfaces
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy network_interfaces_update_tenant on network_interfaces
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

create policy interface_addresses_select_tenant on interface_addresses
  for select to authenticated using (tenant_id = current_tenant_id());
create policy interface_addresses_insert_tenant on interface_addresses
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy interface_addresses_update_tenant on interface_addresses
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

grant select, insert, update on manufacturers to authenticated;
grant select, insert, update on device_models to authenticated;
grant select, insert, update on assets to authenticated;
grant select, insert, update on network_interfaces to authenticated;
grant select, insert, update on interface_addresses to authenticated;

-- The tag default calls nextval, so the API role needs the sequence, and only to
-- read the next value: no setval, no ownership.
grant usage on sequence asset_tag_seq to authenticated;
