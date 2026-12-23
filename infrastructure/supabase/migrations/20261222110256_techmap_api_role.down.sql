-- Rollback for the hand-applied API role migration.
-- Only removes the membership and the role; the role owns no objects.

revoke authenticated from techmap_api;
drop role if exists techmap_api;
