-- Phase 2 slice: customers and sites, plus the audit baseline they depend on.
--
-- Derived from 04-DATA_MODEL.md (customers, sites, audit_events) and the approved
-- decisions: D-03 permissions (ADR-P0-011), D-15a no permanent purge, D-26 audit.
-- Projects and locations are deliberately absent: D-20 and D-05 are still open.
--
-- Cross-tenant safety is structural, not conventional: sites reference a customer
-- through (customer_id, tenant_id), so a site can never point at another tenant's
-- customer (04-DATA_MODEL.md invariant 2).
--
-- No DELETE grant on any table. Transaction control belongs to the caller.

create table customers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  name text not null check (length(btrim(name)) > 0),
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customers_id_tenant_key unique (id, tenant_id)
);
create index customers_tenant_idx on customers (tenant_id, created_at desc);

create table sites (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  customer_id uuid not null,
  name text not null check (length(btrim(name)) > 0),
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sites_customer_tenant_fkey
    foreign key (customer_id, tenant_id) references customers (id, tenant_id) on delete restrict,
  constraint sites_id_tenant_key unique (id, tenant_id)
);
create index sites_tenant_customer_idx on sites (tenant_id, customer_id);

create table audit_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  actor_user_id uuid references users (id) on delete set null,
  action text not null check (length(btrim(action)) > 0),
  target_type text not null check (length(btrim(target_type)) > 0),
  target_id uuid,
  outcome text not null default 'success' check (outcome in ('success', 'failure')),
  request_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_events_tenant_created_idx on audit_events (tenant_id, created_at desc);

create trigger customers_set_updated_at before update on customers
  for each row execute function set_updated_at();
create trigger sites_set_updated_at before update on sites
  for each row execute function set_updated_at();

alter table customers enable row level security;
alter table sites enable row level security;
alter table audit_events enable row level security;

-- Supabase grants ALL on new tables by default; remove it before granting exactly
-- what the API uses (same tightening as 20261223100000).
revoke all on customers, sites, audit_events from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on customers, sites, audit_events from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on customers, sites, audit_events from authenticated';
  end if;
end;
$$;

create policy customers_select_tenant on customers
  for select to authenticated
  using (tenant_id = current_tenant_id());

create policy customers_insert_tenant on customers
  for insert to authenticated
  with check (tenant_id = current_tenant_id());

create policy customers_update_tenant on customers
  for update to authenticated
  using (tenant_id = current_tenant_id())
  with check (tenant_id = current_tenant_id());

create policy sites_select_tenant on sites
  for select to authenticated
  using (tenant_id = current_tenant_id());

create policy sites_insert_tenant on sites
  for insert to authenticated
  with check (tenant_id = current_tenant_id());

create policy sites_update_tenant on sites
  for update to authenticated
  using (tenant_id = current_tenant_id())
  with check (tenant_id = current_tenant_id());

-- Audit is append-only for application roles: read and insert, never update or
-- delete (D-26, 04-DATA_MODEL.md invariant 9).
create policy audit_events_select_tenant on audit_events
  for select to authenticated
  using (tenant_id = current_tenant_id());

create policy audit_events_insert_tenant on audit_events
  for insert to authenticated
  with check (tenant_id = current_tenant_id());

grant select, insert, update on customers to authenticated;
grant select, insert, update on sites to authenticated;
grant select, insert on audit_events to authenticated;
