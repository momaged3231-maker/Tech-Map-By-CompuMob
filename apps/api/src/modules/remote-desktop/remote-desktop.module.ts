import { Module } from '@nestjs/common';
import { AuditModule } from '../../audit/audit.module';
import { AuthModule } from '../../auth/auth.module';
import { RequestContextFactory } from '../../auth/request-context.factory';
import { TenantContextService } from '../../auth/tenant-context.service';
import { loadApiEnv } from '../../config/env';
import { MESHCENTRAL_ADMIN_PORT } from './application/meshcentral-admin.port';
import { MESHCENTRAL_PORT } from './application/meshcentral.port';
import { RemoteDesktopService } from './application/remote-desktop.service';
import { MeshCentralAdmin } from './infrastructure/meshcentral.admin';
import { MeshCentralEmbed } from './infrastructure/meshcentral.embed';
import { RemoteDesktopRepository } from './infrastructure/remote-desktop.repository';
import { RemoteDesktopController } from './presentation/remote-desktop.controller';
import { REMOTE_DESKTOP_CONFIG, remoteDesktopConfigFrom } from './remote-desktop.config';

/**
 * Remote desktop: the session record, the permission check and the audit trail around a
 * window into a client's machine.
 *
 * The configuration is read once, at start-up. Off is the default, and off means the endpoints
 * answer 503 - a deployment that has not set REMOTE_DESKTOP_ENABLED behaves exactly as it did
 * before this module was added, which is what lets the code merge before the MeshCentral host
 * exists.
 */
@Module({
  imports: [AuthModule, AuditModule],
  controllers: [RemoteDesktopController],
  providers: [
    RemoteDesktopService,
    RemoteDesktopRepository,
    TenantContextService,
    RequestContextFactory,
    {
      provide: REMOTE_DESKTOP_CONFIG,
      useFactory: () => remoteDesktopConfigFrom(loadApiEnv()),
    },
    { provide: MESHCENTRAL_PORT, useClass: MeshCentralEmbed },
    { provide: MESHCENTRAL_ADMIN_PORT, useClass: MeshCentralAdmin },
  ],
})
export class RemoteDesktopModule {}
