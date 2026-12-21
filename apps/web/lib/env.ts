import { parseWebEnv } from '@techmap/config';

/** Server-only env access for web (used by Server Components). No secrets here. */
export function getApiBaseUrl(): string {
  const env = parseWebEnv(process.env);
  return env.API_BASE_URL.replace(/\/$/, '');
}
