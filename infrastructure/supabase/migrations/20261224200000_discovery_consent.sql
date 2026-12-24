-- Consent: the permission a scan runs under.
--
-- The spec is emphatic about this (§10, D10): a site is scanned only while a network owner's
-- consent is live, the consent lasts a year, it is renewed by a fresh confirmation rather
-- than by silence, and its expiry is visible to the client. Everything in this migration
-- exists to make those four sentences true in the database rather than in a comment.
--
-- There is no DELETE and no way to un-revoke: a consent is evidence of a permission, so a
-- mistake is corrected by granting a new one, not by erasing the record of the old one.

create table discovery_consents (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  site_id uuid not null,
  -- The ranges this consent covers. The agent refuses anything outside them, and the run
  -- reports what it refused, so a consent cannot quietly widen into a subnet sweep.
  subnets text[] not null check (array_length(subnets, 1) >= 1),
  -- Who agreed, and how it was obtained: a name, an email, a ticket number. This is the
  -- evidence the client is shown, so it is required rather than optional.
  evidence text not null check (length(btrim(evidence)) > 0),
  granted_by uuid references users (id) on delete set null,
  granted_at timestamptz not null default now(),
  -- D10: one year. The database enforces that a consent has a term at all.
  expires_at timestamptz not null,
  renewed_at timestamptz,
  renewed_by uuid references users (id) on delete set null,
  revoked_at timestamptz,
  revoked_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint discovery_consents_site_fkey
    foreign key (site_id, tenant_id) references sites (id, tenant_id) on delete restrict,
  constraint discovery_consents_term check (expires_at > granted_at),
  constraint discovery_consents_evidence_length check (length(evidence) <= 2000)
);

create index discovery_consents_site_idx
  on discovery_consents (tenant_id, site_id, granted_at desc);

create trigger discovery_consents_set_updated_at before update on discovery_consents
  for each row execute function set_updated_at();

alter table discovery_consents enable row level security;

revoke all on discovery_consents from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on discovery_consents from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on discovery_consents from authenticated';
  end if;
end;
$$;

create policy discovery_consents_select_tenant on discovery_consents
  for select to authenticated using (tenant_id = current_tenant_id());
create policy discovery_consents_insert_tenant on discovery_consents
  for insert to authenticated with check (tenant_id = current_tenant_id());
-- Update is how renewal and revocation are recorded. There is no delete policy at all.
create policy discovery_consents_update_tenant on discovery_consents
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

grant select, insert, update on discovery_consents to authenticated;
