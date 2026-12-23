import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AuditEvent, AuditPort } from '../../../audit/audit.port';
import { UnitOfWork } from '../../../database/unit-of-work';
import type { RequestContext } from '../../../common/request-context';
import { ProjectRepository } from '../infrastructure/project.repository';
import { parsePageQuery } from '../../../common/pagination';
import { PROJECT_SORTS } from '../infrastructure/project.repository';
import { ProjectService } from './project.service';

const context: RequestContext = {
  userId: 'user-1',
  aal: 'aal2',
  tenantId: 'tenant-1',
  role: 'engineer',
  requestId: 'req-1',
};

const project = {
  id: 'project-1',
  customerId: 'customer-1',
  name: 'Rollout',
  description: null,
  createdAt: '2026-12-23T00:00:00.000Z',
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
    listProjects: jest.fn(async () => ({
      data: [project],
      page: { limit: 25, total: 1, nextCursor: null },
    })),
    findProject: jest.fn(async () => project),
    insertProject: jest.fn(async () => project),
    updateProject: jest.fn(async () => project),
    listProjectSites: jest.fn(async () => [] as { id: string }[]),
    linkSite: jest.fn(async () => true),
  };
  const service = new ProjectService(unitOfWork, audit, repository as unknown as ProjectRepository);
  return { service, statements, auditCalls, client, repository };
}

describe('ProjectService (unit)', () => {
  it('refuses a viewer create before touching the database', async () => {
    const { service, statements, repository } = harness();
    await expect(
      service.create({ ...context, role: 'viewer' }, { customerId: 'customer-1', name: 'Rollout', description: null }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(statements).toHaveLength(0);
    expect(repository.insertProject).not.toHaveBeenCalled();
  });

  it('lets a technician read but not create', async () => {
    const { service } = harness();
    const listed = await service.list({ ...context, role: 'technician' }, { page: parsePageQuery({}, PROJECT_SORTS) });
    expect(listed.data).toHaveLength(1);
    expect(listed.page.total).toBe(1);
    await expect(
      service.create({ ...context, role: 'technician' }, { customerId: 'customer-1', name: 'x', description: null }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('records project.created through the mutation client', async () => {
    const { service, client, auditCalls } = harness();
    const created = await service.create(context, { customerId: 'customer-1', name: 'Rollout', description: null });
    expect(created.id).toBe('project-1');
    expect(auditCalls).toHaveLength(1);
    expect(auditCalls[0]?.client).toBe(client);
    expect(auditCalls[0]?.event).toMatchObject({
      tenantId: 'tenant-1',
      actorUserId: 'user-1',
      action: 'project.created',
      targetType: 'project',
      targetId: 'project-1',
      requestId: 'req-1',
      metadata: { name: 'Rollout', customerId: 'customer-1' },
    });
  });

  it('returns 404 when updating a project that is not in the tenant', async () => {
    const { service, repository } = harness();
    repository.findProject.mockResolvedValueOnce(null as never);
    await expect(service.update(context, 'missing', { name: 'New' })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('keeps the existing description when only the name changes', async () => {
    const { service, repository } = harness();
    repository.findProject.mockResolvedValueOnce({ ...project, description: 'keep me' } as never);
    await service.update(context, 'project-1', { name: 'Renamed' });
    expect(repository.updateProject).toHaveBeenCalledWith(expect.anything(), {
      tenantId: 'tenant-1',
      projectId: 'project-1',
      name: 'Renamed',
      description: 'keep me',
    });
  });

  it('records project.site_linked when a new link is created', async () => {
    const { service, auditCalls } = harness();
    await expect(service.linkSite(context, 'project-1', 'site-1')).resolves.toEqual({
      projectId: 'project-1',
      siteId: 'site-1',
      linked: true,
    });
    expect(auditCalls[0]?.event).toMatchObject({ action: 'project.site_linked', metadata: { siteId: 'site-1' } });
  });

  it('treats an existing link as success without a second audit event', async () => {
    const { service, auditCalls, repository } = harness();
    repository.linkSite.mockResolvedValueOnce(false as never);
    repository.listProjectSites.mockResolvedValueOnce([{ id: 'site-1' }] as never);
    await expect(service.linkSite(context, 'project-1', 'site-1')).resolves.toEqual({
      projectId: 'project-1',
      siteId: 'site-1',
      linked: false,
    });
    expect(auditCalls).toHaveLength(0);
  });

  it("refuses a site that is not the project's customer as not found", async () => {
    const { service, repository } = harness();
    repository.linkSite.mockResolvedValueOnce(false as never);
    repository.listProjectSites.mockResolvedValueOnce([] as never);
    await expect(service.linkSite(context, 'project-1', 'other-customer-site')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('returns 404 when linking to a project outside the tenant', async () => {
    const { service, repository } = harness();
    repository.findProject.mockResolvedValueOnce(null as never);
    await expect(service.linkSite(context, 'missing', 'site-1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('reports a cross-customer project create as a missing customer', async () => {
    const { service, repository } = harness();
    repository.insertProject.mockRejectedValueOnce(Object.assign(new Error('fk'), { code: '23503' }) as never);
    await expect(
      service.create(context, { customerId: 'customer-other', name: 'Rollout', description: null }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
