import { Module } from '@nestjs/common';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CustomersModule } from './modules/customers/customers.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { StructureModule } from './modules/structure/structure.module';
import { HealthModule } from './modules/health/health.module';

/**
 * Root composition module.
 * Health, authentication, customers, the phase 2 structure slice and the inventory slice.
 * Future modules (identity-tenancy, audit, ...) are added here when approved.
 */
@Module({
  imports: [HealthModule, AuthModule, AuditModule, CustomersModule, StructureModule, InventoryModule],
})
export class AppModule {}
