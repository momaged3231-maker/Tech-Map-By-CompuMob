/** Pure domain model — no framework, network, or DB imports. */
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
