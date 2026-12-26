import { Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { assertCan } from '../../../auth/permissions';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { AssetHistoryRepository } from '../infrastructure/asset-history.repository';
import { buildAssetHistory, type AssetHistory } from './asset-history';

const AUDIT_LIMIT = 100;

/**
 * One asset's history: what people changed, when a scan saw it, and when it went quiet.
 *
 * Reading it is asset:read, the same permission as the asset itself: a history that showed
 * the logins stored on an asset to someone who cannot open the asset would be a way round the
 * asset page rather than a view of it.
 */
@Injectable()
export class AssetHistoryService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    private readonly repository: AssetHistoryRepository,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  async history(context: RequestContext, assetId: string): Promise<AssetHistory> {
    assertCan(context.role, 'asset', 'read');

    return this.db.withTenantContext(claimsFor(context), async (client) => {
      if (!(await this.repository.assetExists(client, context.tenantId, assetId))) {
        throw new NotFoundException('Asset not found');
      }

      const [audit, alerts, discovery] = await Promise.all([
        this.repository.audit(client, context.tenantId, assetId, AUDIT_LIMIT),
        this.repository.alerts(client, context.tenantId, assetId),
        this.repository.discovery(client, context.tenantId, assetId),
      ]);

      return buildAssetHistory({ audit, alerts, discovery });
    });
  }
}
