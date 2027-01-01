drop index if exists assets_tenant_location_idx;
alter table assets drop constraint if exists assets_location_fkey;
alter table assets drop column if exists location_id;
