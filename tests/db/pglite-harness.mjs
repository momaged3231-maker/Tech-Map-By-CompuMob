/**
 * Isolated in-memory PGlite test harness (synthetic data only).
 *
 * LIMITATIONS (explicit): PGlite uses a SINGLE exclusive connection. It proves
 * SQL constraints, role/grant semantics, transaction-local claims, and RLS
 * policy evaluation on one connection. It does NOT prove real connection-pool
 * isolation or production multi-connection concurrency — those remain pending
 * for a real PostgreSQL environment. It is NOT a replacement for Supabase
 * Auth / TOTP MFA / BFF session / real Supabase integration tests.
 *
 * The schema below is a TEST FIXTURE only — not a production migration and
 * not the real TechMap schema/RLS gate.
 */
import { PGlite } from '@electric-sql/pglite';

export async function createTestDb() {
  const db = await PGlite.create();
  await db.exec(`
    -- Roles: authenticated is assumed by request transactions (SET LOCAL ROLE);
    -- techmap_api is the least-privilege login role analogue (NOBYPASSRLS).
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        CREATE ROLE authenticated NOLOGIN NOBYPASSRLS;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'techmap_api') THEN
        CREATE ROLE techmap_api LOGIN NOBYPASSRLS;
      END IF;
    END $$;

    CREATE TABLE synthetic_tenants (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE
    );

    CREATE TABLE synthetic_docs (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES synthetic_tenants(id),
      title TEXT NOT NULL CHECK (length(title) > 0),
      UNIQUE (tenant_id, title)
    );

    CREATE TABLE synthetic_audit (
      id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES synthetic_tenants(id),
      action TEXT NOT NULL
    );

    ALTER TABLE synthetic_tenants ENABLE ROW LEVEL SECURITY;
    ALTER TABLE synthetic_docs ENABLE ROW LEVEL SECURITY;
    ALTER TABLE synthetic_audit ENABLE ROW LEVEL SECURITY;

    -- Tenant isolation policies driven by transaction-local verified claims.
    CREATE POLICY tenant_isolation ON synthetic_tenants
      FOR ALL TO authenticated
      USING (id = COALESCE(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'tenant_id', '@@none@@'))
      WITH CHECK (id = COALESCE(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'tenant_id', '@@none@@'));

    CREATE POLICY tenant_isolation ON synthetic_docs
      FOR ALL TO authenticated
      USING (tenant_id = COALESCE(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'tenant_id', '@@none@@'))
      WITH CHECK (tenant_id = COALESCE(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'tenant_id', '@@none@@'));

    CREATE POLICY tenant_isolation ON synthetic_audit
      FOR ALL TO authenticated
      USING (tenant_id = COALESCE(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'tenant_id', '@@none@@'))
      WITH CHECK (tenant_id = COALESCE(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'tenant_id', '@@none@@'));

    -- Grants: authenticated may CRUD docs (RLS still gates tenant scope);
    -- audit is append-only at grant level (INSERT/SELECT only).
    REVOKE ALL ON synthetic_tenants, synthetic_docs, synthetic_audit FROM PUBLIC;
    GRANT SELECT, INSERT, UPDATE, DELETE ON synthetic_tenants TO authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON synthetic_docs TO authenticated;
    GRANT SELECT, INSERT ON synthetic_audit TO authenticated;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
  `);
  return db;
}

/** Seed synthetic tenants/docs as the owning superuser (fixture setup only). */
export async function seed(db) {
  await db.exec(`
    INSERT INTO synthetic_tenants (id, name) VALUES
      ('tenant-a', 'Tenant A (synthetic)'),
      ('tenant-b', 'Tenant B (synthetic)');
    INSERT INTO synthetic_docs (id, tenant_id, title) VALUES
      ('doc-a1', 'tenant-a', 'Alpha'),
      ('doc-b1', 'tenant-b', 'Alpha');
    INSERT INTO synthetic_audit (tenant_id, action) VALUES
      ('tenant-a', 'synthetic.seed');
  `);
}

/**
 *Run fn inside one transaction with transaction-local verified claims and
 *SET LOCAL ROLE authenticated — mirrors the approved Pilot API access model
 *on a single connection. Rolls back on error; locals clear at tx end.
 */
export async function withTenantClaims(db, claims, fn) {
  await db.exec('BEGIN');
  try {
    await db.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await db.exec('SET LOCAL ROLE authenticated');
    const result = await fn();
    await db.exec('COMMIT');
    return result;
  } catch (err) {
    await db.exec('ROLLBACK');
    throw err;
  }
}

export function claimsFor(tenantId, sub = 'user-synthetic') {
  return { sub, tenant_id: tenantId, aal: 'aal2', role: 'authenticated' };
}
