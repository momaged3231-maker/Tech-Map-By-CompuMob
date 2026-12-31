-- Each company gets its own MeshCentral device group and its own MeshCentral account.
--
-- Why: one shared MeshCentral account would make TechMap's tenant check the only thing between
-- two clients' machines. With a group and an account per company, MeshCentral itself refuses to
-- show a machine to an account that was never given it - a second lock behind TechMap's own.
--
-- Nullable on purpose: a company that has never opened a remote session has no group yet, and
-- the row is filled the first time one is opened.

alter table tenants
  add column meshcentral_mesh_id text,
  add column meshcentral_username text;

comment on column tenants.meshcentral_mesh_id is
  'MeshCentral device group (mesh//...) holding this company''s machines. Null until provisioning ran.';
comment on column tenants.meshcentral_username is
  'MeshCentral account name (without the user// prefix) that holds only this company''s device group.';
