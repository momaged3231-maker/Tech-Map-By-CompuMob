-- What the agent asks before it scans, and what it says while it is idle.
--
-- The connector's loop starts with a handshake and then heartbeats; without these two the
-- agent has no way to learn whether it may scan at all, and the tray has nothing to show.
-- Two things live here:
--
--   1. The per-tenant SNMP v2c switch (D7). v2c is allowed but off by default, and an admin
--      turns it on for a tenant. It is a column on tenants rather than a settings table
--      because there is exactly one such switch today and a table for one row is a table
--      nobody reads.
--   2. The heartbeat: the last thing each agent said about itself, for the site's Connector
--      panel. Append-only like the rest of the evidence; the newest row per token is the
--      current state.

alter table tenants
  add column snmp_v2c_allowed boolean not null default false;

comment on column tenants.snmp_v2c_allowed is
  'D7: SNMP v2c discovery is allowed for this tenant. Off by default; an admin turns it on.';

create table connector_heartbeats (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  site_id uuid not null,
  token_id uuid not null references connector_tokens (id) on delete restrict,
  state text not null check (length(btrim(state)) > 0 and length(state) <= 40),
  spool_depth int not null default 0 check (spool_depth >= 0),
  oldest_spooled_at timestamptz,
  last_run_at timestamptz,
  last_error_code text,
  agent_version text not null check (length(btrim(agent_version)) > 0),
  received_at timestamptz not null default now(),
  constraint connector_heartbeats_site_fkey
    foreign key (site_id, tenant_id) references sites (id, tenant_id) on delete restrict
);

create index connector_heartbeats_site_idx
  on connector_heartbeats (tenant_id, site_id, received_at desc);
create index connector_heartbeats_token_idx
  on connector_heartbeats (token_id, received_at desc);

alter table connector_heartbeats enable row level security;

revoke all on connector_heartbeats from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on connector_heartbeats from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on connector_heartbeats from authenticated';
  end if;
end;
$$;

create policy connector_heartbeats_select_tenant on connector_heartbeats
  for select to authenticated using (tenant_id = current_tenant_id());
create policy connector_heartbeats_insert_tenant on connector_heartbeats
  for insert to authenticated with check (tenant_id = current_tenant_id());

-- No update and no delete: a heartbeat is a fact about a moment, not a record to edit.
grant select, insert on connector_heartbeats to authenticated;
