/**
 * The asset tag is the company's own sequence (ADR-0039): CM-001 onwards, per company, never
 * reused, and the assets that existed before the change were renumbered in creation order.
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

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';
const CUSTOMER_A = '33333333-3333-3333-3333-333333333333';
const CUSTOMER_B = '44444444-4444-4444-4444-444444444444';
const SITE_A = '55555555-5555-5555-5555-555555555555';
const SITE_B = '66666666-6666-6666-6666-666666666666';
const TAG_MIGRATION = '20261231100000_asset_tag_cm_sequence.sql';

let db;

/**
 * Passing NULL for asset_tag would override the column default (and the generator), so the tag is
 * only named in the statement when the test supplies one.
 */
const addAsset = (tenantId, siteId, name, tag = null) =>
  tag === null
    ? db.query(
        `insert into assets (tenant_id, site_id, name, status) values ($1, $2, $3, 'active') returning asset_tag`,
        [tenantId, siteId, name],
      )
    : db.query(
        `insert into assets (tenant_id, site_id, name, status, asset_tag) values ($1, $2, $3, 'active', $4) returning asset_tag`,
        [tenantId, siteId, name, tag],
      );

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
  for (const file of files) {
    if (file.includes('storage_bucket')) continue;
    if (file === TAG_MIGRATION) {
      // Two companies with assets made the old way, so the renumber has something to renumber.
      await db.query(`insert into tenants (id, name, slug) values ($1, 'Alpha', 'alpha'), ($2, 'Beta', 'beta')`, [A, B]);
      await db.query(`insert into customers (id, tenant_id, name) values ($1, $2, 'Alpha Co'), ($3, $4, 'Beta Co')`, [CUSTOMER_A, A, CUSTOMER_B, B]);
      await db.query(`insert into sites (id, tenant_id, customer_id, name) values ($1, $2, $3, 'Alpha Site'), ($4, $5, $6, 'Beta Site')`, [SITE_A, A, CUSTOMER_A, SITE_B, B, CUSTOMER_B]);
      await addAsset(A, SITE_A, 'first ever');
      await addAsset(A, SITE_A, 'second ever');
      await addAsset(B, SITE_B, 'beta first');
    }
    await db.exec(readFileSync(MIGRATIONS + file, 'utf8'));
  }
});

after(async () => {
  await db.close();
});

test('the assets that already existed were renumbered per company, in creation order', async () => {
  const { rows } = await db.query(`select tenant_id, name, asset_tag from assets order by tenant_id, asset_tag`);
  assert.deepEqual(
    rows.map((row) => `${row.tenant_id === A ? 'A' : 'B'}:${row.name}=${row.asset_tag}`),
    ['A:first ever=CM-001', 'A:second ever=CM-002', 'B:beta first=CM-001'],
  );
});

test('a new asset takes the next number of its own company', async () => {
  assert.equal((await addAsset(A, SITE_A, 'third')).rows[0].asset_tag, 'CM-003');
  assert.equal((await addAsset(B, SITE_B, 'beta second')).rows[0].asset_tag, 'CM-002');
});

test('a number is never handed out twice, even after the asset is archived', async () => {
  await db.query(`update assets set archived_at = now() where tenant_id = $1 and asset_tag = 'CM-003'`, [A]);
  assert.equal((await addAsset(A, SITE_A, 'fourth')).rows[0].asset_tag, 'CM-004');
});

test('the sequence runs past 999 without changing shape', async () => {
  await db.query(`update tenant_asset_tag_counters set last_number = 999 where tenant_id = $1`, [A]);
  assert.equal((await addAsset(A, SITE_A, 'past the hundreds')).rows[0].asset_tag, 'CM-1000');
  assert.equal((await addAsset(A, SITE_A, 'and on')).rows[0].asset_tag, 'CM-1001');
});

test('two companies can both hold CM-001', async () => {
  const { rows } = await db.query(`select count(*)::int as n from assets where asset_tag = 'CM-001'`);
  assert.equal(rows[0].n, 2);
});

test('an old TM- tag is still a valid tag, and the tag stays immutable after insert', async () => {
  const created = await addAsset(A, SITE_A, 'a device with its own label', 'TM-000123');
  assert.equal(created.rows[0].asset_tag, 'TM-000123');
  await assert.rejects(
    db.query(`update assets set asset_tag = 'CM-999' where asset_tag = 'TM-000123'`),
    /immutable/i,
  );
});

test('a tag in neither shape is refused', async () => {
  await assert.rejects(addAsset(A, SITE_A, 'bad tag', 'XX-1'), /assets_tag_format|check constraint/i);
});
