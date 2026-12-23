import { Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { ArchiveResult, ArchivableResource } from '@techmap/contracts';
import { AUDIT_PORT, type AuditPort } from '../../../audit/audit.port';
import { assertCan } from '../../../auth/permissions';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { ArchiveRepository } from '../infrastructure/archive.repository';

/**
 * D-09: archiving hides a record from lists without destroying it. Nothing here
 * deletes, and the audit trail records the archive and the restore like any other
 * change.
 */
@Injectable()
export class ArchiveService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    @Inject(AUDIT_PORT) private readonly audit: AuditPort,
    private readonly repository: ArchiveRepository,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  async setArchived(
    context: RequestContext,
    resource: ArchivableResource,
    id: string,
    archived: boolean,
  ): Promise<ArchiveResult> {
    // Archiving changes a record, so it needs the update permission for that kind of
    // record, exactly as editing it would.
    assertCan(context.role, resource, 'update');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const result = await this.repository.setArchived(client, {
        resource,
        tenantId: context.tenantId,
        id,
        archived,
      });
      if (!result.found) throw new NotFoundException('Record not found');

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: `${resource}.${archived ? 'archived' : 'restored'}`,
        targetType: resource,
        targetId: id,
        requestId: context.requestId,
        metadata: { archived },
      });

      return { resource, id, archivedAt: result.archivedAt ? result.archivedAt.toISOString() : null };
    });
  }
}
