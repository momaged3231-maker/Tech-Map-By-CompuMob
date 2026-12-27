import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { RequestContextFactory } from '../../auth/request-context.factory';
import { TenantContextService } from '../../auth/tenant-context.service';
import { RouterManagementService } from './application/router-management.service';
import { RouterManagementRepository } from './infrastructure/router-management.repository';
import { RouterManagementController } from './presentation/router-management.controller';

/** The router management use cases: device registry, command queue, schedules. */
@Module({
  imports: [AuthModule],
  controllers: [RouterManagementController],
  providers: [RouterManagementService, RouterManagementRepository, TenantContextService, RequestContextFactory],
  exports: [RouterManagementRepository],
})
export class RouterManagementModule {}
