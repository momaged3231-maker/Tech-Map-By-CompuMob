import { ForbiddenException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AuditEvent, AuditPort } from '../../../audit/audit.port';
import type { RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { DiagramRepository } from '../infrastructure/diagram.repository';
import { DiagramService } from './diagram.service';

const context: RequestContext = {
  userId: 'user-1',
  aal: 'aal2',
  tenantId: 'tenant-1',
  role: 'engineer',
  requestId: 'req-1',
};

const diagram = { id: 'diagram-1', siteId: 'site-1', name: 'Rack layout', description: null, createdAt: 'now' };
const node = {
  id: 'node-1',
  diagramId: 'diagram-1',
  assetId: null,
  label: 'Core switch',
  shape: 'device' as const,
  pageNumber: 1,
  x: 10,
  y: 20,
};
const edge = {
  id: 'edge-1',
  diagramId: 'diagram-1',
  fromNodeId: 'node-1',
  toNodeId: 'node-2',
  label: null,
  kind: 'physical' as const,
  pageNumber: 1,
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
    assetSite: jest.fn(async () => 'site-1'),
    listDiagrams: jest.fn(async () => [diagram]),
    findDiagram: jest.fn(async () => diagram),
    insertDiagram: jest.fn(async () => diagram),
    updateDiagram: jest.fn(async () => diagram),
    listNodes: jest.fn(async () => [node]),
    findNode: jest.fn(async (id: string) => (id === 'node-1' ? node : { ...node, id: 'node-2' })),
    insertNode: jest.fn(async () => node),
    updateNode: jest.fn(async () => node),
    listEdges: jest.fn(async () => [edge]),
    findEdge: jest.fn(async () => edge),
    insertEdge: jest.fn(async () => edge),
    updateEdge: jest.fn(async () => edge),
  };
  const service = new DiagramService(unitOfWork, audit, repository as unknown as DiagramRepository);
  return { service, auditCalls, client, repository };
}

describe('DiagramService (unit)', () => {
  it('refuses a viewer create before touching the database', async () => {
    const { service, repository } = harness();
    await expect(
      service.createDiagram({ ...context, role: 'viewer' }, { siteId: 'site-1', name: 'Rack', description: null }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(repository.insertDiagram).not.toHaveBeenCalled();
  });

  it('returns 404 when the site is not in the tenant', async () => {
    const { service, repository } = harness();
    repository.siteExists.mockResolvedValueOnce(false as never);
    await expect(
      service.createDiagram(context, { siteId: 'other', name: 'Rack', description: null }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('records diagram.created', async () => {
    const { service, auditCalls, client } = harness();
    await service.createDiagram(context, { siteId: 'site-1', name: 'Rack layout', description: null });
    expect(auditCalls[0]?.client).toBe(client);
    expect(auditCalls[0]?.event).toMatchObject({ action: 'diagram.created', targetType: 'diagram' });
  });

  it('refuses a node pointing at an asset from another site', async () => {
    const { service, repository } = harness();
    repository.assetSite.mockResolvedValueOnce('site-2' as never);
    await expect(
      service.createNode(context, {
        diagramId: 'diagram-1',
        assetId: 'asset-other-site',
        label: 'Switch',
        shape: 'device',
        pageNumber: 1,
        x: 0,
        y: 0,
      }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(repository.insertNode).not.toHaveBeenCalled();
  });

  it('records diagram_node.created', async () => {
    const { service, auditCalls } = harness();
    await service.createNode(context, {
      diagramId: 'diagram-1',
      assetId: null,
      label: 'Core switch',
      shape: 'device',
      pageNumber: 1,
      x: 10,
      y: 20,
    });
    expect(auditCalls[0]?.event).toMatchObject({ action: 'diagram_node.created', targetType: 'diagram_node' });
  });

  it('refuses a self loop before writing anything', async () => {
    const { service, repository } = harness();
    await expect(
      service.createEdge(context, {
        diagramId: 'diagram-1',
        fromNodeId: 'node-1',
        toNodeId: 'node-1',
        label: null,
        kind: 'physical',
        pageNumber: 1,
      }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(repository.insertEdge).not.toHaveBeenCalled();
  });

  it('refuses an endpoint from another diagram', async () => {
    const { service, repository } = harness();
    repository.findNode.mockImplementationOnce(async () => ({ ...node, diagramId: 'diagram-other' }) as never);
    await expect(
      service.createEdge(context, {
        diagramId: 'diagram-1',
        fromNodeId: 'node-1',
        toNodeId: 'node-2',
        label: null,
        kind: 'physical',
        pageNumber: 1,
      }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(repository.insertEdge).not.toHaveBeenCalled();
  });

  it('records diagram_edge.created', async () => {
    const { service, auditCalls } = harness();
    await service.createEdge(context, {
      diagramId: 'diagram-1',
      fromNodeId: 'node-1',
      toNodeId: 'node-2',
      label: 'uplink',
      kind: 'physical',
      pageNumber: 1,
    });
    expect(auditCalls[0]?.event).toMatchObject({
      action: 'diagram_edge.created',
      metadata: { diagramId: 'diagram-1', fromNodeId: 'node-1', toNodeId: 'node-2' },
    });
  });

  it('returns 404 for a node outside the tenant', async () => {
    const { service, repository } = harness();
    repository.findNode.mockResolvedValueOnce(null as never);
    await expect(service.updateNode(context, 'missing', { label: 'x' })).rejects.toBeInstanceOf(NotFoundException);
  });
});
