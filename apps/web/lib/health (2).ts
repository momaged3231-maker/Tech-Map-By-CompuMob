import type { ReadinessResponse } from '@techmap/contracts';
import { getApiBaseUrl } from './env';

/**
 * Server-side fetch to the independent API.
 * Web never accesses PostgreSQL directly and holds no privileged credentials.
 */
export async function fetchApiHealth(): Promise<ReadinessResponse> {
  const base = getApiBaseUrl();
  const res = await fetch(`${base}/api/v1/health`, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`API health request failed: ${res.status}`);
  }
  return (await res.json()) as ReadinessResponse;
}
