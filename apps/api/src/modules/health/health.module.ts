import { Module } from '@nestjs/common';
import type { Pool } from 'pg';
import { DatabaseModule } from '../../../database/database.module';
import { PG_POOL } from '../../../database/pg-pool.provider';
import { PostgresHealthCheck } from '../../../database/postgres.health-check';
import { GetHealthUseCase } from './application/use-cases/get-health.use-case';
import { GetReadinessUseCase } from './application/use-cases/get-readiness.use-case';
import { HEALTH_PROBER } from './application/ports/health-prober.port';
import { HEALTH_CHECKS, type HealthCheckList } from './application/ports/health-check.port';
import { SystemHealthProber } from './infrastructure/system-health.prober';
import { HealthController } from './presentation/http/health.controller';

/**
 * Composition root for the health module: binds ports to adapters.
 * HEALTH_CHECKS holds one Postgres check when DATABASE_URL is configured and is
 * empty otherwise, so readiness never claims a dependency it did not test.
 */
@Module({
  imports: [DatabaseModule],
  controllers: [HealthController],
  providers: [
    GetHealthUseCase,
    GetReadinessUseCase,
    { provide: HEALTH_PROBER, useClass: SystemHealthProber },
    {
      provide: HEALTH_CHECKS,
      useFactory: (pool: Pool | null): HealthCheckList =>
        pool ? [new PostgresHealthCheck(pool)] : [],
      inject: [PG_POOL],
    },
  ],
})
export class HealthModule {}
