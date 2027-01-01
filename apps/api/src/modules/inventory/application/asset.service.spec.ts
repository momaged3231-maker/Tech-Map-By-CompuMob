import { ForbiddenException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AuditEvent, AuditPort } from '../../../audit/audit.port';
import type { RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { AssetRepository } from '../infrastructure/asset.repository';
import { AssetService } from './asset.service';
import { NvrChannelService } from './nvr-channel.service';

const context: RequestContext = {
  userId: 'user-1',
  aal: 'aal2',
  tenantId: 'tenant-1',
  role: 'engineer',
  requestId: 'req-1',
};

const asset = {
  id: 'asset-1',
  siteId: 'site-1',
  assetTag: 'TM-000001',
  name: 'Core switch',
  status: 'active' as const,
  provenance: 'documented' as const,
  ipAddress: '10.20.30.4',
  scan: { presence: 'online' as const, lastSeenAt: '2026-12-31T00:00:00.000Z' },
  manufacturerId: null,
  modelId: null,
  modelText: null,
  modelName: null,
  locationId: null,
  locationName: null,
  serialNumber: null,
  notes: null,
  category: 'switch' as const,
  specs: {},
  createdAt: '2026-12-23T00:00:00.000Z',
};

const input = {
  siteId: 'site-1',
  name: 'Core switch',
  status: 'active' as const,
  manufacturerId: null,
  modelId: null,
  serialNumber: null,
  notes: null,
  category: 'switch' as const,
  specs: {},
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
    siteExists: jest.fn(async () => true),
    listAssets: jest.fn(async () => ({
      data: [asset],
      page: { limit: 25, total: 1, nextCursor: null },
    })),
    findAsset: jest.fn(async () => asset),
    insertAsset: jest.fn(async () => asset),
    updateAsset: jest.fn(async () => asset),
  };
  const channels = {
    syncToCount: jest.fn(async () => undefined),
    assign: jest.fn(),
    list: jest.fn(),
  } as unknown as NvrChannelService;
  const service = new AssetService(unitOfWork, audit, repository as unknown as AssetRepository, channels);
  return { service, statements, auditCalls, client, repository };
}

describe('AssetService (unit)', () => {
  it('refuses a viewer create before touching the database', async () => {
    const { service, statements, repository } = harness();
    await expect(service.create({ ...context, role: 'viewer' }, input)).rejects.toBeInstanceOf(ForbiddenException);
    expect(statements).toHaveLength(0);
    expect(repository.insertAsset).not.toHaveBeenCalled();
  });

  it('never sends a tag: the database allocates it', async () => {
    const { service, repository } = harness();
    await service.create(context, input);
    const calls = repository.insertAsset.mock.calls as unknown as Array<
      [unknown, Record<string, unknown>]
    >;
    const passed = calls[0]?.[1];
    expect(passed).not.toHaveProperty('assetTag');
  });

  it('returns 404 when the site is not in the tenant', async () => {
    const { service, repository } = harness();
    repository.siteExists.mockResolvedValueOnce(false as never);
    await expect(service.create(context, input)).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.insertAsset).not.toHaveBeenCalled();
  });

  it('records asset.created with the allocated tag', async () => {
    const { service, client, auditCalls } = harness();
    const created = await service.create(context, input);
    expect(created.assetTag).toBe('TM-000001');
    expect(auditCalls[0]?.client).toBe(client);
    expect(auditCalls[0]?.event).toMatchObject({
      action: 'asset.created',
      targetType: 'asset',
      targetId: 'asset-1',
      metadata: { assetTag: 'TM-000001', siteId: 'site-1' },
    });
  });

  it('reports a model from another manufacturer as unprocessable', async () => {
    const { service, repository } = harness();
    repository.insertAsset.mockRejectedValueOnce(Object.assign(new Error('fk'), { code: '23503' }) as never);
    await expect(
      service.create(context, { ...input, manufacturerId: 'manufacturer-1', modelId: 'other-model' }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('returns 404 when updating an asset outside the tenant', async () => {
    const { service, repository } = harness();
    repository.findAsset.mockResolvedValueOnce(null as never);
    await expect(service.update(context, 'missing', { name: 'Renamed' })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('keeps the current values when only the name changes', async () => {
    const { service, repository } = harness();
    repository.findAsset.mockResolvedValueOnce({ ...asset, status: 'maintenance' } as never);
    await service.update(context, 'asset-1', { name: 'Renamed' });
    expect(repository.updateAsset).toHaveBeenCalledWith(expect.anything(), {
      tenantId: 'tenant-1',
      assetId: 'asset-1',
      name: 'Renamed',
      status: 'maintenance',
      manufacturerId: null,
      modelId: null,
      modelText: null,
      locationId: null,
      serialNumber: null,
      notes: null,
      specs: {},
    });
  });

  it('keeps a typed model when the edit does not mention the model at all', async () => {
    const { service, repository } = harness();
    repository.findAsset.mockResolvedValueOnce({ ...asset, modelText: 'DS-2CD2043G2-IU' } as never);
    await service.update(context, 'asset-1', { name: 'Renamed' });
    expect(repository.updateAsset).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ modelId: null, modelText: 'DS-2CD2043G2-IU' }),
    );
  });

  it('drops the typed model when a model from the list is picked', async () => {
    const { service, repository } = harness();
    repository.findAsset.mockResolvedValueOnce({ ...asset, modelText: 'DS-2CD2043G2-IU' } as never);
    await service.update(context, 'asset-1', { modelId: 'model-9' });
    expect(repository.updateAsset).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ modelId: 'model-9', modelText: null }),
    );
  });

  it('clears the pick when a model is typed instead', async () => {
    const { service, repository } = harness();
    repository.findAsset.mockResolvedValueOnce({ ...asset, modelId: 'model-9' } as never);
    await service.update(context, 'asset-1', { modelId: null, modelText: 'TC-C34GN' });
    expect(repository.updateAsset).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ modelId: null, modelText: 'TC-C34GN' }),
    );
  });
});
