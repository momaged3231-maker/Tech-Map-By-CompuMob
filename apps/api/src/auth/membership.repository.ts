import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { UnitOfWork } from '../database/unit-of-work';
import type { MembershipSummary } from '@techmap/contracts';

/**
 * Reads a user's memberships. This is the only query that runs without a tenant
 * claim, and the RLS policy on tenant_memberships permits exactly one shape of it:
 * rows where user_id is the caller.
 */
@Injectable()
export class MembershipRepository {
  constructor(@Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null) {}

  async listForUser(userId: string): Promise<MembershipSummary[]> {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork.withUserContext(userId, async (client) => {
      const { rows } = await client.query<{ tenant_id: string; role: string; status: string }>(
        'select tenant_id, role, status from tenant_memberships where user_id = $1 order by created_at',
        [userId],
      );
      return rows.map((row: { tenant_id: string; role: string; status: string }) => ({
        tenantId: row.tenant_id,
        role: row.role,
        status: row.status,
      }));
    });
  }
}
