-- Phase 2 slice A: projects, project-site links and the location hierarchy.
--
-- Derived from 04-DATA_MODEL.md (projects, project_sites, locations) and settles
-- the two decisions that were in the way: D-20 (project and site relationship)
-- and D-05 (location hierarchy). Both are recorded, with the alternatives that
-- were rejected, in Documentation/Review/Phase-2-Domain/ADR_SLICE_A_STRUCTURE.md
-- and both are marked revisitable.
--
-- Cross-tenant and cross-customer safety is structural, the same way
-- 20261223120000_customers_sites_audit.sql does it: every reference is a
-- composite key that carries the customer and the tenant, so a project link can
-- never mix two customers and no row can point at another tenant's record
-- (04-DATA_MODEL.md invariants 1-3).
--
-- No DELETE grant on any table (D-15a). Transaction control belongs to the caller.

create table projects (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  customer_id uuid not null,
  name text not null check (length(btrim(name)) > 0),
  description text,
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint projects_customer_tenant_fkey
    foreign key (customer_id, tenant_id) references customers (id, tenant_id) on delete restrict,
  constraint projects_id_customer_tenant_key unique (id, customer_id, tenant_id)
);
create index projects_tenant_customer_idx on projects (tenant_id, customer_id, created_at desc);

-- Sites already belong to a customer and a tenant. D-20 makes the project link a
-- separate association table rather than a column on sites, so a site keeps one
-- owner and may still serve more than one project; the pair below gives that
-- table a composite target that carries the customer.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'sites_id_customer_tenant_key') then
    alter table sites add constraint sites_id_customer_tenant_key unique (id, customer_id, tenant_id);
  end if;
end;
$$;

create table project_sites (
  tenant_id uuid not null references tenants (id) on delete restrict,
  project_id uuid not null,
  customer_id uuid not null,
  site_id uuid not null,
  linked_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint project_sites_pkey primary key (project_id, site_id),
  constraint project_sites_project_fkey
    foreign key (project_id, customer_id, tenant_id)
    references projects (id, customer_id, tenant_id) on delete restrict,
  constraint project_sites_site_fkey
    foreign key (site_id, customer_id, tenant_id)
    references sites (id, customer_id, tenant_id) on delete restrict
);
create index project_sites_tenant_site_idx on project_sites (tenant_id, site_id);

-- D-05: one self-referencing tree per site, bounded depth, cycle-proof.
-- The parent reference carries site and tenant, so a location can never be
-- re-parented under another site or tenant.
create table locations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  site_id uuid not null,
  parent_id uuid,
  kind text not null default 'area'
    check (kind in ('building', 'floor', 'room', 'rack', 'area', 'other')),
  name text not null check (length(btrim(name)) > 0),
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint locations_site_fkey
    foreign key (site_id, tenant_id) references sites (id, tenant_id) on delete restrict,
  constraint locations_parent_fkey
    foreign key (parent_id, site_id, tenant_id)
    references locations (id, site_id, tenant_id) on delete restrict,
  constraint locations_id_site_tenant_key unique (id, site_id, tenant_id),
  constraint locations_not_own_parent check (parent_id is null or parent_id <> id)
);
create index locations_site_parent_idx on locations (tenant_id, site_id, parent_id);

/**
 * Cycle and depth guard for the location tree (04-DATA_MODEL.md invariant 4).
 * Walks the ancestors of the proposed parent inside the same site and refuses a
 * repeat, which is what makes a cycle impossible rather than unlikely; the same
 * walk bounds the tree at eight levels so a path query stays cheap.
 */
create or replace function locations_guard_hierarchy() returns trigger
language plpgsql
as $$
declare
  cursor_id uuid := new.parent_id;
  seen uuid[] := array[new.id];
  depth int := 0;
begin
  while cursor_id is not null loop
    if cursor_id = any(seen) then
      raise exception 'location hierarchy cycle detected' using errcode = '23514';
    end if;
    seen := seen || cursor_id;
    depth := depth + 1;
    if depth > 8 then
      raise exception 'location hierarchy is deeper than eight levels' using errcode = '23514';
    end if;
    select parent_id into cursor_id
      from locations
     where id = cursor_id and site_id = new.site_id and tenant_id = new.tenant_id;
  end loop;
  return new;
end;
$$;

create trigger locations_guard_hierarchy before insert or update of parent_id on locations
  for each row execute function locations_guard_hierarchy();

create trigger projects_set_updated_at before update on projects
  for each row execute function set_updated_at();
create trigger locations_set_updated_at before update on locations
  for each row execute function set_updated_at();

alter table projects enable row level security;
alter table project_sites enable row level security;
alter table locations enable row level security;

-- Supabase grants ALL on new tables by default; remove it before granting exactly
-- what the API uses (same tightening as 20261223100000_tighten_grants.sql).
revoke all on projects, project_sites, locations from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on projects, project_sites, locations from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on projects, project_sites, locations from authenticated';
  end if;
end;
$$;

create policy projects_select_tenant on projects
  for select to authenticated
  using (tenant_id = current_tenant_id());

create policy projects_insert_tenant on projects
  for insert to authenticated
  with check (tenant_id = current_tenant_id());

create policy projects_update_tenant on projects
  for update to authenticated
  using (tenant_id = current_tenant_id())
  with check (tenant_id = current_tenant_id());

create policy project_sites_select_tenant on project_sites
  for select to authenticated
  using (tenant_id = current_tenant_id());

create policy project_sites_insert_tenant on project_sites
  for insert to authenticated
  with check (tenant_id = current_tenant_id());

-- Links are not deleted in this slice (no DELETE grant, D-15a); the update policy
-- exists so a link can be re-pointed only if a later slice decides to allow it.
create policy project_sites_update_tenant on project_sites
  for update to authenticated
  using (tenant_id = current_tenant_id())
  with check (tenant_id = current_tenant_id());

create policy locations_select_tenant on locations
  for select to authenticated
  using (tenant_id = current_tenant_id());

create policy locations_insert_tenant on locations
  for insert to authenticated
  with check (tenant_id = current_tenant_id());

create policy locations_update_tenant on locations
  for update to authenticated
  using (tenant_id = current_tenant_id())
  with check (tenant_id = current_tenant_id());

grant select, insert, update on projects to authenticated;
grant select, insert, update on project_sites to authenticated;
grant select, insert, update on locations to authenticated;
