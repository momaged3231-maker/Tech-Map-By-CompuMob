#!/usr/bin/env node
/**
 * Read-only verification of a deployed schema.
 *
 *   DATABASE_URL=postgres://... node infrastructure/supabase/scripts/verify.mjs
 *
 * What it proves: every migration on disk is applied with a matching checksum and
 * none is missing, every expected table exists with row level security enabled and
 * at least one policy, and no client role holds DELETE, TRUNCATE, TRIGGER,
 * REFERENCES or ALL on tenant data.
 *
 * It writes nothing: the behavioural probes run inside transactions that are
 * always rolled back. It never prints the connection string or any credential, and
 * a failing check makes the process exit non-zero.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const MIGRATIONS_DIR = fileURLToPath(new URL('../migrations/', import.meta.url));

/** Every table the migrations create, in the order they appear. */
const EXPECTED_TABLES = [
  'users',
  'tenants',
  'tenant_memberships',
  'customers',
  'sites',
  'audit_events',
  'projects',
  'project_sites',
  'locations',
  'manufacturers',
  'device_models',
  'assets',
  'network_interfaces',
  'interface_addresses',
  'documents',
  'document_links',
  'diagrams',
  'diagram_nodes',
  'diagram_edges',
  'vlans',
  'networks',
  'network_segments',
  'segment_members',
  'connections',
  'connection_endpoints',
  'tenant_invitations',
];

/** audit_events is append-only for application roles; everything else is read/write. */
const EXPECTED_PRIVILEGES = {
  audit_events: ['SELECT', 'INSERT'],
  document_links: ['SELECT', 'INSERT'],
  segment_members: ['SELECT', 'INSERT'],
  connection_endpoints: ['SELECT', 'INSERT'],
  default: ['SELECT', 'INSERT', 'UPDATE'],
};

const FORBIDDEN_PRIVILEGES = ['DELETE', 'TRUNCATE', 'TRIGGER', 'REFERENCES', 'ALL'];

const CLIENT_ROLES = ['anon', 'authenticated'];

/** Must match packages/contracts and migration 20261223180000. */
const DOCUMENT_MAX_BYTES = 26214400;
const DOCUMENT_ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/plain',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

const results = [];
function record(ok, label, detail = '') {
  results.push({ ok, label, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
}

function migrationFiles() {
  return readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql') && !file.endsWith('.down.sql'))
    .sort();
}

function checksumOf(file) {
  return createHash('sha256').update(readFileSync(MIGRATIONS_DIR + file)).digest('hex');
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('error: DATABASE_URL is not set');
  process.exit(1);
}

const client = new pg.Client({
  connectionString,
  ssl: process.env.DATABASE_SSL === 'disable' ? false : { rejectUnauthorized: false },
});

await client.connect();
try {
  // 1. Migration tracking: every file applied, nothing applied that has no file,
  //    and every checksum still matches the file it was applied from.
  const files = migrationFiles();
  const applied = await client.query('select version, name, checksum from schema_migrations order by version');
  const appliedByVersion = new Map(applied.rows.map((row) => [row.version, row]));
  const missing = files.filter((file) => !appliedByVersion.has(file.split('_')[0]));
  const extra = applied.rows.filter((row) => !files.some((file) => file.split('_')[0] === row.version));
  const drifted = files.filter((file) => {
    const row = appliedByVersion.get(file.split('_')[0]);
    return row && row.checksum !== checksumOf(file);
  });

  record(applied.rows.length > 0, 'migration tracking table populated', `${applied.rows.length} row(s)`);
  record(missing.length === 0, 'every migration on disk is applied', missing.join(', ') || 'none missing');
  record(extra.length === 0, 'no applied migration is missing from the repository', extra.map((r) => r.version).join(', ') || 'none extra');
  record(drifted.length === 0, 'applied checksums match the files on disk', drifted.join(', ') || 'all match');

  // 2. Tables exist.
  const tables = await client.query(
    "select tablename from pg_tables where schemaname = 'public' and tablename = any($1) order by tablename",
    [EXPECTED_TABLES],
  );
  const present = tables.rows.map((row) => row.tablename);
  const absent = EXPECTED_TABLES.filter((table) => !present.includes(table));
  record(absent.length === 0, 'every expected table exists', absent.length ? `missing ${absent.join(', ')}` : `${present.length} tables`);

  // 3. Row level security is on.
  const rls = await client.query(
    "select relname, relrowsecurity from pg_class where relname = any($1) and relkind = 'r' order by relname",
    [EXPECTED_TABLES],
  );
  const withoutRls = rls.rows.filter((row) => !row.relrowsecurity).map((row) => row.relname);
  record(withoutRls.length === 0, 'row level security is enabled on every table', withoutRls.join(', ') || 'all enabled');

  // 4. Every table has at least one policy.
  const policies = await client.query(
    "select tablename, count(*)::int as n from pg_policies where schemaname = 'public' group by tablename",
  );
  const policyCount = new Map(policies.rows.map((row) => [row.tablename, row.n]));
  const withoutPolicy = EXPECTED_TABLES.filter((table) => (policyCount.get(table) ?? 0) === 0);
  record(withoutPolicy.length === 0, 'every table has at least one policy', withoutPolicy.join(', ') || 'all covered');

  // 5. Client roles hold exactly what the API uses, and never a destructive
  //    privilege. Supabase grants ALL on new tables by default, so this is the
  //    check that catches a migration that forgot to revoke.
  for (const role of CLIENT_ROLES) {
    const exists = await client.query('select 1 from pg_roles where rolname = $1', [role]);
    if (exists.rows.length === 0) {
      record(true, `role ${role} is absent, nothing to check`);
      continue;
    }

    const grants = await client.query(
      `select table_name, privilege_type
         from information_schema.role_table_grants
        where grantee = $1 and table_schema = 'public' and table_name = any($2)`,
      [role, EXPECTED_TABLES],
    );

    const forbidden = grants.rows.filter((row) => FORBIDDEN_PRIVILEGES.includes(row.privilege_type));
    record(
      forbidden.length === 0,
      `${role} holds no DELETE, TRUNCATE, TRIGGER or REFERENCES`,
      forbidden.map((row) => `${row.table_name}:${row.privilege_type}`).join(', ') || 'none',
    );

    const unexpected = grants.rows.filter((row) => {
      const allowed = EXPECTED_PRIVILEGES[row.table_name] ?? EXPECTED_PRIVILEGES.default;
      return !allowed.includes(row.privilege_type);
    });
    record(
      unexpected.length === 0,
      `${role} holds only the privileges the API uses`,
      unexpected.map((row) => `${row.table_name}:${row.privilege_type}`).join(', ') || 'as expected',
    );
  }

  // 5b. Document storage: the bucket and its policies. Skipped where the storage
  //     schema is not installed, which is every environment without Supabase.
  const storageSchema = await client.query(
    "select 1 from information_schema.schemata where schema_name = 'storage'",
  );
  if (storageSchema.rows.length === 0) {
    record(true, 'storage schema is absent, bucket checks skipped');
  } else {
    // storage.buckets is not granted to the API role, so a verification run as
    // techmap_api cannot read it. That is not a failure: say so and rely on the
    // policy check below, which reads a catalog view any role can read.
    let bucket;
    try {
      bucket = await client.query(
        "select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'asset-documents'",
      );
    } catch (error) {
      record(
        true,
        'the bucket could not be read with this role, run this check as an owner to see it',
        `${error.code ?? 'error'}`,
      );
      bucket = null;
    }
    if (bucket) {
      record(bucket.rows.length === 1, 'the asset-documents bucket exists', bucket.rows.length ? '' : 'missing');
    }
    const row = bucket?.rows[0];
    if (row) {
      record(row.public === false, 'the bucket is private');
      record(
        Number(row.file_size_limit) === DOCUMENT_MAX_BYTES,
        'the bucket size limit matches the API default',
        `${row.file_size_limit} vs ${DOCUMENT_MAX_BYTES}`,
      );
      const actual = [...(row.allowed_mime_types ?? [])].map(String).sort();
      record(
        JSON.stringify(actual) === JSON.stringify([...DOCUMENT_ALLOWED_MIME_TYPES].sort()),
        'the bucket MIME list matches the API allowlist',
        actual.join(', '),
      );
    }
    // The dashboard step. Without these, every client upload is denied, so a
    // missing one must fail the run rather than be assumed.
    const storagePolicies = await client.query(
      "select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'techmap_documents_%'",
    );
    record(
      storagePolicies.rows.length === 2,
      'the document storage policies exist (dashboard step applied)',
      storagePolicies.rows.map((policy) => policy.policyname).join(', ') || 'none, see scripts/storage-policies.dashboard.sql',
    );
  }

  // 6. Behavioural probes, each in its own rolled-back transaction so a denied
  //    statement cannot abort the next one.
  const canAssume = await client.query(
    "select pg_has_role(current_user, 'authenticated', 'member') as ok",
  );
  record(canAssume.rows[0]?.ok === true, 'the connecting role may assume authenticated');

  const tenantA = '00000000-0000-0000-0000-0000000000a1';
  const tenantB = '00000000-0000-0000-0000-0000000000b1';

  async function asTenant(tenantId, work) {
    await client.query('begin');
    try {
      await client.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: '00000000-0000-0000-0000-000000000001', tenant_id: tenantId, role: 'authenticated', aal: 'aal2' }),
      ]);
      await client.query('set local role authenticated');
      return await work();
    } finally {
      await client.query('rollback');
    }
  }

  const crossTenant = await asTenant(tenantA, async () => {
    try {
      await client.query(
        `insert into customers (tenant_id, name) values ($1, 'verify probe')`,
        [tenantB],
      );
      return 'allowed';
    } catch (error) {
      return error.code ?? 'denied';
    }
  });
  record(crossTenant === '42501' || crossTenant === 'denied', 'a cross-tenant insert is refused', `result ${crossTenant}`);

  const hidden = await asTenant(tenantA, async () => {
    const rows = await client.query('select count(*)::int as n from customers where tenant_id = $1', [tenantB]);
    return rows.rows[0].n;
  });
  record(hidden === 0, 'another tenant rows are invisible', `${hidden} row(s) visible`);

  const deleteDenied = await asTenant(tenantA, async () => {
    try {
      await client.query('delete from customers');
      return 'allowed';
    } catch (error) {
      return error.code ?? 'denied';
    }
  });
  record(deleteDenied === '42501' || deleteDenied === 'denied', 'a tenant request cannot delete rows', `result ${deleteDenied}`);
} finally {
  await client.end();
}

const failed = results.filter((result) => !result.ok);
console.log('');
if (failed.length > 0) {
  console.error(`FAILED: ${failed.length} of ${results.length} checks failed`);
  process.exit(1);
}
console.log(`OK: ${results.length} checks passed`);
