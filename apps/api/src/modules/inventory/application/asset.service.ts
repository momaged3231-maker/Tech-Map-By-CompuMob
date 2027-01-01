import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Paged, PageQuery } from '../../../common/pagination';
import type { AssetCategory, AssetSpecs, AssetStatus, AssetSummary } from '@techmap/contracts';
import { AUDIT_PORT, type AuditPort } from '../../../audit/audit.port';
import { assertCan } from '../../../auth/permissions';
import { isCheckViolation, isForeignKeyViolation, isUniqueViolation } from '../../../common/pg-errors';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { AssetRepository } from '../infrastructure/asset.repository';
import { channelCountOf, validateSpecs } from './asset-specs';
import { NvrChannelService } from './nvr-channel.service';

export interface AssetInput {
  siteId: string;
  name: string;
  status: AssetStatus;
  manufacturerId: string | null;
  modelId: string | null;
  /** The model as typed, when the list has no row for it. Ignored when modelId is set. */
  modelText?: string | null | undefined;
  /** The place inside the site where the device stands. Optional, and cleared by sending null. */
  locationId?: string | null | undefined;
  serialNumber: string | null;
  notes: string | null;
  /** Defaults to `other`, so an import or an older client keeps working. */
  category?: AssetCategory | undefined;
  specs?: AssetSpecs | undefined;
}

/**
 * Which model the asset keeps after an edit.
 *
 * Picking a model from the list clears anything typed, and typing a model clears the pick, so the
 * two can never disagree. An edit that mentions neither leaves the model exactly as it was.
 */
function modelTextFor(
  changes: { modelId?: string | null | undefined; modelText?: string | null | undefined },
  current: { modelId: string | null; modelText: string | null },
): string | null {
  const modelId = changes.modelId === undefined ? current.modelId : changes.modelId;
  if (modelId) return null;
  if (changes.modelText !== undefined) return changes.modelText;
  if (changes.modelId !== undefined) return null;
  return current.modelText;
}

function modelMismatch(): UnprocessableEntityException {
  return new UnprocessableEntityException({
    message: 'The device model does not belong to that manufacturer',
    code: 'MODEL_MANUFACTURER_MISMATCH',
  });
}

function assetRejected(): UnprocessableEntityException {
  return new UnprocessableEntityException({ message: 'The asset data is not valid', code: 'ASSET_INVALID' });
}

/**
 * Assets (ADR-0006, ADR-0013): the tag is allocated by the database and the
 * provenance is always `documented` here, because a tenant request records what
 * a person typed, never what a collector saw.
 */
@Injectable()
export class AssetService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    @Inject(AUDIT_PORT) private readonly audit: AuditPort,
    private readonly repository: AssetRepository,
    private readonly channels: NvrChannelService,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  async list(
    context: RequestContext,
    options: {
      siteId?: string | undefined;
      includeArchived?: boolean | undefined;
      search?: string | null | undefined;
      category?: AssetCategory | undefined;
      page: PageQuery;
    },
  ): Promise<Paged<AssetSummary>> {
    assertCan(context.role, 'asset', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listAssets(client, context.tenantId, options),
    );
  }

  async create(context: RequestContext, input: AssetInput): Promise<AssetSummary> {
    assertCan(context.role, 'asset', 'create');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      if (!(await this.repository.siteExists(client, context.tenantId, input.siteId))) {
        throw new NotFoundException('Site not found');
      }

      const category = input.category ?? 'other';
      const specs = validateSpecs(category, input.specs ?? {});

      let created: AssetSummary;
      try {
        created = await this.repository.insertAsset(client, {
          tenantId: context.tenantId,
          siteId: input.siteId,
          name: input.name,
          status: input.status,
          manufacturerId: input.manufacturerId,
          modelId: input.modelId,
          modelText: input.modelId ? null : (input.modelText ?? null),
          locationId: input.locationId ?? null,
          serialNumber: input.serialNumber,
          notes: input.notes,
          category,
          specs,
          createdBy: context.userId,
        });
      } catch (error) {
        if (isForeignKeyViolation(error)) throw modelMismatch();
        if (isUniqueViolation(error)) throw new ConflictException({ message: 'Asset tag already taken', code: 'ASSET_TAG_TAKEN' });
        if (isCheckViolation(error)) throw assetRejected();
        throw error;
      }

      // An NVR's channel rows follow from its channel count, in the same
      // transaction: an NVR with a count and no channels would show an empty grid.
      if (created.category === 'nvr') {
        await this.channels.syncToCount(client, context, created.id, channelCountOf(created.specs));
      }

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'asset.created',
        targetType: 'asset',
        targetId: created.id,
        requestId: context.requestId,
        metadata: {
          assetTag: created.assetTag,
          name: created.name,
          siteId: created.siteId,
          status: created.status,
          category: created.category,
        },
      });
      return created;
    });
  }

  async update(
    context: RequestContext,
    assetId: string,
    changes: Partial<Omit<AssetInput, 'siteId' | 'category'>>,
  ): Promise<AssetSummary> {
    assertCan(context.role, 'asset', 'update');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const current = await this.repository.findAsset(client, context.tenantId, assetId);
      if (!current) throw new NotFoundException('Asset not found');

      const specs = changes.specs === undefined ? current.specs : validateSpecs(current.category, changes.specs);

      let updated: AssetSummary | null;
      try {
        updated = await this.repository.updateAsset(client, {
          tenantId: context.tenantId,
          assetId,
          name: changes.name ?? current.name,
          status: changes.status ?? current.status,
          manufacturerId:
            changes.manufacturerId === undefined ? current.manufacturerId : changes.manufacturerId,
          modelId: changes.modelId === undefined ? current.modelId : changes.modelId,
          modelText: modelTextFor(changes, current),
          locationId: changes.locationId === undefined ? current.locationId : changes.locationId,
          serialNumber: changes.serialNumber === undefined ? current.serialNumber : changes.serialNumber,
          notes: changes.notes === undefined ? current.notes : changes.notes,
          specs,
        });
      } catch (error) {
        if (isForeignKeyViolation(error)) throw modelMismatch();
        if (isCheckViolation(error)) throw assetRejected();
        throw error;
      }
      if (!updated) throw new NotFoundException('Asset not found');

      if (updated.category === 'nvr' && channelCountOf(specs) !== channelCountOf(current.specs)) {
        await this.channels.syncToCount(client, context, updated.id, channelCountOf(specs));
      }

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'asset.updated',
        targetType: 'asset',
        targetId: updated.id,
        requestId: context.requestId,
        metadata: { assetTag: updated.assetTag, name: updated.name, status: updated.status },
      });
      return updated;
    });
  }
  /**
   * One asset, scoped to the caller's tenant and role. A record outside this
   * tenant is a 404 rather than a 403: a 403 would confirm that the record exists
   * somewhere, which is the one thing a tenant boundary must not leak.
   */
  async find(context: RequestContext, assetId: string): Promise<AssetSummary> {
    assertCan(context.role, 'asset', 'read');
    const found = await this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.findAsset(client, context.tenantId, assetId),
    );
    if (!found) throw new NotFoundException('Asset not found');
    return found;
  }

}
