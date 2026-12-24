import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RequestContextFactory } from '../auth/request-context.factory';
import { TenantContextService } from '../auth/tenant-context.service';
import { AUDIT_PORT } from './audit.port';
import { PostgresAuditAdapter } from './postgres-audit.adapter';
import { AuditQueryRepository } from './audit-query.repository';
import { AuditReadService } from './audit-read.service';
import { AuditController } from './presentation/audit.controller';

/**
 * Audit has two halves that must not be confused: the port every use case writes
 * through inside its own transaction, and the read side behind GET /v1/audit.
 *
 * The read side has a controller, and a controller guarded by AuthGuard needs what
 * every other guarded controller needs: the auth module (which provides and exports
 * TOKEN_VERIFIER) and the request-context pair. Without them the module cannot be
 * instantiated, which is exactly what the e2e build caught.
 */
@Global()
@Module({
  imports: [AuthModule],
  controllers: [AuditController],
  providers: [
    { provide: AUDIT_PORT, useClass: PostgresAuditAdapter },
    AuditQueryRepository,
    AuditReadService,
    TenantContextService,
    RequestContextFactory,
  ],
  exports: [AUDIT_PORT],
})
export class AuditModule {}
