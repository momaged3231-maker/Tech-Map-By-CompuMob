import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

/**
 * apps/api/.env. Resolved from this file's location so it works from both the
 * compiled dist layout (dist/config -> apps/api/.env) and ts-jest (src/config),
 * independent of the process working directory.
 */
export const API_ENV_FILE = resolve(__dirname, '../../.env');

/**
 * Load apps/api/.env into process.env. Existing variables win, so shell and CI
 * values are never overwritten by a local file. Missing file is not an error.
 */
export function loadEnvFile(file: string = API_ENV_FILE): void {
  if (!existsSync(file)) return;
  loadDotenv({ path: file, override: false });
}

/** Server-only environment validation for the API. Never commit secrets. */
export const apiEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(3001),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  // Optional Supabase config — validated for shape only when present.
  // Batch 1 has no Supabase integration and NO service-role key. Future
  // privileged operations require a separately designed restricted boundary.
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1).optional(),
  // Database access. Absent means the API runs without a database (tests, CI);
  // DATABASE_SSL=disable is for a local server only, the Supabase pooler needs TLS.
  DATABASE_URL: z.string().min(1).optional(),
  DATABASE_SSL: z.enum(['require', 'disable']).default('require'),
});

export type ApiEnv = z.infer<typeof apiEnvSchema>;

export function loadApiEnv(source: NodeJS.ProcessEnv = process.env): ApiEnv {
  return apiEnvSchema.parse(source);
}

/** Single implementation of CORS origin parsing (API-owned; see packages/config note). */
export function parseCorsOrigins(raw: string | undefined): string[] {
  if (!raw) return ['http://localhost:3000'];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}
