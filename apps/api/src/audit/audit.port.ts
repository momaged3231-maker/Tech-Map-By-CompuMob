import type { PoolClient } from 'pg';

export interface AuditEvent {
  tenantId: string;
  actorUserId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  requestId?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Business audit, invoked explicitly by a use case inside its transaction.
 * Writing through the caller's client is the whole point: if the audit insert
 * fails, the mutation rolls back with it (D-26, architecture §8.1).
 */
export interface AuditPort {
  record(client: PoolClient, event: AuditEvent): Promise<void>;
}

export const AUDIT_PORT = Symbol('AUDIT_PORT');
