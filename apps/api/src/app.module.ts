import { Module } from '@nestjs/common';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CustomersModule } from './modules/customers/customers.module';
import { StructureModule } from './modules/structure/structure.module';
import { HealthModule } from './modules/health/health.module';

/**
 * Root composition module.
 * Health, authentication, customers and the phase 2 structure slice.
 * Future modules (identity-tenancy, audit, ...) are added here when approved.
 */
@Module({
  imports: [HealthModule, AuthModule, AuditModule, CustomersModule, StructureModule],
})
export class AppModule {}
