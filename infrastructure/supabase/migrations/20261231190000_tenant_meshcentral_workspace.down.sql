alter table tenants
  drop column if exists meshcentral_username,
  drop column if exists meshcentral_mesh_id;
