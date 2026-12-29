-- A manufacturer list that starts useful, and stays open.
--
-- The asset form's Manufacturer picker reads this tenant's own `manufacturers` rows.
-- Nothing ever filled them, so a tenant had only the two or three names someone typed
-- by hand, and a person documenting a Hikvision camera, a Tiandy recorder or a TP-Link
-- access point found no such name in the list. The list looked closed because it was
-- empty, not because anything refused the name.
--
-- So: a catalogue of the gear this business actually installs, seeded into every
-- tenant that exists now and into every tenant created later. The seed never overwrites
-- and never deletes: a tenant keeps the names it already has (matched case-insensitively
-- by the existing unique index), and `manufacturers` stays writable per tenant, which is
-- what keeps the list open. A name nobody thought of is still one insert away, from the
-- form or from the API.
--
-- This is reference data, not a constraint: nothing here may ever become a check on
-- `manufacturers.name`.

create table manufacturer_catalog (
  name text primary key check (length(btrim(name)) > 0)
);

-- Supabase grants ALL on new public tables by default. The API never reads this table;
-- it is only a seed source, so nobody but the owner touches it.
revoke all on manufacturer_catalog from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on manufacturer_catalog from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on manufacturer_catalog from authenticated';
  end if;
end;
$$;

-- Cameras and recorders first, then network, then printers, then access control and
-- power. Alphabetical inside each group, which is how the picker lists them anyway.
insert into manufacturer_catalog (name) values
  -- cameras and recorders
  ('Hikvision'),
  ('Dahua'),
  ('Tiandy'),
  ('Uniview'),
  ('Axis'),
  ('Hanwha Vision'),
  ('Bosch'),
  ('Vivotek'),
  ('Imou'),
  ('Ezviz'),
  ('Reolink'),
  ('CP Plus'),
  ('IDIS'),
  ('Milesight'),
  ('Avigilon'),
  ('Pelco'),
  ('Panasonic'),
  ('Samsung'),
  -- network
  ('Cisco'),
  ('Ubiquiti'),
  ('TP-Link'),
  ('MikroTik'),
  ('Ruijie'),
  ('H3C'),
  ('Aruba'),
  ('Fortinet'),
  ('Huawei'),
  ('ZTE'),
  ('Netgear'),
  ('D-Link'),
  ('Grandstream'),
  ('Juniper'),
  ('Draytek'),
  ('Tenda'),
  ('Mercusys'),
  ('Sophos'),
  ('Palo Alto Networks'),
  ('SonicWall'),
  ('Ruckus'),
  ('EnGenius'),
  ('Planet'),
  ('Allied Telesis'),
  -- printers
  ('HP'),
  ('Canon'),
  ('Epson'),
  ('Brother'),
  ('Kyocera'),
  ('Xerox'),
  ('Ricoh'),
  ('Lexmark'),
  ('Sharp'),
  ('Pantum'),
  ('Xprinter'),
  ('Zebra'),
  -- access control and power
  ('ZKTeco'),
  ('Suprema'),
  ('HID Global'),
  ('APC'),
  ('Eaton'),
  -- storage and compute
  ('Synology'),
  ('QNAP'),
  ('Dell'),
  ('Lenovo'),
  ('Seagate')
on conflict (name) do nothing;

/**
 * Puts the catalogue into one tenant. Idempotent: a second run inserts nothing, because
 * the unique index on (tenant_id, lower(name)) already holds every name, whether it came
 * from here or from a person typing it.
 */
create or replace function seed_tenant_manufacturers(p_tenant uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  seeded integer;
begin
  insert into manufacturers (tenant_id, name)
  select p_tenant, c.name
  from manufacturer_catalog c
  on conflict (tenant_id, lower(name)) do nothing;

  get diagnostics seeded = row_count;
  return seeded;
end;
$$;

-- A function that writes into a named tenant must not be callable by a tenant role:
-- that would be a cross-tenant insert.
revoke all on function seed_tenant_manufacturers(uuid) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function seed_tenant_manufacturers(uuid) from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function seed_tenant_manufacturers(uuid) from authenticated';
  end if;
end;
$$;

-- Every tenant that exists today.
select seed_tenant_manufacturers(id) from tenants;

-- Every tenant created after this migration starts with the same list.
create or replace function tenants_seed_manufacturers()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform seed_tenant_manufacturers(new.id);
  return new;
end;
$$;

revoke all on function tenants_seed_manufacturers() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function tenants_seed_manufacturers() from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function tenants_seed_manufacturers() from authenticated';
  end if;
end;
$$;

create trigger tenants_seed_manufacturers after insert on tenants
  for each row execute function tenants_seed_manufacturers();
