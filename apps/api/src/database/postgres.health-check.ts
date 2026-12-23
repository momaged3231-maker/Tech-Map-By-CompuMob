import type { HealthCheckResult } from '@techmap/contracts';
import type { Pool } from 'pg';
import type { HealthCheck } from '../modules/health/application/ports/health-check.port';

/**
 * Readiness check for PostgreSQL. Reports down with the driver's message rather
 * than throwing, so one broken dependency cannot fail the whole probe.
 */
export class PostgresHealthCheck implements HealthCheck {
  readonly name = 'postgres';

  constructor(private readonly pool: Pool) {}

  async run(): Promise<HealthCheckResult> {
    try {
      await this.pool.query('select 1');
      return { status: 'up' };
    } catch (error) {
      return { status: 'down', detail: error instanceof Error ? error.message : 'query failed' };
    }
  }
}
