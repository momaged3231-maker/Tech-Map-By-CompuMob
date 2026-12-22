import { Inject, Injectable } from '@nestjs/common';
import type { HealthCheckResult, ReadinessData } from '@techmap/contracts';
import { createReadinessStatus } from '../../domain/health';
import { HEALTH_CHECKS, type HealthCheckList } from '../ports/health-check.port';

/**
 * Application use case. Runs every registered dependency check and reports the
 * outcome. A check that throws is reported as down, never as up.
 */
@Injectable()
export class GetReadinessUseCase {
  constructor(@Inject(HEALTH_CHECKS) private readonly checks: HealthCheckList) {}

  async execute(): Promise<ReadinessData> {
    const results = await Promise.all(
      this.checks.map(async (check): Promise<readonly [string, HealthCheckResult]> => {
        try {
          return [check.name, await check.run()] as const;
        } catch (error) {
          const detail = error instanceof Error ? error.message : 'check failed';
          return [check.name, { status: 'down', detail }] as const;
        }
      }),
    );

    return createReadinessStatus({
      timestampIso: new Date().toISOString(),
      uptimeSeconds: process.uptime(),
      checks: Object.fromEntries(results),
    });
  }
}
