import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { pagedQuery, type Paged, type PageQuery, type SortSpec } from '../../../common/pagination';
import type { AssetCategory, AssetSpecs, AssetStatus, AssetSummary, Provenance } from '@techmap/contracts';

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
  category: AssetCategory;
  specs: AssetSpecs;
  created_at: Date;
}

const ASSET_COLUMNS =
  'id, site_id, asset_tag, name, status, provenance, manufacturer_id, model_id, serial_number, notes, category, specs, created_at';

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
    category: row.category,
    specs: row.specs ?? {},
    createdAt: row.created_at.toISOString(),
  };
}

/** Sort allowlist for asset lists. */
export const ASSET_SORTS: SortSpec = {
  columns: {
    assetTag: { expr: 'asset_tag', cast: 'text' },
    name: { expr: 'name', cast: 'text' },
    createdAt: { expr: 'created_at', cast: 'timestamptz' },
  },
  default: 'assetTag',
  defaultDirection: 'asc',
};

@Injectable()
export class AssetRepository {
  /**
   * Resolves site names to ids for an import. One query for the whole file, matched
   * case-insensitively on the name as typed, and a name that matches nothing simply
   * does not appear in the map: the caller decides what that means for the row.
   */
  async findSitesByNames(client: PoolClient, tenantId: string, names: string[]): Promise<Map<string, string>> {
    const wanted = names.map((name) => name.trim().toLowerCase()).filter((name) => name !== '');
    if (wanted.length === 0) return new Map();
    const { rows } = await client.query<{ id: string; name: string }>(
      `select id, lower(name) as name from sites
        where tenant_id = $1 and lower(name) = any($2::text[])`,
      [tenantId, wanted],
    );
    return new Map(rows.map((row) => [row.name, row.id]));
  }

  async siteExists(client: PoolClient, tenantId: string, siteId: string): Promise<boolean> {
    const { rows } = await client.query('select 1 from sites where tenant_id = $1 and id = $2', [tenantId, siteId]);
    return rows.length > 0;
  }

  async listAssets(
    client: PoolClient,
    tenantId: string,
    options: {
      siteId?: string | undefined;
      includeArchived?: boolean | undefined;
      search?: string | null | undefined;
      category?: AssetCategory | undefined;
      page: PageQuery;
    },
  ): Promise<Paged<AssetSummary>> {
    return pagedQuery<AssetRow, AssetSummary>({
      client,
      select: ASSET_COLUMNS,
      from: 'assets',
      where: [
        'tenant_id = $1',
        '($2::uuid is null or site_id = $2::uuid)',
        '($3::boolean or archived_at is null)',
        '($4::text is null or category = $4::text)',
      ],
      values: [tenantId, options.siteId ?? null, options.includeArchived ?? false, options.category ?? null],
      page: options.page,
      search: { expr: '(asset_tag || \' \' || name)', value: options.search ?? null },
      map: toAsset,
    });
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
      category: AssetCategory;
      specs: AssetSpecs;
      createdBy: string;
    },
  ): Promise<AssetSummary> {
    const { rows } = await client.query<AssetRow>(
      `insert into assets
         (tenant_id, site_id, name, status, manufacturer_id, model_id, serial_number, notes, category, specs, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11)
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
        input.category,
        JSON.stringify(input.specs),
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
      specs: AssetSpecs;
    },
  ): Promise<AssetSummary | null> {
    const { rows } = await client.query<AssetRow>(
      `update assets
          set name = $3, status = $4, manufacturer_id = $5, model_id = $6, serial_number = $7, notes = $8,
              specs = $9::jsonb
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
        JSON.stringify(input.specs),
      ],
    );
    const row = rows[0];
    return row ? toAsset(row) : null;
  }
}
