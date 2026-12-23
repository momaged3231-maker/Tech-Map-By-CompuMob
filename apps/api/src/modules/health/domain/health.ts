import type { HealthCheckResult, ReadinessData } from '@techmap/contracts';

/** Pure domain model: no framework, network or database imports. */
export interface HealthStatus {
  readonly status: 'ok';
  readonly service: 'techmap-api';
  readonly timestamp: string;
}

export function createHealthStatus(timestampIso: string): HealthStatus {
  if (Number.isNaN(Date.parse(timestampIso))) {
    throw new Error('Invalid timestamp');
  }
  return { status: 'ok', service: 'techmap-api', timestamp: timestampIso };
}

export type HealthCheckResults = Readonly<Record<string, HealthCheckResult>>;

/**
 * Readiness is degraded when any registered dependency check reports down.
 * With no checks registered the status is 'ok' and `checks` is empty, so the
 * payload never claims a dependency was verified when none was.
 */
export function createReadinessStatus(input: {
  timestampIso: string;
  uptimeSeconds: number;
  checks: HealthCheckResults;
}): ReadinessData {
  if (Number.isNaN(Date.parse(input.timestampIso))) {
    throw new Error('Invalid timestamp');
  }
  const degraded = Object.values(input.checks).some((check) => check.status === 'down');
  return {
    status: degraded ? 'degraded' : 'ok',
    service: 'techmap-api',
    timestamp: input.timestampIso,
    uptimeSeconds: Math.max(0, Math.floor(input.uptimeSeconds)),
    checks: { ...input.checks },
  };
}
