import { Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { Paged, PageQuery } from '../../../common/pagination';
import type { SiteSummary } from '@techmap/contracts';
import { AUDIT_PORT, type AuditPort } from '../../../audit/audit.port';
import { assertCan } from '../../../auth/permissions';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { SiteRepository } from '../infrastructure/site.repository';

/** Sites by tenant, and the rename the customers module did not have yet. */
@Injectable()
export class SiteService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    @Inject(AUDIT_PORT) private readonly audit: AuditPort,
    private readonly repository: SiteRepository,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  async list(
    context: RequestContext,
    options: { customerId?: string | undefined; includeArchived?: boolean | undefined; search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<SiteSummary>> {
    assertCan(context.role, 'site', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listSites(client, context.tenantId, options),
    );
  }

  async rename(context: RequestContext, siteId: string, name: string): Promise<SiteSummary> {
    assertCan(context.role, 'site', 'update');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const updated = await this.repository.renameSite(client, { tenantId: context.tenantId, siteId, name });
      if (!updated) throw new NotFoundException('Site not found');
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'site.renamed',
        targetType: 'site',
        targetId: updated.id,
        requestId: context.requestId,
        metadata: { name: updated.name },
      });
      return updated;
    });
  }
  /**
   * One site, scoped to the caller's tenant and role. A record outside this
   * tenant is a 404 rather than a 403: a 403 would confirm that the record exists
   * somewhere, which is the one thing a tenant boundary must not leak.
   */
  async find(context: RequestContext, siteId: string): Promise<SiteSummary> {
    assertCan(context.role, 'site', 'read');
    const found = await this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.findSite(client, context.tenantId, siteId),
    );
    if (!found) throw new NotFoundException('Site not found');
    return found;
  }

}
