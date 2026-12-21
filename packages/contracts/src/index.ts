/**
 * @techmap/contracts — shared API contract primitives ONLY.
 * No business logic, no secrets, no authorization decisions.
 * Enforcement lives exclusively in apps/api.
 */

export const API_BASE_PATH = '/api/v1' as const;

export interface ApiSuccessEnvelope<T> {
  data: T;
  meta: { requestId: string };
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: unknown[];
    requestId: string;
  };
}

export interface HealthData {
  status: 'ok';
  service: 'techmap-api';
  timestamp: string;
}

export type HealthResponse = ApiSuccessEnvelope<HealthData>;
