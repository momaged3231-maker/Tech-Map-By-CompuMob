import type { HealthCheckResult } from '@techmap/contracts';

/**
 * A dependency check the API must satisfy before it can serve traffic.
 * A Postgres check is added by implementing this interface and registering it
 * in HealthModule; neither the use case nor the response contract changes.
 */
export interface HealthCheck {
  readonly name: string;
  run(): Promise<HealthCheckResult>;
}

export type HealthCheckList = readonly HealthCheck[];

export const HEALTH_CHECKS = Symbol('HEALTH_CHECKS');
