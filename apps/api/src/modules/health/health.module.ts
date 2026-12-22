import { Module } from '@nestjs/common';
import { GetHealthUseCase } from './application/use-cases/get-health.use-case';
import { GetReadinessUseCase } from './application/use-cases/get-readiness.use-case';
import { HEALTH_PROBER } from './application/ports/health-prober.port';
import { HEALTH_CHECKS, type HealthCheckList } from './application/ports/health-check.port';
import { SystemHealthProber } from './infrastructure/system-health.prober';
import { HealthController } from './presentation/http/health.controller';

/**
 * Composition root for the health module: binds ports to adapters.
 * HEALTH_CHECKS is empty because no dependency exists yet. A Postgres readiness
 * check is registered here without touching the use case or the contract.
 */
@Module({
  controllers: [HealthController],
  providers: [
    GetHealthUseCase,
    GetReadinessUseCase,
    { provide: HEALTH_PROBER, useClass: SystemHealthProber },
    { provide: HEALTH_CHECKS, useValue: [] as HealthCheckList },
  ],
})
export class HealthModule {}
