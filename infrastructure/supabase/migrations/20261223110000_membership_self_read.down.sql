-- Rollback for 20261223110000_membership_self_read.
-- After this, /api/v1/me can no longer resolve a user's memberships without a
-- tenant claim, so the bootstrap endpoint stops working as designed.

drop policy if exists memberships_select_self on tenant_memberships;
