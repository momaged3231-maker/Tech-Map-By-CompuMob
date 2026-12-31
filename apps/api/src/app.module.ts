import { Module } from '@nestjs/common';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CustomersModule } from './modules/customers/customers.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { ArchiveModule } from './modules/archive/archive.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { MembershipModule } from './modules/membership/membership.module';
import { NetworkModule } from './modules/network/network.module';
import { ReportsModule } from './modules/reports/reports.module';
import { StructureModule } from './modules/structure/structure.module';
import { TopologyModule } from './modules/topology/topology.module';
import { HealthModule } from './modules/health/health.module';
import { SearchModule } from './modules/search/search.module';
import { ConnectorModule } from './modules/connector/connector.module';
import { CredentialsModule } from './modules/credentials/credentials.module';
import { AlertsModule } from './modules/alerts/alerts.module';
import { AddressPlanModule } from './modules/address-plan/address-plan.module';
import { AssetHistoryModule } from './modules/asset-history/asset-history.module';
import { WorkModule } from './modules/work/work.module';
import { RouterManagementModule } from './modules/router-management/router-management.module';
import { TenancyModule } from './modules/tenancy/tenancy.module';
import { RemoteDesktopModule } from './modules/remote-desktop/remote-desktop.module';

/**
 * Root composition module.
 * Health, authentication, and the phase 2 slices: structure, inventory, documents
 * and topology.
 * Future modules (identity-tenancy, audit, ...) are added here when approved.
 */
@Module({
  imports: [
    HealthModule,
    AuthModule,
    AuditModule,
    CustomersModule,
    StructureModule,
    ReportsModule,
    InventoryModule,
    DocumentsModule,
    TopologyModule,
    NetworkModule,
    MembershipModule,
    ArchiveModule,
    SearchModule,
    ConnectorModule,
    CredentialsModule,
    AlertsModule,
    AddressPlanModule,
    AssetHistoryModule,
    WorkModule,
    RouterManagementModule,
    TenancyModule,
    RemoteDesktopModule,
  ],
})
export class AppModule {}
