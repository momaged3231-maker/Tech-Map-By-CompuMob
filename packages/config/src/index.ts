import { z } from 'zod';

/**
 * Public web environment schema (safe for web server components).
 * Contains NO secrets, NO Supabase service-role key, NO DB credentials.
 * Server-only API secrets are validated inside apps/api — never here.
 */
export const webEnvSchema = z.object({
  API_BASE_URL: z.string().url().default('http://localhost:3001'),
});

export type WebEnv = z.infer<typeof webEnvSchema>;

export function parseWebEnv(source: Record<string, string | undefined>): WebEnv {
  return webEnvSchema.parse(source);
}

export function parseCorsOrigins(raw: string | undefined): string[] {
  if (!raw) return ['http://localhost:3000'];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}
