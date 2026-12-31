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
  // The service-role key is confined to the storage adapter (slice C); no other
  // module reads it, and it is never placed in a response.
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1).optional(),
  // Privileged storage credential. Used only by the document storage adapter, to
  // write into the private asset-documents bucket; never leaves the API process
  // and is never sent to a browser. Absent means uploads answer 503.
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  // Upload limits. Set these at or below the bucket's own limits; the API refuses
  // what it is told to refuse, and the storage adapter reports a bucket refusal
  // distinctly rather than as a server fault.
  DOCUMENT_MAX_BYTES: z.coerce.number().int().positive().optional(),
  DOCUMENT_ALLOWED_MIME_TYPES: z.string().optional(),
  // Outbound mail for membership invitations. Absent means the log transport: the
  // invitation is created and its link is shown in the members screen, and nothing
  // is mailed. SMTP_URL takes a standard URL, e.g. smtp://user:pass@smtp.example:587.
  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().optional(),
  // Where an invitation link points. Defaults to the local web app in development.
  APP_BASE_URL: z.string().url().optional(),
  // Device credential encryption. The keyring is `version:base64key` pairs (or the
  // same as a JSON object); every key must be 32 bytes. Absent means the credential
  // endpoints answer 503 rather than storing a secret in clear. The key is never in
  // the database and never in the repository, only in this process's environment.
  TECHMAP_CREDENTIAL_KEYS: z.string().optional(),
  // Which key new rows are sealed with. Raising it is how a rotation starts.
  TECHMAP_CREDENTIAL_KEY_VERSION: z.coerce.number().int().positive().default(1),
  // Database access. Absent means the API runs without a database (tests, CI);
  // DATABASE_SSL=disable is for a local server only, the Supabase pooler needs TLS.
  DATABASE_URL: z.string().min(1).optional(),
  DATABASE_SSL: z.enum(['require', 'disable']).default('require'),
  // Remote desktop. Off unless this is exactly 'true', so a deployment that has not been set
  // up for it answers 503 and the web app shows no button. MESHCENTRAL_URL is the base of the
  // MeshCentral server the window loads, e.g. https://remote.example.com.
  REMOTE_DESKTOP_ENABLED: z.string().optional(),
  MESHCENTRAL_URL: z.string().url().optional(),
  // The MeshCentral account the window opens as (`user//name`) and the server's login token key
  // in hex, which is what removes the second sign-in. Without the key the window still opens and
  // the person signs in there once.
  MESHCENTRAL_USER_ID: z.string().optional(),
  MESHCENTRAL_LOGIN_TOKEN_KEY: z.string().optional(),
  // The MeshCentral administrator TechMap acts as when it creates a company's own device group
  // and account. Provisioning only: a session is opened as the company's account, not this one.
  MESHCENTRAL_ADMIN_USER_ID: z.string().optional(),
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
