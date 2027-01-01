-- Phase 2: the place inside a site where an asset stands.
--
-- One nullable column, additive, no backfill: no asset is linked to a location
-- today, so not one row is rewritten. The reference is composite, the same way the
-- rest of the schema is: (location_id, site_id, tenant_id) points at a location of
-- the same site and the same tenant, so an asset can never stand in another site's
-- room (04-DATA_MODEL.md invariants 1-3).
--
-- Locations are archived, never deleted (no DELETE grant), so the reference is
-- restrict rather than set null: set null would have to blank site_id, which is
-- not nullable.

alter table assets add column location_id uuid;

alter table assets
  add constraint assets_location_fkey
  foreign key (location_id, site_id, tenant_id)
  references locations (id, site_id, tenant_id) on delete restrict;

create index assets_tenant_location_idx on assets (tenant_id, location_id);
