import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AuditEvent, AuditPort } from '../../../audit/audit.port';
import type { RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { ArchiveRepository } from '../infrastructure/archive.repository';
import { ArchiveService } from './archive.service';

const context: RequestContext = {
  userId: 'user-1',
  aal: 'aal2',
  tenantId: 'tenant-1',
  role: 'engineer',
  requestId: 'req-1',
};

function harness() {
  const client = {} as PoolClient;
  const auditCalls: { event: AuditEvent; client: PoolClient }[] = [];
  const unitOfWork = {
    withTenantContext: async (_claims: unknown, work: (c: PoolClient) => Promise<unknown>) => work(client),
  } as unknown as UnitOfWork;
  const audit: AuditPort = {
    record: async (receivedClient, event) => {
      auditCalls.push({ event, client: receivedClient });
    },
  };
  const repository = {
    setArchived: jest.fn(async () => ({ found: true, archivedAt: new Date('2026-12-23T10:00:00.000Z') })),
  };
  const service = new ArchiveService(unitOfWork, audit, repository as unknown as ArchiveRepository);
  return { service, auditCalls, client, repository };
}

describe('ArchiveService (unit)', () => {
  it('refuses a viewer before touching the database', async () => {
    const { service, repository } = harness();
    await expect(service.setArchived({ ...context, role: 'viewer' }, 'asset', 'asset-1', true)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(repository.setArchived).not.toHaveBeenCalled();
  });

  it('archives and audits with the resource as the target type', async () => {
    const { service, auditCalls, client } = harness();
    const result = await service.setArchived(context, 'asset', 'asset-1', true);
    expect(result.archivedAt).toBe('2026-12-23T10:00:00.000Z');
    expect(auditCalls[0]?.client).toBe(client);
    expect(auditCalls[0]?.event).toMatchObject({
      action: 'asset.archived',
      targetType: 'asset',
      targetId: 'asset-1',
      metadata: { archived: true },
    });
  });

  it('restores and audits a restore', async () => {
    const { service, auditCalls, repository } = harness();
    repository.setArchived.mockResolvedValueOnce({ found: true, archivedAt: null } as never);
    const result = await service.setArchived(context, 'network', 'network-1', false);
    expect(result.archivedAt).toBeNull();
    expect(auditCalls[0]?.event).toMatchObject({ action: 'network.restored', metadata: { archived: false } });
  });

  it('returns 404 when the record is not in the tenant', async () => {
    const { service, repository, auditCalls } = harness();
    repository.setArchived.mockResolvedValueOnce({ found: false, archivedAt: null } as never);
    await expect(service.setArchived(context, 'customer', 'missing', true)).rejects.toBeInstanceOf(NotFoundException);
    expect(auditCalls).toHaveLength(0);
  });
});
