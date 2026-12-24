import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AuditEventSummary } from '@techmap/contracts';
import { pagedQuery, type Paged, type PageQuery, type SortSpec } from '../common/pagination';

/**
 * Sort allowlist for the audit trail. Newest first is the only default that makes
 * sense: the question is almost always "what happened", not "what happened first".
 */
export const AUDIT_SORTS: SortSpec = {
  columns: {
    createdAt: { expr: 'a.created_at', cast: 'timestamptz' },
    action: { expr: 'a.action', cast: 'text' },
  },
  default: 'createdAt',
  defaultDirection: 'desc',
};

interface AuditRow {
  id: string;
  action: string;
  target_type: string;
  target_id: string | null;
  outcome: 'success' | 'failure';
  actor_user_id: string | null;
  actor_email: string | null;
  request_id: string | null;
  created_at: Date;
}

/**
 * Read side of the audit trail.
 *
 * The write side is the audit port, used inside the mutation's transaction. This
 * only reads, and it reads the same rows the app already writes: no second log, no
 * derived copy that can drift from what actually happened.
 *
 * The actor is joined to `users` because "who" is the whole question, and a uuid is
 * not an answer. The users policy lets anyone who shares the tenant read the row, so
 * the join works for every role that can read the trail.
 */
@Injectable()
export class AuditQueryRepository {
  async list(
    client: PoolClient,
    tenantId: string,
    options: { search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<AuditEventSummary>> {
    return pagedQuery<AuditRow, AuditEventSummary>({
      client,
      select:
        'a.id, a.action, a.target_type, a.target_id, a.outcome, a.actor_user_id, u.email as actor_email, a.request_id, a.created_at',
      from: 'audit_events a left join users u on u.id = a.actor_user_id',
      where: ['a.tenant_id = $1'],
      values: [tenantId],
      page: options.page,
      // One search box over the three things a person actually types: what happened,
      // what kind of thing it happened to, and who did it.
      search: {
        expr: "concat_ws(' ', a.action, a.target_type, u.email)",
        value: options.search ?? null,
      },
      idExpr: 'a.id',
      cursorOf: (row) => ({ key: row.created_at.toISOString(), id: row.id }),
      map: (row) => ({
        id: row.id,
        action: row.action,
        targetType: row.target_type,
        targetId: row.target_id,
        outcome: row.outcome,
        actorUserId: row.actor_user_id,
        actorEmail: row.actor_email,
        requestId: row.request_id,
        createdAt: row.created_at.toISOString(),
      }),
    });
  }
}
