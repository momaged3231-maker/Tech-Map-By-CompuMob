-- Remote desktop sessions.
--
-- A session is the record of one person opening one machine on a client's network from the
-- web app. The record exists for three reasons, and none of them is bookkeeping:
--
--   1. Only the two people who may do this can. Opening a session is an owner or admin act,
--      checked in the service, and the row is written in the tenant the caller proved they
--      belong to - the tenant comes from their membership, never from the request.
--   2. It is visible afterwards. Every start and every end is an audit event in the same
--      transaction, so a session that exists in this table always has its trail.
--   3. It ends. A session carries the moment it stops being usable, so a browser left open on
--      a laptop in a car does not stay a way into a client's network until somebody notices.
--
-- What this table deliberately does not hold: any credential, any MeshCentral login token, and
-- any password. The embed link is minted per request and never stored.

create table remote_sessions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  -- The machine the person meant to open. Kept even if the asset is later deleted: the audit
  -- row has to keep naming what was opened.
  asset_id uuid references assets (id) on delete set null,
  site_id uuid,
  opened_by uuid not null,
  -- The MeshCentral node this asset is known as, when it is known. Null is normal in phase 1:
  -- the agent is installed by the setup script and the link between the two is made later.
  mesh_node_id text,
  mode text not null default 'meshcentral' check (mode in ('meshcentral')),
  status text not null default 'open' check (status in ('open', 'ended', 'expired')),
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  ended_at timestamptz,
  ended_reason text,
  constraint remote_sessions_ended_ck check (status = 'open' or ended_at is not null),
  constraint remote_sessions_expiry_ck check (expires_at > started_at)
);

comment on table remote_sessions is
  'One person, one machine, one window of time. No token and no credential is stored here.';

create index remote_sessions_tenant_started_idx on remote_sessions (tenant_id, started_at desc);
create index remote_sessions_open_idx on remote_sessions (tenant_id, status) where status = 'open';

-- Which MeshCentral node an asset is, once that is known. Nullable, because most assets in a
-- documented network have no agent on them and are reached through the connector machine.
alter table assets add column mesh_node_id text;

comment on column assets.mesh_node_id is
  'The MeshCentral node id for this asset when it runs the remote agent. Null means it is reached through the connector machine instead.';

alter table remote_sessions enable row level security;

revoke all on remote_sessions from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on remote_sessions from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on remote_sessions from authenticated';
  end if;
end;
$$;

create policy remote_sessions_select_tenant on remote_sessions
  for select to authenticated using (tenant_id = current_tenant_id());
create policy remote_sessions_insert_tenant on remote_sessions
  for insert to authenticated with check (tenant_id = current_tenant_id());
-- Ending a session is an update on a row in the caller's own tenant. There is no delete: the
-- record of a session is the point of it.
create policy remote_sessions_update_tenant on remote_sessions
  for update to authenticated
  using (tenant_id = current_tenant_id())
  with check (tenant_id = current_tenant_id());

grant select, insert, update on remote_sessions to authenticated;
