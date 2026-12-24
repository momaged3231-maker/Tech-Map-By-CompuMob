-- Rollback for 20261224230000_archived_at_columns.
--
-- Drops the columns this file restored. On a database where the lost
-- 20261223170000_membership_archive migration was applied, that migration's own
-- .down.sql is the one that removes them; this rollback is only meaningful for a
-- database built from these files, which never had them before this file ran.

alter table connections drop column if exists archived_at;
alter table networks drop column if exists archived_at;
alter table assets drop column if exists archived_at;
alter table sites drop column if exists archived_at;
alter table projects drop column if exists archived_at;
alter table customers drop column if exists archived_at;
