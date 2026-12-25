import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { NvrChannelSummary } from '@techmap/contracts';
import { AUDIT_PORT, type AuditPort } from '../../../audit/audit.port';
import { assertCan } from '../../../auth/permissions';
import { isUniqueViolation } from '../../../common/pg-errors';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { AssetRepository } from '../infrastructure/asset.repository';
import { NvrChannelRepository } from '../infrastructure/nvr-channel.repository';

/**
 * The channel map of an NVR: which camera is on which channel.
 *
 * One camera on one channel and one channel per camera is a database rule (the unique
 * index on camera_asset_id and the unique index on nvr plus channel number), so two
 * screens racing each other cannot both win. This service exists to make the refusal
 * readable and to leave an audit entry behind, not to be the only guard.
 */
@Injectable()
export class NvrChannelService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    @Inject(AUDIT_PORT) private readonly audit: AuditPort,
    private readonly repository: NvrChannelRepository,
    private readonly assets: AssetRepository,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  async list(context: RequestContext, nvrAssetId: string): Promise<NvrChannelSummary[]> {
    assertCan(context.role, 'asset', 'read');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const nvr = await this.assets.findAsset(client, context.tenantId, nvrAssetId);
      if (!nvr) throw new NotFoundException('Asset not found');
      if (nvr.category !== 'nvr') {
        throw new UnprocessableEntityException({
          message: 'Only an NVR has channels',
          code: 'NOT_AN_NVR',
        });
      }
      return this.repository.listForNvr(client, context.tenantId, nvrAssetId);
    });
  }

  /**
   * Puts a camera on a channel, or clears the channel when the camera is null.
   * The audit entry names both ends and the channel, so the trail reads as a sentence
   * rather than as a diff.
   */
  async assign(
    context: RequestContext,
    nvrAssetId: string,
    channelNumber: number,
    cameraAssetId: string | null,
  ): Promise<NvrChannelSummary> {
    assertCan(context.role, 'asset', 'update');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const nvr = await this.assets.findAsset(client, context.tenantId, nvrAssetId);
      if (!nvr) throw new NotFoundException('Asset not found');
      if (nvr.category !== 'nvr') {
        throw new UnprocessableEntityException({ message: 'Only an NVR has channels', code: 'NOT_AN_NVR' });
      }

      const channel = await this.repository.findChannel(client, context.tenantId, nvrAssetId, channelNumber);
      if (!channel) {
        throw new NotFoundException({
          message: `Channel ${channelNumber} is not part of ${nvr.name}. Set the channel count first.`,
          code: 'CHANNEL_NOT_FOUND',
        });
      }

      if (cameraAssetId) {
        const camera = await this.assets.findAsset(client, context.tenantId, cameraAssetId);
        if (!camera) throw new NotFoundException('Camera not found');
        if (camera.category !== 'camera') {
          throw new UnprocessableEntityException({
            message: `${camera.name} is a ${camera.category.replace('_', ' ')}, not a camera`,
            code: 'NOT_A_CAMERA',
          });
        }
        const elsewhere = await this.repository.channelOfCamera(client, context.tenantId, cameraAssetId);
        if (elsewhere && !(elsewhere.nvrAssetId === nvrAssetId && elsewhere.channelNumber === channelNumber)) {
          throw new ConflictException({
            message: `${camera.name} is already on channel ${elsewhere.channelNumber} of ${elsewhere.nvrName}. Clear that channel first.`,
            code: 'CAMERA_ALREADY_ASSIGNED',
          });
        }
      }

      let updated: NvrChannelSummary | null;
      try {
        updated = await this.repository.assign(client, context.tenantId, nvrAssetId, channelNumber, cameraAssetId);
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ConflictException({
            message: 'That camera is already on a channel',
            code: 'CAMERA_ALREADY_ASSIGNED',
          });
        }
        throw error;
      }
      if (!updated) throw new NotFoundException('Channel not found');

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: cameraAssetId ? 'nvr.channel.assigned' : 'nvr.channel.cleared',
        targetType: 'asset',
        targetId: nvrAssetId,
        requestId: context.requestId,
        metadata: {
          nvr: nvr.name,
          channel: channelNumber,
          cameraId: cameraAssetId,
          camera: updated.cameraName,
          previousCameraId: channel.cameraAssetId,
        },
      });
      return updated;
    });
  }

  /**
   * Where a camera sits, for the camera's own page: "NVR / channel 4", or nothing
   * when it is not on a recorder yet. A camera that is not on a channel is a normal
   * state, not an error, so the answer is null rather than a 404.
   */
  async recorderOf(
    context: RequestContext,
    cameraAssetId: string,
  ): Promise<{ nvrAssetId: string; nvrName: string; channelNumber: number } | null> {
    assertCan(context.role, 'asset', 'read');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const camera = await this.assets.findAsset(client, context.tenantId, cameraAssetId);
      if (!camera) throw new NotFoundException('Asset not found');
      return this.repository.channelOfCamera(client, context.tenantId, cameraAssetId);
    });
  }

  /**
   * Brings the channel rows in line with the NVR's channel count: adds the new
   * channels, and removes the tail only when nothing is on it. A shrink that would
   * strand a camera is refused with the channels named, because deleting an
   * assignment silently is exactly what an audit trail exists to prevent.
   */
  async syncToCount(
    client: PoolClient,
    context: RequestContext,
    nvrAssetId: string,
    count: number | null,
  ): Promise<void> {
    if (count === null) return;
    const assigned = await this.repository.assignedAbove(client, context.tenantId, nvrAssetId, count);
    if (assigned.length > 0) {
      throw new ConflictException({
        message: `Channel ${assigned.join(', ')} still has a camera on it. Clear ${assigned.length === 1 ? 'it' : 'them'} before lowering the channel count.`,
        code: 'CHANNELS_IN_USE',
      });
    }
    await this.repository.removeAbove(client, context.tenantId, nvrAssetId, count);
    await this.repository.ensureChannels(client, context.tenantId, nvrAssetId, count, context.userId);
  }
}
