import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { parsePageQuery } from '../common/pagination';
import type { RequestContext } from '../common/request-context';
import { UnitOfWork } from '../database/unit-of-work';
import { AUDIT_SORTS, AuditQueryRepository } from './audit-query.repository';
import { AuditReadService } from './audit-read.service';

const context: RequestContext = {
  userId: 'user-1',
  aal: 'aal2',
  tenantId: 'tenant-1',
  role: 'viewer',
  requestId: 'req-1',
};

const event = {
  id: 'audit-1',
  action: 'site.renamed',
  targetType: 'site',
  targetId: 'site-1',
  outcome: 'success' as const,
  actorUserId: 'user-1',
  actorEmail: 'mo@example.com',
  requestId: 'req-1',
  createdAt: '2026-12-23T00:00:00.000Z',
};

function harness(options: { withDatabase?: boolean } = {}) {
  const client = {} as PoolClient;
  const calls: { claims: unknown; tenantId?: string; search?: string | null }[] = [];
  const unitOfWork = {
    withTenantContext: async (claims: unknown, work: (c: PoolClient) => Promise<unknown>) => {
      calls.push({ claims });
      return work(client);
    },
  } as unknown as UnitOfWork;
  const repository = {
    list: async (_client: PoolClient, tenantId: string, received: { search?: string | null }) => {
      calls.push({ claims: null, tenantId, search: received.search ?? null });
      return { data: [event], page: { limit: 25, total: 1, nextCursor: null } };
    },
  } as unknown as AuditQueryRepository;
  const service = new AuditReadService(options.withDatabase === false ? null : unitOfWork, repository);
  return { service, calls };
}

const page = parsePageQuery({}, AUDIT_SORTS);

describe('AuditReadService (unit)', () => {
  it('answers a viewer, because the trail is readable by everyone in the tenant', async () => {
    const { service } = harness();
    const result = await service.list(context, { page, search: null });
    expect(result.data).toHaveLength(1);
    expect(result.data[0]?.action).toBe('site.renamed');
    expect(result.data[0]?.actorEmail).toBe('mo@example.com');
  });

  it('reads inside the tenant context, never from the pool', async () => {
    const { service, calls } = harness();
    await service.list(context, { page, search: 'site.renamed' });
    expect(calls[0]?.claims).toMatchObject({ sub: 'user-1', tenant_id: 'tenant-1' });
    expect(calls[1]?.tenantId).toBe('tenant-1');
    expect(calls[1]?.search).toBe('site.renamed');
  });

  it('refuses a role the matrix does not list, before any query runs', async () => {
    const { service, calls } = harness();
    await expect(
      service.list({ ...context, role: 'contractor' }, { page, search: null }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(calls).toHaveLength(0);
  });

  it('says the database is not configured instead of failing obscurely', async () => {
    const { service } = harness({ withDatabase: false });
    await expect(service.list(context, { page, search: null })).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
