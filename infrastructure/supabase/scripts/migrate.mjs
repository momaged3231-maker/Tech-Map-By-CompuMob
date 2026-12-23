#!/usr/bin/env node
/**
 * Migration runner for the TechMap schema.
 *
 * Design: infrastructure/supabase/migrations holds numbered .sql files, each with
 * an optional sibling .down.sql. The runner owns transaction control, so the SQL
 * files must not contain BEGIN/COMMIT. Applied versions are recorded with a
 * checksum, so editing a migration after it ran is refused instead of silently
 * diverging. One advisory lock serialises concurrent runs.
 *
 *   node migrate.mjs status           list applied and pending migrations
 *   node migrate.mjs up [--dry-run]   apply pending migrations in order
 *   node migrate.mjs down [--to V]    roll back the latest, or everything above V
 *   node migrate.mjs baseline         record files as applied without executing
 *                                     (for a schema that was created by hand)
 *
 * Connection comes from DATABASE_URL. DATABASE_SSL=disable turns TLS off for a
 * local server; anything else requires TLS (the Supabase pooler requires it).
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const HERE = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = join(HERE, '..', 'migrations');
const LOCK_KEY = 873421;

const command = process.argv[2] ?? 'status';
const dryRun = process.argv.includes('--dry-run');
const toIndex = process.argv.indexOf('--to');
const toVersion = toIndex === -1 ? null : process.argv[toIndex + 1];

function fail(message) {
  console.error(`error: ${message}`);
  process.exit(1);
}

function loadMigrations() {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql') && !f.endsWith('.down.sql'))
    .sort()
    .map((file) => {
      const sql = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
      const downPath = join(MIGRATIONS_DIR, file.replace(/\.sql$/, '.down.sql'));
      return {
        version: file.split('_')[0],
        file,
        sql,
        checksum: createHash('sha256').update(sql).digest('hex'),
        hasDown: existsSync(downPath),
        downPath,
      };
    });
}

async function connect() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) fail('DATABASE_URL is not set');
  const ssl = process.env.DATABASE_SSL === 'disable' ? false : { rejectUnauthorized: false };
  const client = new pg.Client({ connectionString, ssl });
  await client.connect();
  return client;
}

async function ensureTable(client) {
  await client.query(`
    create table if not exists schema_migrations (
      version text primary key,
      name text not null,
      checksum text not null,
      applied_at timestamptz not null default now()
    )
  `);
}

async function appliedMap(client) {
  const { rows } = await client.query(
    'select version, name, checksum, applied_at from schema_migrations order by version',
  );
  return new Map(rows.map((r) => [r.version, r]));
}

function verifyChecksums(migrations, applied) {
  for (const m of migrations) {
    const record = applied.get(m.version);
    if (record && record.checksum !== m.checksum) {
      fail(
        `migration ${m.file} changed after it was applied ` +
          `(recorded ${record.checksum.slice(0, 12)}, file ${m.checksum.slice(0, 12)}). ` +
          'Applied migrations are immutable: add a new migration instead.',
      );
    }
  }
}

async function status(client) {
  const migrations = loadMigrations();
  await ensureTable(client);
  const applied = await appliedMap(client);
  verifyChecksums(migrations, applied);
  for (const m of migrations) {
    const record = applied.get(m.version);
    const state = record ? `applied ${new Date(record.applied_at).toISOString()}` : 'PENDING';
    console.log(`${m.version}  ${state.padEnd(34)} ${m.file}${m.hasDown ? '' : '  (no down file)'}`);
  }
  console.log(`\n${applied.size} applied, ${migrations.length - applied.size} pending`);
}

async function up(client) {
  const migrations = loadMigrations();
  await ensureTable(client);
  const applied = await appliedMap(client);
  verifyChecksums(migrations, applied);
  const pending = migrations.filter((m) => !applied.has(m.version));
  if (pending.length === 0) {
    console.log('nothing to apply');
    return;
  }
  for (const m of pending) {
    if (dryRun) {
      console.log(`would apply ${m.file}`);
      continue;
    }
    console.log(`applying ${m.file}`);
    await client.query('begin');
    try {
      await client.query(m.sql);
      await client.query('insert into schema_migrations (version, name, checksum) values ($1, $2, $3)', [
        m.version,
        m.file,
        m.checksum,
      ]);
      await client.query('commit');
    } catch (error) {
      await client.query('rollback');
      fail(`${m.file} failed and was rolled back: ${error.message}`);
    }
  }
  console.log(dryRun ? 'dry run complete, nothing applied' : `applied ${pending.length} migration(s)`);
}

async function down(client) {
  const migrations = loadMigrations();
  await ensureTable(client);
  const applied = await appliedMap(client);
  const ordered = migrations.filter((m) => applied.has(m.version)).reverse();
  const targets = toVersion ? ordered.filter((m) => m.version > toVersion) : ordered.slice(0, 1);
  if (targets.length === 0) {
    console.log('nothing to roll back');
    return;
  }
  for (const m of targets) {
    if (!m.hasDown) fail(`${m.file} has no .down.sql, refusing to guess a rollback`);
    console.log(`rolling back ${m.file}`);
    await client.query('begin');
    try {
      await client.query(readFileSync(m.downPath, 'utf8'));
      await client.query('delete from schema_migrations where version = $1', [m.version]);
      await client.query('commit');
    } catch (error) {
      await client.query('rollback');
      fail(`rollback of ${m.file} failed and was rolled back: ${error.message}`);
    }
  }
  console.log(`rolled back ${targets.length} migration(s)`);
}

async function baseline(client) {
  const migrations = loadMigrations();
  await ensureTable(client);
  const applied = await appliedMap(client);
  let count = 0;
  for (const m of migrations) {
    if (applied.has(m.version)) continue;
    await client.query(
      `insert into schema_migrations (version, name, checksum) values ($1, $2, $3)
       on conflict (version) do nothing`,
      [m.version, m.file, m.checksum],
    );
    console.log(`recorded ${m.file} as applied (not executed)`);
    count += 1;
  }
  console.log(`baseline complete: ${count} file(s) recorded`);
}

const commands = { status, up, down, baseline };
const runner = commands[command];
if (!runner) fail(`unknown command "${command}". Use status, up, down or baseline.`);

const client = await connect();
try {
  await client.query('select pg_advisory_lock($1)', [LOCK_KEY]);
  await runner(client);
} finally {
  try {
    await client.query('select pg_advisory_unlock($1)', [LOCK_KEY]);
  } finally {
    await client.end();
  }
}
