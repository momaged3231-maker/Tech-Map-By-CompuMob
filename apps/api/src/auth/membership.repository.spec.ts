import { ServiceUnavailableException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { UnitOfWork } from '../database/unit-of-work';
import { MembershipRepository } from './membership.repository';

function fakeUnitOfWork(rows: { tenant_id: string; role: string; status: string }[]) {
  const calls: { userId?: string; sql?: string } = {};
  const client = {
    query: async (sql: string) => {
      calls.sql = sql.replace(/\s+/g, ' ').trim();
      return { rows };
    },
  } as unknown as PoolClient;
  const unitOfWork = {
    withUserContext: async (userId: string, work: (c: PoolClient) => Promise<unknown>) => {
      calls.userId = userId;
      return work(client);
    },
  } as unknown as UnitOfWork;
  return { unitOfWork, calls };
}

describe('MembershipRepository (unit)', () => {
  it('reads memberships with only the subject context, never a tenant', async () => {
    const { unitOfWork, calls } = fakeUnitOfWork([
      { tenant_id: 'tenant-1', role: 'tenant_owner', status: 'active' },
      { tenant_id: 'tenant-2', role: 'viewer', status: 'invited' },
    ]);
    const result = await new MembershipRepository(unitOfWork).listForUser('user-1');
    expect(calls.userId).toBe('user-1');
    expect(calls.sql).toContain('from tenant_memberships where user_id = $1');
    expect(result).toEqual([
      { tenantId: 'tenant-1', role: 'tenant_owner', status: 'active' },
      { tenantId: 'tenant-2', role: 'viewer', status: 'invited' },
    ]);
  });

  it('returns nothing when the user has no membership', async () => {
    const { unitOfWork } = fakeUnitOfWork([]);
    await expect(new MembershipRepository(unitOfWork).listForUser('user-1')).resolves.toEqual([]);
  });

  it('fails closed when the database is not configured', async () => {
    await expect(new MembershipRepository(null).listForUser('user-1')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
