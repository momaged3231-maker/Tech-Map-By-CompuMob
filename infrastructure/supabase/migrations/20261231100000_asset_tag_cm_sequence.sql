-- The asset tag becomes the company's own sequence: CM-001, CM-002, and on past CM-999.
--
-- Mo asked on 2026-12-31 for a fixed sequence per company starting at CM-001 instead of the
-- global TM-000001 style, and then asked for the assets that already exist to be renumbered too
-- ("ارمى تحديث حتي القديم وخليه يتغير"). So this migration does three things:
--
--   1. allocates every new tag from a per-company counter, in the database, so two requests can
--      never take the same number and a number is never handed out twice;
--   2. renumbers the assets that already exist, per company, in the order they were created,
--      starting at CM-001;
--   3. teaches the two constraints on the column the new shape: the tag is unique per company
--      (not globally, because every company starts at CM-001) and the format accepts both the
--      old TM- tags and the new CM- ones, so nothing that reads a tag has to care which it is.
--
-- The tag itself is still immutable after insert: the one controlled update below lifts the
-- guard inside this transaction and puts it back before the transaction ends.
--
-- Nothing else is touched: ids, interfaces, addresses, documents, diagrams, alerts, work orders
-- and audit rows all point at the asset by id, so a renumbered asset keeps every one of them.
-- Two places keep a tag as text on purpose and are left alone: the audit metadata and the alert
-- detail record what the tag was at the time, and discovery_candidates.asset_tag is what a scan
-- said about the device itself.
--
-- ADR-0039. Transaction control is owned by the runner: this file must not contain BEGIN/COMMIT.

/**
 * One counter per company. A row lock on this row is what serialises allocation, so two assets
 * created at the same moment get two different numbers.
 */
create table tenant_asset_tag_counters (
  tenant_id uuid primary key references tenants (id) on delete restrict,
  last_number integer not null default 0 check (last_number >= 0),
  updated_at timestamptz not null default now()
);

alter table tenant_asset_tag_counters enable row level security;
revoke all on tenant_asset_tag_counters from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on tenant_asset_tag_counters from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on tenant_asset_tag_counters from authenticated';
  end if;
end;
$$;

/**
 * The next tag for a company: CM-001, CM-002, ... CM-999, CM-1000.
 *
 * Numbers are never reused: the counter only ever moves forward, and an asset that is archived
 * or removed leaves its number spent. That is the point of a tag - it identifies one device for
 * the life of the record, so it must not come back on a different one.
 */
create or replace function next_asset_tag(p_tenant_id uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  allocated integer;
begin
  insert into tenant_asset_tag_counters (tenant_id, last_number)
  values (p_tenant_id, 1)
  on conflict (tenant_id) do update
     set last_number = tenant_asset_tag_counters.last_number + 1,
         updated_at = now()
  returning last_number into allocated;

  -- Three digits, and no truncation past 999: lpad alone would cut 1000 down to "100", so the
  -- width is only applied while the number fits in it.
  return 'CM-' || case when allocated < 1000 then lpad(allocated::text, 3, '0') else allocated::text end;
end;
$$;

/** Fills the tag on insert when the caller did not supply one. */
create or replace function assets_set_generated_tag()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.asset_tag is null or btrim(new.asset_tag) = '' then
    new.asset_tag := next_asset_tag(new.tenant_id);
  end if;
  return new;
end;
$$;

revoke all on function next_asset_tag(uuid) from public;
revoke all on function assets_set_generated_tag() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function next_asset_tag(uuid) from anon';
    execute 'revoke all on function assets_set_generated_tag() from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function next_asset_tag(uuid) from authenticated';
    execute 'revoke all on function assets_set_generated_tag() from authenticated';
  end if;
end;
$$;

create trigger assets_generated_tag before insert on assets
  for each row execute function assets_set_generated_tag();

-- The allocator replaces the column default, which was the global sequence.
alter table assets alter column asset_tag drop default;

-- The tag is unique per company now, not across the whole product: every company starts at
-- CM-001. Dropping the old constraint first also means the renumber below cannot collide with
-- itself halfway through.
alter table assets drop constraint assets_tag_key;
alter table assets drop constraint assets_tag_format;
alter table assets add constraint assets_tag_format
  check (asset_tag ~ '^(TM-[0-9]{6,}|CM-[0-9]{3,})$');

-- Renumber what exists, per company, in the order the assets were created. The immutability
-- guard is lifted for exactly this statement and restored immediately after it, inside the same
-- transaction, so no request can slip a tag change through the gap.
alter table assets disable trigger assets_tag_immutable;

with numbered as (
  select id, row_number() over (partition by tenant_id order by created_at, id) as position
    from assets
)
update assets
   set asset_tag = 'CM-' || case
     when numbered.position < 1000 then lpad(numbered.position::text, 3, '0')
     else numbered.position::text
   end
  from numbered
 where assets.id = numbered.id;

alter table assets enable trigger assets_tag_immutable;

alter table assets add constraint assets_tag_key unique (tenant_id, asset_tag);

-- The counter continues after the highest number now in use, so the next asset created is the
-- next number and not a repeat.
insert into tenant_asset_tag_counters (tenant_id, last_number)
select tenant_id, count(*)::integer from assets group by tenant_id
on conflict (tenant_id) do update
   set last_number = greatest(tenant_asset_tag_counters.last_number, excluded.last_number),
       updated_at = now();

comment on column assets.asset_tag is
  'The company''s own tag: CM-001 onwards, allocated by next_asset_tag(); TM- rows are the ones created before 2026-12-31 (ADR-0039).';
comment on table tenant_asset_tag_counters is
  'One row per company: the last asset tag number handed out. Only the allocator functions read or write it (ADR-0039).';
