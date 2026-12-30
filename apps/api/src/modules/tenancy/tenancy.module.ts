import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { TenancyService } from './application/tenancy.service';
import { TenancyRepository } from './infrastructure/tenancy.repository';
import { TenantsController } from './presentation/tenants.controller';

/**
 * Self-service company creation (ADR-0034, amending the D-15a Pilot policy that
 * made provisioning operator-only).
 */
@Module({
  imports: [AuthModule],
  controllers: [TenantsController],
  providers: [TenancyService, TenancyRepository],
})
export class TenancyModule {}
