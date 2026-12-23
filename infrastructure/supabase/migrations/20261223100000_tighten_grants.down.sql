-- Rollback for 20261223100000_tighten_grants.
-- Restores the previous state only in the sense that schema_migrations is no longer
-- protected and authenticated gets Supabase's default privileges back. The
-- foundation grants are left in place; re-running the up migration is the way back.
-- Requires table ownership (owner credential, not techmap_api).

drop policy if exists schema_migrations_runner on schema_migrations;
-- Fully reverse the up migration's grants, so techmap_api holds no dependent
-- objects and a later role rollback can drop it.
revoke all on schema_migrations from techmap_api;
alter table schema_migrations disable row level security;
grant all on schema_migrations to authenticated;
