-- The work: a fault that was found, and the visit that closed it.
--
-- Everything before this migration records what the network is. This records what was done
-- about it, which is the difference between an as-built and a maintenance product.
--
-- The two rows are deliberately small, and the links between them carry the meaning:
--
--   1. A fault is opened against an asset (or, when the whole site went quiet, against the
--      site alone) with the symptom in the words of whoever opened it.
--   2. A fault is closed by a visit, never by editing a status. `closed_by_visit_id` is the
--      evidence that somebody went, and the check constraint keeps the pair together: a
--      fault with a closing time and no visit is not a thing this schema will store.
--   3. One alert opens at most one fault. `faults_alert_key` is what makes "turn this alert
--      into a fault" safe to press twice, and what stops the same outage being worked twice.
--
-- No DELETE grant (D-15a): a visit that was recorded by mistake is corrected by recording
-- another, and a fault that was opened wrongly is closed with the reason in the visit.

create table visits (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  site_id uuid not null,
  -- Who went. Nullable because a person can leave; the name they typed into the summary
  -- stays in the record either way.
  technician_user_id uuid references users (id) on delete set null,
  performed_on date not null,
  summary text not null check (length(btrim(summary)) > 0 and length(summary) <= 4000),
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint visits_site_fkey
    foreign key (site_id, tenant_id) references sites (id, tenant_id) on delete restrict,
  constraint visits_id_tenant_key unique (id, tenant_id)
);

create index visits_site_date_idx on visits (tenant_id, site_id, performed_on desc);

create table faults (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  site_id uuid not null,
  -- Null when the fault is about the site rather than one device, which is what a
  -- site-lost-contact alert produces.
  asset_id uuid,
  symptom text not null check (length(btrim(symptom)) > 0 and length(symptom) <= 4000),
  opened_at timestamptz not null default now(),
  opened_by uuid references users (id) on delete set null,
  closed_at timestamptz,
  closed_by_visit_id uuid,
  -- The alert this fault came from, when it came from one. Unique: one outage, one fault.
  alert_id uuid references alerts (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint faults_site_fkey
    foreign key (site_id, tenant_id) references sites (id, tenant_id) on delete restrict,
  constraint faults_asset_fkey
    foreign key (asset_id, tenant_id) references assets (id, tenant_id) on delete restrict,
  constraint faults_visit_fkey
    foreign key (closed_by_visit_id, tenant_id) references visits (id, tenant_id) on delete restrict,
  -- A fault is open or it was closed by a visit. There is no third state and no way to
  -- close one without the visit that did it.
  constraint faults_closed_consistent
    check ((closed_at is null and closed_by_visit_id is null) or (closed_at is not null and closed_by_visit_id is not null)),
  constraint faults_closed_after_open check (closed_at is null or closed_at >= opened_at),
  constraint faults_alert_key unique (alert_id)
);

create index faults_site_open_idx on faults (tenant_id, site_id, opened_at desc) where closed_at is null;
create index faults_tenant_open_idx on faults (tenant_id, opened_at desc);

create trigger visits_set_updated_at before update on visits
  for each row execute function set_updated_at();
create trigger faults_set_updated_at before update on faults
  for each row execute function set_updated_at();

alter table visits enable row level security;
alter table faults enable row level security;

revoke all on visits, faults from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on visits, faults from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on visits, faults from authenticated';
  end if;
end;
$$;

create policy visits_select_tenant on visits
  for select to authenticated using (tenant_id = current_tenant_id());
create policy visits_insert_tenant on visits
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy visits_update_tenant on visits
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

create policy faults_select_tenant on faults
  for select to authenticated using (tenant_id = current_tenant_id());
create policy faults_insert_tenant on faults
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy faults_update_tenant on faults
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

grant select, insert, update on visits to authenticated;
grant select, insert, update on faults to authenticated;
