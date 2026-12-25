-- Asset categories for a CCTV estate, and the NVR channel map.
--
-- Why a category rather than a new table per device type: a camera, an NVR and a
-- switch are all assets. They share a tag, a site, an owner, a status and network
-- interfaces; they differ in a handful of facts. A second table would duplicate the
-- shared half and break the interface and address foreign keys.
--
-- The per-category facts live in `specs`, validated by the API against a schema per
-- category. Adding a field later is then a schema change and a deploy, not a
-- migration. `category` is a column because the list filters on it.

alter table assets
  add column category text not null default 'other'
    check (category in ('camera', 'nvr', 'switch', 'router', 'access_point', 'firewall', 'other')),
  add column specs jsonb not null default '{}'::jsonb
    check (jsonb_typeof(specs) = 'object');

create index assets_tenant_category_idx on assets (tenant_id, category);

-- The channel map. One row per channel of an NVR, whether or not a camera is on it:
-- an empty channel is a fact the screen has to show, not a missing row.
create table nvr_channels (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  nvr_asset_id uuid not null,
  channel_number integer not null check (channel_number between 1 and 256),
  camera_asset_id uuid,
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint nvr_channels_nvr_fkey
    foreign key (nvr_asset_id, tenant_id) references assets (id, tenant_id) on delete cascade,
  constraint nvr_channels_camera_fkey
    foreign key (camera_asset_id, tenant_id) references assets (id, tenant_id) on delete restrict,
  -- One row per channel of a given NVR.
  constraint nvr_channels_nvr_channel_key unique (nvr_asset_id, channel_number),
  -- One channel per camera. A camera cannot sit on two channels, and the database
  -- says so rather than the screen: a second assignment fails with 23505.
  constraint nvr_channels_camera_once_key unique (camera_asset_id)
);
create index nvr_channels_tenant_nvr_idx on nvr_channels (tenant_id, nvr_asset_id);

/**
 * The ends of a channel have to be the right kind of asset: the left side an NVR,
 * the right side a camera. A unique index cannot say that, so a trigger does. It
 * also refuses a camera on a channel of an NVR in another tenant, which the
 * composite foreign keys already cover for the row but not for the pairing.
 */
create or replace function nvr_channels_guard() returns trigger
language plpgsql
as $$
declare
  nvr_category text;
  camera_category text;
begin
  select category into nvr_category from assets where id = new.nvr_asset_id and tenant_id = new.tenant_id;
  if nvr_category is null then
    raise exception 'nvr asset % not found in this tenant', new.nvr_asset_id using errcode = '23503';
  end if;
  if nvr_category <> 'nvr' then
    raise exception 'asset % is a %, not an NVR', new.nvr_asset_id, nvr_category using errcode = '23514';
  end if;
  if new.camera_asset_id is not null then
    select category into camera_category from assets where id = new.camera_asset_id and tenant_id = new.tenant_id;
    if camera_category is null then
      raise exception 'camera asset % not found in this tenant', new.camera_asset_id using errcode = '23503';
    end if;
    if camera_category <> 'camera' then
      raise exception 'asset % is a %, not a camera', new.camera_asset_id, camera_category using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

create trigger nvr_channels_guard before insert or update on nvr_channels
  for each row execute function nvr_channels_guard();
create trigger nvr_channels_set_updated_at before update on nvr_channels
  for each row execute function set_updated_at();

alter table nvr_channels enable row level security;

revoke all on nvr_channels from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on nvr_channels from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on nvr_channels from authenticated';
  end if;
end;
$$;

create policy nvr_channels_select_tenant on nvr_channels
  for select to authenticated using (tenant_id = current_tenant_id());
create policy nvr_channels_insert_tenant on nvr_channels
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy nvr_channels_update_tenant on nvr_channels
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());
create policy nvr_channels_delete_tenant on nvr_channels
  for delete to authenticated using (tenant_id = current_tenant_id());

grant select, insert, update, delete on nvr_channels to authenticated;
