-- Phase 2 slice E: membership administration and archive.
--
-- Derived from 02-PRD.md PRD-RBAC-003 (owners and admins manage membership and
-- roles), PRD-RBAC-005 (no privilege escalation through self-role updates),
-- PRD-OPS-004 / D-09 (records are archived, never erased) and the D-15a rule that
-- no role holds DELETE.
--
-- Two shapes are deliberate:
--   * an invitation exists before the person does, so it cannot be a membership row
--     (which needs a user id); accepting it is a SECURITY DEFINER function that
--     reads the caller's verified email claim and can only act on invitations that
--     match it;
--   * archive is a timestamp, not a status, so every list can filter on one column
--     and the audit trail keeps saying what happened.
--
-- No DELETE grant on any table. Transaction control belongs to the caller.

create type invitation_status as enum ('pending', 'accepted', 'revoked');

create table tenant_invitations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  email text not null check (position('@' in email) > 1),
  role membership_role not null,
  status invitation_status not null default 'pending',
  invited_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  accepted_at timestamptz,
  accepted_user_id uuid references users (id) on delete set null
);
create unique index tenant_invitations_pending_key on tenant_invitations (tenant_id, lower(email))
  where status = 'pending';
create index tenant_invitations_email_idx on tenant_invitations (lower(email));
create index tenant_invitations_tenant_idx on tenant_invitations (tenant_id, created_at desc);

create trigger tenant_invitations_set_updated_at before update on tenant_invitations
  for each row execute function set_updated_at();

alter table tenant_invitations enable row level security;

revoke all on tenant_invitations from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on tenant_invitations from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on tenant_invitations from authenticated';
  end if;
end;
$$;

-- Members of the tenant see its invitations. An invitee sees their own through the
-- acceptance function below, not through a policy: they are not in the tenant yet.
create policy tenant_invitations_select_tenant on tenant_invitations
  for select to authenticated using (tenant_id = current_tenant_id());
create policy tenant_invitations_insert_tenant on tenant_invitations
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy tenant_invitations_update_tenant on tenant_invitations
  for update to authenticated using (tenant_id = current_tenant_id())
  with check (tenant_id = current_tenant_id());

grant select, insert, update on tenant_invitations to authenticated;

/**
 * Accepts every pending invitation addressed to the caller's verified email.
 *
 * Security definer because the invitee is not yet a member of the tenant and so
 * cannot write a membership under RLS. It is safe only because of three things:
 * the email comes from the verified token claims and never from the request body,
 * the function only ever touches rows whose email matches that claim, and the
 * search_path is pinned.
 */
create or replace function accept_tenant_invitations() returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  claims json;
  caller_email text;
  caller_id uuid;
  invitation record;
  accepted integer := 0;
begin
  claims := nullif(current_setting('request.jwt.claims', true), '')::json;
  caller_email := lower(coalesce(claims ->> 'email', ''));
  caller_id := nullif(claims ->> 'sub', '')::uuid;

  if caller_email = '' or caller_id is null then
    raise exception 'a verified email claim is required to accept an invitation'
      using errcode = '42501';
  end if;

  -- The invitee's profile row may not exist yet: the invitation can be the first
  -- time they appear.
  insert into users (id, email) values (caller_id, caller_email)
  on conflict (id) do nothing;

  for invitation in
    select id, tenant_id, role
      from tenant_invitations
     where status = 'pending' and lower(email) = caller_email
     for update
  loop
    insert into tenant_memberships (tenant_id, user_id, role, status, activated_at)
    values (invitation.tenant_id, caller_id, invitation.role, 'active', now())
    on conflict (tenant_id, user_id) do update
      set role = excluded.role, status = 'active', activated_at = now();

    update tenant_invitations
       set status = 'accepted', accepted_at = now(), accepted_user_id = caller_id
     where id = invitation.id;

    accepted := accepted + 1;
  end loop;

  return accepted;
end;
$$;

revoke all on function accept_tenant_invitations() from public;
grant execute on function accept_tenant_invitations() to authenticated;

-- D-09: archive is a timestamp on the row, so it stays visible to audit and can be
-- reversed, and every list filters on it.
alter table customers add column archived_at timestamptz;
alter table projects add column archived_at timestamptz;
alter table sites add column archived_at timestamptz;
alter table assets add column archived_at timestamptz;
alter table networks add column archived_at timestamptz;
alter table connections add column archived_at timestamptz;

create index customers_archived_idx on customers (tenant_id, archived_at);
create index projects_archived_idx on projects (tenant_id, archived_at);
create index sites_archived_idx on sites (tenant_id, archived_at);
create index assets_archived_idx on assets (tenant_id, archived_at);
create index networks_archived_idx on networks (tenant_id, archived_at);
create index connections_archived_idx on connections (tenant_id, archived_at);
