import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AuditEvent, AuditPort } from '../../../audit/audit.port';
import type { RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { SiteRepository } from '../infrastructure/site.repository';
import { SiteService } from './site.service';

const context: RequestContext = {
  userId: 'user-1',
  aal: 'aal2',
  tenantId: 'tenant-1',
  role: 'it_manager',
  requestId: 'req-1',
};

function harness() {
  const client = {} as PoolClient;
  const statements: string[] = [];
  const auditCalls: { event: AuditEvent; client: PoolClient }[] = [];
  const unitOfWork = {
    withTenantContext: async (_claims: unknown, work: (c: PoolClient) => Promise<unknown>) => {
      statements.push('begin');
      try {
        const result = await work(client);
        statements.push('commit');
        return result;
      } catch (error) {
        statements.push('rollback');
        throw error;
      }
    },
  } as unknown as UnitOfWork;
  const audit: AuditPort = {
    record: async (receivedClient, event) => {
      auditCalls.push({ event, client: receivedClient });
    },
  };
  const repository = {
    listSites: jest.fn(async () => ({
      data: [{ id: 'site-1', customerId: 'customer-1', name: 'HQ', createdAt: 'now' }],
      page: { limit: 25, total: 1, nextCursor: null },
    })),
    findSite: jest.fn(async () => ({ id: 'site-1' })),
    renameSite: jest.fn(async () => ({ id: 'site-1', customerId: 'customer-1', name: 'HQ2', createdAt: 'now' })),
  };
  const service = new SiteService(unitOfWork, audit, repository as unknown as SiteRepository);
  return { service, statements, auditCalls, client, repository };
}

describe('SiteService (unit)', () => {
  it('refuses a viewer rename before touching the database', async () => {
    const { service, statements, repository } = harness();
    await expect(service.rename({ ...context, role: 'viewer' }, 'site-1', 'HQ2')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(statements).toHaveLength(0);
    expect(repository.renameSite).not.toHaveBeenCalled();
  });

  it('records site.renamed through the mutation client', async () => {
    const { service, client, auditCalls } = harness();
    await service.rename(context, 'site-1', 'HQ2');
    expect(auditCalls[0]?.client).toBe(client);
    expect(auditCalls[0]?.event).toMatchObject({
      action: 'site.renamed',
      targetType: 'site',
      targetId: 'site-1',
      metadata: { name: 'HQ2' },
    });
  });

  it('returns 404 for a site outside the tenant', async () => {
    const { service, repository } = harness();
    repository.renameSite.mockResolvedValueOnce(null as never);
    await expect(service.rename(context, 'missing', 'HQ2')).rejects.toBeInstanceOf(NotFoundException);
  });
});
