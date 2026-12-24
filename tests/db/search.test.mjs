/**
 * The unified search, run against the real migrations in an in-memory Postgres.
 *
 * The unit tests prove the service's rules; this proves the statement itself runs on
 * the real schema and answers the two questions a technician actually types: a serial
 * number, and an IP address. An address hangs off an interface, and an interface off an
 * asset, so an IP match that skips that join would look right in review and find
 * nothing in practice.
 *
 * The SQL is read out of the repository file rather than copied here, so this test
 * cannot pass against a query the API no longer runs.
 *
 * Not proven here: connection-pool behaviour, Supabase-specific extensions, or
 * performance at scale. Those need a real project.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const MIGRATIONS = fileURLToPath(new URL('../../infrastructure/supabase/migrations/', import.meta.url));
const REPOSITORY = fileURLToPath(
  new URL('../../apps/api/src/modules/search/infrastructure/search.repository.ts', import.meta.url),
);

const TENANT_A = '11111111-1111-1111-1111-111111111111';
const TENANT_B = '22222222-2222-2222-2222-222222222222';
const USER_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const CUSTOMER = '33333333-3333-3333-3333-333333333333';
const SITE = '44444444-4444-4444-4444-444444444444';
const ASSET = '55555555-5555-5555-5555-555555555555';
const NETWORK = '66666666-6666-6666-6666-666666666666';
const SEGMENT = '77777777-7777-7777-7777-777777777777';
const INTERFACE = '88888888-8888-8888-8888-888888888888';
const ADDRESS = '99999999-9999-9999-9999-999999999999';
const DOCUMENT = 'aaaaaaaa-0000-0000-0000-000000000001';

const claimsA = { sub: USER_A, tenant_id: TENANT_A, role: 'authenticated', aal: 'aal2' };
const claimsB = { sub: USER_A, tenant_id: TENANT_B, role: 'authenticated', aal: 'aal2' };

const SEARCH_SQL = (() => {
  const source = readFileSync(REPOSITORY, 'utf8');
  const match = source.match(/const SEARCH_SQL = `([\s\S]*?)`;/);
  assert.ok(match, 'SEARCH_SQL is not a template literal in search.repository.ts any more');
  return match[1];
})();

const STORAGE_FIXTURE = `
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'supabase_storage_admin') then
      create role supabase_storage_admin nologin;
    end if;
  end $$;
  create schema if not exists storage;
  create table if not exists storage.buckets (
    id text primary key, name text not null, owner uuid, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[],
    created_at timestamptz default now(), updated_at timestamptz default now()
  );
  create table if not exists storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id), name text, owner uuid,
    created_at timestamptz default now(), updated_at timestamptz default now(), metadata jsonb
  );
  alter table storage.objects owner to supabase_storage_admin;
  alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated;
  grant usage on schema storage to supabase_storage_admin;
  grant usage on schema storage to public;
  grant select, insert on storage.objects to authenticated;
`;

let db;

async function asTenant(claims, fn) {
  await db.exec('set role authenticated');
  await db.exec('begin');
  try {
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    return await fn();
  } finally {
    await db.exec('rollback');
    await db.exec('reset role');
  }
}

async function search(claims, options) {
  const rows = await asTenant(claims, () =>
    db.query(SEARCH_SQL, [
      `%${options.term}%`,
      options.tenantId ?? TENANT_A,
      options.term,
      `${options.term}%`,
      options.types ?? ['asset', 'site', 'customer', 'network', 'document'],
      (options.limit ?? 20) + 1,
    ]),
  );
  return rows.rows;
}

before(async () => {
  db = await PGlite.create();
  await db.exec(`
    create role authenticated nologin nobypassrls;
    create role techmap_api login nobypassrls;
    grant authenticated to techmap_api;
    create table if not exists schema_migrations (
      version text primary key, name text not null, checksum text not null,
      applied_at timestamptz not null default now()
    );
  `);
  await db.exec(STORAGE_FIXTURE);
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql') && !f.endsWith('.down.sql')).sort()) {
    await db.exec(readFileSync(MIGRATIONS + file, 'utf8'));
  }

  await db.exec(`
    insert into tenants (id, name, slug) values ('${TENANT_A}','Tenant A','a'), ('${TENANT_B}','Tenant B','b');
    insert into users (id, email) values ('${USER_A}','a@x.test');
    insert into tenant_memberships (tenant_id, user_id, role, status) values
      ('${TENANT_A}','${USER_A}','tenant_owner','active'),
      ('${TENANT_B}','${USER_A}','tenant_owner','active');

    insert into customers (id, tenant_id, name) values ('${CUSTOMER}','${TENANT_A}','Cairo Festival City');
    insert into sites (id, tenant_id, customer_id, name) values ('${SITE}','${TENANT_A}','${CUSTOMER}','Main plant room');
    insert into assets (id, tenant_id, site_id, name, serial_number)
      values ('${ASSET}','${TENANT_A}','${SITE}','Core switch','FOC2345X0AB');
    insert into networks (id, tenant_id, site_id, name, kind)
      values ('${NETWORK}','${TENANT_A}','${SITE}','Floor 3 LAN','lan');
    insert into network_segments (id, tenant_id, network_id, cidr, name)
      values ('${SEGMENT}','${TENANT_A}','${NETWORK}','10.20.0.0/24','Floor 3 users');
    insert into network_interfaces (id, tenant_id, asset_id, name, mac_address)
      values ('${INTERFACE}','${TENANT_A}','${ASSET}','Gi1/0/1','aa:bb:cc:dd:ee:01');
    insert into interface_addresses (id, tenant_id, interface_id, address)
      values ('${ADDRESS}','${TENANT_A}','${INTERFACE}','10.20.0.5');
    insert into documents (id, tenant_id, title, kind, storage_path, original_filename, mime_type, byte_size)
      values ('${DOCUMENT}','${TENANT_A}','Floor 3 patching','drawing',
              '${TENANT_A}/${DOCUMENT}','floor3-patching.pdf','application/pdf',1024);
  `);
});

after(async () => {
  await db.close();
});

test('a serial number finds the asset and says that is what matched', async () => {
  const rows = await search(claimsA, { term: 'FOC2345X0AB' });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].entity, 'asset');
  assert.equal(rows[0].id, ASSET);
  assert.equal(rows[0].matched, 'serialNumber');
  assert.match(rows[0].subtitle, /FOC2345X0AB/);
  assert.equal(rows[0].customer_id, CUSTOMER);
});

test('an IP address finds the asset that holds it, through its interface', async () => {
  const rows = await search(claimsA, { term: '10.20.0.5' });
  const asset = rows.find((row) => row.entity === 'asset');
  assert.ok(asset, 'the address on the interface did not lead back to its asset');
  assert.equal(asset.id, ASSET);
  assert.equal(asset.matched, 'ipAddress');
});

test('a MAC address finds the asset too', async () => {
  const rows = await search(claimsA, { term: 'aa:bb:cc:dd:ee:01' });
  const asset = rows.find((row) => row.entity === 'asset');
  assert.ok(asset);
  assert.equal(asset.matched, 'macAddress');
});

test('a customer name, a CIDR and a document filename each find their record', async () => {
  const customer = await search(claimsA, { term: 'Cairo' });
  assert.equal(customer[0].entity, 'customer');
  assert.equal(customer[0].matched, 'name');

  const segment = await search(claimsA, { term: '10.20.0.0/24' });
  const network = segment.find((row) => row.entity === 'network');
  assert.ok(network);
  assert.equal(network.matched, 'cidr');
  assert.equal(network.subtitle, '10.20.0.0/24');

  const document = await search(claimsA, { term: 'floor3' });
  const found = document.find((row) => row.entity === 'document');
  assert.ok(found);
  assert.equal(found.matched, 'filename');
});

test('an exact match ranks above a partial one', async () => {
  const rows = await search(claimsA, { term: 'Main plant room' });
  assert.equal(rows[0].entity, 'site');
  assert.equal(rows[0].title, 'Main plant room');
});

test('the types filter keeps the query to what was asked for', async () => {
  const rows = await search(claimsA, { term: 'Floor 3', types: ['document'] });
  assert.ok(rows.length > 0);
  assert.ok(rows.every((row) => row.entity === 'document'));
});

test('another tenant sees none of it', async () => {
  const rows = await search(claimsB, { term: 'FOC2345X0AB' });
  assert.equal(rows.length, 0);
});
