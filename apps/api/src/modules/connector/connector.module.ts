import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { AlertsModule } from '../alerts/alerts.module';
import { RequestContextFactory } from '../../auth/request-context.factory';
import { TenantContextService } from '../../auth/tenant-context.service';
import { ConnectorControlService } from './application/connector-control.service';
import { ConnectorService } from './application/connector.service';
import { ConnectorAuthGuard } from './auth/connector-auth.guard';
import { ConnectorControlRepository } from './infrastructure/connector-control.repository';
import { ConnectorRepository } from './infrastructure/connector.repository';
import {
  ConnectorAdminController,
  ConnectorController,
  ConnectorEnrollController,
  ConnectorSettingsController,
} from './presentation/connector.controller';
import {
  ConnectorCommandAdminController,
  ConnectorCommandController,
  ConnectorReleaseController,
} from './presentation/connector-control.controller';
import { ConnectorReviewController } from './presentation/connector-review.controller';

@Module({
  imports: [AuthModule, AlertsModule],
  controllers: [
    ConnectorEnrollController,
    ConnectorController,
    ConnectorAdminController,
    ConnectorSettingsController,
    ConnectorReviewController,
    ConnectorCommandController,
    ConnectorCommandAdminController,
    ConnectorReleaseController,
  ],
  providers: [
    ConnectorService,
    ConnectorRepository,
    ConnectorControlRepository,
    ConnectorControlService,
    ConnectorAuthGuard,
    TenantContextService,
    RequestContextFactory,
  ],
})
export class ConnectorModule {}
