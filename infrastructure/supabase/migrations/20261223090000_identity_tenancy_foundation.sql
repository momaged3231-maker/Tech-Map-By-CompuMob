-- Identity, tenancy and membership foundation.
--
-- Derived from Documentation/04-DATA_MODEL.md §1-§3 and the approved decisions:
--   D-01  tenant_memberships with UNIQUE(tenant_id, user_id); no global unique on user_id
--   D-03  role names; deny by default; no tenant role may alter audit history
--   D-15a Platform Operator provisioning only; no permanent purge in Pilot
-- No asset, site, network or drawing tables. No DELETE grant anywhere.
--
-- Transaction control is owned by the runner: this file must not contain
-- BEGIN/COMMIT.

create type tenant_status as enum ('active', 'suspended', 'deactivated');
create type membership_role as enum (
  'tenant_owner',
  'tenant_admin',
  'it_manager',
  'engineer',
  'technician',
  'viewer',
  'auditor'
);
create type membership_status as enum ('invited', 'active', 'suspended', 'removed');

-- Application profile row. `id` is the authenticated subject (JWT `sub`), so it
-- matches the identity provider's user id. No cross-schema foreign key is used,
-- so the schema stays portable and testable outside Supabase.
create table users (
  id uuid primary key,
  email text not null,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index users_email_lower_key on users (lower(email));

create table tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  slug text not null check (length(btrim(slug)) > 0),
  status tenant_status not null default 'active',
  suspended_at timestamptz,
  deactivated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index tenants_slug_lower_key on tenants (lower(slug));

create table tenant_memberships (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  user_id uuid not null references users (id) on delete restrict,
  role membership_role not null,
  status membership_status not null default 'invited',
  invited_at timestamptz not null default now(),
  activated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tenant_memberships_tenant_user_key unique (tenant_id, user_id)
);
create index tenant_memberships_user_idx on tenant_memberships (user_id);

create function set_updated_at() returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger users_set_updated_at before update on users
  for each row execute function set_updated_at();
create trigger tenants_set_updated_at before update on tenants
  for each row execute function set_updated_at();
create trigger tenant_memberships_set_updated_at before update on tenant_memberships
  for each row execute function set_updated_at();

-- Tenant context helpers. Both read the transaction-local claims the API sets
-- with set_config('request.jwt.claims', ..., true). Missing or malformed claims
-- yield NULL, and every policy below treats NULL as no access.
create function current_tenant_id() returns uuid
language sql
stable
set search_path = public, pg_temp
as $$
  select nullif(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'tenant_id',
    ''
  )::uuid;
$$;

create function current_user_id() returns uuid
language sql
stable
set search_path = public, pg_temp
as $$
  select nullif(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub',
    ''
  )::uuid;
$$;

alter table users enable row level security;
alter table tenants enable row level security;
alter table tenant_memberships enable row level security;

-- Supabase grants broad default privileges on new public tables; remove them.
revoke all on users, tenants, tenant_memberships from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on users, tenants, tenant_memberships from anon';
  end if;
end;
$$;

-- users: read yourself, or someone who shares your tenant; create and update
-- only your own profile row.
create policy users_select_self_or_same_tenant on users
  for select to authenticated
  using (
    id = current_user_id()
    or exists (
      select 1
      from tenant_memberships m
      where m.user_id = users.id
        and m.tenant_id = current_tenant_id()
        and m.status = 'active'
    )
  );

create policy users_insert_self on users
  for insert to authenticated
  with check (id = current_user_id());

create policy users_update_self on users
  for update to authenticated
  using (id = current_user_id())
  with check (id = current_user_id());

-- tenants: read and update your own tenant. No insert: tenant provisioning is
-- Platform Operator only (D-15a). No delete: no permanent purge in Pilot.
create policy tenants_select_own on tenants
  for select to authenticated
  using (id = current_tenant_id());

create policy tenants_update_own on tenants
  for update to authenticated
  using (id = current_tenant_id())
  with check (id = current_tenant_id());

-- tenant_memberships: everything is scoped to the caller's tenant context.
create policy memberships_select_tenant on tenant_memberships
  for select to authenticated
  using (tenant_id = current_tenant_id());

create policy memberships_insert_tenant on tenant_memberships
  for insert to authenticated
  with check (tenant_id = current_tenant_id());

create policy memberships_update_tenant on tenant_memberships
  for update to authenticated
  using (tenant_id = current_tenant_id())
  with check (tenant_id = current_tenant_id());

grant select, insert, update on users to authenticated;
grant select, update on tenants to authenticated;
grant select, insert, update on tenant_memberships to authenticated;
