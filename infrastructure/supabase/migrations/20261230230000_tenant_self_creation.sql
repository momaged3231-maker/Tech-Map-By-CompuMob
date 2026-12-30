-- Self-service tenant creation ("create your company").
--
-- Amends the D-15a Pilot policy, which made tenant provisioning Platform Operator
-- only and allowed no customer self-service. The product owner asked on 2026-12-30
-- for a signed-in account with no company to be able to create one and become its
-- owner, so this migration opens exactly one narrow door and leaves every other
-- one shut. Recorded as ADR-0034 in Documentation/12-ADR_REGISTER.md.
--
-- What is deliberately NOT here:
--   * no INSERT policy on tenants, so a tenant request still cannot insert a row
--     into the table it does not belong to;
--   * no INSERT grant on tenants for `authenticated`, for the same reason;
--   * no delete path of any kind, so a tenant created this way cannot be purged
--     from the app (D-15a's no-permanent-purge rule stands).
--
-- The one path is a SECURITY DEFINER function, the same shape the repository
-- already uses for accepting an invitation (20261223170000): the caller is not a
-- member of the tenant yet, so RLS cannot be the thing that authorises the write.
-- What makes it safe:
--   * the actor comes from the verified claims in the transaction, never from the
--     request body, and the search_path is pinned;
--   * it refuses anyone who already belongs to a company, or who has already
--     created one, so it is one company per person, not an insert they can repeat;
--   * it writes the tenant, the owner membership and the audit event together, in
--     the caller's transaction, so a tenant cannot exist without its owner or
--     without its audit row (D-26).
--
-- Transaction control is owned by the caller: this file must not contain
-- BEGIN/COMMIT.

/**
 * Creates one tenant and its first owner, for the caller.
 *
 * Raises, with the SQLSTATE the API maps to a message a person can act on:
 *   42501  the caller has no verified subject claim
 *   22023  the name or the slug is not usable
 *   TM001  this account already belongs to a company, or already created one
 *   TM002  the slug is taken (the API retries with a suffix before reporting this)
 */
create or replace function create_tenant_for_self(
  p_name text,
  p_slug text,
  p_request_id text default null
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  claims json;
  caller_id uuid;
  caller_email text;
  clean_name text := btrim(coalesce(p_name, ''));
  clean_slug text := lower(btrim(coalesce(p_slug, '')));
  new_tenant_id uuid;
begin
  claims := nullif(current_setting('request.jwt.claims', true), '')::json;
  caller_id := nullif(claims ->> 'sub', '')::uuid;
  caller_email := lower(coalesce(claims ->> 'email', ''));

  if caller_id is null or caller_email = '' then
    raise exception 'a verified subject and email claim are required to create a company'
      using errcode = '42501';
  end if;

  if clean_name = '' or length(clean_name) > 120 then
    raise exception 'a company name of 1 to 120 characters is required'
      using errcode = '22023';
  end if;

  if clean_slug !~ '^[a-z0-9]([a-z0-9-]{0,46}[a-z0-9])?$' then
    raise exception 'a company address of 1 to 48 lowercase letters, digits and hyphens is required'
      using errcode = '22023';
  end if;

  -- One company per person through this door. A membership that is merely
  -- suspended still counts: suspending somebody must not hand them a new company.
  if exists (
    select 1 from tenant_memberships m
     where m.user_id = caller_id
       and m.status <> 'removed'
  ) then
    raise exception 'this account already belongs to a company'
      using errcode = 'TM001';
  end if;

  -- And one company ever, even if that membership is later removed: the audit
  -- trail is the record of the first creation, so the cap survives the membership.
  if exists (
    select 1 from audit_events a
     where a.actor_user_id = caller_id
       and a.action = 'tenant.created'
  ) then
    raise exception 'this account has already created a company'
      using errcode = 'TM001';
  end if;

  -- The profile row is what the membership points at; a person's first appearance
  -- in the product can be this call.
  insert into users (id, email) values (caller_id, caller_email)
  on conflict (id) do nothing;

  -- A taken address is reported as its own code so the API can retry with a
  -- suffix instead of showing the person a constraint name.
  begin
    insert into tenants (name, slug) values (clean_name, clean_slug)
    returning id into new_tenant_id;
  exception when unique_violation then
    raise exception 'that company address is already in use' using errcode = 'TM002';
  end;

  insert into tenant_memberships (tenant_id, user_id, role, status, activated_at)
  values (new_tenant_id, caller_id, 'tenant_owner', 'active', now());

  insert into audit_events (tenant_id, actor_user_id, action, target_type, target_id, request_id, metadata)
  values (
    new_tenant_id,
    caller_id,
    'tenant.created',
    'tenant',
    new_tenant_id,
    p_request_id,
    jsonb_build_object('name', clean_name, 'slug', clean_slug, 'selfService', true)
  );

  return new_tenant_id;
end;
$$;

-- New functions are executable by PUBLIC by default; close that before granting
-- the one role that should reach it.
revoke all on function create_tenant_for_self(text, text, text) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function create_tenant_for_self(text, text, text) from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function create_tenant_for_self(text, text, text) to authenticated';
  end if;
end;
$$;

comment on function create_tenant_for_self(text, text, text) is
  'The only self-service path to a tenant: one per person, owner membership and audit event in the same transaction (ADR-0034).';
