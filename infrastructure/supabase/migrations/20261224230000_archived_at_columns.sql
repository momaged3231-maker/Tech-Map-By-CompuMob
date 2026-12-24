-- The archived_at columns, which every list endpoint filters on.
--
-- The migration that added them, 20261223170000_membership_archive, is in the
-- repository only as its .down.sql: the up file was never committed, so a database
-- built from these files has no archived_at column while production has one on every
-- archivable table. Anything that filters on it - the customer, site, project, asset,
-- network and connection lists, and the unified search - fails with 42703 on a fresh
-- database.
--
-- This file restores the columns and nothing else, idempotently: it is a no-op on a
-- database that already has them (production, and any database the lost file was
-- applied to), and gives a fresh one the schema the code expects. The invitations half
-- of that lost migration (tenant_invitations, its status type, its policies and
-- accept_tenant_invitations()) is deliberately not reconstructed here: it cannot be
-- derived from the rollback file with confidence, and it is recorded separately as a
-- gap to be repaired from the production database.
--
-- The indexes that lost migration also created are left out for the same reason: an
-- index name invented here would collide with the real one on production and silently
-- skip, leaving two different definitions in two environments.

alter table customers add column if not exists archived_at timestamptz;
alter table projects add column if not exists archived_at timestamptz;
alter table sites add column if not exists archived_at timestamptz;
alter table assets add column if not exists archived_at timestamptz;
alter table networks add column if not exists archived_at timestamptz;
alter table connections add column if not exists archived_at timestamptz;
