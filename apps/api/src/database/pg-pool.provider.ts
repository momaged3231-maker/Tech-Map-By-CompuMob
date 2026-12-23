import { Pool } from 'pg';
import type { ApiEnv } from '../config/env';

export const PG_POOL = Symbol('PG_POOL');

/** Null when DATABASE_URL is not configured, which keeps tests and CI DB-free. */
export function createPgPool(env: ApiEnv): Pool | null {
  if (!env.DATABASE_URL) return null;
  return new Pool({
    connectionString: env.DATABASE_URL,
    ssl: env.DATABASE_SSL === 'disable' ? false : { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    application_name: 'techmap-api',
  });
}
