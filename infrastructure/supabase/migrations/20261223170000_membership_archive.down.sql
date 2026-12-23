-- Rollback for 20261223170000_membership_archive.

drop index if exists connections_archived_idx;
drop index if exists networks_archived_idx;
drop index if exists assets_archived_idx;
drop index if exists sites_archived_idx;
drop index if exists projects_archived_idx;
drop index if exists customers_archived_idx;

alter table connections drop column if exists archived_at;
alter table networks drop column if exists archived_at;
alter table assets drop column if exists archived_at;
alter table sites drop column if exists archived_at;
alter table projects drop column if exists archived_at;
alter table customers drop column if exists archived_at;

drop function if exists accept_tenant_invitations();

drop policy if exists tenant_invitations_update_tenant on tenant_invitations;
drop policy if exists tenant_invitations_insert_tenant on tenant_invitations;
drop policy if exists tenant_invitations_select_tenant on tenant_invitations;

drop table if exists tenant_invitations;
drop type if exists invitation_status;
