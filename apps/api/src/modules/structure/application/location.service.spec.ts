import { ForbiddenException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AuditEvent, AuditPort } from '../../../audit/audit.port';
import type { RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { LocationRepository } from '../infrastructure/location.repository';
import { SiteRepository } from '../infrastructure/site.repository';
import { LocationService } from './location.service';

const context: RequestContext = {
  userId: 'user-1',
  aal: 'aal2',
  tenantId: 'tenant-1',
  role: 'engineer',
  requestId: 'req-1',
};

const location = {
  id: 'location-1',
  siteId: 'site-1',
  parentId: null,
  kind: 'building' as const,
  name: 'Main',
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
    listLocations: jest.fn(async () => [location]),
    findLocation: jest.fn(async () => location),
    insertLocation: jest.fn(async () => location),
    updateLocation: jest.fn(async () => location),
  };
  const sites = { findSite: jest.fn(async () => ({ id: 'site-1' })) };
  const service = new LocationService(
    unitOfWork,
    audit,
    repository as unknown as LocationRepository,
    sites as unknown as SiteRepository,
  );
  return { service, statements, auditCalls, client, repository, sites };
}

describe('LocationService (unit)', () => {
  it('refuses a viewer create before touching the database', async () => {
    const { service, statements, repository } = harness();
    await expect(
      service.create({ ...context, role: 'viewer' }, 'site-1', { name: 'Main', kind: 'building', parentId: null }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(statements).toHaveLength(0);
    expect(repository.insertLocation).not.toHaveBeenCalled();
  });

  it('returns 404 when the site is not in the tenant', async () => {
    const { service, sites, repository } = harness();
    sites.findSite.mockResolvedValueOnce(null as never);
    await expect(
      service.create(context, 'site-other', { name: 'Main', kind: 'building', parentId: null }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.insertLocation).not.toHaveBeenCalled();
  });

  it('records location.created through the mutation client', async () => {
    const { service, client, auditCalls } = harness();
    await service.create(context, 'site-1', { name: 'Main', kind: 'building', parentId: null });
    expect(auditCalls[0]?.client).toBe(client);
    expect(auditCalls[0]?.event).toMatchObject({
      action: 'location.created',
      targetType: 'location',
      targetId: 'location-1',
      metadata: { name: 'Main', kind: 'building', parentId: null, siteId: 'site-1' },
    });
  });

  it('reports a parent from another site as unprocessable, not as a missing site', async () => {
    const { service, repository } = harness();
    repository.insertLocation.mockRejectedValueOnce(Object.assign(new Error('fk'), { code: '23503' }) as never);
    await expect(
      service.create(context, 'site-1', { name: 'Room 1', kind: 'room', parentId: 'other-site-location' }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('turns a hierarchy check violation into LOCATION_HIERARCHY_INVALID', async () => {
    const { service, repository } = harness();
    repository.insertLocation.mockRejectedValueOnce(Object.assign(new Error('cycle'), { code: '23514' }) as never);
    try {
      await service.create(context, 'site-1', { name: 'Room 1', kind: 'room', parentId: 'child' });
      throw new Error('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(UnprocessableEntityException);
      expect((error as UnprocessableEntityException).getResponse()).toMatchObject({
        code: 'LOCATION_HIERARCHY_INVALID',
      });
    }
  });

  it('returns 404 when updating a location outside the tenant', async () => {
    const { service, repository } = harness();
    repository.findLocation.mockResolvedValueOnce(null as never);
    await expect(service.update(context, 'missing', { name: 'Renamed' })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('keeps the parent when only the name changes', async () => {
    const { service, repository } = harness();
    repository.findLocation.mockResolvedValueOnce({ ...location, parentId: 'parent-1' } as never);
    await service.update(context, 'location-1', { name: 'Renamed' });
    expect(repository.updateLocation).toHaveBeenCalledWith(expect.anything(), {
      tenantId: 'tenant-1',
      locationId: 'location-1',
      name: 'Renamed',
      parentId: 'parent-1',
    });
  });

  it('refuses a move that would create a cycle', async () => {
    const { service, repository, auditCalls } = harness();
    repository.updateLocation.mockRejectedValueOnce(Object.assign(new Error('cycle'), { code: '23514' }) as never);
    await expect(service.update(context, 'location-1', { parentId: 'location-2' })).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    expect(auditCalls).toHaveLength(0);
  });

  it('records location.updated on a move', async () => {
    const { service, auditCalls } = harness();
    await service.update(context, 'location-1', { parentId: 'parent-1' });
    expect(auditCalls[0]?.event).toMatchObject({ action: 'location.updated', metadata: { parentId: null } });
  });
});
