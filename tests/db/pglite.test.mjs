/**
 * PGlite foundation tests — mechanisms only (synthetic fixture schema).
 * Proves: constraints, roles/grants, SET LOCAL ROLE + transaction-local claims,
 * RLS tenant isolation (SELECT/INSERT/UPDATE/DELETE), missing-context denial,
 * rollback + context cleanup. Does NOT prove pool isolation or the real
 * TechMap RLS gate (real schema/policies not implemented yet).
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, seed, withTenantClaims, claimsFor } from './pglite-harness.mjs';

let db;

before(async () => {
  db = await createTestDb();
  await seed(db);
});

after(async () => {
  await db.close();
});

test('schema constraints: PK, FK, UNIQUE(tenant_id,title), CHECK', async () => {
  // Duplicate PK
  await assert.rejects(
    db.query("INSERT INTO synthetic_docs (id, tenant_id, title) VALUES ('doc-a1','tenant-a','Other')"),
    /duplicate key|unique/i,
  );
  // FK violation: unknown tenant
  await assert.rejects(
    db.query("INSERT INTO synthetic_docs (id, tenant_id, title) VALUES ('doc-x','tenant-nope','X')"),
    /foreign key/i,
  );
  // UNIQUE(tenant_id, title): same title in same tenant rejected...
  await assert.rejects(
    db.query("INSERT INTO synthetic_docs (id, tenant_id, title) VALUES ('doc-a2','tenant-a','Alpha')"),
    /duplicate key|unique/i,
  );
  // ...while same title in another tenant is allowed (doc-b1 seeded proves it).
  const other = await db.query(
    "SELECT count(*)::int AS n FROM synthetic_docs WHERE tenant_id='tenant-b' AND title='Alpha'",
  );
  assert.equal(other.rows[0].n, 1);
  // CHECK: empty title rejected
  await assert.rejects(
    db.query("INSERT INTO synthetic_docs (id, tenant_id, title) VALUES ('doc-a3','tenant-a','')"),
    /check constraint/i,
  );
});

test('roles/grants: authenticated + techmap_api are NOBYPASSRLS; audit is append-only', async () => {
  const roles = await db.query(
    "SELECT rolname, rolbypassrls FROM pg_roles WHERE rolname IN ('authenticated','techmap_api') ORDER BY rolname",
  );
  assert.deepEqual(
    roles.rows.map((r) => [r.rolname, r.rolbypassrls]),
    [
      ['authenticated', false],
      ['techmap_api', false],
    ],
  );
  // No UPDATE/DELETE grant on synthetic_audit for authenticated (grant-level denial).
  await assert.rejects(
    withTenantClaims(db, claimsFor('tenant-a'), async () => {
      await db.query("UPDATE synthetic_audit SET action='tampered'");
    }),
    /permission denied/i,
  );
  await assert.rejects(
    withTenantClaims(db, claimsFor('tenant-a'), async () => {
      await db.query('DELETE FROM synthetic_audit');
    }),
    /permission denied/i,
  );
});

test('RLS SELECT: tenant A sees only tenant A rows', async () => {
  const rows = await withTenantClaims(db, claimsFor('tenant-a'), async () => {
    const res = await db.query('SELECT id, tenant_id, title FROM synthetic_docs ORDER BY id');
    return res.rows;
  });
  assert.deepEqual(rows.map((r) => r.id), ['doc-a1']);
});

test('RLS INSERT: cross-tenant insert is denied', async () => {
  await assert.rejects(
    withTenantClaims(db, claimsFor('tenant-a'), async () => {
      await db.query(
        "INSERT INTO synthetic_docs (id, tenant_id, title) VALUES ('doc-evil','tenant-b','Evil')",
      );
    }),
    /row-level security|policy/i,
  );
  const exists = await db.query("SELECT count(*)::int AS n FROM synthetic_docs WHERE id='doc-evil'");
  assert.equal(exists.rows[0].n, 0);
});

test('RLS UPDATE/DELETE: cross-tenant rows unaffected', async () => {
  const updated = await withTenantClaims(db, claimsFor('tenant-a'), async () => {
    const res = await db.query("UPDATE synthetic_docs SET title='Hacked' WHERE id='doc-b1'");
    return res.affectedRows ?? res.rows?.length;
  });
  assert.equal(updated, 0);
  const deleted = await withTenantClaims(db, claimsFor('tenant-a'), async () => {
    const res = await db.query("DELETE FROM synthetic_docs WHERE id='doc-b1'");
    return res.affectedRows ?? res.rows?.length;
  });
  assert.equal(deleted, 0);
  const still = await db.query("SELECT title FROM synthetic_docs WHERE id='doc-b1'");
  assert.equal(still.rows[0].title, 'Alpha');
});

test('missing/invalid tenant context is denied (no rows)', async () => {
  // No claims set at all (authenticated role, empty setting).
  const noClaims = await withTenantClaims(db, {}, async () => {
    const res = await db.query('SELECT id FROM synthetic_docs');
    return res.rows;
  });
  assert.equal(noClaims.length, 0);
  // Unknown tenant claim matches nothing.
  const unknown = await withTenantClaims(db, claimsFor('tenant-unknown'), async () => {
    const res = await db.query('SELECT id FROM synthetic_docs');
    return res.rows;
  });
  assert.equal(unknown.length, 0);
});

test('rollback + context cleanup: insert rolled back; claims do not leak to next tx', async () => {
  await assert.rejects(
    withTenantClaims(db, claimsFor('tenant-a'), async () => {
      await db.query(
        "INSERT INTO synthetic_docs (id, tenant_id, title) VALUES ('doc-temp','tenant-a','Temp')",
      );
      throw new Error('forced rollback');
    }),
    /forced rollback/,
  );
  // Rolled-back row is gone.
  const gone = await db.query("SELECT count(*)::int AS n FROM synthetic_docs WHERE id='doc-temp'");
  assert.equal(gone.rows[0].n, 0);
  // Next transaction without claims sees no tenant context (locals cleared).
  const leaked = await withTenantClaims(db, {}, async () => {
    const setting = await db.query("SELECT coalesce(current_setting('request.jwt.claims', true),'') AS v");
    const rows = await db.query('SELECT id FROM synthetic_docs');
    return { setting: setting.rows[0].v, count: rows.rows.length };
  });
  assert.equal(leaked.setting, '{}');
  assert.equal(leaked.count, 0);
});

test('connection-pool isolation — PENDING real PostgreSQL (single-connection PGlite limitation)', { skip: 'PGlite has a single exclusive connection; pool claim-leakage under concurrency requires real PostgreSQL with a pool (see harness header).' }, () => {});
