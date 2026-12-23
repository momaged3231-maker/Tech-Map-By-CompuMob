import { Module } from '@nestjs/common';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CustomersModule } from './modules/customers/customers.module';
import { HealthModule } from './modules/health/health.module';

/**
 * Root composition module.
 * Health and authentication only: no business module exists yet.
 * Future modules (identity-tenancy, audit, ...) are added here when approved.
 */
@Module({
  imports: [HealthModule, AuthModule, AuditModule, CustomersModule],
})
export class AppModule {}
