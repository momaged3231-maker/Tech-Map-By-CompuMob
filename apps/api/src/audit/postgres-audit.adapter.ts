import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AuditEvent, AuditPort } from './audit.port';

@Injectable()
export class PostgresAuditAdapter implements AuditPort {
  async record(client: PoolClient, event: AuditEvent): Promise<void> {
    await client.query(
      `insert into audit_events
         (tenant_id, actor_user_id, action, target_type, target_id, request_id, metadata)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [
        event.tenantId,
        event.actorUserId,
        event.action,
        event.targetType,
        event.targetId,
        event.requestId ?? null,
        JSON.stringify(event.metadata ?? {}),
      ],
    );
  }
}
