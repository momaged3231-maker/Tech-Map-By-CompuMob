-- Phase 2: the project a visit or a fault belongs to.
--
-- One nullable column on each of the two work tables, additive, no backfill: no
-- visit or fault carries a project today, so not one row is rewritten.
--
-- The reference is composite and points at the project-site link rather than at
-- the project itself: (project_id, site_id, tenant_id) must exist in
-- project_sites, so a visit at a site can only name a project that is actually
-- linked to that site, and never a project of another customer or tenant
-- (04-DATA_MODEL.md invariants 1-3). Linking the project to the site is the
-- existing rule; this makes the work follow it instead of repeating it.
--
-- Projects and project links are archived, never deleted (no DELETE grant), so
-- the reference is restrict rather than set null: set null would have to blank
-- site_id, which is not nullable.
--
-- project_sites is keyed (project_id, site_id); the composite foreign key needs
-- the tenant carried in the target, so the same trio gets its own unique key.

alter table project_sites
  add constraint project_sites_id_site_tenant_key unique (project_id, site_id, tenant_id);

alter table visits add column project_id uuid;

alter table visits
  add constraint visits_project_fkey
  foreign key (project_id, site_id, tenant_id)
  references project_sites (project_id, site_id, tenant_id) on delete restrict;

create index visits_tenant_project_idx on visits (tenant_id, project_id);

alter table faults add column project_id uuid;

alter table faults
  add constraint faults_project_fkey
  foreign key (project_id, site_id, tenant_id)
  references project_sites (project_id, site_id, tenant_id) on delete restrict;

create index faults_tenant_project_idx on faults (tenant_id, project_id);
