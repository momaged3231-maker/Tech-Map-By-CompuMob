/**
 * The asset lists show the device's address and what the connector last saw of it, in place of
 * the generated tag (ADR-0037). This proves the read the list is built on, on the real migrations:
 * a documented device with an interface address, a device the connector saw in the newest run, one
 * it saw three days ago and missed since, and one nobody has ever reported.
 *
 * What this does not prove: the production connector, or the screen itself. Those are the live
 * proof, not this file.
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

const T = '11111111-1111-1111-1111-111111111111';
const C = '33333333-3333-3333-3333-333333333333';
const S = '44444444-4444-4444-4444-444444444444';
const TOKEN = '55555555-5555-5555-5555-555555555555';
const OLD_RUN = '66666666-6666-6666-6666-666666666666';
const NEW_RUN = '77777777-7777-7777-7777-777777777777';
const IFACE = 'cccccccc-1111-1111-1111-111111111111';
const DOCUMENTED = '88888888-8888-8888-8888-888888888888';
const ONLINE = '99999999-9999-9999-9999-999999999999';
const OFFLINE = 'aaaaaaaa-1111-1111-1111-111111111111';
const UNSEEN = 'bbbbbbbb-1111-1111-1111-111111111111';

/** The same read the repository builds: the address, the last sighting, and the newest run. */
const PRIMARY_ADDRESS = `(select host(ia.address)
    from network_interfaces ni
    join interface_addresses ia on ia.interface_id = ni.id and ia.tenant_id = ni.tenant_id
   where ni.asset_id = assets.id and ni.tenant_id = assets.tenant_id
   order by ia.is_primary desc, ia.address
   limit 1)`;
const LAST_OBSERVED_ADDRESS = `(select host(c.last_address)
    from discovery_candidates c
   where c.asset_id = assets.id and c.tenant_id = assets.tenant_id and c.last_address is not null
   order by c.last_seen_at desc
   limit 1)`;
const ADDRESS = `coalesce(${PRIMARY_ADDRESS}, ${LAST_OBSERVED_ADDRESS})`;
const SCAN = `${ADDRESS} as ip_address,
  (select max(c.last_seen_at) from discovery_candidates c
    where c.asset_id = assets.id and c.tenant_id = assets.tenant_id) as last_seen_at,
  (select bool_or(c.last_run_id = (select r.id from discovery_runs r
                                    where r.tenant_id = assets.tenant_id and r.site_id = assets.site_id
                                      and r.finished_at is not null
                                    order by r.started_at desc limit 1))
     from discovery_candidates c
    where c.asset_id = assets.id and c.tenant_id = assets.tenant_id) as seen_in_latest_run`;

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
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql') && !f.endsWith('.down.sql')).sort()) {
    const sql = readFileSync(MIGRATIONS + file, 'utf8');
    // The bucket policies need the Supabase storage owner's own session, which PGlite cannot
    // assume; the bucket table itself is present above.
    if (file.includes('storage_bucket')) continue;
    await db.exec(sql);
  }

  await db.query(`insert into tenants (id, name, slug) values ($1, 'Acme', 'acme')`, [T]);
  await db.query(`insert into customers (id, tenant_id, name) values ($1, $2, 'Acme')`, [C, T]);
  await db.query(`insert into sites (id, tenant_id, customer_id, name) values ($1, $2, $3, 'HQ')`, [S, T, C]);
  await db.query(
    `insert into connector_tokens (id, tenant_id, site_id, label, token_prefix, token_hash, expires_at)
     values ($1, $2, $3, 'agent', 'abcdef123456', repeat('a', 64), now() + interval '30 days')`,
    [TOKEN, T, S],
  );
  for (const [id, key, started] of [
    [OLD_RUN, 'run-old', `now() - interval '3 days'`],
    [NEW_RUN, 'run-new', `now() - interval '1 hour'`],
  ]) {
    await db.query(
      `insert into discovery_runs (id, tenant_id, site_id, token_id, run_key, started_at, finished_at, agent_version)
       values ($1, $2, $3, $4, $5, ${started}, ${started} + interval '4 minutes', '1.2.0')`,
      [id, T, S, TOKEN, key],
    );
  }

  // Documented: two addresses on one interface, one of them primary. No scan has ever reported it.
  await db.query(`insert into assets (id, tenant_id, site_id, name, status) values ($1, $2, $3, 'Core switch', 'active')`, [DOCUMENTED, T, S]);
  await db.query(`insert into network_interfaces (id, tenant_id, asset_id, name) values ($1, $2, $3, 'Gi0/1')`, [IFACE, T, DOCUMENTED]);
  await db.query(`insert into interface_addresses (tenant_id, interface_id, address, is_primary) values ($1, $2, '10.20.30.4/24', true)`, [T, IFACE]);
  await db.query(`insert into interface_addresses (tenant_id, interface_id, address) values ($1, $2, '192.168.1.9/24')`, [T, IFACE]);

  // Observed and present in the newest run: no interfaces, the address the connector reported.
  await db.query(`insert into assets (id, tenant_id, site_id, name, status) values ($1, $2, $3, 'Lobby AP', 'active')`, [ONLINE, T, S]);
  await db.query(
    `insert into discovery_candidates (tenant_id, site_id, device_key, asset_id, last_address, first_seen_at, last_seen_at, last_run_id, state)
     values ($1, $2, 'mac-aa', $3, '10.20.30.51/24', now() - interval '3 days', now() - interval '1 hour', $4, 'linked')`,
    [T, S, ONLINE, NEW_RUN],
  );

  // Observed three days ago and missed by the newest run.
  await db.query(`insert into assets (id, tenant_id, site_id, name, status) values ($1, $2, $3, 'Store room switch', 'active')`, [OFFLINE, T, S]);
  await db.query(
    `insert into discovery_candidates (tenant_id, site_id, device_key, asset_id, last_address, first_seen_at, last_seen_at, last_run_id, state)
     values ($1, $2, 'mac-bb', $3, '10.20.30.77/24', now() - interval '10 days', now() - interval '3 days', $4, 'linked')`,
    [T, S, OFFLINE, OLD_RUN],
  );

  // Documented, no address, no observation at all.
  await db.query(`insert into assets (id, tenant_id, site_id, name, status) values ($1, $2, $3, 'Spare firewall', 'planned')`, [UNSEEN, T, S]);
});

after(async () => {
  await db.close();
});

const list = (search = '%') =>
  db.query(
    `select id, asset_tag, name, ${SCAN} from assets
      where tenant_id = $1 and (asset_tag || ' ' || name || ' ' || coalesce(${ADDRESS}, '')) ilike $2
      order by name asc, id asc`,
    [T, search],
  );

test('the primary interface address wins over another address on the same interface', async () => {
  const { rows } = await list('%Core switch%');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].ip_address, '10.20.30.4');
  assert.equal(rows[0].last_seen_at, null);
  assert.equal(rows[0].seen_in_latest_run, null);
});

test('a device the newest run saw reads as online, from the address the connector reported', async () => {
  const { rows } = await list('%Lobby AP%');
  assert.equal(rows[0].ip_address, '10.20.30.51');
  assert.equal(rows[0].seen_in_latest_run, true);
  assert.ok(rows[0].last_seen_at instanceof Date);
});

test('a device the newest run missed reads as offline with the time it was last seen', async () => {
  const { rows } = await list('%Store room%');
  assert.equal(rows[0].ip_address, '10.20.30.77');
  assert.equal(rows[0].seen_in_latest_run, false);
  assert.ok(rows[0].last_seen_at instanceof Date);
});

test('a device no scan ever reported carries no address and no state', async () => {
  const { rows } = await list('%Spare firewall%');
  assert.equal(rows[0].ip_address, null);
  assert.equal(rows[0].last_seen_at, null);
  assert.equal(rows[0].seen_in_latest_run, null);
});

test('the generated tag stays on the row, and searching finds a device by part of its address', async () => {
  const { rows } = await list('%10.20.30.77%');
  assert.deepEqual(rows.map((r) => r.name), ['Store room switch']);
  // The tag is the company's own sequence since ADR-0039, so it is CM-xxx here; what matters is
  // that the row still carries a tag at all.
  assert.match(rows[0].asset_tag, /^(TM|CM)-[0-9]{3,}$/);
});
