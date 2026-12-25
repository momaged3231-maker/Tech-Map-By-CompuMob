import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { NvrChannelSummary } from '@techmap/contracts';

interface ChannelRow {
  id: string;
  nvr_asset_id: string;
  channel_number: number;
  camera_asset_id: string | null;
  camera_asset_tag: string | null;
  camera_name: string | null;
}

const CHANNEL_SELECT = `
  select c.id, c.nvr_asset_id, c.channel_number, c.camera_asset_id,
         camera.asset_tag as camera_asset_tag, camera.name as camera_name
    from nvr_channels c
    left join assets camera on camera.id = c.camera_asset_id`;

function toChannel(row: ChannelRow): NvrChannelSummary {
  return {
    id: row.id,
    nvrAssetId: row.nvr_asset_id,
    channelNumber: row.channel_number,
    cameraAssetId: row.camera_asset_id,
    cameraAssetTag: row.camera_asset_tag,
    cameraName: row.camera_name,
  };
}

@Injectable()
export class NvrChannelRepository {
  /** Every channel of one NVR, in channel order, whether or not a camera is on it. */
  async listForNvr(client: PoolClient, tenantId: string, nvrAssetId: string): Promise<NvrChannelSummary[]> {
    const { rows } = await client.query<ChannelRow>(
      `${CHANNEL_SELECT} where c.tenant_id = $1 and c.nvr_asset_id = $2 order by c.channel_number`,
      [tenantId, nvrAssetId],
    );
    return rows.map(toChannel);
  }

  async findChannel(
    client: PoolClient,
    tenantId: string,
    nvrAssetId: string,
    channelNumber: number,
  ): Promise<NvrChannelSummary | null> {
    const { rows } = await client.query<ChannelRow>(
      `${CHANNEL_SELECT} where c.tenant_id = $1 and c.nvr_asset_id = $2 and c.channel_number = $3`,
      [tenantId, nvrAssetId, channelNumber],
    );
    const row = rows[0];
    return row ? toChannel(row) : null;
  }

  /** Adds the channels 1..count that do not exist yet. Existing ones are untouched. */
  async ensureChannels(
    client: PoolClient,
    tenantId: string,
    nvrAssetId: string,
    count: number,
    createdBy: string,
  ): Promise<void> {
    if (count <= 0) return;
    await client.query(
      `insert into nvr_channels (tenant_id, nvr_asset_id, channel_number, created_by)
       select $1, $2, generate_series(1, $3), $4
       on conflict (nvr_asset_id, channel_number) do nothing`,
      [tenantId, nvrAssetId, count, createdBy],
    );
  }

  /** Channels above `count` that still have a camera on them, so the caller can refuse. */
  async assignedAbove(client: PoolClient, tenantId: string, nvrAssetId: string, count: number): Promise<number[]> {
    const { rows } = await client.query<{ channel_number: number }>(
      `select channel_number from nvr_channels
        where tenant_id = $1 and nvr_asset_id = $2 and channel_number > $3 and camera_asset_id is not null
        order by channel_number`,
      [tenantId, nvrAssetId, count],
    );
    return rows.map((row) => row.channel_number);
  }

  async removeAbove(client: PoolClient, tenantId: string, nvrAssetId: string, count: number): Promise<void> {
    await client.query(
      `delete from nvr_channels
        where tenant_id = $1 and nvr_asset_id = $2 and channel_number > $3 and camera_asset_id is null`,
      [tenantId, nvrAssetId, count],
    );
  }

  async assign(
    client: PoolClient,
    tenantId: string,
    nvrAssetId: string,
    channelNumber: number,
    cameraAssetId: string | null,
  ): Promise<NvrChannelSummary | null> {
    await client.query(
      `update nvr_channels set camera_asset_id = $4
        where tenant_id = $1 and nvr_asset_id = $2 and channel_number = $3`,
      [tenantId, nvrAssetId, channelNumber, cameraAssetId],
    );
    return this.findChannel(client, tenantId, nvrAssetId, channelNumber);
  }

  /** Where a camera currently sits, so a second assignment can name the first. */
  async channelOfCamera(
    client: PoolClient,
    tenantId: string,
    cameraAssetId: string,
  ): Promise<{ nvrAssetId: string; nvrName: string; channelNumber: number } | null> {
    const { rows } = await client.query<{ nvr_asset_id: string; name: string; channel_number: number }>(
      `select c.nvr_asset_id, nvr.name, c.channel_number
         from nvr_channels c
         join assets nvr on nvr.id = c.nvr_asset_id
        where c.tenant_id = $1 and c.camera_asset_id = $2`,
      [tenantId, cameraAssetId],
    );
    const row = rows[0];
    return row ? { nvrAssetId: row.nvr_asset_id, nvrName: row.name, channelNumber: row.channel_number } : null;
  }
}
