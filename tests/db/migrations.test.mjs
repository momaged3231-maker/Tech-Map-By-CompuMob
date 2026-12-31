/**
 * Applies the real migrations in infrastructure/supabase/migrations to an
 * in-memory PGlite database and proves the tenant isolation policies behave.
 *
 * What this proves: the SQL applies cleanly in order, the down migration is a
 * real rollback, and the RLS policies scope reads and writes by tenant context.
 * What it does not prove: connection-pool isolation or Supabase-specific
 * behaviour (pooler, auth schema, GoTrue). Those need a real project.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const MIGRATIONS = fileURLToPath(new URL('../../infrastructure/supabase/migrations/', import.meta.url));
const TENANT_A = '11111111-1111-1111-1111-111111111111';
const TENANT_B = '22222222-2222-2222-2222-222222222222';
const USER_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const USER_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const USER_C = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

const files = () =>
  readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql') && !f.endsWith('.down.sql'))
    .sort();

let db;

/**
 * A PGlite database prepared the way the runner expects: the roles Supabase
 * provides, and the runner's own schema_migrations table. Both setup blocks in
 * this file use it so every migration is applied to the same shape of database.
 */
async function freshDatabase() {
  const database = await PGlite.create();
  await database.exec(`
    create role authenticated nologin nobypassrls;
    create role anon nologin nobypassrls;
    create role techmap_api login nobypassrls;
    grant authenticated to techmap_api;
  `);
  // Mirrors ensureTable() in infrastructure/supabase/scripts/migrate.mjs.
  await database.exec(`
    create table if not exists schema_migrations (
      version text primary key,
      name text not null,
      checksum text not null,
      applied_at timestamptz not null default now()
    )
  `);
  return database;
}


/**
 * Supabase ships the `storage` schema; PGlite does not. These are the columns the
 * storage migration touches, so the bucket and its policies are exercised for real
 * rather than skipped.
 */
const STORAGE_FIXTURE = `
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'supabase_storage_admin') then
      create role supabase_storage_admin nologin;
    end if;
  end $$;
  create schema if not exists storage;
  create table if not exists storage.buckets (
    id text primary key,
    name text not null,
    owner uuid,
    public boolean default false,
    file_size_limit bigint,
    allowed_mime_types text[],
    created_at timestamptz default now(),
    updated_at timestamptz default now()
  );
  create table if not exists storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text,
    owner uuid,
    created_at timestamptz default now(),
    updated_at timestamptz default now(),
    metadata jsonb
  );
  alter table storage.objects owner to supabase_storage_admin;
  alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated;
  grant usage on schema storage to supabase_storage_admin;
  grant usage on schema storage to public;
  grant select, insert on storage.objects to authenticated;
`;

/** The dashboard step, applied as the storage owner, from the file a maintainer pastes. */
const STORAGE_POLICIES = readFileSync(
  fileURLToPath(new URL('../../infrastructure/supabase/scripts/storage-policies.dashboard.sql', import.meta.url)),
  'utf8',
);

async function asTenant(claims, fn) {
  await db.exec('set role authenticated');
  await db.exec('begin');
  try {
    if (claims) {
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    }
    return await fn();
  } finally {
    await db.exec('rollback');
    await db.exec('reset role');
  }
}

before(async () => {
  db = await freshDatabase();
  await db.exec(STORAGE_FIXTURE);
  for (const file of files()) {
    await db.exec(readFileSync(MIGRATIONS + file, 'utf8'));
  }
  await db.exec(`
    insert into tenants (id, name, slug) values ('${TENANT_A}','Tenant A','a'), ('${TENANT_B}','Tenant B','b');
    insert into users (id, email) values ('${USER_A}','a@x.test'), ('${USER_B}','b@x.test'), ('${USER_C}','c@x.test');
    insert into tenant_memberships (tenant_id, user_id, role, status) values
      ('${TENANT_A}','${USER_A}','tenant_owner','active'),
      ('${TENANT_A}','${USER_B}','viewer','active'),
      ('${TENANT_B}','${USER_C}','tenant_owner','active');
  `);
});

after(async () => {
  await db.close();
});

const claimsA = { sub: USER_A, tenant_id: TENANT_A, role: 'authenticated', aal: 'aal2' };

test('every migration file has a matching down file', () => {
  for (const file of files()) {
    assert.ok(
      readdirSync(MIGRATIONS).includes(file.replace(/\.sql$/, '.down.sql')),
      `${file} has no .down.sql`,
    );
  }
});

test('memberships and tenants are scoped to the claim tenant', async () => {
  const rows = await asTenant(claimsA, () => db.query('select tenant_id from tenant_memberships'));
  assert.equal(rows.rows.length, 2);
  assert.ok(rows.rows.every((r) => r.tenant_id === TENANT_A));
  const tenants = await asTenant(claimsA, () => db.query('select id from tenants'));
  assert.deepEqual(tenants.rows.map((r) => r.id), [TENANT_A]);
});

test('users are visible only to self and same-tenant members', async () => {
  const rows = await asTenant(claimsA, () => db.query('select id from users order by id'));
  assert.deepEqual(rows.rows.map((r) => r.id), [USER_A, USER_B]);
});

test('cross-tenant insert is denied by policy', async () => {
  await assert.rejects(
    asTenant(claimsA, () =>
      db.query(`insert into tenant_memberships (tenant_id, user_id, role) values ('${TENANT_B}','${USER_C}','viewer')`),
    ),
    /row-level security|policy/i,
  );
});

test('no DELETE grant exists for any tenant table', async () => {
  await assert.rejects(
    asTenant(claimsA, () => db.query('delete from users')),
    /permission denied/i,
  );
  await assert.rejects(
    asTenant(claimsA, () => db.query('delete from tenant_memberships')),
    /permission denied/i,
  );
});

test('a user sees only their own memberships without a tenant claim', async () => {
  const rows = await asTenant({ sub: USER_A }, () =>
    db.query('select user_id from tenant_memberships order by user_id'),
  );
  assert.deepEqual(rows.rows.map((r) => r.user_id), [USER_A]);
});

test('missing claims see nothing', async () => {
  const rows = await asTenant(null, () => db.query('select id from tenant_memberships'));
  assert.equal(rows.rows.length, 0);
});

test('a tenant may update its own row', async () => {
  const result = await asTenant(claimsA, () =>
    db.query(`update tenants set name='A renamed' where id='${TENANT_A}'`),
  );
  assert.equal(result.affectedRows, 1);
});

test('customers and sites are tenant-scoped', async () => {
  await db.exec(`
    insert into customers (id, tenant_id, name) values
      ('c0000000-0000-0000-0000-00000000000a', '${TENANT_A}', 'Acme A'),
      ('c0000000-0000-0000-0000-00000000000b', '${TENANT_B}', 'Acme B');
    insert into sites (id, tenant_id, customer_id, name) values
      ('d0000000-0000-0000-0000-00000000000a', '${TENANT_A}', 'c0000000-0000-0000-0000-00000000000a', 'HQ A');
  `);
  const customers = await asTenant(claimsA, () => db.query('select id from customers'));
  assert.deepEqual(customers.rows.map((r) => r.id), ['c0000000-0000-0000-0000-00000000000a']);
  const sites = await asTenant(claimsA, () => db.query('select id from sites'));
  assert.deepEqual(sites.rows.map((r) => r.id), ['d0000000-0000-0000-0000-00000000000a']);
});

test('a site cannot be created against another tenant\'s customer', async () => {
  await assert.rejects(
    asTenant(claimsA, () =>
      db.query(
        `insert into sites (tenant_id, customer_id, name) values ('${TENANT_A}', 'c0000000-0000-0000-0000-00000000000b', 'Wrong')`,
      ),
    ),
    /row-level security|foreign key|policy/i,
  );
});

test('projects are tenant-scoped and cannot cross tenants or customers', async () => {
  await db.exec(`
    insert into sites (id, tenant_id, customer_id, name) values
      ('d0000000-0000-0000-0000-00000000000b', '${TENANT_B}', 'c0000000-0000-0000-0000-00000000000b', 'HQ B'),
      ('d0000000-0000-0000-0000-00000000000c', '${TENANT_A}', 'c0000000-0000-0000-0000-00000000000a', 'Branch A');
    insert into projects (id, tenant_id, customer_id, name) values
      ('e0000000-0000-0000-0000-00000000000a', '${TENANT_A}', 'c0000000-0000-0000-0000-00000000000a', 'Rollout A'),
      ('e0000000-0000-0000-0000-00000000000b', '${TENANT_B}', 'c0000000-0000-0000-0000-00000000000b', 'Rollout B');
  `);

  const seen = await asTenant(claimsA, () => db.query('select id from projects'));
  assert.deepEqual(seen.rows.map((r) => r.id), ['e0000000-0000-0000-0000-00000000000a']);

  await assert.rejects(
    asTenant(claimsA, () =>
      db.query(
        `insert into projects (tenant_id, customer_id, name) values ('${TENANT_B}', 'c0000000-0000-0000-0000-00000000000b', 'Sneaky')`,
      ),
    ),
    /row-level security|foreign key|policy/i,
  );

  await assert.rejects(
    asTenant(claimsA, () =>
      db.query(
        `insert into projects (tenant_id, customer_id, name) values ('${TENANT_A}', 'c0000000-0000-0000-0000-00000000000b', 'Wrong customer')`,
      ),
    ),
    /foreign key|policy/i,
  );
});

test('a project link cannot mix two customers', async () => {
  await db.query(
    `insert into project_sites (tenant_id, project_id, customer_id, site_id)
     values ('${TENANT_A}', 'e0000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'd0000000-0000-0000-0000-00000000000a')`,
  );

  // Another customer's site, and another tenant's site: both are refused by the
  // composite keys rather than by convention.
  await assert.rejects(
    db.query(
      `insert into project_sites (tenant_id, project_id, customer_id, site_id)
       values ('${TENANT_A}', 'e0000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'd0000000-0000-0000-0000-00000000000b')`,
    ),
    /foreign key/i,
  );

  await assert.rejects(
    asTenant(claimsA, () =>
      db.query(
        `insert into project_sites (tenant_id, project_id, customer_id, site_id)
         values ('${TENANT_B}', 'e0000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', 'd0000000-0000-0000-0000-00000000000b')`,
      ),
    ),
    /row-level security|policy|foreign key/i,
  );

  const links = await asTenant(claimsA, () => db.query('select site_id from project_sites'));
  assert.deepEqual(links.rows.map((r) => r.site_id), ['d0000000-0000-0000-0000-00000000000a']);
});

test('locations are tenant-scoped and a parent must live in the same site', async () => {
  await db.exec(`
    insert into locations (id, tenant_id, site_id, kind, name) values
      ('10000000-0000-0000-0000-000000000001', '${TENANT_A}', 'd0000000-0000-0000-0000-00000000000a', 'building', 'Building A'),
      ('10000000-0000-0000-0000-000000000002', '${TENANT_A}', 'd0000000-0000-0000-0000-00000000000a', 'floor', 'Floor 1'),
      ('10000000-0000-0000-0000-00000000000b', '${TENANT_B}', 'd0000000-0000-0000-0000-00000000000b', 'building', 'Building B');
    update locations set parent_id = '10000000-0000-0000-0000-000000000001'
     where id = '10000000-0000-0000-0000-000000000002';
  `);

  const seen = await asTenant(claimsA, () => db.query('select id from locations order by id'));
  assert.deepEqual(seen.rows.map((r) => r.id), [
    '10000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000002',
  ]);

  // A parent from another site cannot be adopted, even inside the same tenant.
  await assert.rejects(
    db.query(
      `insert into locations (tenant_id, site_id, parent_id, name)
       values ('${TENANT_A}', 'd0000000-0000-0000-0000-00000000000c', '10000000-0000-0000-0000-000000000001', 'Wrong site')`,
    ),
    /foreign key/i,
  );

  await assert.rejects(
    asTenant(claimsA, () =>
      db.query(
        `insert into locations (tenant_id, site_id, name) values ('${TENANT_A}', 'd0000000-0000-0000-0000-00000000000b', 'Wrong tenant site')`,
      ),
    ),
    /row-level security|policy|foreign key/i,
  );
});

test('the location tree refuses a cycle', async () => {
  await assert.rejects(
    db.query(
      `update locations set parent_id = '10000000-0000-0000-0000-000000000002'
        where id = '10000000-0000-0000-0000-000000000001'`,
    ),
    /cycle/i,
  );
});

test('the location tree is capped at eight levels below the root', async () => {
  const site = 'd0000000-0000-0000-0000-00000000000c';
  let parent = null;
  for (let level = 1; level <= 9; level += 1) {
    const id = `20000000-0000-0000-0000-0000000000${String(level).padStart(2, '0')}`;
    await db.query(
      `insert into locations (id, tenant_id, site_id, parent_id, name) values ($1, $2, $3, $4, $5)`,
      [id, TENANT_A, site, parent, `Level ${level}`],
    );
    parent = id;
  }
  await assert.rejects(
    db.query(`insert into locations (tenant_id, site_id, parent_id, name) values ($1, $2, $3, $4)`, [
      TENANT_A,
      site,
      parent,
      'Level 10',
    ]),
    /deeper than eight/i,
  );
});

test('no DELETE grant exists on the slice A tables', async () => {
  for (const table of ['projects', 'project_sites', 'locations']) {
    await assert.rejects(
      asTenant(claimsA, () => db.query(`delete from ${table}`)),
      /permission denied/i,
      `${table} must not be deletable by an application role`,
    );
  }
});

test('assets are tenant-scoped and the database allocates the tag', async () => {
  await db.exec(`
    insert into assets (id, tenant_id, site_id, name, status) values
      ('a0000000-0000-0000-0000-00000000000a', '${TENANT_A}', 'd0000000-0000-0000-0000-00000000000a', 'Core switch', 'active'),
      ('a0000000-0000-0000-0000-00000000000b', '${TENANT_B}', 'd0000000-0000-0000-0000-00000000000b', 'Edge router', 'planned');
  `);

  const rows = await db.query('select asset_tag from assets order by id');
  assert.ok(
    rows.rows.every((row) => /^CM-[0-9]{3,}$/.test(row.asset_tag)),
    `tags look generated: ${rows.rows.map((r) => r.asset_tag).join(', ')}`,
  );
  // The sequence belongs to the company (ADR-0039), so one asset in each of two companies is
  // CM-001 in both, and that is the intended shape rather than a collision.
  assert.deepEqual(rows.rows.map((r) => r.asset_tag), ['CM-001', 'CM-001']);

  const seen = await asTenant(claimsA, () => db.query('select id from assets'));
  assert.deepEqual(seen.rows.map((r) => r.id), ['a0000000-0000-0000-0000-00000000000a']);

  await assert.rejects(
    asTenant(claimsA, () =>
      db.query(`insert into assets (tenant_id, site_id, name, status) values ('${TENANT_B}', 'd0000000-0000-0000-0000-00000000000b', 'Sneaky', 'planned')`),
    ),
    /row-level security|policy/i,
  );
});

test('an asset tag cannot be changed', async () => {
  await assert.rejects(
    db.query("update assets set asset_tag = 'TM-999999' where id = 'a0000000-0000-0000-0000-00000000000a'"),
    /immutable/i,
  );
});

test('a tenant request can only record documented facts', async () => {
  await assert.rejects(
    asTenant(claimsA, () =>
      db.query(
        `insert into assets (tenant_id, site_id, name, status, provenance)
         values ('${TENANT_A}', 'd0000000-0000-0000-0000-00000000000a', 'Seen by a collector', 'active', 'observed')`,
      ),
    ),
    /documented/i,
  );

  // The collector path (a privileged connection) may record an observation, and it
  // stays distinguishable from documentation.
  await db.query(
    `insert into assets (id, tenant_id, site_id, name, status, provenance)
     values ('a0000000-0000-0000-0000-00000000000c', '${TENANT_A}', 'd0000000-0000-0000-0000-00000000000a', 'Discovered printer', 'active', 'observed')`,
  );
  const seen = await asTenant(claimsA, () =>
    db.query("select provenance from assets where id = 'a0000000-0000-0000-0000-00000000000c'"),
  );
  assert.equal(seen.rows[0].provenance, 'observed');
});

test('interfaces belong to an asset in the same tenant', async () => {
  await db.exec(`
    insert into network_interfaces (id, tenant_id, asset_id, name, mac_address, kind) values
      ('b0000000-0000-0000-0000-00000000000a', '${TENANT_A}', 'a0000000-0000-0000-0000-00000000000a', 'eth0', 'aa:bb:cc:dd:ee:01', 'ethernet');
  `);

  const seen = await asTenant(claimsA, () => db.query('select id from network_interfaces'));
  assert.deepEqual(seen.rows.map((r) => r.id), ['b0000000-0000-0000-0000-00000000000a']);

  // Another tenant's asset cannot be adopted.
  await assert.rejects(
    db.query(
      `insert into network_interfaces (tenant_id, asset_id, name) values ('${TENANT_A}', 'a0000000-0000-0000-0000-00000000000b', 'wrong')`,
    ),
    /foreign key/i,
  );

  // One name per asset, and one MAC format.
  await assert.rejects(
    db.query(
      `insert into network_interfaces (tenant_id, asset_id, name) values ('${TENANT_A}', 'a0000000-0000-0000-0000-00000000000a', 'eth0')`,
    ),
    /duplicate key|unique/i,
  );
  await assert.rejects(
    db.query(
      `insert into network_interfaces (tenant_id, asset_id, name, mac_address) values ('${TENANT_A}', 'a0000000-0000-0000-0000-00000000000a', 'eth1', 'AA-BB-CC')`,
    ),
    /check constraint|violates/i,
  );
});

test('one interface holds many addresses, v4 and v6, without duplicates', async () => {
  await db.exec(`
    insert into interface_addresses (tenant_id, interface_id, address, is_primary) values
      ('${TENANT_A}', 'b0000000-0000-0000-0000-00000000000a', '10.0.0.5', true),
      ('${TENANT_A}', 'b0000000-0000-0000-0000-00000000000a', '2001:db8::5', false);
  `);

  const seen = await asTenant(claimsA, () =>
    db.query('select address, family(address) as family from interface_addresses order by family'),
  );
  assert.deepEqual(seen.rows.map((r) => r.family), [4, 6]);

  await assert.rejects(
    db.query(
      `insert into interface_addresses (tenant_id, interface_id, address) values ('${TENANT_A}', 'b0000000-0000-0000-0000-00000000000a', '10.0.0.5')`,
    ),
    /duplicate key|unique/i,
  );
  await assert.rejects(
    db.query(
      `insert into interface_addresses (tenant_id, interface_id, address) values ('${TENANT_A}', 'b0000000-0000-0000-0000-00000000000a', '999.1.1.1')`,
    ),
    /invalid input syntax|inet/i,
  );
});

test('a tenant starts with the manufacturer catalogue, and keeps a name a person adds', async () => {
  const seeded = await db.query(`select name from manufacturers where tenant_id = '${TENANT_A}' order by name`);
  const names = seeded.rows.map((row) => row.name);
  // The gear this business installs: cameras and recorders, network, printers.
  for (const name of ['Hikvision', 'Tiandy', 'Dahua', 'Uniview', 'TP-Link', 'MikroTik', 'ZKTeco', 'HP', 'Epson']) {
    assert.ok(names.includes(name), `${name} is in the seeded list`);
  }
  assert.ok(names.length >= 40, 'the list is a catalogue, not three names');

  // A name the catalogue never heard of is a normal row: the list is a starting point.
  await db.query(`insert into manufacturers (tenant_id, name) values ('${TENANT_A}', 'Acme Vision')`);

  // Re-running the seed changes nothing: no duplicates, and nothing a person added is lost.
  const before = await db.query(`select count(*)::int as n from manufacturers where tenant_id = '${TENANT_A}'`);
  await db.query('select seed_tenant_manufacturers($1)', [TENANT_A]);
  const after = await db.query(`select count(*)::int as n from manufacturers where tenant_id = '${TENANT_A}'`);
  assert.equal(after.rows[0].n, before.rows[0].n);

  // Every tenant has its own copy.
  const other = await db.query(`select count(*)::int as n from manufacturers where tenant_id = '${TENANT_B}'`);
  assert.ok(other.rows[0].n >= 40);
});

test('a tenant role cannot seed another tenant', async () => {
  await assert.rejects(
    asTenant(claimsA, () => db.query(`select seed_tenant_manufacturers('${TENANT_B}')`)),
    /permission denied/i,
    'seeding writes into a named tenant, so no tenant role may call it',
  );
});

test('no DELETE grant exists on the slice B tables', async () => {
  for (const table of ['manufacturers', 'device_models', 'assets', 'network_interfaces', 'interface_addresses']) {
    await assert.rejects(
      asTenant(claimsA, () => db.query(`delete from ${table}`)),
      /permission denied/i,
      `${table} must not be deletable by an application role`,
    );
  }
});

test('documents are tenant-scoped and their storage path is constrained', async () => {
  await db.exec(`
    insert into documents (id, tenant_id, title, kind, storage_path, original_filename, mime_type, byte_size) values
      ('f0000000-0000-0000-0000-00000000000a', '${TENANT_A}', 'Site plan', 'drawing',
       '${TENANT_A}/f0000000-0000-0000-0000-00000000000a', 'plan.pdf', 'application/pdf', 1024),
      ('f0000000-0000-0000-0000-00000000000b', '${TENANT_B}', 'Other plan', 'drawing',
       '${TENANT_B}/f0000000-0000-0000-0000-00000000000b', 'plan.pdf', 'application/pdf', 1024);
  `);

  const seen = await asTenant(claimsA, () => db.query('select id from documents'));
  assert.deepEqual(seen.rows.map((r) => r.id), ['f0000000-0000-0000-0000-00000000000a']);

  // A caller cannot name a path: only tenant_id/document_id is accepted.
  await assert.rejects(
    db.query(
      `insert into documents (tenant_id, title, storage_path, original_filename, mime_type, byte_size)
       values ('${TENANT_A}', 'Traversal', '../../etc/passwd', 'x.pdf', 'application/pdf', 10)`,
    ),
    /check constraint|violates/i,
  );

  await assert.rejects(
    asTenant(claimsA, () =>
      db.query(
        `insert into documents (tenant_id, title, storage_path, original_filename, mime_type, byte_size)
         values ('${TENANT_B}', 'Sneaky', '${TENANT_B}/f0000000-0000-0000-0000-00000000000c', 'x.pdf', 'application/pdf', 10)`,
      ),
    ),
    /row-level security|policy/i,
  );
});

test('a document link points at exactly one asset or site, in the same tenant', async () => {
  await db.exec(`
    insert into document_links (tenant_id, document_id, asset_id) values
      ('${TENANT_A}', 'f0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-00000000000a');
  `);

  await assert.rejects(
    db.query(
      `insert into document_links (tenant_id, document_id) values ('${TENANT_A}', 'f0000000-0000-0000-0000-00000000000a')`,
    ),
    /check constraint|violates/i,
  );
  await assert.rejects(
    db.query(
      `insert into document_links (tenant_id, document_id, asset_id, site_id)
       values ('${TENANT_A}', 'f0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-00000000000a', 'd0000000-0000-0000-0000-00000000000a')`,
    ),
    /check constraint|violates/i,
  );
  await assert.rejects(
    db.query(
      `insert into document_links (tenant_id, document_id, asset_id)
       values ('${TENANT_A}', 'f0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-00000000000b')`,
    ),
    /foreign key|row-level security|policy/i,
  );
  await assert.rejects(
    db.query(
      `insert into document_links (tenant_id, document_id, asset_id)
       values ('${TENANT_A}', 'f0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-00000000000a')`,
    ),
    /duplicate key|unique/i,
  );
});

test('topology is documented only', async () => {
  await db.exec(`
    insert into diagrams (id, tenant_id, site_id, name) values
      ('c1000000-0000-0000-0000-00000000000a', '${TENANT_A}', 'd0000000-0000-0000-0000-00000000000a', 'Rack layout');
  `);

  await assert.rejects(
    db.query(
      `insert into diagrams (tenant_id, site_id, name, provenance)
       values ('${TENANT_A}', 'd0000000-0000-0000-0000-00000000000a', 'Observed overlay', 'observed')`,
    ),
    /check constraint|violates/i,
  );

  const seen = await asTenant(claimsA, () => db.query('select id from diagrams'));
  assert.deepEqual(seen.rows.map((r) => r.id), ['c1000000-0000-0000-0000-00000000000a']);
});

test('a diagram edge connects two nodes of its own diagram', async () => {
  await db.exec(`
    insert into diagram_nodes (id, tenant_id, diagram_id, asset_id, label, x, y) values
      ('c2000000-0000-0000-0000-000000000001', '${TENANT_A}', 'c1000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-00000000000a', 'Core switch', 10, 20),
      ('c2000000-0000-0000-0000-000000000002', '${TENANT_A}', 'c1000000-0000-0000-0000-00000000000a', null, 'Patch panel', 100, 20);
    insert into diagram_edges (tenant_id, diagram_id, from_node_id, to_node_id) values
      ('${TENANT_A}', 'c1000000-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-000000000001', 'c2000000-0000-0000-0000-000000000002');
  `);

  await assert.rejects(
    db.query(
      `insert into diagram_edges (tenant_id, diagram_id, from_node_id, to_node_id)
       values ('${TENANT_A}', 'c1000000-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-000000000001', 'c2000000-0000-0000-0000-000000000001')`,
    ),
    /check constraint|violates/i,
  );

  // A node of another diagram cannot be an endpoint.
  await db.exec(`
    insert into diagrams (id, tenant_id, site_id, name) values
      ('c1000000-0000-0000-0000-00000000000b', '${TENANT_A}', 'd0000000-0000-0000-0000-00000000000a', 'Second diagram');
    insert into diagram_nodes (id, tenant_id, diagram_id, label) values
      ('c2000000-0000-0000-0000-000000000003', '${TENANT_A}', 'c1000000-0000-0000-0000-00000000000b', 'Elsewhere');
  `);
  await assert.rejects(
    db.query(
      `insert into diagram_edges (tenant_id, diagram_id, from_node_id, to_node_id)
       values ('${TENANT_A}', 'c1000000-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-000000000001', 'c2000000-0000-0000-0000-000000000003')`,
    ),
    /foreign key/i,
  );

  await assert.rejects(
    db.query(
      `insert into diagram_edges (tenant_id, diagram_id, from_node_id, to_node_id)
       values ('${TENANT_A}', 'c1000000-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-000000000001', 'c2000000-0000-0000-0000-000000000002')`,
    ),
    /duplicate key|unique/i,
  );

  const edges = await asTenant(claimsA, () => db.query('select count(*)::int as n from diagram_edges'));
  assert.equal(edges.rows[0].n, 1);
});

test('no DELETE grant exists on the slice C tables', async () => {
  for (const table of ['documents', 'document_links', 'diagrams', 'diagram_nodes', 'diagram_edges']) {
    await assert.rejects(
      asTenant(claimsA, () => db.query(`delete from ${table}`)),
      /permission denied/i,
      `${table} must not be deletable by an application role`,
    );
  }
});

test('networks, segments and VLANs are tenant-scoped and constrained', async () => {
  await db.exec(`
    insert into vlans (id, tenant_id, site_id, vlan_number, name) values
      ('d1000000-0000-0000-0000-000000000001', '${TENANT_A}', 'd0000000-0000-0000-0000-00000000000a', 10, 'Users'),
      ('d1000000-0000-0000-0000-00000000000b', '${TENANT_B}', 'd0000000-0000-0000-0000-00000000000b', 10, 'Other users');
    insert into networks (id, tenant_id, site_id, name, kind) values
      ('d2000000-0000-0000-0000-000000000001', '${TENANT_A}', 'd0000000-0000-0000-0000-00000000000a', 'Campus LAN', 'lan'),
      ('d2000000-0000-0000-0000-00000000000b', '${TENANT_B}', 'd0000000-0000-0000-0000-00000000000b', 'Other LAN', 'lan');
    insert into network_segments (id, tenant_id, network_id, cidr, name, gateway, vlan_id) values
      ('d3000000-0000-0000-0000-000000000001', '${TENANT_A}', 'd2000000-0000-0000-0000-000000000001', '10.0.0.0/24', 'Users', '10.0.0.1', 'd1000000-0000-0000-0000-000000000001');
  `);

  const seen = await asTenant(claimsA, () => db.query('select id from networks'));
  assert.deepEqual(seen.rows.map((r) => r.id), ['d2000000-0000-0000-0000-000000000001']);
  const segments = await asTenant(claimsA, () => db.query('select text(cidr) as cidr, host(gateway) as gateway from network_segments'));
  assert.deepEqual(segments.rows[0], { cidr: '10.0.0.0/24', gateway: '10.0.0.1' });

  // VLAN numbers are unique per site and stay in range.
  await assert.rejects(
    db.query(
      `insert into vlans (tenant_id, site_id, vlan_number, name) values ('${TENANT_A}', 'd0000000-0000-0000-0000-00000000000a', 10, 'Duplicate')`,
    ),
    /duplicate key|unique/i,
  );
  await assert.rejects(
    db.query(
      `insert into vlans (tenant_id, site_id, vlan_number, name) values ('${TENANT_A}', 'd0000000-0000-0000-0000-00000000000a', 4095, 'Too high')`,
    ),
    /check constraint|violates/i,
  );

  // A gateway outside the subnet, or of another family, is refused.
  await assert.rejects(
    db.query(
      `insert into network_segments (tenant_id, network_id, cidr, name, gateway)
       values ('${TENANT_A}', 'd2000000-0000-0000-0000-000000000001', '10.0.1.0/24', 'Outside', '10.9.9.9')`,
    ),
    /check constraint|violates/i,
  );
  await assert.rejects(
    db.query(
      `insert into network_segments (tenant_id, network_id, cidr, name, gateway)
       values ('${TENANT_A}', 'd2000000-0000-0000-0000-000000000001', '10.0.2.0/24', 'Family', '2001:db8::1')`,
    ),
    /check constraint|violates/i,
  );
  await assert.rejects(
    db.query(
      `insert into network_segments (tenant_id, network_id, cidr, name)
       values ('${TENANT_A}', 'd2000000-0000-0000-0000-000000000001', '10.0.0.0/24', 'Duplicate subnet')`,
    ),
    /duplicate key|unique/i,
  );

  await assert.rejects(
    asTenant(claimsA, () =>
      db.query(
        `insert into networks (tenant_id, name, kind) values ('${TENANT_B}', 'Sneaky', 'lan')`,
      ),
    ),
    /row-level security|policy/i,
  );
});

test('segment membership names one interface or one asset', async () => {
  await db.exec(`
    insert into segment_members (tenant_id, segment_id, interface_id) values
      ('${TENANT_A}', 'd3000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000a');
  `);

  await assert.rejects(
    db.query(
      `insert into segment_members (tenant_id, segment_id) values ('${TENANT_A}', 'd3000000-0000-0000-0000-000000000001')`,
    ),
    /check constraint|violates/i,
  );
  await assert.rejects(
    db.query(
      `insert into segment_members (tenant_id, segment_id, interface_id, asset_id)
       values ('${TENANT_A}', 'd3000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-00000000000a')`,
    ),
    /check constraint|violates/i,
  );
  await assert.rejects(
    db.query(
      `insert into segment_members (tenant_id, segment_id, interface_id)
       values ('${TENANT_A}', 'd3000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000a')`,
    ),
    /duplicate key|unique/i,
  );

  const members = await asTenant(claimsA, () => db.query('select count(*)::int as n from segment_members'));
  assert.equal(members.rows[0].n, 1);
});

test('a connection has endpoint rows, each naming one end', async () => {
  await db.exec(`
    insert into connections (id, tenant_id, kind, label) values
      ('d4000000-0000-0000-0000-000000000001', '${TENANT_A}', 'physical', 'Uplink');
    insert into connection_endpoints (tenant_id, connection_id, position, interface_id) values
      ('${TENANT_A}', 'd4000000-0000-0000-0000-000000000001', 1, 'b0000000-0000-0000-0000-00000000000a');
    insert into connection_endpoints (tenant_id, connection_id, position, asset_id) values
      ('${TENANT_A}', 'd4000000-0000-0000-0000-000000000001', 2, 'a0000000-0000-0000-0000-00000000000a');
  `);

  const endpoints = await asTenant(claimsA, () =>
    db.query('select position from connection_endpoints order by position'),
  );
  assert.deepEqual(endpoints.rows.map((r) => r.position), [1, 2]);

  await assert.rejects(
    db.query(
      `insert into connection_endpoints (tenant_id, connection_id, position, interface_id)
       values ('${TENANT_A}', 'd4000000-0000-0000-0000-000000000001', 1, 'b0000000-0000-0000-0000-00000000000a')`,
    ),
    /duplicate key|unique/i,
  );
  await assert.rejects(
    db.query(
      `insert into connection_endpoints (tenant_id, connection_id, position)
       values ('${TENANT_A}', 'd4000000-0000-0000-0000-000000000001', 3)`,
    ),
    /check constraint|violates/i,
  );
  await assert.rejects(
    db.query(
      `insert into connection_endpoints (tenant_id, connection_id, position, interface_id)
       values ('${TENANT_A}', 'd4000000-0000-0000-0000-000000000001', 3, 'b0000000-0000-0000-0000-00000000000a')`,
    ),
    /duplicate key|unique/i,
  );

  const seen = await asTenant(claimsA, () => db.query('select id from connections'));
  assert.deepEqual(seen.rows.map((r) => r.id), ['d4000000-0000-0000-0000-000000000001']);
});

test('a tenant request cannot write an observed network record', async () => {
  await assert.rejects(
    asTenant(claimsA, () =>
      db.query(
        `insert into networks (tenant_id, name, kind, provenance) values ('${TENANT_A}', 'Seen by a collector', 'lan', 'observed')`,
      ),
    ),
    /documented/i,
  );
});

test('no DELETE grant exists on the slice D tables', async () => {
  for (const table of ['vlans', 'networks', 'network_segments', 'segment_members', 'connections', 'connection_endpoints']) {
    await assert.rejects(
      asTenant(claimsA, () => db.query(`delete from ${table}`)),
      /permission denied/i,
      `${table} must not be deletable by an application role`,
    );
  }
});

test('invitations are tenant-scoped and acceptance needs the email claim', async () => {
  await db.exec(`
    insert into tenant_invitations (tenant_id, email, role) values
      ('${TENANT_A}', 'new.person@x.test', 'viewer'),
      ('${TENANT_B}', 'someone.else@x.test', 'viewer');
  `);

  const seen = await asTenant(claimsA, () => db.query('select email from tenant_invitations'));
  assert.deepEqual(seen.rows.map((r) => r.email), ['new.person@x.test']);

  await assert.rejects(
    db.query(
      `insert into tenant_invitations (tenant_id, email, role) values ('${TENANT_A}', 'NEW.PERSON@x.test', 'engineer')`,
    ),
    /duplicate key|unique/i,
  );

  // Accepting requires an email claim, and only acts on that email.
  const newUser = '99999999-9999-9999-9999-999999999999';
  await db.exec('set role authenticated');
  await db.exec('begin');
  try {
    await assert.rejects(
      db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: newUser })]).then(() =>
        db.query('select accept_tenant_invitations()'),
      ),
      /email claim/i,
    );
  } finally {
    await db.exec('rollback');
    await db.exec('reset role');
  }

  await db.exec('set role authenticated');
  await db.exec('begin');
  let accepted;
  try {
    await db.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: newUser, email: 'New.Person@x.test' }),
    ]);
    accepted = await db.query('select accept_tenant_invitations() as n');
  } finally {
    await db.exec('commit');
    await db.exec('reset role');
  }
  assert.equal(accepted.rows[0].n, 1);

  const membership = await db.query(
    `select role, status from tenant_memberships where tenant_id = '${TENANT_A}' and user_id = '${newUser}'`,
  );
  assert.deepEqual(membership.rows[0], { role: 'viewer', status: 'active' });
  const invitation = await db.query("select status from tenant_invitations where email = 'new.person@x.test'");
  assert.equal(invitation.rows[0].status, 'accepted');

  // A second call accepts nothing: the invitation is no longer pending.
  await db.exec('set role authenticated');
  await db.exec('begin');
  let again;
  try {
    await db.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: newUser, email: 'new.person@x.test' }),
    ]);
    again = await db.query('select accept_tenant_invitations() as n');
  } finally {
    await db.exec('commit');
    await db.exec('reset role');
  }
  assert.equal(again.rows[0].n, 0);
});

test('archiving is a timestamp on the row, not a delete', async () => {
  await db.query(
    `update customers set archived_at = now() where id = 'c0000000-0000-0000-0000-00000000000a'`,
  );
  const archived = await db.query(
    "select archived_at from customers where id = 'c0000000-0000-0000-0000-00000000000a'",
  );
  assert.ok(archived.rows[0].archived_at instanceof Date);

  const visible = await asTenant(claimsA, () =>
    db.query('select id from customers where tenant_id = $1 and archived_at is null', [TENANT_A]),
  );
  assert.equal(visible.rows.length, 0);

  const all = await asTenant(claimsA, () => db.query('select id from customers'));
  assert.equal(all.rows.length, 1, 'the row is still there for the archive view and for audit');

  await db.query(
    `update customers set archived_at = null where id = 'c0000000-0000-0000-0000-00000000000a'`,
  );
  const restored = await asTenant(claimsA, () =>
    db.query('select id from customers where tenant_id = $1 and archived_at is null', [TENANT_A]),
  );
  assert.equal(restored.rows.length, 1);
});

test('the storage bucket is created with the limits the API enforces', async () => {
  const bucket = await db.query(
    "select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'asset-documents'",
  );
  assert.equal(bucket.rows.length, 1);
  assert.equal(bucket.rows[0].public, false);
  assert.equal(Number(bucket.rows[0].file_size_limit), 26214400);
  assert.deepEqual([...bucket.rows[0].allowed_mime_types].sort(), [
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/jpeg',
    'image/png',
    'image/webp',
    'text/csv',
    'text/plain',
  ]);

  // The bucket and the API cannot drift apart silently: both numbers come from the
  // contract file, so a change on one side fails here.
  const contracts = readFileSync(
    fileURLToPath(new URL('../../packages/contracts/src/index.ts', import.meta.url)),
    'utf8',
  );
  const maxBytesExpression = /export const DOCUMENT_MAX_BYTES = ([0-9\s*]+);/.exec(contracts)?.[1] ?? '0';
  const maxBytes = maxBytesExpression
    .split('*')
    .map((part) => Number(part.trim()))
    .reduce((total, factor) => total * factor, 1);
  assert.equal(maxBytes, Number(bucket.rows[0].file_size_limit), 'bucket size limit matches DOCUMENT_MAX_BYTES');

  const mimeBlock = /export const DOCUMENT_ALLOWED_MIME_TYPES[^=]*=\s*\[([^\]]*)\]/.exec(contracts)?.[1] ?? '';
  const mimeTypes = [...mimeBlock.matchAll(/'([^']+)'/g)].map((match) => match[1]).sort();
  assert.deepEqual([...bucket.rows[0].allowed_mime_types].sort(), mimeTypes, 'bucket types match the contract');
});

test('the migration creates the bucket and no policies, because it cannot', async () => {
  const policies = await db.query(
    "select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects'",
  );
  assert.equal(policies.rows.length, 0, 'an ordinary connection must not pretend it can create storage policies');

  // The policies are applied the way the dashboard does it: as the table owner.
  await db.exec('set role supabase_storage_admin');
  try {
    await db.exec(STORAGE_POLICIES);
  } finally {
    await db.exec('reset role');
  }

  const after = await db.query(
    "select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects' order by policyname",
  );
  assert.deepEqual(after.rows.map((row) => row.policyname), [
    'techmap_documents_insert',
    'techmap_documents_select',
  ]);
});

test('storage objects are confined to the tenant path prefix', async () => {
  await db.exec('set role authenticated');
  await db.exec('begin');
  try {
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claimsA)]);

    const inside = await db.query(
      `insert into storage.objects (bucket_id, name) values ('asset-documents', '${TENANT_A}/document-1') returning name`,
    );
    assert.equal(inside.rows.length, 1);

    // A refused statement aborts the transaction, so fence it with a savepoint
    // before checking what the tenant can still see.
    await db.exec('savepoint before_cross_tenant_write');
    await assert.rejects(
      db.query(
        `insert into storage.objects (bucket_id, name) values ('asset-documents', '${TENANT_B}/document-2')`,
      ),
      /row-level security|policy/i,
      'a tenant cannot write into another tenant prefix',
    );
    await db.exec('rollback to savepoint before_cross_tenant_write');

    const visible = await db.query('select name from storage.objects');
    assert.deepEqual(visible.rows.map((row) => row.name), [`${TENANT_A}/document-1`]);
  } finally {
    await db.exec('rollback');
    await db.exec('reset role');
  }
});

test('audit events are append-only for application roles', async () => {
  // Seeded as the owner: the helper below always rolls back its transaction.
  await db.query(
    `insert into audit_events (tenant_id, action, target_type) values ('${TENANT_A}', 'customer.created', 'customer')`,
  );
  const seen = await asTenant(claimsA, () => db.query('select count(*)::int as n from audit_events'));
  assert.ok(seen.rows[0].n >= 1);

  // A tenant may append its own event inside its own transaction.
  const appended = await asTenant(claimsA, async () => {
    const result = await db.query(
      `insert into audit_events (tenant_id, action, target_type) values ('${TENANT_A}', 'site.created', 'site')`,
    );
    return result.affectedRows;
  });
  assert.equal(appended, 1);

  await assert.rejects(
    asTenant(claimsA, () => db.query("update audit_events set action='tampered'")),
    /permission denied/i,
  );
  await assert.rejects(asTenant(claimsA, () => db.query('delete from audit_events')), /permission denied/i);
});

test('a failed audit write rolls the mutation back', async () => {
  await db.exec('begin');
  await db.exec('set role authenticated');
  try {
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claimsA)]);
    await db.query(`insert into customers (tenant_id, name) values ('${TENANT_A}', 'Rollback Co')`);
    await assert.rejects(
      db.query(`insert into audit_events (tenant_id, action, target_type) values ('${TENANT_A}', '', 'customer')`),
      /check constraint|violates/i,
    );
  } finally {
    await db.exec('rollback');
    await db.exec('reset role');
  }
  const after = await db.query("select count(*)::int as n from customers where name = 'Rollback Co'");
  assert.equal(after.rows[0].n, 0);
});

/**
 * Accepting a scan is the one path that may write "observed" facts, and it has to be a
 * database function to do it: the provenance guard refuses any such row from the app's
 * own role, which is why accepting a candidate answered 500 in production for hours
 * while nobody could see why. This runs against the real migrations with the guard in
 * place, which is the only place that fault is visible.
 *
 * The whole test lives in one transaction that is rolled back at the end, so the rows
 * it writes never outlive it - which is also why the assertions have to run inside it
 * rather than after it.
 */
test('accepting a discovery candidate: the guard refuses an app write, the function lands the evidence', async () => {
  const customer = 'c0000000-0000-0000-0000-0000000000aa';
  const site = '50000000-0000-0000-0000-0000000000aa';
  const candidate = '60000000-0000-0000-0000-0000000000aa';
  await db.exec(`
    insert into customers (id, tenant_id, name) values ('${customer}', '${TENANT_A}', 'Guard Co');
    insert into sites (id, tenant_id, customer_id, name) values ('${site}', '${TENANT_A}', '${customer}', 'Annex');
    insert into discovery_candidates (id, tenant_id, site_id, device_key, mac_address, last_address, first_seen_at, last_seen_at)
    values ('${candidate}', '${TENANT_A}', '${site}', 'mac:8c:0d:76:28:8f:b5', '8c:0d:76:28:8f:b5', '10.0.0.1',
            '2026-12-25T03:04:49Z', '2026-12-25T03:04:49Z');
  `);

  // The guard still does its job: an app request may not write a fact nobody documented.
  await assert.rejects(
    asTenant({ sub: USER_A, tenant_id: TENANT_A, role: 'authenticated' }, () =>
      db.query(
        `insert into assets (tenant_id, site_id, name, category, provenance) values ('${TENANT_A}', '${site}', 'Sneaky', 'other', 'observed')`,
      ),
    ),
    /only record documented facts/i,
  );

  const claims = JSON.stringify({ sub: USER_A, tenant_id: TENANT_A, role: 'authenticated' });
  const accept = `select accept_discovery_candidate('${TENANT_A}', '${candidate}', '${USER_A}', 'mac:8c:0d:76:28:8f:b5', null, 'other', null) as id`;

  await db.exec('begin');
  try {
    await db.exec('set role authenticated');
    await db.query("select set_config('request.jwt.claims', $1, true)", [claims]);
    const created = await db.query(accept);
    const assetId = created.rows[0].id;
    assert.ok(assetId, 'the function returns the new asset id');

    // The row is written as the function's owner, so it is read back with that role.
    await db.exec('reset role');
    const asset = await db.query(`select provenance, category, notes from assets where id = $1`, [assetId]);
    assert.equal(asset.rows[0].provenance, 'observed');
    assert.equal(asset.rows[0].category, 'other');
    assert.match(asset.rows[0].notes, /Found by a scan/);
    assert.match(asset.rows[0].notes, /not filled in from the scan/);

    const iface = await db.query(
      `select i.mac_address, i.provenance, host(a.address) as address
         from network_interfaces i left join interface_addresses a on a.interface_id = i.id
        where i.asset_id = $1`,
      [assetId],
    );
    assert.equal(iface.rows[0].mac_address, '8c:0d:76:28:8f:b5');
    assert.equal(iface.rows[0].provenance, 'observed');
    assert.equal(iface.rows[0].address, '10.0.0.1');

    const linked = await db.query(`select state, asset_id, decided_by from discovery_candidates where id = $1`, [candidate]);
    assert.equal(linked.rows[0].state, 'linked');
    assert.equal(linked.rows[0].asset_id, assetId);
    assert.equal(linked.rows[0].decided_by, USER_A);

    // Accepting the same candidate again creates nothing: the function finds no unreviewed row.
    await db.exec('set role authenticated');
    const again = await db.query(accept);
    assert.equal(again.rows[0].id, null, 'a second acceptance returns null rather than a second asset');
    await db.exec('reset role');
    const count = await db.query(`select count(*)::int as n from assets where site_id = $1`, [site]);
    assert.equal(count.rows[0].n, 1);
  } finally {
    await db.exec('rollback');
    await db.exec('reset role');
  }
});

test('a person with no company creates one and becomes its owner, audited', async () => {
  const newcomer = 'dddddddd-dddd-dddd-dddd-dddddddddddd';

  await db.exec('set role authenticated');
  await db.exec('begin');
  let created;
  try {
    await db.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: newcomer, email: 'Founder@X.test' }),
    ]);
    created = await db.query(
      "select create_tenant_for_self('Mirage Bay Resort', 'mirage-bay-resort', 'req-founder') as id",
    );
  } finally {
    await db.exec('commit');
    await db.exec('reset role');
  }

  const tenantId = created.rows[0].id;
  assert.ok(tenantId, 'the function returns the new tenant id');

  const tenant = await db.query('select name, slug, status from tenants where id = $1', [tenantId]);
  assert.deepEqual(tenant.rows[0], { name: 'Mirage Bay Resort', slug: 'mirage-bay-resort', status: 'active' });

  // The owner membership is written by the same call, active from the first moment.
  const membership = await db.query(
    'select role, status, activated_at from tenant_memberships where tenant_id = $1 and user_id = $2',
    [tenantId, newcomer],
  );
  assert.equal(membership.rows[0].role, 'tenant_owner');
  assert.equal(membership.rows[0].status, 'active');
  assert.ok(membership.rows[0].activated_at, 'the owner is active, not invited');

  // And the audit event lands with it, naming the person and the request.
  const audit = await db.query(
    "select actor_user_id, action, target_type, target_id, request_id, metadata from audit_events where action = 'tenant.created' and tenant_id = $1",
    [tenantId],
  );
  assert.equal(audit.rows.length, 1);
  assert.equal(audit.rows[0].actor_user_id, newcomer);
  assert.equal(audit.rows[0].target_type, 'tenant');
  assert.equal(audit.rows[0].target_id, tenantId);
  assert.equal(audit.rows[0].request_id, 'req-founder');
  assert.equal(audit.rows[0].metadata.selfService, true);
  assert.equal(audit.rows[0].metadata.slug, 'mirage-bay-resort');

  // The profile row exists even though this was the person's first appearance.
  const profile = await db.query('select email from users where id = $1', [newcomer]);
  assert.equal(profile.rows[0].email, 'founder@x.test');

  // One company ever: removing the membership does not reopen the door.
  await db.query("update tenant_memberships set status = 'removed' where tenant_id = $1 and user_id = $2", [
    tenantId,
    newcomer,
  ]);
  await db.exec('set role authenticated');
  await db.exec('begin');
  try {
    await db.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: newcomer, email: 'founder@x.test' }),
    ]);
    await assert.rejects(db.query("select create_tenant_for_self('Another Company', 'another-company')"), /TM001|already created/i);
  } finally {
    await db.exec('rollback');
    await db.exec('reset role');
  }
});

test('the self-service door is the only way in: a tenant request still cannot insert a tenant', async () => {
  await assert.rejects(
    asTenant(claimsA, () => db.query("insert into tenants (name, slug) values ('Sneaky Ltd', 'sneaky-ltd')")),
    /permission denied|row-level security/i,
  );
  // And a member of one company cannot open a second one through the function.
  await assert.rejects(
    asTenant({ ...claimsA, email: 'a@x.test' }, () =>
      db.query("select create_tenant_for_self('Second Company', 'second-company')"),
    ),
    /TM001|already belongs/i,
  );
});

test('the company name and address are validated in the database, not only in the form', async () => {
  const person = { sub: 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', email: 'e@x.test' };
  await assert.rejects(
    asTenant(person, () => db.query("select create_tenant_for_self('   ', 'blank')")),
    /company name/i,
  );
  await assert.rejects(
    asTenant(person, () => db.query("select create_tenant_for_self('Bad Slug', 'Not A Slug')")),
    /company address/i,
  );
  // A taken address is its own code, so the API can retry with a suffix.
  await assert.rejects(
    asTenant(person, () => db.query("select create_tenant_for_self('Tenant A Again', 'a')")),
    /TM002|already in use/i,
  );
});

test('creating a company needs a verified identity, and an anonymous call is refused', async () => {
  await assert.rejects(
    asTenant({ sub: 'ffffffff-ffff-ffff-ffff-ffffffffffff' }, () =>
      db.query("select create_tenant_for_self('No Email Ltd', 'no-email-ltd')"),
    ),
    /verified subject and email claim/i,
  );
  await assert.rejects(asTenant(null, () => db.query("select create_tenant_for_self('Anon Ltd', 'anon-ltd')")), /verified subject/i);
});

test('a customer keeps a mobile and a location, and half a coordinate is refused', async () => {
  const rows = await asTenant(claimsA, () =>
    db.query(
      `update customers set mobile = '+20 101 512 7005',
              location_text = 'https://www.google.com/maps/@24.7136,46.6753,17z',
              latitude = 24.7136, longitude = 46.6753
        where id = 'c0000000-0000-0000-0000-00000000000a'
        returning mobile, location_text, latitude, longitude`,
    ),
  );
  assert.equal(rows.rows[0].mobile, '+20 101 512 7005');
  assert.equal(rows.rows[0].latitude, 24.7136);

  // One coordinate without the other is a bug, not a place.
  await assert.rejects(
    asTenant(claimsA, () =>
      db.query(`update customers set latitude = 24.7, longitude = null where id = 'c0000000-0000-0000-0000-00000000000a'`),
    ),
    /customers_coordinates_together/i,
  );

  // And a latitude off the planet is refused too.
  await assert.rejects(
    asTenant(claimsA, () =>
      db.query(`update customers set latitude = 120, longitude = 46 where id = 'c0000000-0000-0000-0000-00000000000a'`),
    ),
    /customers_latitude_range/i,
  );
});

test('the down migrations remove every table the migrations created', async () => {
  const probe = await freshDatabase();
  await probe.exec(STORAGE_FIXTURE);
  for (const file of files()) await probe.exec(readFileSync(MIGRATIONS + file, 'utf8'));
  for (const file of files().reverse()) {
    await probe.exec(readFileSync(MIGRATIONS + file.replace(/\.sql$/, '.down.sql'), 'utf8'));
  }
  const bucketLeft = await probe.query("select count(*)::int as n from storage.buckets where id = 'asset-documents'");
  assert.equal(bucketLeft.rows[0].n, 0, 'the empty bucket is removed by the down migration');
  const left = await probe.query(
    "select count(*)::int as n from pg_tables where schemaname='public' and tablename in ('users','tenants','tenant_memberships','customers','sites','audit_events','projects','project_sites','locations','manufacturers','device_models','assets','network_interfaces','interface_addresses','documents','document_links','diagrams','diagram_nodes','diagram_edges','vlans','networks','network_segments','segment_members','connections','connection_endpoints','tenant_invitations')",
  );
  assert.equal(left.rows[0].n, 0);
  await probe.close();
});
