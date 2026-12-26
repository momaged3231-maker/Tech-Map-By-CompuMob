import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { RequestContextFactory } from '../../auth/request-context.factory';
import { TenantContextService } from '../../auth/tenant-context.service';
import { AlertsService } from './application/alerts.service';
import { AlertRepository } from './infrastructure/alert.repository';
import { AlertsController } from './presentation/alerts.controller';

/**
 * Alerts: the rules that turn scan evidence into the few things a person needs telling.
 *
 * The service is exported because the connector ingest is what runs it: an alert is decided
 * when a scan arrives, in the same transaction that stores the scan.
 */
@Module({
  imports: [AuthModule],
  controllers: [AlertsController],
  providers: [AlertsService, AlertRepository, TenantContextService, RequestContextFactory],
  exports: [AlertsService],
})
export class AlertsModule {}
