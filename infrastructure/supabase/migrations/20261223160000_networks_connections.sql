-- Phase 2 slice D: networks, segments, VLANs and connections.
--
-- Derived from 04-DATA_MODEL.md (networks/network_segments, vlans, connections,
-- connection_endpoints) and 02-PRD.md section D (PRD-NET-001 to 007). Settles
-- D-08 (the connection endpoint model) and the VLAN part of D-06; both are
-- recorded, with the alternatives that were rejected, in
-- Documentation/Review/Phase-2-Domain/ADR_SLICE_D_NETWORK.md.
--
-- PRD-NET-006: documented connectivity is a claim a person made. Every row carries
-- provenance, and a tenant request may only write `documented`, so an observed
-- link from a future collector cannot be stored as if a person had confirmed it.
-- PRD-NET-007: nothing here configures a device; these are records, not commands.
--
-- No DELETE grant on any table (D-15a). Transaction control belongs to the caller.

create table vlans (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  site_id uuid not null,
  vlan_number integer not null check (vlan_number between 1 and 4094),
  name text not null check (length(btrim(name)) > 0),
  description text,
  provenance text not null default 'documented'
    check (provenance in ('documented', 'observed', 'simulated')),
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint vlans_site_fkey
    foreign key (site_id, tenant_id) references sites (id, tenant_id) on delete restrict,
  constraint vlans_id_tenant_key unique (id, tenant_id),
  constraint vlans_site_number_key unique (site_id, vlan_number)
);
create index vlans_tenant_site_idx on vlans (tenant_id, site_id);

create table networks (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  -- A network may be scoped to one site or left tenant-wide (a WAN, a VPN).
  site_id uuid,
  name text not null check (length(btrim(name)) > 0),
  kind text not null default 'lan'
    check (kind in ('lan', 'wan', 'dmz', 'vpn', 'management', 'other')),
  description text,
  provenance text not null default 'documented'
    check (provenance in ('documented', 'observed', 'simulated')),
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint networks_site_fkey
    foreign key (site_id, tenant_id) references sites (id, tenant_id) on delete restrict,
  constraint networks_id_tenant_key unique (id, tenant_id)
);
create index networks_tenant_site_idx on networks (tenant_id, site_id);

-- A segment is a subnet of a network. `cidr` carries its own validation and its
-- family; the gateway must be an address inside that subnet, which the checks
-- enforce rather than a service.
create table network_segments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  network_id uuid not null,
  cidr cidr not null,
  name text not null check (length(btrim(name)) > 0),
  gateway inet,
  vlan_id uuid,
  provenance text not null default 'documented'
    check (provenance in ('documented', 'observed', 'simulated')),
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint network_segments_network_fkey
    foreign key (network_id, tenant_id) references networks (id, tenant_id) on delete restrict,
  constraint network_segments_vlan_fkey
    foreign key (vlan_id, tenant_id) references vlans (id, tenant_id) on delete restrict,
  constraint network_segments_id_tenant_key unique (id, tenant_id),
  constraint network_segments_network_cidr_key unique (network_id, cidr),
  constraint network_segments_gateway_family check (gateway is null or family(gateway) = family(cidr)),
  constraint network_segments_gateway_inside check (gateway is null or gateway << cidr)
);
create index network_segments_tenant_network_idx on network_segments (tenant_id, network_id);

-- Membership: an interface or a whole asset belongs to a segment. One row per
-- membership, exactly one target, so "which segment is this port in" is a query
-- rather than a note.
create table segment_members (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  segment_id uuid not null,
  interface_id uuid,
  asset_id uuid,
  provenance text not null default 'documented'
    check (provenance in ('documented', 'observed', 'simulated')),
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint segment_members_segment_fkey
    foreign key (segment_id, tenant_id) references network_segments (id, tenant_id) on delete restrict,
  constraint segment_members_interface_fkey
    foreign key (interface_id, tenant_id) references network_interfaces (id, tenant_id) on delete restrict,
  constraint segment_members_asset_fkey
    foreign key (asset_id, tenant_id) references assets (id, tenant_id) on delete restrict,
  constraint segment_members_one_target check (num_nonnulls(interface_id, asset_id) = 1)
);
create unique index segment_members_interface_key on segment_members (segment_id, interface_id)
  where interface_id is not null;
create unique index segment_members_asset_key on segment_members (segment_id, asset_id)
  where asset_id is not null;
create index segment_members_tenant_segment_idx on segment_members (tenant_id, segment_id);

create table connections (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  kind text not null default 'physical'
    check (kind in ('physical', 'logical')),
  label text,
  notes text,
  provenance text not null default 'documented'
    check (provenance in ('documented', 'observed', 'simulated')),
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint connections_id_tenant_key unique (id, tenant_id)
);
create index connections_tenant_created_idx on connections (tenant_id, created_at desc);

-- D-08: a connection has endpoint rows rather than two fixed columns, so a patch
-- panel, a wall outlet or a wireless link is the same shape as a cable. Each end
-- names one interface or one asset, positions are unique per connection, and the
-- same end cannot appear twice.
create table connection_endpoints (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  connection_id uuid not null,
  position integer not null check (position between 1 and 16),
  interface_id uuid,
  asset_id uuid,
  provenance text not null default 'documented'
    check (provenance in ('documented', 'observed', 'simulated')),
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint connection_endpoints_connection_fkey
    foreign key (connection_id, tenant_id) references connections (id, tenant_id) on delete restrict,
  constraint connection_endpoints_interface_fkey
    foreign key (interface_id, tenant_id) references network_interfaces (id, tenant_id) on delete restrict,
  constraint connection_endpoints_asset_fkey
    foreign key (asset_id, tenant_id) references assets (id, tenant_id) on delete restrict,
  constraint connection_endpoints_one_target check (num_nonnulls(interface_id, asset_id) = 1),
  constraint connection_endpoints_position_key unique (connection_id, position)
);
create unique index connection_endpoints_interface_key on connection_endpoints (connection_id, interface_id)
  where interface_id is not null;
create unique index connection_endpoints_asset_key on connection_endpoints (connection_id, asset_id)
  where asset_id is not null;
create index connection_endpoints_tenant_connection_idx on connection_endpoints (tenant_id, connection_id);

create trigger vlans_set_updated_at before update on vlans
  for each row execute function set_updated_at();
create trigger networks_set_updated_at before update on networks
  for each row execute function set_updated_at();
create trigger network_segments_set_updated_at before update on network_segments
  for each row execute function set_updated_at();
create trigger connections_set_updated_at before update on connections
  for each row execute function set_updated_at();

-- The slice B provenance guard, reused: a tenant request records documentation.
create trigger vlans_provenance_guard before insert or update on vlans
  for each row execute function provenance_guard();
create trigger networks_provenance_guard before insert or update on networks
  for each row execute function provenance_guard();
create trigger network_segments_provenance_guard before insert or update on network_segments
  for each row execute function provenance_guard();
create trigger segment_members_provenance_guard before insert or update on segment_members
  for each row execute function provenance_guard();
create trigger connections_provenance_guard before insert or update on connections
  for each row execute function provenance_guard();
create trigger connection_endpoints_provenance_guard before insert or update on connection_endpoints
  for each row execute function provenance_guard();

alter table vlans enable row level security;
alter table networks enable row level security;
alter table network_segments enable row level security;
alter table segment_members enable row level security;
alter table connections enable row level security;
alter table connection_endpoints enable row level security;

revoke all on vlans, networks, network_segments, segment_members, connections, connection_endpoints from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on vlans, networks, network_segments, segment_members, connections, connection_endpoints from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on vlans, networks, network_segments, segment_members, connections, connection_endpoints from authenticated';
  end if;
end;
$$;

create policy vlans_select_tenant on vlans
  for select to authenticated using (tenant_id = current_tenant_id());
create policy vlans_insert_tenant on vlans
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy vlans_update_tenant on vlans
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

create policy networks_select_tenant on networks
  for select to authenticated using (tenant_id = current_tenant_id());
create policy networks_insert_tenant on networks
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy networks_update_tenant on networks
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

create policy network_segments_select_tenant on network_segments
  for select to authenticated using (tenant_id = current_tenant_id());
create policy network_segments_insert_tenant on network_segments
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy network_segments_update_tenant on network_segments
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

create policy segment_members_select_tenant on segment_members
  for select to authenticated using (tenant_id = current_tenant_id());
create policy segment_members_insert_tenant on segment_members
  for insert to authenticated with check (tenant_id = current_tenant_id());

create policy connections_select_tenant on connections
  for select to authenticated using (tenant_id = current_tenant_id());
create policy connections_insert_tenant on connections
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy connections_update_tenant on connections
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

create policy connection_endpoints_select_tenant on connection_endpoints
  for select to authenticated using (tenant_id = current_tenant_id());
create policy connection_endpoints_insert_tenant on connection_endpoints
  for insert to authenticated with check (tenant_id = current_tenant_id());

grant select, insert, update on vlans to authenticated;
grant select, insert, update on networks to authenticated;
grant select, insert, update on network_segments to authenticated;
grant select, insert on segment_members to authenticated;
grant select, insert, update on connections to authenticated;
grant select, insert on connection_endpoints to authenticated;
