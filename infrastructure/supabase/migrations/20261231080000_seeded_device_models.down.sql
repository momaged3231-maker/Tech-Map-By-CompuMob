-- Reverses 20261231080000_seeded_device_models.sql.
--
-- The seeded manufacturers and models are ordinary rows the company may have edited or pointed
-- assets at, so this down does not delete them: it stops the seeding and removes the typed-model
-- column. Removing a company's own reference data is not a rollback.
drop trigger if exists tenants_seed_catalog on tenants;
drop function if exists seed_catalog_on_new_tenant();
drop function if exists seed_tenant_catalog(uuid);
drop function if exists seeded_catalog();

alter table assets
  drop constraint if exists assets_model_one_source,
  drop constraint if exists assets_model_text_length;

alter table assets drop column if exists model_text;
