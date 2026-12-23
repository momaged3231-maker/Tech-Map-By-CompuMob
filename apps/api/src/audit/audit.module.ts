import { Global, Module } from '@nestjs/common';
import { AUDIT_PORT } from './audit.port';
import { PostgresAuditAdapter } from './postgres-audit.adapter';

@Global()
@Module({
  providers: [{ provide: AUDIT_PORT, useClass: PostgresAuditAdapter }],
  exports: [AUDIT_PORT],
})
export class AuditModule {}
