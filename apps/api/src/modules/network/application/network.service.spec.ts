import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AuditEvent, AuditPort } from '../../../audit/audit.port';
import type { RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { NetworkRepository } from '../infrastructure/network.repository';
import { NetworkService } from './network.service';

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
    siteExists: jest.fn(async () => true),
    assetExists: jest.fn(async () => true),
    interfaceExists: jest.fn(async () => true),
    listVlans: jest.fn(async () => []),
    findVlan: jest.fn(async () => ({ id: 'vlan-1', siteId: 'site-1', vlanNumber: 10, name: 'Users', description: null, provenance: 'documented' })),
    insertVlan: jest.fn(async () => ({ id: 'vlan-1', siteId: 'site-1', vlanNumber: 10, name: 'Users', description: null, provenance: 'documented' })),
    updateVlan: jest.fn(async () => null),
    listNetworks: jest.fn(async () => []),
    findNetwork: jest.fn(async () => ({ id: 'network-1', siteId: 'site-1', name: 'Campus LAN', kind: 'lan', description: null, provenance: 'documented' })),
    insertNetwork: jest.fn(async () => ({ id: 'network-1', siteId: 'site-1', name: 'Campus LAN', kind: 'lan', description: null, provenance: 'documented' })),
    updateNetwork: jest.fn(async () => null),
    listSegments: jest.fn(async () => []),
    findSegment: jest.fn(async () => ({ id: 'segment-1', networkId: 'network-1', cidr: '10.0.0.0/24', name: 'Users', gateway: '10.0.0.1', vlanId: null, vlanNumber: null, vlanName: null, provenance: 'documented' })),
    insertSegment: jest.fn(async () => ({ id: 'segment-1', networkId: 'network-1', cidr: '10.0.0.0/24', name: 'Users', gateway: '10.0.0.1', vlanId: null, vlanNumber: null, vlanName: null, provenance: 'documented' })),
    updateSegment: jest.fn(async () => null),
    listMembers: jest.fn(async () => []),
    insertMember: jest.fn(async () => ({ id: 'member-1', segmentId: 'segment-1', interfaceId: 'interface-1', assetId: null, provenance: 'documented' })),
    listConnections: jest.fn(async () => []),
    findConnection: jest.fn(async () => ({ id: 'connection-1', kind: 'physical', label: null, notes: null, provenance: 'documented', endpoints: [] })),
    insertConnection: jest.fn(async () => undefined),
    updateConnection: jest.fn(async () => null),
    insertEndpoint: jest.fn(async () => ({ id: 'endpoint-1', connectionId: 'connection-1', position: 1, interfaceId: 'interface-1', assetId: null })),
  };
  const service = new NetworkService(unitOfWork, audit, repository as unknown as NetworkRepository);
  return { service, auditCalls, client, repository };
}

describe('NetworkService (unit)', () => {
  it('refuses a viewer before touching the database', async () => {
    const { service, repository } = harness();
    await expect(
      service.createNetwork({ ...context, role: 'viewer' }, { siteId: 'site-1', name: 'LAN', kind: 'lan', description: null }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(repository.insertNetwork).not.toHaveBeenCalled();
  });

  it('records network.created and vlan.created', async () => {
    const { service, auditCalls } = harness();
    await service.createNetwork(context, { siteId: 'site-1', name: 'Campus LAN', kind: 'lan', description: null });
    await service.createVlan(context, { siteId: 'site-1', vlanNumber: 10, name: 'Users', description: null });
    expect(auditCalls.map((call) => call.event.action)).toEqual(['network.created', 'vlan.created']);
  });

  it('reports a duplicate VLAN number as a conflict', async () => {
    const { service, repository } = harness();
    repository.insertVlan.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: '23505' }) as never);
    await expect(
      service.createVlan(context, { siteId: 'site-1', vlanNumber: 10, name: 'Users', description: null }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('reports an unparsable subnet as unprocessable', async () => {
    const { service, repository } = harness();
    repository.insertSegment.mockRejectedValueOnce(Object.assign(new Error('bad cidr'), { code: '22P02' }) as never);
    await expect(
      service.createSegment(context, { networkId: 'network-1', cidr: '10.0.0.0/33', name: 'Users', gateway: null, vlanId: null }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('reports a gateway outside the subnet as unprocessable', async () => {
    const { service, repository } = harness();
    repository.insertSegment.mockRejectedValueOnce(Object.assign(new Error('check'), { code: '23514' }) as never);
    await expect(
      service.createSegment(context, { networkId: 'network-1', cidr: '10.0.0.0/24', name: 'Users', gateway: '10.9.9.9', vlanId: null }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('refuses a VLAN from another site on a site-scoped network', async () => {
    const { service, repository } = harness();
    repository.findVlan.mockResolvedValueOnce({ id: 'vlan-9', siteId: 'site-2', vlanNumber: 30, name: 'Other', description: null, provenance: 'documented' } as never);
    await expect(
      service.createSegment(context, { networkId: 'network-1', cidr: '10.0.0.0/24', name: 'Users', gateway: null, vlanId: 'vlan-9' }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(repository.insertSegment).not.toHaveBeenCalled();
  });

  it('refuses a member with no target or with both', async () => {
    const { service } = harness();
    await expect(service.addMember(context, { segmentId: 'segment-1', interfaceId: null, assetId: null })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      service.addMember(context, { segmentId: 'segment-1', interfaceId: 'interface-1', assetId: 'asset-1' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('records segment_member.added', async () => {
    const { service, auditCalls } = harness();
    await service.addMember(context, { segmentId: 'segment-1', interfaceId: 'interface-1', assetId: null });
    expect(auditCalls[0]?.event).toMatchObject({
      action: 'segment_member.added',
      targetType: 'network_segment',
      metadata: { interfaceId: 'interface-1', assetId: null },
    });
  });

  it('refuses a connection that does not have exactly two ends', async () => {
    const { service, repository } = harness();
    await expect(
      service.createConnection(context, {
        kind: 'physical',
        label: null,
        notes: null,
        endpoints: [{ interfaceId: 'interface-1', assetId: null }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.insertConnection).not.toHaveBeenCalled();
  });

  it('refuses an end that is both an interface and an asset', async () => {
    const { service } = harness();
    await expect(
      service.createConnection(context, {
        kind: 'physical',
        label: null,
        notes: null,
        endpoints: [
          { interfaceId: 'interface-1', assetId: 'asset-1' },
          { interfaceId: 'interface-2', assetId: null },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('returns 404 when an end does not exist in the tenant', async () => {
    const { service, repository } = harness();
    repository.interfaceExists.mockResolvedValueOnce(false as never);
    await expect(
      service.createConnection(context, {
        kind: 'physical',
        label: null,
        notes: null,
        endpoints: [
          { interfaceId: 'other-tenant', assetId: null },
          { interfaceId: 'interface-2', assetId: null },
        ],
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.insertConnection).not.toHaveBeenCalled();
  });

  it('creates the connection with both ends and audits them together', async () => {
    const { service, auditCalls, repository } = harness();
    const created = await service.createConnection(context, {
      kind: 'physical',
      label: 'Uplink',
      notes: null,
      endpoints: [
        { interfaceId: 'interface-1', assetId: null },
        { assetId: 'asset-2', interfaceId: null },
      ],
    });
    expect(created.endpoints).toHaveLength(2);
    expect(repository.insertEndpoint).toHaveBeenCalledTimes(2);
    expect(auditCalls).toHaveLength(1);
    expect(auditCalls[0]?.event).toMatchObject({
      action: 'connection.created',
      targetType: 'connection',
      metadata: { kind: 'physical' },
    });
  });
});
