-- The control channel: the server asks one connector to do something, and the connector can
-- prove the order came from the server.
--
-- Until now the server could only answer a question the agent asked. A technician had to sit
-- at the machine to update it, and a scan could only be asked for from the machine itself.
-- Four things make a remote order safe enough to build:
--
--   1. The order is addressed to one credential. A command names a token, and an agent can
--      only ever pick up commands addressed to its own token - the tenant and the site come
--      from the token, never from the request.
--   2. The order is signed. The site token is stored only as a hash, so the server cannot
--      sign with it; a second, per-connector key is issued instead and handed to the agent
--      once over its authenticated TLS channel. An agent that cannot verify a command refuses
--      it, which is what stops a forged "update to this URL" from being an installer run as
--      LocalSystem.
--   3. The order expires. A command queued for a machine that is switched off is stale, not
--      pending forever.
--   4. The exact bytes are signed. The payload is stored as text, not jsonb: jsonb reorders
--      keys, and a signature over a reordered document is a signature that fails on the far
--      side for no reason a person could see.
--
-- Nothing here replaces the heartbeat: the heartbeat is the agent saying what it is doing, and
-- this is the server asking it to do one more thing.

-- The key lives in its own table rather than as a column on the credential row: a secret
-- that can be re-issued without touching the credential is easier to reason about, and this
-- table is owned by the migration role, so applying it needs no elevated rights.
create table connector_command_keys (
  token_id uuid primary key references connector_tokens (id) on delete restrict,
  tenant_id uuid not null references tenants (id) on delete restrict,
  site_id uuid not null,
  sealed_key text not null check (length(sealed_key) > 0),
  sealed boolean not null default false,
  created_at timestamptz not null default now(),
  constraint connector_command_keys_site_fkey
    foreign key (site_id, tenant_id) references sites (id, tenant_id) on delete restrict
);

comment on table connector_command_keys is
  'The HMAC key one connector''s orders are signed with. Sealed with the API credential keyring when one is configured (sealed), so a read-only copy of the database cannot mint orders.';

create table connector_commands (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  site_id uuid not null,
  -- The credential the order is for. An agent picks up only its own.
  token_id uuid not null references connector_tokens (id) on delete restrict,
  kind text not null check (kind in ('scan', 'report', 'restart', 'update')),
  -- The exact text that was signed and that the agent receives. Not jsonb, on purpose.
  payload text not null default '{}',
  status text not null default 'queued'
    check (status in ('queued', 'delivered', 'succeeded', 'failed', 'expired')),
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  delivered_at timestamptz,
  finished_at timestamptz,
  result_code text,
  result_message text,
  attempts int not null default 0 check (attempts >= 0),
  constraint connector_commands_site_fkey
    foreign key (site_id, tenant_id) references sites (id, tenant_id) on delete restrict
);

create index connector_commands_queue_idx on connector_commands (token_id, status, created_at);
create index connector_commands_site_idx on connector_commands (tenant_id, site_id, created_at desc);

comment on table connector_commands is
  'One row per order the server gave a connector: what was asked, whether it was picked up, and what came back.';

create table connector_reports (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  site_id uuid not null,
  token_id uuid not null references connector_tokens (id) on delete restrict,
  -- The command that asked for it, when one did. A report can also be uploaded unasked.
  command_id uuid references connector_commands (id) on delete set null,
  kind text not null default 'diagnostics' check (kind in ('diagnostics')),
  agent_version text not null check (length(btrim(agent_version)) > 0),
  -- The few numbers a list can show without opening the bundle: versions, counts, the last
  -- scan, how many errors the agent is carrying.
  summary jsonb not null default '{}'::jsonb,
  -- The bundle itself: status, last scan, log tail, versions, errors.
  payload jsonb not null,
  byte_size int not null check (byte_size >= 0),
  received_at timestamptz not null default now(),
  constraint connector_reports_site_fkey
    foreign key (site_id, tenant_id) references sites (id, tenant_id) on delete restrict
);

create index connector_reports_site_idx on connector_reports (tenant_id, site_id, received_at desc);

create table connector_releases (
  id uuid primary key default gen_random_uuid(),
  version text not null check (version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
  download_url text not null check (download_url ~ '^https://'),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  notes text,
  published_by uuid references users (id) on delete set null,
  published_tenant_id uuid references tenants (id) on delete set null,
  published_at timestamptz not null default now(),
  constraint connector_releases_version_key unique (version)
);

comment on table connector_releases is
  'Connector builds an update order may name. The checksum is what the agent verifies before it runs the installer, and it is inside the signed payload.';

alter table connector_command_keys enable row level security;
alter table connector_commands enable row level security;
alter table connector_reports enable row level security;
alter table connector_releases enable row level security;

revoke all on connector_command_keys from public;
revoke all on connector_reports from public;
revoke all on connector_releases from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on connector_command_keys, connector_commands, connector_reports, connector_releases from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on connector_command_keys, connector_commands, connector_reports, connector_releases from authenticated';
  end if;
end;
$$;

create policy connector_command_keys_select_tenant on connector_command_keys
  for select to authenticated using (tenant_id = current_tenant_id());
-- Written once, when the connector first asks for work. There is no update policy and no
-- delete: a key that could be quietly replaced is a key that can be quietly forged with.
create policy connector_command_keys_insert_tenant on connector_command_keys
  for insert to authenticated with check (tenant_id = current_tenant_id());

create policy connector_commands_select_tenant on connector_commands
  for select to authenticated using (tenant_id = current_tenant_id());
create policy connector_commands_insert_tenant on connector_commands
  for insert to authenticated with check (tenant_id = current_tenant_id());
-- The agent reports back through the API, which runs as authenticated with a tenant claim:
-- delivery, the result and the expiry sweep are all updates on a row in its own tenant.
create policy connector_commands_update_tenant on connector_commands
  for update to authenticated
  using (tenant_id = current_tenant_id())
  with check (tenant_id = current_tenant_id());

create policy connector_reports_select_tenant on connector_reports
  for select to authenticated using (tenant_id = current_tenant_id());
create policy connector_reports_insert_tenant on connector_reports
  for insert to authenticated with check (tenant_id = current_tenant_id());

-- A release is not tenant data: it is the product's own build list, the same for everyone who
-- runs a connector. Every signed-in person may read it; publishing is an owner's act, checked
-- in the service, and the row records which tenant published it so that stays visible.
create policy connector_releases_select_authenticated on connector_releases
  for select to authenticated using (true);
create policy connector_releases_insert_tenant on connector_releases
  for insert to authenticated with check (published_tenant_id = current_tenant_id());

grant select, insert on connector_command_keys to authenticated;
grant select, insert, update on connector_commands to authenticated;
grant select, insert on connector_reports to authenticated;
grant select, insert on connector_releases to authenticated;
