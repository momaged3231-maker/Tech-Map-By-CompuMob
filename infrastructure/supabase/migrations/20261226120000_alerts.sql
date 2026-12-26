-- Alerts: what a scan means, rather than what it saw.
--
-- A discovery run records evidence. This table records the two things a person needs to be
-- told, and nothing else:
--
--   * a documented device that was being seen stopped being seen (device_down), and the
--     later scan that saw it again (device_back_up);
--   * a site where most of the watched devices vanished in the same scan, which is one fact
--     about the site rather than forty facts about cameras (site_lost_contact);
--   * something answering on the network that is not in the documentation at all
--     (undocumented_device).
--
-- Four properties this schema is built for:
--
--   1. An alert is an event with a time, not a status flag. It is opened once and closed
--      once, and the pair is the record of an outage. Nothing rewrites `detected_at`.
--   2. The rule engine is idempotent: it recomputes from the runs it can see and writes only
--      the difference. The partial unique index below is what makes a second evaluation of
--      the same scan a no-op instead of a duplicate.
--   3. A digest (email, WhatsApp) can be added later without touching the rules: everything
--      a digest needs - kind, subject, site, detected_at, resolved_at, detail - is a column
--      or a json object here, so "what happened since yesterday" is one query.
--   4. No DELETE grant (D-15a). An alert that was wrong is resolved, not erased, and the
--      detail keeps the numbers that justified it.

create table alerts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  site_id uuid not null,
  kind text not null check (
    kind in ('device_down', 'device_back_up', 'site_lost_contact', 'undocumented_device')
  ),
  -- The documented device this is about. Set for the three device kinds, null for
  -- site_lost_contact.
  asset_id uuid,
  -- The unreviewed candidate this is about. Set only for undocumented_device.
  candidate_id uuid references discovery_candidates (id) on delete restrict,
  -- The scan that decided it. Kept so "why did this fire" is answerable a month later.
  run_id uuid references discovery_runs (id) on delete restrict,
  -- The scan's own time, not the time the row was written: a batch that arrives late must
  -- not look like it happened late.
  detected_at timestamptz not null,
  resolved_at timestamptz,
  -- The numbers behind the decision: which runs were looked at, how many devices were
  -- watched, how many were missing. A digest prints from here.
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint alerts_site_fkey
    foreign key (site_id, tenant_id) references sites (id, tenant_id) on delete restrict,
  constraint alerts_asset_fkey
    foreign key (asset_id, tenant_id) references assets (id, tenant_id) on delete restrict,
  -- A device alert names a device; a site alert names none; an undocumented alert names the
  -- candidate it is about. Anything else is a bug in the engine, caught here rather than
  -- discovered on a screen.
  constraint alerts_subject check (
    (kind = 'undocumented_device' and candidate_id is not null and asset_id is null)
    or (kind in ('device_down', 'device_back_up') and asset_id is not null and candidate_id is null)
    or (kind = 'site_lost_contact' and asset_id is null and candidate_id is null)
  ),
  constraint alerts_resolution_order check (resolved_at is null or resolved_at >= detected_at)
);

-- One open alert per subject. A second evaluation of the same scan finds the open row and
-- writes nothing; an alert that was resolved does not block a new one, which is how a device
-- that goes down twice produces two outages rather than one.
create unique index alerts_open_subject_key on alerts (
  tenant_id,
  site_id,
  kind,
  coalesce(asset_id, candidate_id, '00000000-0000-0000-0000-000000000000'::uuid)
) where resolved_at is null;

create index alerts_site_recent_idx on alerts (tenant_id, site_id, detected_at desc);
create index alerts_tenant_recent_idx on alerts (tenant_id, detected_at desc);

alter table alerts enable row level security;

revoke all on alerts from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on alerts from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on alerts from authenticated';
  end if;
end;
$$;

create policy alerts_select_tenant on alerts
  for select to authenticated using (tenant_id = current_tenant_id());
create policy alerts_insert_tenant on alerts
  for insert to authenticated with check (tenant_id = current_tenant_id());
-- Update is how an alert is resolved. There is no delete policy at all.
create policy alerts_update_tenant on alerts
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

grant select, insert, update on alerts to authenticated;
