import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { RequestContextFactory } from '../../auth/request-context.factory';
import { TenantContextService } from '../../auth/tenant-context.service';
import { AssetHistoryService } from './application/asset-history.service';
import { AssetHistoryRepository } from './infrastructure/asset-history.repository';
import { AssetHistoryController } from './presentation/asset-history.controller';

/** One asset's story: the audit trail, the scans and the alerts, in one order. */
@Module({
  imports: [AuthModule],
  controllers: [AssetHistoryController],
  providers: [AssetHistoryService, AssetHistoryRepository, TenantContextService, RequestContextFactory],
})
export class AssetHistoryModule {}
