import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { RequestContextFactory } from '../../auth/request-context.factory';
import { TenantContextService } from '../../auth/tenant-context.service';
import { ReportService } from './application/report.service';
import { ReportRepository } from './infrastructure/report.repository';
import { ReportsController } from './presentation/reports.controller';

/** Client-facing site documentation report (ADR_SITE_REPORT). */
@Module({
  imports: [AuthModule],
  controllers: [ReportsController],
  providers: [ReportService, ReportRepository, TenantContextService, RequestContextFactory],
})
export class ReportsModule {}
