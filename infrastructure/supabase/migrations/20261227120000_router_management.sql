-- Router management: the registry of router devices TechMap can control through the
-- connector, the job queue for management commands, and the reboot schedules.
--
-- Follows the discovery/connector conventions (Documentation/16 and the ingest
-- migration): tenant-scoped rows, RLS with current_tenant_id(), grants only to
-- authenticated, no DELETE grant, down.sql drops in reverse order.
--
-- Design: Documentation/17-ROUTER_MANAGEMENT_SPEC.md.

create table router_managed_devices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  site_id uuid not null,
  device_key text not null check (length(btrim(device_key)) > 0),
  address inet,
  mac_address text,
  vendor text,
  model text,
  firmware_version text,
  base_url text,
  driver text not null default 'unknown'
    check (driver in ('unknown', 'huawei-hg', 'zte-zxhn', 'tplink-vdsl', 'ont-tr069', 'cpe-hilink', 'cpe-zte-goform', 'mesh-cloud')),
  -- Capability flags, the same vocabulary the connector C# side uses:
  -- info_read, reboot, wifi_read, wifi_write (jsonb object of booleans).
  capabilities jsonb not null default '{}'::jsonb,
  state text not null default 'discovered'
    check (state in ('discovered', 'configured', 'unmanaged')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint router_managed_devices_site_fkey
    foreign key (site_id, tenant_id) references sites (id, tenant_id) on delete restrict,
  constraint router_managed_devices_key unique (tenant_id, site_id, device_key)
);

create index router_managed_devices_site_idx on router_managed_devices (tenant_id, site_id);
create index router_managed_devices_key_idx on router_managed_devices (tenant_id, site_id, device_key);

create table router_commands (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  site_id uuid not null,
  device_id uuid not null,
  idempotency_key text not null check (length(btrim(idempotency_key)) > 0),
  action text not null check (action in ('info.get', 'reboot', 'wifi.set', 'wifi.get')),
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued'
    check (status in ('queued', 'running', 'succeeded', 'failed', 'unsupported', 'cancelled')),
  requested_by uuid references users (id) on delete set null,
  requested_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  result jsonb,
  error text,
  constraint router_commands_site_fkey
    foreign key (site_id, tenant_id) references sites (id, tenant_id) on delete restrict,
  constraint router_commands_device_fkey
    foreign key (device_id) references router_managed_devices (id) on delete set null,
  constraint router_commands_idempotency_key unique (tenant_id, idempotency_key)
);

create index router_commands_device_idx on router_commands (tenant_id, device_id);
create index router_commands_status_idx on router_commands (tenant_id, status);

create table router_schedules (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  site_id uuid not null,
  device_id uuid not null,
  action text not null check (action in ('reboot')),
  cron text not null check (length(btrim(cron)) > 0),
  timezone text not null default 'UTC'
    check (timezone ~ '^[A-Za-z_][A-Za-z0-9_/+-]*$'),
  enabled boolean not null default true,
  last_run_at timestamptz,
  next_run_at timestamptz,
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint router_schedules_site_fkey
    foreign key (site_id, tenant_id) references sites (id, tenant_id) on delete restrict,
  constraint router_schedules_device_fkey
    foreign key (device_id) references router_managed_devices (id) on delete set null
);

create index router_schedules_site_idx on router_schedules (tenant_id, site_id);
create index router_schedules_device_idx on router_schedules (tenant_id, device_id);

create trigger router_managed_devices_set_updated_at before update on router_managed_devices
  for each row execute function set_updated_at();
create trigger router_schedules_set_updated_at before update on router_schedules
  for each row execute function set_updated_at();

alter table router_managed_devices enable row level security;
alter table router_commands enable row level security;
alter table router_schedules enable row level security;

revoke all on router_managed_devices, router_commands, router_schedules from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on router_managed_devices, router_commands, router_schedules from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on router_managed_devices, router_commands, router_schedules from authenticated';
  end if;
end
$$;

create policy router_managed_devices_select_tenant on router_managed_devices
  for select to authenticated using (tenant_id = current_tenant_id());
create policy router_managed_devices_insert_tenant on router_managed_devices
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy router_managed_devices_update_tenant on router_managed_devices
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

create policy router_commands_select_tenant on router_commands
  for select to authenticated using (tenant_id = current_tenant_id());
create policy router_commands_insert_tenant on router_commands
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy router_commands_update_tenant on router_commands
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

create policy router_schedules_select_tenant on router_schedules
  for select to authenticated using (tenant_id = current_tenant_id());
create policy router_schedules_insert_tenant on router_schedules
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy router_schedules_update_tenant on router_schedules
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

grant select, insert, update on router_managed_devices to authenticated;
grant select, insert, update on router_commands to authenticated;
grant select, insert, update on router_schedules to authenticated;
