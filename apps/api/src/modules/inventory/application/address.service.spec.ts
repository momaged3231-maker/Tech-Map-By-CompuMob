import { ConflictException, ForbiddenException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AuditEvent, AuditPort } from '../../../audit/audit.port';
import { parsePageQuery } from '../../../common/pagination';
import type { RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { ADDRESS_SORTS, InterfaceRepository } from '../infrastructure/interface.repository';
import { AddressService } from './address.service';

const context: RequestContext = {
  userId: 'user-1',
  aal: 'aal2',
  tenantId: 'tenant-1',
  role: 'engineer',
  requestId: 'req-1',
};

const address = {
  id: 'address-1',
  interfaceId: 'interface-1',
  address: '10.0.0.5',
  family: 4 as const,
  isPrimary: false,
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
    listAddresses: jest.fn(async () => ({
      data: [address, { ...address, id: 'address-2', address: '2001:db8::5', family: 6 }],
      page: { limit: 25, total: 2, nextCursor: null },
    })),
    findInterface: jest.fn(async () => ({ id: 'interface-1' })),
    // Nothing else in the tenant has the address unless a test says so.
    otherClaims: jest.fn(async () => []),
    findAddress: jest.fn(async () => address),
    insertAddress: jest.fn(async () => address),
    updateAddress: jest.fn(async () => address),
  };
  const service = new AddressService(unitOfWork, audit, repository as unknown as InterfaceRepository);
  return { service, auditCalls, client, repository };
}

describe('AddressService (unit)', () => {
  it('refuses a viewer create', async () => {
    const { service, repository } = harness();
    await expect(
      service.create({ ...context, role: 'viewer' }, { interfaceId: 'interface-1', address: '10.0.0.5', isPrimary: false }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(repository.insertAddress).not.toHaveBeenCalled();
  });

  it('returns 404 when the interface is not in the tenant', async () => {
    const { service, repository } = harness();
    repository.findInterface.mockResolvedValueOnce(null as never);
    await expect(
      service.create(context, { interfaceId: 'missing', address: '10.0.0.5', isPrimary: false }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('lets one interface hold several addresses, v4 and v6', async () => {
    const { service } = harness();
    const list = await service.list(context, 'interface-1', parsePageQuery({}, ADDRESS_SORTS));
    expect(list.data.map((row) => row.family)).toEqual([4, 6]);
    expect(list.page.total).toBe(2);
  });

  it('records address.created with the family the database derived', async () => {
    const { service, client, auditCalls } = harness();
    await service.create(context, { interfaceId: 'interface-1', address: '10.0.0.5', isPrimary: true });
    expect(auditCalls[0]?.client).toBe(client);
    expect(auditCalls[0]?.event).toMatchObject({
      action: 'address.created',
      targetType: 'interface_address',
      metadata: { interfaceId: 'interface-1', address: '10.0.0.5', family: 4 },
    });
  });

  it('reports an unparsable address as unprocessable, not as a server error', async () => {
    const { service, repository } = harness();
    repository.insertAddress.mockRejectedValueOnce(Object.assign(new Error('bad inet'), { code: '22P02' }) as never);
    try {
      await service.create(context, { interfaceId: 'interface-1', address: '999.1.1.1', isPrimary: false });
      throw new Error('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(UnprocessableEntityException);
      expect((error as UnprocessableEntityException).getResponse()).toMatchObject({ code: 'ADDRESS_INVALID' });
    }
  });

  it('reports the same address twice on one interface as a conflict', async () => {
    const { service, repository } = harness();
    repository.insertAddress.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: '23505' }) as never);
    await expect(
      service.create(context, { interfaceId: 'interface-1', address: '10.0.0.5', isPrimary: false }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('refuses an address another interface already has, and names the holder', async () => {
    const { service, repository } = harness();
    repository.otherClaims.mockResolvedValueOnce([
      {
        interfaceId: 'interface-2',
        interfaceName: 'eth0',
        assetTag: 'TM-000007',
        assetName: 'Lobby camera',
      },
    ] as never);

    let response: unknown;
    try {
      await service.create(context, { interfaceId: 'interface-1', address: '10.20.20.40', isPrimary: false });
    } catch (error) {
      response = (error as ConflictException).getResponse();
    }

    expect(response).toMatchObject({ code: 'ADDRESS_IN_USE' });
    expect(JSON.stringify(response)).toContain('TM-000007');
    expect(repository.insertAddress).not.toHaveBeenCalled();
  });

  it('records the duplicate only when the person says they know', async () => {
    const { service, repository } = harness();
    repository.otherClaims.mockResolvedValueOnce([
      { interfaceId: 'interface-2', interfaceName: 'eth0', assetTag: 'TM-000007', assetName: 'Lobby camera' },
    ] as never);

    await service.create(context, {
      interfaceId: 'interface-1',
      address: '10.20.20.40',
      isPrimary: false,
      acknowledgeConflict: true,
    });

    expect(repository.insertAddress).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ acknowledgedConflict: true }),
    );
  });
});
