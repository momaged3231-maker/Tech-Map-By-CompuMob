import type { HealthStatus } from '../../domain/health';

/** Outbound port: infrastructure probes liveness. Application depends only on this interface. */
export interface HealthProberPort {
  probe(): Promise<HealthStatus>;
}

export const HEALTH_PROBER = Symbol('HEALTH_PROBER');
