import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AuditEvent, AuditPort } from '../../../audit/audit.port';
import type { RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { AssetRepository } from '../infrastructure/asset.repository';
import { NvrChannelRepository } from '../infrastructure/nvr-channel.repository';
import { NvrChannelService } from './nvr-channel.service';

const context: RequestContext = {
  userId: 'user-1',
  aal: 'aal2',
  tenantId: 'tenant-1',
  role: 'engineer',
  requestId: 'req-1',
};

const nvr = { id: 'nvr-1', name: 'NVR rack', category: 'nvr' as const };
const camera = { id: 'cam-1', name: 'Gate camera', category: 'camera' as const };
const channel = { id: 'ch-4', nvrAssetId: 'nvr-1', channelNumber: 4, cameraAssetId: null, cameraAssetTag: null, cameraName: null };

function harness(options: { elsewhere?: { nvrAssetId: string; nvrName: string; channelNumber: number } | null; assignRejects?: unknown } = {}) {
  const auditCalls: AuditEvent[] = [];
  const client = {} as PoolClient;
  const unitOfWork = {
    withTenantContext: async (_claims: unknown, work: (c: PoolClient) => Promise<unknown>) => work(client),
  } as unknown as UnitOfWork;
  const audit: AuditPort = {
    record: async (_client, event) => {
      auditCalls.push(event);
    },
  };
  const assets = {
    findAsset: jest.fn(async (_client: PoolClient, _tenantId: string, id: string) => {
      if (id === 'nvr-1') return nvr;
      if (id === 'cam-1') return camera;
      if (id === 'switch-1') return { id: 'switch-1', name: 'Core switch', category: 'switch' };
      return null;
    }),
  } as unknown as AssetRepository;
  const repository = {
    findChannel: jest.fn(async () => channel),
    channelOfCamera: jest.fn(async () => options.elsewhere ?? null),
    assign: jest.fn(async () => {
      if (options.assignRejects) throw options.assignRejects;
      return { ...channel, cameraAssetId: 'cam-1', cameraName: 'Gate camera' };
    }),
  } as unknown as NvrChannelRepository;
  const service = new NvrChannelService(unitOfWork, audit, repository, assets);
  return { service, auditCalls };
}

describe('NvrChannelService (unit)', () => {
  it('puts a camera on a channel and records it as an assignment', async () => {
    const { service, auditCalls } = harness();
    const result = await service.assign(context, 'nvr-1', 4, 'cam-1');
    expect(result.cameraAssetId).toBe('cam-1');
    expect(auditCalls[0]?.action).toBe('nvr.channel.assigned');
    expect(auditCalls[0]?.metadata).toMatchObject({ channel: 4, cameraId: 'cam-1' });
  });

  it('records a cleared channel as a clearing, not as a silent edit', async () => {
    const { service, auditCalls } = harness();
    await service.assign(context, 'nvr-1', 4, null);
    expect(auditCalls[0]?.action).toBe('nvr.channel.cleared');
  });

  it('refuses a camera that is already on another channel, and names where it is', async () => {
    const { service } = harness({ elsewhere: { nvrAssetId: 'nvr-2', nvrName: 'Annex NVR', channelNumber: 7 } });
    await expect(service.assign(context, 'nvr-1', 4, 'cam-1')).rejects.toBeInstanceOf(ConflictException);
    await expect(service.assign(context, 'nvr-1', 4, 'cam-1')).rejects.toThrow(/channel 7 of Annex NVR/);
  });

  it('refuses an asset that is not a camera, and a channel of an asset that is not an NVR', async () => {
    const { service } = harness();
    await expect(service.assign(context, 'nvr-1', 4, 'switch-1')).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(service.assign(context, 'switch-1', 4, 'cam-1')).rejects.toThrow(/Only an NVR has channels/);
  });

  it('answers 404 for a channel the NVR does not have', async () => {
    const { service } = harness();
    const repository = (service as unknown as { repository: { findChannel: jest.Mock } }).repository;
    repository.findChannel.mockResolvedValueOnce(null);
    await expect(service.assign(context, 'nvr-1', 99, 'cam-1')).rejects.toBeInstanceOf(NotFoundException);
  });
});
