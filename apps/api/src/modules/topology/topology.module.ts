import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { RequestContextFactory } from '../../auth/request-context.factory';
import { TenantContextService } from '../../auth/tenant-context.service';
import { DiagramService } from './application/diagram.service';
import { DiagramRepository } from './infrastructure/diagram.repository';
import { DiagramsController } from './presentation/diagrams.controller';
import { EdgesController } from './presentation/edges.controller';
import { NodesController } from './presentation/nodes.controller';

/** Phase 2 slice C: diagrams, nodes and edges, documented only. */
@Module({
  imports: [AuthModule],
  controllers: [DiagramsController, NodesController, EdgesController],
  providers: [DiagramService, DiagramRepository, TenantContextService, RequestContextFactory],
})
export class TopologyModule {}
