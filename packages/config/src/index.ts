import { z } from 'zod';

/**
 * Public web environment schema (safe for web server components).
 * Contains NO secrets, NO Supabase service-role key, NO DB credentials.
 * Server-only API secrets are validated inside apps/api — never here.
 */
export const webEnvSchema = z.object({
  API_BASE_URL: z.string().url().default('http://localhost:3001'),
  // Public: inlined into the browser bundle at build time. Required in a deployed
  // build; the client refuses to fall back to localhost in production.
  NEXT_PUBLIC_API_BASE_URL: z.string().url().optional(),
  // Server-only: used by the BFF route handlers, never exposed to the browser.
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1).optional(),
  BFF_ALLOWED_ORIGINS: z.string().optional(),
});

export type WebEnv = z.infer<typeof webEnvSchema>;

export function parseWebEnv(source: Record<string, string | undefined>): WebEnv {
  return webEnvSchema.parse(source);
}
