import { Module } from '@nestjs/common';
import { HealthModule } from './modules/health/health.module';

/**
 * Root composition module.
 * Batch 1 contains ONLY the health module — no business modules yet.
 * Future modules (identity-tenancy, audit, ...) are added here when approved.
 */
@Module({
  imports: [HealthModule],
})
export class AppModule {}
