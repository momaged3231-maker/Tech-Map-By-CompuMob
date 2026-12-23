import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { RequestContextFactory } from '../../auth/request-context.factory';
import { TenantContextService } from '../../auth/tenant-context.service';
import { NetworkService } from './application/network.service';
import { NetworkRepository } from './infrastructure/network.repository';
import { ConnectionsController } from './presentation/connections.controller';
import { NetworksController } from './presentation/networks.controller';
import { SegmentsController } from './presentation/segments.controller';
import { VlansController } from './presentation/vlans.controller';

/** Phase 2 slice D: networks, segments, VLANs and connections (PRD-NET-001 to 007). */
@Module({
  imports: [AuthModule],
  controllers: [NetworksController, SegmentsController, VlansController, ConnectionsController],
  providers: [NetworkService, NetworkRepository, TenantContextService, RequestContextFactory],
})
export class NetworkModule {}
