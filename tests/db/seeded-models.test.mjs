/**
 * Day-one manufacturers and models (ADR-0038): a company starts with the catalogue Compu Mob
 * installs, an existing company gets it too, nothing duplicates on a second run, and a model
 * somebody typed is kept on the asset without pretending to be a row in the list.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const MIGRATIONS = fileURLToPath(new URL('../../infrastructure/supabase/migrations/', import.meta.url));
const STORAGE_FIXTURE = `
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'supabase_storage_admin') then
      create role supabase_storage_admin nologin;
    end if;
  end $$;
  create schema if not exists storage;
  create table if not exists storage.buckets (id text primary key, name text not null, owner uuid, public boolean default false, file_size_limit bigint, allowed_mime_types text[], created_at timestamptz default now(), updated_at timestamptz default now());
  create table if not exists storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text, owner uuid, created_at timestamptz default now(), updated_at timestamptz default now(), metadata jsonb);
  alter table storage.objects owner to supabase_storage_admin;
  alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated;
  grant usage on schema storage to supabase_storage_admin;
  grant usage on schema storage to public;
  grant select, insert on storage.objects to authenticated;
`;

const EXISTING = '11111111-1111-1111-1111-111111111111';
const FRESH = '22222222-2222-2222-2222-222222222222';
const CUSTOMER = '33333333-3333-3333-3333-333333333333';
const SITE = '44444444-4444-4444-4444-444444444444';

let db;

before(async () => {
  db = await PGlite.create();
  await db.exec(`
    create role authenticated nologin nobypassrls;
    create role anon nologin nobypassrls;
    create role techmap_api login nobypassrls;
    grant authenticated to techmap_api;
    create table if not exists schema_migrations (version text primary key, name text not null, checksum text not null, applied_at timestamptz not null default now());
  `);
  await db.exec(STORAGE_FIXTURE);
  const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql') && !f.endsWith('.down.sql')).sort();
  // A company that already exists when the seeding migration runs.
  for (const file of files) {
    if (file.includes('storage_bucket')) continue;
    if (file.startsWith('20261231080000')) {
      await db.query(`insert into tenants (id, name, slug) values ($1, 'Existing Co', 'existing-co')`, [EXISTING]);
    }
    await db.exec(readFileSync(MIGRATIONS + file, 'utf8'));
  }
});

after(async () => {
  await db.close();
});

/** The seeded manufacturers only: a company may hold rows of its own beside them. */
const SEEDED = ['Brother', 'Canon', 'Dahua', 'Epson', 'HP', 'Hikvision', 'Tiandy', 'TP-Link', 'Uniview', 'Xerox'];

const catalog = async (tenantId) =>
  db.query(
    `select m.name as manufacturer, count(d.id)::int as models
       from manufacturers m left join device_models d on d.manufacturer_id = m.id
      where m.tenant_id = $1 and m.name = any($2::text[]) group by m.name order by m.name`,
    [tenantId, SEEDED],
  );

test('a company that already existed gets the catalogue when the migration runs', async () => {
  const { rows } = await catalog(EXISTING);
  assert.ok(rows.length >= 10, `expected the seeded manufacturers, got ${rows.length}`);
  const hikvision = rows.find((row) => row.manufacturer === 'Hikvision');
  assert.equal(hikvision.models, 6);
  const tplink = rows.find((row) => row.manufacturer === 'TP-Link');
  assert.equal(tplink.models, 6);
});

test('a company created afterwards gets the same catalogue from the trigger', async () => {
  await db.query(`insert into tenants (id, name, slug) values ($1, 'Fresh Co', 'fresh-co')`, [FRESH]);
  const { rows } = await catalog(FRESH);
  const existing = (await catalog(EXISTING)).rows;
  assert.deepEqual(rows, existing);
});

test('running the seed again adds nothing and keeps the company its own rows', async () => {
  await db.query(`insert into manufacturers (tenant_id, name) values ($1, 'Hikvision') on conflict do nothing`, [FRESH]).catch(() => {});
  const before = await db.query(`select count(*)::int as n from device_models where tenant_id = $1`, [FRESH]);
  await db.query('select seed_tenant_catalog($1)', [FRESH]);
  await db.query('select seed_tenant_catalog($1)', [FRESH]);
  const after = await db.query(`select count(*)::int as n from device_models where tenant_id = $1`, [FRESH]);
  assert.equal(after.rows[0].n, before.rows[0].n);
});

test('a seeded row is an ordinary row: it can be renamed', async () => {
  const { rows } = await db.query(
    `select d.id from device_models d join manufacturers m on m.id = d.manufacturer_id
      where m.tenant_id = $1 and m.name = 'TP-Link' and d.name = 'ER605'`,
    [FRESH],
  );
  await db.query(`update device_models set name = 'ER605 v2' where id = $1`, [rows[0].id]);
  const renamed = await db.query(`select name from device_models where id = $1`, [rows[0].id]);
  assert.equal(renamed.rows[0].name, 'ER605 v2');
});

test('an asset keeps a typed model, and refuses a typed model beside a picked one', async () => {
  await db.query(`insert into customers (id, tenant_id, name) values ($1, $2, 'C')`, [CUSTOMER, FRESH]);
  await db.query(`insert into sites (id, tenant_id, customer_id, name) values ($1, $2, $3, 'S')`, [SITE, FRESH, CUSTOMER]);
  const typed = await db.query(
    `insert into assets (tenant_id, site_id, name, status, model_text) values ($1, $2, 'Typed model camera', 'active', 'DS-2CD2043G2-IU') returning model_text, model_id`,
    [FRESH, SITE],
  );
  assert.equal(typed.rows[0].model_text, 'DS-2CD2043G2-IU');
  assert.equal(typed.rows[0].model_id, null);

  const model = await db.query(
    `select d.id, d.manufacturer_id from device_models d join manufacturers m on m.id = d.manufacturer_id
      where m.tenant_id = $1 and d.name = 'ER605 v2'`,
    [FRESH],
  );
  await assert.rejects(
    db.query(
      `insert into assets (tenant_id, site_id, name, status, manufacturer_id, model_id, model_text)
       values ($1, $2, 'Both', 'active', $3, $4, 'DS-2CD2043G2-IU')`,
      [FRESH, SITE, model.rows[0].manufacturer_id, model.rows[0].id],
    ),
    /assets_model_one_source|check constraint/i,
  );
});
