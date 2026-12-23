-- Tighten grants after Supabase's default privileges.
--
-- Supabase grants ALL on new tables in the public schema to anon, authenticated
-- and service_role. The foundation migration revoked from PUBLIC and anon but not
-- from authenticated, so `authenticated` still held DELETE, TRUNCATE, TRIGGER and
-- REFERENCES on the three foundation tables. RLS blocked the rows, so the D-15a
-- "no permanent purge" guarantee was a policy fact rather than a grant fact.
--
-- This migration makes the grant the guarantee as well: `authenticated` ends up
-- with exactly the privileges the API needs, and nothing else.
--
-- schema_migrations is closed to client roles entirely: it is not application
-- data, and PostgREST exposes every table in this schema. The runner still reaches
-- it because the runner connects as techmap_api, which keeps its own grants.
--
-- Requires table ownership, so it must run as the database owner (the SQL editor
-- or an owner credential), not as techmap_api. Transaction control belongs to the
-- caller.

revoke all on users, tenants, tenant_memberships from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on users, tenants, tenant_memberships from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on users, tenants, tenant_memberships from authenticated';
  end if;
end;
$$;

-- Exactly the privileges the API uses. service_role is deliberately untouched: it
-- is the platform-operator path for tenant provisioning (D-15a) and never serves a
-- tenant request.
grant select, insert, update on users to authenticated;
grant select, update on tenants to authenticated;
grant select, insert, update on tenant_memberships to authenticated;

-- Migration tracking is infrastructure, not tenant data.
alter table schema_migrations enable row level security;

revoke all on schema_migrations from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on schema_migrations from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on schema_migrations from authenticated';
  end if;
end;
$$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'techmap_api') then
    execute 'grant select, insert, update, delete on schema_migrations to techmap_api';
    execute 'drop policy if exists schema_migrations_runner on schema_migrations';
    execute 'create policy schema_migrations_runner on schema_migrations for all to techmap_api using (true) with check (true)';
  end if;
end;
$$;
