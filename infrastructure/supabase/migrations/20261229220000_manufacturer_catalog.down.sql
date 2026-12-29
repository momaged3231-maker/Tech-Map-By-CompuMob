-- Rollback for the manufacturer catalogue.
--
-- The objects this migration created are dropped. The manufacturer rows it seeded are
-- deliberately left in place: by the time a rollback runs they are the tenant's own
-- data, indistinguishable from a name a person typed, and deleting them would take a
-- name off an asset that points at it. Nothing here can tell which rows were seeded and
-- which were added afterwards, so nothing here guesses.

drop trigger if exists tenants_seed_manufacturers on tenants;

drop function if exists tenants_seed_manufacturers();
drop function if exists seed_tenant_manufacturers(uuid);

drop table if exists manufacturer_catalog;
