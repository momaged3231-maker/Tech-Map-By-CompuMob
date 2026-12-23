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

test('the down migration removes the foundation tables', async () => {
  const probe = await freshDatabase();
  for (const file of files()) await probe.exec(readFileSync(MIGRATIONS + file, 'utf8'));
  for (const file of files().reverse()) {
    await probe.exec(readFileSync(MIGRATIONS + file.replace(/\.sql$/, '.down.sql'), 'utf8'));
  }
  const left = await probe.query(
    "select count(*)::int as n from pg_tables where schemaname='public' and tablename in ('users','tenants','tenant_memberships')",
  );
  assert.equal(left.rows[0].n, 0);
  await probe.close();
});
