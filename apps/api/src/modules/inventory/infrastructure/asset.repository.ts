import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AssetStatus, AssetSummary, Provenance } from '@techmap/contracts';

interface AssetRow {
  id: string;
  site_id: string;
  asset_tag: string;
  name: string;
  status: AssetStatus;
  provenance: Provenance;
  manufacturer_id: string | null;
  model_id: string | null;
  serial_number: string | null;
  notes: string | null;
  created_at: Date;
}

const ASSET_COLUMNS =
  'id, site_id, asset_tag, name, status, provenance, manufacturer_id, model_id, serial_number, notes, created_at';

function toAsset(row: AssetRow): AssetSummary {
  return {
    id: row.id,
    siteId: row.site_id,
    assetTag: row.asset_tag,
    name: row.name,
    status: row.status,
    provenance: row.provenance,
    manufacturerId: row.manufacturer_id,
    modelId: row.model_id,
    serialNumber: row.serial_number,
    notes: row.notes,
    createdAt: row.created_at.toISOString(),
  };
}

@Injectable()
export class AssetRepository {
  async siteExists(client: PoolClient, tenantId: string, siteId: string): Promise<boolean> {
    const { rows } = await client.query('select 1 from sites where tenant_id = $1 and id = $2', [tenantId, siteId]);
    return rows.length > 0;
  }

  async listAssets(
    client: PoolClient,
    tenantId: string,
    siteId?: string,
    includeArchived = false,
  ): Promise<AssetSummary[]> {
    const { rows } = await client.query<AssetRow>(
      `select ${ASSET_COLUMNS} from assets
        where tenant_id = $1
          and ($2::uuid is null or site_id = $2::uuid)
          and ($3::boolean or archived_at is null)
        order by asset_tag`,
      [tenantId, siteId ?? null, includeArchived],
    );
    return rows.map(toAsset);
  }

  async findAsset(client: PoolClient, tenantId: string, assetId: string): Promise<AssetSummary | null> {
    const { rows } = await client.query<AssetRow>(
      `select ${ASSET_COLUMNS} from assets where tenant_id = $1 and id = $2`,
      [tenantId, assetId],
    );
    const row = rows[0];
    return row ? toAsset(row) : null;
  }

  /** The tag is never passed in: the column default allocates it. */
  async insertAsset(
    client: PoolClient,
    input: {
      tenantId: string;
      siteId: string;
      name: string;
      status: AssetStatus;
      manufacturerId: string | null;
      modelId: string | null;
      serialNumber: string | null;
      notes: string | null;
      createdBy: string;
    },
  ): Promise<AssetSummary> {
    const { rows } = await client.query<AssetRow>(
      `insert into assets
         (tenant_id, site_id, name, status, manufacturer_id, model_id, serial_number, notes, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       returning ${ASSET_COLUMNS}`,
      [
        input.tenantId,
        input.siteId,
        input.name,
        input.status,
        input.manufacturerId,
        input.modelId,
        input.serialNumber,
        input.notes,
        input.createdBy,
      ],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return toAsset(row);
  }

  async updateAsset(
    client: PoolClient,
    input: {
      tenantId: string;
      assetId: string;
      name: string;
      status: AssetStatus;
      manufacturerId: string | null;
      modelId: string | null;
      serialNumber: string | null;
      notes: string | null;
    },
  ): Promise<AssetSummary | null> {
    const { rows } = await client.query<AssetRow>(
      `update assets
          set name = $3, status = $4, manufacturer_id = $5, model_id = $6, serial_number = $7, notes = $8
        where tenant_id = $1 and id = $2
        returning ${ASSET_COLUMNS}`,
      [
        input.tenantId,
        input.assetId,
        input.name,
        input.status,
        input.manufacturerId,
        input.modelId,
        input.serialNumber,
        input.notes,
      ],
    );
    const row = rows[0];
    return row ? toAsset(row) : null;
  }
}
