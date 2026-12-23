-- Rollback for the hand-applied API role migration.
-- Only removes the membership and the role; the role owns no objects.

revoke authenticated from techmap_api;
-- Privileges granted to the role block DROP ROLE; DROP OWNED BY removes them.
drop owned by techmap_api;
drop role if exists techmap_api;
