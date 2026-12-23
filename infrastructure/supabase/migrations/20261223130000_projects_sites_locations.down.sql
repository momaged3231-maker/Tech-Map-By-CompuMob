-- Rollback for 20261223130000_projects_sites_locations.

drop policy if exists locations_update_tenant on locations;
drop policy if exists locations_insert_tenant on locations;
drop policy if exists locations_select_tenant on locations;
drop policy if exists project_sites_update_tenant on project_sites;
drop policy if exists project_sites_insert_tenant on project_sites;
drop policy if exists project_sites_select_tenant on project_sites;
drop policy if exists projects_update_tenant on projects;
drop policy if exists projects_insert_tenant on projects;
drop policy if exists projects_select_tenant on projects;

drop trigger if exists locations_guard_hierarchy on locations;
drop function if exists locations_guard_hierarchy();

drop table if exists locations;
drop table if exists project_sites;
drop table if exists projects;

alter table sites drop constraint if exists sites_id_customer_tenant_key;
