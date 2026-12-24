-- Connector ingest: the credential a discovery agent uses, and the evidence it sends.
--
-- Follows Documentation/16-DISCOVERY_CONNECTOR_SPEC.md §6 and §12. Three properties
-- matter more than the column list:
--
--   1. A site token is a credential for one site, stored only as a hash, and it can be
--      revoked in one row. Nothing about it is readable by whoever holds it.
--   2. Observations are append-only evidence, unique on (run_id, observation_key), so a
--      retried batch is a no-op rather than a duplicate.
--   3. A discovery candidate is the agent's *claim* about a device, keyed by the identity
--      it derived. It is never an asset: no statement in this migration writes to assets,
--      so a scan cannot overwrite a field a person typed. Linking a candidate to an asset
--      is a decision a person makes later, recorded on the candidate's asset_id.

create table connector_enrollment_codes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  site_id uuid not null,
  -- sha256 of the 8-character code. The code itself is shown once and never stored.
  code_hash text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  constraint connector_enrollment_codes_site_fkey
    foreign key (site_id, tenant_id) references sites (id, tenant_id) on delete restrict,
  constraint connector_enrollment_codes_hash_key unique (code_hash)
);

create table connector_tokens (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  site_id uuid not null,
  label text not null check (length(btrim(label)) > 0),
  -- First 12 characters of the token, so a lookup never needs a scan and a support
  -- ticket can name a token without anyone pasting the secret.
  token_prefix text not null,
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  machine_name text,
  agent_version text,
  created_at timestamptz not null default now(),
  created_by uuid references users (id) on delete set null,
  expires_at timestamptz not null,
  rotated_from uuid references connector_tokens (id) on delete set null,
  revoked_at timestamptz,
  revoked_by uuid references users (id) on delete set null,
  last_seen_at timestamptz,
  last_seen_ip inet,
  constraint connector_tokens_site_fkey
    foreign key (site_id, tenant_id) references sites (id, tenant_id) on delete restrict,
  constraint connector_tokens_hash_key unique (token_hash)
);

create index connector_tokens_site_idx on connector_tokens (tenant_id, site_id, created_at desc);
create index connector_tokens_prefix_idx on connector_tokens (token_prefix);

create table discovery_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  site_id uuid not null,
  token_id uuid not null references connector_tokens (id) on delete restrict,
  -- The agent's own run id. Unique per site, which is what makes "send this run again"
  -- settle instead of duplicating.
  run_key text not null check (length(btrim(run_key)) > 0 and length(run_key) <= 100),
  started_at timestamptz not null,
  finished_at timestamptz,
  agent_version text not null,
  subnets text[] not null default '{}',
  stats jsonb not null default '{}'::jsonb,
  gaps jsonb not null default '[]'::jsonb,
  received_at timestamptz not null default now(),
  constraint discovery_runs_site_fkey
    foreign key (site_id, tenant_id) references sites (id, tenant_id) on delete restrict,
  constraint discovery_runs_key unique (site_id, run_key)
);

create index discovery_runs_site_recent_idx on discovery_runs (tenant_id, site_id, started_at desc);

create table discovery_observations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  site_id uuid not null,
  run_id uuid not null references discovery_runs (id) on delete restrict,
  observation_key text not null check (length(btrim(observation_key)) > 0),
  kind text not null check (kind in ('device', 'interface', 'neighbour')),
  device_key text not null check (length(btrim(device_key)) > 0),
  observed_at timestamptz not null,
  source jsonb not null default '{}'::jsonb,
  fields jsonb not null,
  received_at timestamptz not null default now(),
  constraint discovery_observations_site_fkey
    foreign key (site_id, tenant_id) references sites (id, tenant_id) on delete restrict,
  -- The idempotency of the whole ingest: a batch retried after a timeout inserts
  -- nothing the second time.
  constraint discovery_observations_key unique (run_id, observation_key)
);

create index discovery_observations_run_idx on discovery_observations (tenant_id, run_id);

-- The device the agent believes it saw. Keyed by the identity the agent derived, so the
-- same switch reported by the next run updates this row instead of creating a second one.
create table discovery_candidates (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  site_id uuid not null,
  device_key text not null check (length(btrim(device_key)) > 0),
  asset_tag text,
  serial_number text,
  mac_address text,
  sys_name text,
  sys_descr text,
  vendor text,
  model text,
  last_address inet,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  observation_count int not null default 0 check (observation_count >= 0),
  last_run_id uuid references discovery_runs (id) on delete set null,
  state text not null default 'unreviewed'
    check (state in ('unreviewed', 'linked', 'ignored')),
  -- Set when a person links this claim to an asset. Until then the candidate is
  -- evidence, not inventory: nothing here writes to the assets table.
  asset_id uuid,
  constraint discovery_candidates_site_fkey
    foreign key (site_id, tenant_id) references sites (id, tenant_id) on delete restrict,
  constraint discovery_candidates_asset_fkey
    foreign key (asset_id, tenant_id) references assets (id, tenant_id) on delete set null,
  constraint discovery_candidates_site_key unique (site_id, device_key)
);

create index discovery_candidates_site_seen_idx on discovery_candidates (tenant_id, site_id, last_seen_at desc);

create trigger connector_enrollment_codes_set_updated_at before update on connector_enrollment_codes
  for each row execute function set_updated_at();
create trigger connector_tokens_set_updated_at before update on connector_tokens
  for each row execute function set_updated_at();
create trigger discovery_candidates_set_updated_at before update on discovery_candidates
  for each row execute function set_updated_at();

alter table connector_enrollment_codes enable row level security;
alter table connector_tokens enable row level security;
alter table discovery_runs enable row level security;
alter table discovery_observations enable row level security;
alter table discovery_candidates enable row level security;

revoke all on connector_enrollment_codes, connector_tokens, discovery_runs, discovery_observations, discovery_candidates from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on connector_enrollment_codes, connector_tokens, discovery_runs, discovery_observations, discovery_candidates from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on connector_enrollment_codes, connector_tokens, discovery_runs, discovery_observations, discovery_candidates from authenticated';
  end if;
end;
$$;

create policy connector_enrollment_codes_select_tenant on connector_enrollment_codes
  for select to authenticated using (tenant_id = current_tenant_id());
create policy connector_enrollment_codes_insert_tenant on connector_enrollment_codes
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy connector_enrollment_codes_update_tenant on connector_enrollment_codes
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

create policy connector_tokens_select_tenant on connector_tokens
  for select to authenticated using (tenant_id = current_tenant_id());
create policy connector_tokens_insert_tenant on connector_tokens
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy connector_tokens_update_tenant on connector_tokens
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

create policy discovery_runs_select_tenant on discovery_runs
  for select to authenticated using (tenant_id = current_tenant_id());
create policy discovery_runs_insert_tenant on discovery_runs
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy discovery_runs_update_tenant on discovery_runs
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

create policy discovery_observations_select_tenant on discovery_observations
  for select to authenticated using (tenant_id = current_tenant_id());
create policy discovery_observations_insert_tenant on discovery_observations
  for insert to authenticated with check (tenant_id = current_tenant_id());

create policy discovery_candidates_select_tenant on discovery_candidates
  for select to authenticated using (tenant_id = current_tenant_id());
create policy discovery_candidates_insert_tenant on discovery_candidates
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy discovery_candidates_update_tenant on discovery_candidates
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

-- No DELETE grant anywhere (D-15a): evidence is not removed, it is superseded.
grant select, insert, update on connector_enrollment_codes to authenticated;
grant select, insert, update on connector_tokens to authenticated;
grant select, insert, update on discovery_runs to authenticated;
grant select, insert on discovery_observations to authenticated;
grant select, insert, update on discovery_candidates to authenticated;

-- Resolving a site token happens before any tenant claim exists: the credential is what
-- establishes the tenant. Row-level security cannot answer that question, so the lookup
-- is one narrow SECURITY DEFINER function that returns only the three ids and the two
-- timestamps the guard needs - never the hash, never the token, never the label.
create or replace function resolve_connector_token(p_token_hash text)
returns table (
  token_id uuid,
  tenant_id uuid,
  site_id uuid,
  expires_at timestamptz,
  revoked_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select t.id, t.tenant_id, t.site_id, t.expires_at, t.revoked_at
    from connector_tokens t
   where t.token_hash = p_token_hash
   limit 1;
$$;

revoke all on function resolve_connector_token(text) from public;
grant execute on function resolve_connector_token(text) to authenticated;

-- Enrollment is the same shape of problem: the code is presented before any tenant
-- claim exists, so resolving it cannot be a policy-scoped select either. This returns
-- the ids and the two timestamps, nothing else, and the code is consumed in the caller's
-- transaction by a normal update.
create or replace function resolve_enrollment_code(p_code_hash text)
returns table (
  code_id uuid,
  tenant_id uuid,
  site_id uuid,
  expires_at timestamptz,
  used_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select c.id, c.tenant_id, c.site_id, c.expires_at, c.used_at
    from connector_enrollment_codes c
   where c.code_hash = p_code_hash
   limit 1;
$$;

revoke all on function resolve_enrollment_code(text) from public;
grant execute on function resolve_enrollment_code(text) to authenticated;
