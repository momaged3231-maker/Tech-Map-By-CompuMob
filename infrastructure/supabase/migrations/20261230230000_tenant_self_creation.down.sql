-- Removes the self-service door. Tenants created through it are NOT removed:
-- no role in this schema holds DELETE on tenants (D-15a), so a rollback closes
-- the path and leaves the rows and their audit trail in place.
drop function if exists create_tenant_for_self(text, text, text);
