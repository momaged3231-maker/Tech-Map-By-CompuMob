import { Module } from '@nestjs/common';
import { AuditModule } from '../../audit/audit.module';
import { AuthModule } from '../../auth/auth.module';
import { RequestContextFactory } from '../../auth/request-context.factory';
import { TenantContextService } from '../../auth/tenant-context.service';
import { WorkService } from './application/work.service';
import { WorkRepository } from './infrastructure/work.repository';
import { AlertFaultController, FaultsController, VisitsController } from './presentation/work.controller';

/** The work: visits, faults, and the one action that turns an alert into a fault. */
@Module({
  imports: [AuthModule, AuditModule],
  controllers: [VisitsController, FaultsController, AlertFaultController],
  providers: [WorkService, WorkRepository, TenantContextService, RequestContextFactory],
})
export class WorkModule {}
