-- A signed-in user must be able to discover their own memberships before any
-- tenant context exists: GET /api/v1/me runs with only the subject claim.
--
-- Before this policy, tenant_memberships was readable only under a tenant claim,
-- so a freshly authenticated user saw zero rows and could never learn which
-- tenant to ask for. This policy exposes exactly the caller's own rows and
-- nothing else, so tenant isolation is unchanged.
--
-- Transaction control belongs to the caller.

drop policy if exists memberships_select_self on tenant_memberships;

create policy memberships_select_self on tenant_memberships
  for select to authenticated
  using (user_id = current_user_id());
