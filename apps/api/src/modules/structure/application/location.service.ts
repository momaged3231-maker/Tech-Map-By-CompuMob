import {
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Paged, PageQuery } from '../../../common/pagination';
import type { LocationKind, LocationSummary } from '@techmap/contracts';
import { AUDIT_PORT, type AuditPort } from '../../../audit/audit.port';
import { assertCan } from '../../../auth/permissions';
import { isCheckViolation, isForeignKeyViolation } from '../../../common/pg-errors';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { LocationRepository } from '../infrastructure/location.repository';
import { SiteRepository } from '../infrastructure/site.repository';

function hierarchyRejected(): UnprocessableEntityException {
  return new UnprocessableEntityException({
    message: 'Location hierarchy is not valid',
    code: 'LOCATION_HIERARCHY_INVALID',
  });
}

/**
 * The location tree of a site (D-05). The database refuses cycles and a parent
 * from another site; this layer turns those refusals into a 422 and records the
 * change it did make.
 */
@Injectable()
export class LocationService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    @Inject(AUDIT_PORT) private readonly audit: AuditPort,
    private readonly repository: LocationRepository,
    private readonly sites: SiteRepository,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  async list(
    context: RequestContext,
    options: { siteId: string; search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<LocationSummary>> {
    assertCan(context.role, 'location', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listLocations(client, context.tenantId, options),
    );
  }

  async create(
    context: RequestContext,
    siteId: string,
    input: { name: string; kind: LocationKind; parentId: string | null },
  ): Promise<LocationSummary> {
    assertCan(context.role, 'location', 'create');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const site = await this.sites.findSite(client, context.tenantId, siteId);
      if (!site) throw new NotFoundException('Site not found');

      let created: LocationSummary;
      try {
        created = await this.repository.insertLocation(client, {
          tenantId: context.tenantId,
          siteId,
          parentId: input.parentId,
          kind: input.kind,
          name: input.name,
          createdBy: context.userId,
        });
      } catch (error) {
        if (isForeignKeyViolation(error)) {
          throw new UnprocessableEntityException({
            message: 'Parent location is not in this site',
            code: 'LOCATION_PARENT_INVALID',
          });
        }
        if (isCheckViolation(error)) throw hierarchyRejected();
        throw error;
      }

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'location.created',
        targetType: 'location',
        targetId: created.id,
        requestId: context.requestId,
        metadata: { name: created.name, kind: created.kind, parentId: created.parentId, siteId },
      });
      return created;
    });
  }

  async update(
    context: RequestContext,
    locationId: string,
    changes: { name?: string; parentId?: string | null },
  ): Promise<LocationSummary> {
    assertCan(context.role, 'location', 'update');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const current = await this.repository.findLocation(client, context.tenantId, locationId);
      if (!current) throw new NotFoundException('Location not found');

      let updated: LocationSummary | null;
      try {
        updated = await this.repository.updateLocation(client, {
          tenantId: context.tenantId,
          locationId,
          name: changes.name ?? current.name,
          parentId: changes.parentId === undefined ? current.parentId : changes.parentId,
        });
      } catch (error) {
        if (isForeignKeyViolation(error)) {
          throw new UnprocessableEntityException({
            message: 'Parent location is not in this site',
            code: 'LOCATION_PARENT_INVALID',
          });
        }
        if (isCheckViolation(error)) throw hierarchyRejected();
        throw error;
      }
      if (!updated) throw new NotFoundException('Location not found');

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'location.updated',
        targetType: 'location',
        targetId: updated.id,
        requestId: context.requestId,
        metadata: { name: updated.name, parentId: updated.parentId, siteId: updated.siteId },
      });
      return updated;
    });
  }
  /**
   * One location, scoped to the caller's tenant and role. A record outside this
   * tenant is a 404 rather than a 403: a 403 would confirm that the record exists
   * somewhere, which is the one thing a tenant boundary must not leak.
   */
  async find(context: RequestContext, locationId: string): Promise<LocationSummary> {
    assertCan(context.role, 'location', 'read');
    const found = await this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.findLocation(client, context.tenantId, locationId),
    );
    if (!found) throw new NotFoundException('Location not found');
    return found;
  }

}
