import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { AlertsModule } from '../alerts/alerts.module';
import { RequestContextFactory } from '../../auth/request-context.factory';
import { TenantContextService } from '../../auth/tenant-context.service';
import { ConnectorService } from './application/connector.service';
import { ConnectorAuthGuard } from './auth/connector-auth.guard';
import { ConnectorRepository } from './infrastructure/connector.repository';
import {
  ConnectorAdminController,
  ConnectorController,
  ConnectorEnrollController,
  ConnectorSettingsController,
} from './presentation/connector.controller';
import { ConnectorReviewController } from './presentation/connector-review.controller';

@Module({
  imports: [AuthModule, AlertsModule],
  controllers: [
    ConnectorEnrollController,
    ConnectorController,
    ConnectorAdminController,
    ConnectorSettingsController,
    ConnectorReviewController,
  ],
  providers: [
    ConnectorService,
    ConnectorRepository,
    ConnectorAuthGuard,
    TenantContextService,
    RequestContextFactory,
  ],
})
export class ConnectorModule {}
