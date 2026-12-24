import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { AuditEventSummary } from '@techmap/contracts';
import type { Paged, PageQuery } from '../common/pagination';
import { assertCan } from '../auth/permissions';
import { UnitOfWork } from '../database/unit-of-work';
import { claimsFor, type RequestContext } from '../common/request-context';
import { AuditQueryRepository } from './audit-query.repository';

/**
 * The read half of the audit module.
 *
 * Every change already writes a row through the audit port; until now nothing showed
 * them, so "who renamed this site, and when" was answerable only with a SQL client.
 * This answers it in the product, inside the same tenant context as every other read.
 */
@Injectable()
export class AuditReadService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    private readonly repository: AuditQueryRepository,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  async list(
    context: RequestContext,
    options: { search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<AuditEventSummary>> {
    assertCan(context.role, 'audit', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.list(client, context.tenantId, options),
    );
  }
}
