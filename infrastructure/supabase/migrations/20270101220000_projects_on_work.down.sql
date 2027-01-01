drop index if exists faults_tenant_project_idx;
alter table faults drop constraint if exists faults_project_fkey;
alter table faults drop column if exists project_id;

drop index if exists visits_tenant_project_idx;
alter table visits drop constraint if exists visits_project_fkey;
alter table visits drop column if exists project_id;

alter table project_sites drop constraint if exists project_sites_id_site_tenant_key;
