-- Day-one manufacturers and models, and a model a person can type when the list has none.
--
-- Mo asked on 2026-12-31 for the model list not to be empty on day one: the cameras, routers,
-- access points and printers Compu Mob actually installs should already be there, for the
-- companies that already exist as well as the ones created later. A seeded row is an ordinary
-- row in the tenant's own tables: editable, renamable, and nothing depends on it being there.
--
-- He also asked for a model he can type when the exact one is missing, and for it to be kept.
-- That is `assets.model_text`: an asset has either a model from the list or the text somebody
-- typed, never both, and the text is never silently matched to a list row.
--
-- Additive only: two functions, one trigger, one nullable column and two guards. Nothing is
-- renamed, dropped or rewritten, and no existing asset row is touched.
--
-- ADR-0038. Transaction control is owned by the runner: this file must not contain BEGIN/COMMIT.

/**
 * The catalogue Compu Mob starts from, per manufacturer. Kept in one place so the migration and
 * every future company seed the same list.
 */
create or replace function seeded_catalog()
returns table (manufacturer text, model text)
language sql
immutable
as $$
  values
    ('Hikvision', 'DS-2CD1043G0-I'),
    ('Hikvision', 'DS-2CD2143G2-I'),
    ('Hikvision', 'DS-2CD2347G2-LU'),
    ('Hikvision', 'DS-2CD2T47G2-L'),
    ('Hikvision', 'DS-2DE4A425IW-AE'),
    ('Hikvision', 'DS-7608NI-K2'),
    ('Tiandy', 'TC-C32GN'),
    ('Tiandy', 'TC-C34GN'),
    ('Tiandy', 'TC-C35GN'),
    ('Tiandy', 'TC-R3110'),
    ('Dahua', 'IPC-HDW2231T-AS-S2'),
    ('Dahua', 'IPC-HDW2431T-AS-S2'),
    ('Dahua', 'IPC-HFW2431T-AS-S2'),
    ('Dahua', 'IPC-HDBW2431E-AS-S2'),
    ('Dahua', 'NVR4108HS-8P-4KS2'),
    ('Uniview', 'IPC2124LE-ASF28K-G'),
    ('Uniview', 'IPC324LE-DF28K-G'),
    ('Uniview', 'IPC3614LE-ADF28K-G'),
    ('Uniview', 'NVR301-08X-P8'),
    ('TP-Link', 'ER605'),
    ('TP-Link', 'ER7206'),
    ('TP-Link', 'EAP225'),
    ('TP-Link', 'EAP610'),
    ('TP-Link', 'EAP650'),
    ('TP-Link', 'Deco X50'),
    ('HP', 'LaserJet Pro M404dn'),
    ('HP', 'LaserJet MFP M428fdw'),
    ('HP', 'DeskJet 2720e'),
    ('Canon', 'i-SENSYS MF3010'),
    ('Canon', 'PIXMA G3420'),
    ('Epson', 'EcoTank L3250'),
    ('Epson', 'EcoTank L3150'),
    ('Brother', 'HL-L2350DW'),
    ('Brother', 'DCP-L2540DW'),
    ('Xerox', 'Phaser 3020'),
    ('Xerox', 'WorkCentre 3025');
$$;

/**
 * Puts the seeded catalogue into one company, skipping anything it already has.
 *
 * Matching is on the lowercased name, the same key the unique indexes use, so a company that
 * already typed "Hikvision" or a model of its own gets no duplicate and keeps its own row.
 * SECURITY DEFINER because it runs while a company is being created, before the caller belongs
 * to it and while RLS would otherwise refuse the insert.
 */
create or replace function seed_tenant_catalog(p_tenant_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_tenant_id is null then
    return;
  end if;

  insert into manufacturers (tenant_id, name)
  select distinct p_tenant_id, s.manufacturer
    from seeded_catalog() s
   where not exists (
     select 1 from manufacturers m
      where m.tenant_id = p_tenant_id and lower(m.name) = lower(s.manufacturer)
   );

  insert into device_models (tenant_id, manufacturer_id, name)
  select p_tenant_id, m.id, s.model
    from seeded_catalog() s
    join manufacturers m
      on m.tenant_id = p_tenant_id and lower(m.name) = lower(s.manufacturer)
   where not exists (
     select 1 from device_models d
      where d.manufacturer_id = m.id and lower(d.name) = lower(s.model)
   );
end;
$$;

/** A company created from now on starts with the same catalogue, whatever path created it. */
create or replace function seed_catalog_on_new_tenant()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform seed_tenant_catalog(new.id);
  return new;
end;
$$;

create trigger tenants_seed_catalog after insert on tenants
  for each row execute function seed_catalog_on_new_tenant();

-- Every company that already exists gets it now, in the same transaction as the schema change.
do $$
declare
  tenant_row record;
begin
  for tenant_row in select id from tenants loop
    perform seed_tenant_catalog(tenant_row.id);
  end loop;
end;
$$;

-- New functions are executable by PUBLIC by default; the seed helper is reached through the
-- trigger and by nobody's request, so close it to the request roles.
revoke all on function seed_tenant_catalog(uuid) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function seed_tenant_catalog(uuid) from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function seed_tenant_catalog(uuid) from authenticated';
  end if;
end;
$$;

-- A model somebody typed, for the device whose exact model is not in the list.
alter table assets add column model_text text;

alter table assets
  add constraint assets_model_text_length
    check (model_text is null or length(btrim(model_text)) between 1 and 120),
  -- One source of truth per asset: a row from the list, or the text typed, never both.
  add constraint assets_model_one_source
    check (model_id is null or model_text is null);

comment on column assets.model_text is
  'The model as the person typed it, when the list has no row for it. Null when model_id is set (ADR-0038).';
