import { Global, Module } from '@nestjs/common';
import { AUDIT_PORT } from './audit.port';
import { PostgresAuditAdapter } from './postgres-audit.adapter';
import { AuditQueryRepository } from './audit-query.repository';
import { AuditReadService } from './audit-read.service';
import { AuditController } from './presentation/audit.controller';

/**
 * Audit has two halves that must not be confused: the port every use case writes
 * through inside its own transaction, and the read side behind GET /v1/audit.
 */
@Global()
@Module({
  controllers: [AuditController],
  providers: [
    { provide: AUDIT_PORT, useClass: PostgresAuditAdapter },
    AuditQueryRepository,
    AuditReadService,
  ],
  exports: [AUDIT_PORT],
})
export class AuditModule {}
