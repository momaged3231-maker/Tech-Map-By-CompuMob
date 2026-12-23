-- Rollback for 20261223090000_identity_tenancy_foundation.
-- Drops the foundation tables and their dependent policies, triggers and types.
-- Transaction control is owned by the runner.

-- Policies are dropped first: the users policy references tenant_memberships,
-- which blocks dropping that table while the policy exists.
drop policy if exists users_select_self_or_same_tenant on users;
drop policy if exists users_insert_self on users;
drop policy if exists users_update_self on users;
drop policy if exists tenants_select_own on tenants;
drop policy if exists tenants_update_own on tenants;
drop policy if exists memberships_select_tenant on tenant_memberships;
drop policy if exists memberships_insert_tenant on tenant_memberships;
drop policy if exists memberships_update_tenant on tenant_memberships;

drop table if exists tenant_memberships;
drop table if exists tenants;
drop table if exists users;

drop function if exists current_tenant_id();
drop function if exists current_user_id();
drop function if exists set_updated_at();

drop type if exists membership_status;
drop type if exists membership_role;
drop type if exists tenant_status;
