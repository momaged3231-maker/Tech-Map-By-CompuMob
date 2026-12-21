import { Module } from '@nestjs/common';
import { GetHealthUseCase } from './application/use-cases/get-health.use-case';
import { HEALTH_PROBER } from './application/ports/health-prober.port';
import { SystemHealthProber } from './infrastructure/system-health.prober';
import { HealthController } from './presentation/http/health.controller';

/** Composition root for the health module: binds ports to adapters. */
@Module({
  controllers: [HealthController],
  providers: [
    GetHealthUseCase,
    { provide: HEALTH_PROBER, useClass: SystemHealthProber },
  ],
})
export class HealthModule {}
