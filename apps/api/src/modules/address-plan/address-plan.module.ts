import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { RequestContextFactory } from '../../auth/request-context.factory';
import { TenantContextService } from '../../auth/tenant-context.service';
import { AddressPlanService } from './application/address-plan.service';
import { AddressPlanRepository } from './infrastructure/address-plan.repository';
import { AddressPlanController } from './presentation/address-plan.controller';

/** The address plan of a subnet: what is used, free, conflicting and reserved. */
@Module({
  imports: [AuthModule],
  controllers: [AddressPlanController],
  providers: [AddressPlanService, AddressPlanRepository, TenantContextService, RequestContextFactory],
  exports: [AddressPlanRepository],
})
export class AddressPlanModule {}
