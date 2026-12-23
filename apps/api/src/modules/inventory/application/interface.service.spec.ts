import { ConflictException, ForbiddenException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AuditEvent, AuditPort } from '../../../audit/audit.port';
import type { RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { AssetRepository } from '../infrastructure/asset.repository';
import { InterfaceRepository } from '../infrastructure/interface.repository';
import { InterfaceService } from './interface.service';

const context: RequestContext = {
  userId: 'user-1',
  aal: 'aal2',
  tenantId: 'tenant-1',
  role: 'engineer',
  requestId: 'req-1',
};

const iface = {
  id: 'interface-1',
  assetId: 'asset-1',
  name: 'eth0',
  macAddress: 'aa:bb:cc:dd:ee:ff',
  kind: 'ethernet' as const,
  provenance: 'documented' as const,
  createdAt: '2026-12-23T00:00:00.000Z',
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
    listInterfaces: jest.fn(async () => [iface]),
    findInterface: jest.fn(async () => iface),
    insertInterface: jest.fn(async () => iface),
    updateInterface: jest.fn(async () => iface),
  };
  const assets = { findAsset: jest.fn(async () => ({ id: 'asset-1' })) };
  const service = new InterfaceService(
    unitOfWork,
    audit,
    repository as unknown as InterfaceRepository,
    assets as unknown as AssetRepository,
  );
  return { service, auditCalls, client, repository, assets };
}

describe('InterfaceService (unit)', () => {
  it('refuses a viewer create', async () => {
    const { service, repository } = harness();
    await expect(
      service.create({ ...context, role: 'viewer' }, { assetId: 'asset-1', name: 'eth0', macAddress: null, kind: 'ethernet' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(repository.insertInterface).not.toHaveBeenCalled();
  });

  it('returns 404 when the asset is not in the tenant', async () => {
    const { service, assets, repository } = harness();
    assets.findAsset.mockResolvedValueOnce(null as never);
    await expect(
      service.create(context, { assetId: 'other-tenant-asset', name: 'eth0', macAddress: null, kind: 'ethernet' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.insertInterface).not.toHaveBeenCalled();
  });

  it('records interface.created on the mutation client', async () => {
    const { service, client, auditCalls } = harness();
    await service.create(context, { assetId: 'asset-1', name: 'eth0', macAddress: 'aa:bb:cc:dd:ee:ff', kind: 'ethernet' });
    expect(auditCalls[0]?.client).toBe(client);
    expect(auditCalls[0]?.event).toMatchObject({
      action: 'interface.created',
      targetType: 'interface',
      targetId: 'interface-1',
      metadata: { assetId: 'asset-1', name: 'eth0' },
    });
  });

  it('reports a duplicate interface name as a conflict', async () => {
    const { service, repository } = harness();
    repository.insertInterface.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: '23505' }) as never);
    await expect(
      service.create(context, { assetId: 'asset-1', name: 'eth0', macAddress: null, kind: 'ethernet' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('reports a malformed MAC address as unprocessable', async () => {
    const { service, repository } = harness();
    repository.insertInterface.mockRejectedValueOnce(Object.assign(new Error('check'), { code: '23514' }) as never);
    await expect(
      service.create(context, { assetId: 'asset-1', name: 'eth0', macAddress: 'nope', kind: 'ethernet' }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });
});
