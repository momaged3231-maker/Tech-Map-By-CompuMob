import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { pagedQuery, type Paged, type PageQuery, type SortSpec } from '../../../common/pagination';
import type { AssetCategory, AssetSpecs, AssetStatus, AssetSummary, Provenance } from '@techmap/contracts';
import { toScanState } from './asset-presence';

interface AssetRow {
  id: string;
  site_id: string;
  asset_tag: string;
  name: string;
  status: AssetStatus;
  provenance: Provenance;
  manufacturer_id: string | null;
  model_id: string | null;
  model_text: string | null;
  model_name: string | null;
  location_id: string | null;
  location_name: string | null;
  serial_number: string | null;
  notes: string | null;
  category: AssetCategory;
  specs: AssetSpecs;
  created_at: Date;
  ip_address: string | null;
  last_seen_at: Date | null;
  seen_in_latest_run: boolean | null;
}

const ASSET_COLUMNS =
  'id, site_id, asset_tag, name, status, provenance, manufacturer_id, model_id, model_text, serial_number, notes, category, specs, location_id, created_at';

/**
 * The address the device answers on: the primary address on its own interfaces, and for a device
 * the connector saw but nobody documented, the address the connector last reported.
 */
const PRIMARY_ADDRESS = `(select host(ia.address)
    from network_interfaces ni
    join interface_addresses ia on ia.interface_id = ni.id and ia.tenant_id = ni.tenant_id
   where ni.asset_id = assets.id and ni.tenant_id = assets.tenant_id
   order by ia.is_primary desc, ia.address
   limit 1)`;

const LAST_OBSERVED_ADDRESS = `(select host(c.last_address)
    from discovery_candidates c
   where c.asset_id = assets.id and c.tenant_id = assets.tenant_id and c.last_address is not null
   order by c.last_seen_at desc
   limit 1)`;

const ADDRESS_EXPRESSION = `coalesce(${PRIMARY_ADDRESS}, ${LAST_OBSERVED_ADDRESS})`;

/**
 * What the connector last saw of the device, read beside the asset itself.
 *
 * The state is not a stored column: it is the presence of the device in the newest finished run
 * for its site, so it is as current as the connector is, and a device nobody has reported stays
 * `never` however long its record has existed.
 */
const ASSET_SCAN_COLUMNS = `${ADDRESS_EXPRESSION} as ip_address,
  (select d.name from device_models d where d.id = assets.model_id) as model_name,
  (select max(c.last_seen_at)
     from discovery_candidates c
    where c.asset_id = assets.id and c.tenant_id = assets.tenant_id) as last_seen_at,
  (select bool_or(c.last_run_id = (select r.id
                                     from discovery_runs r
                                    where r.tenant_id = assets.tenant_id
                                      and r.site_id = assets.site_id
                                      and r.finished_at is not null
                                    order by r.started_at desc
                                    limit 1))
     from discovery_candidates c
    where c.asset_id = assets.id and c.tenant_id = assets.tenant_id) as seen_in_latest_run,
  (select l.name
     from locations l
    where l.id = assets.location_id and l.tenant_id = assets.tenant_id) as location_name`;

function toAsset(row: AssetRow): AssetSummary {
  return {
    id: row.id,
    siteId: row.site_id,
    assetTag: row.asset_tag,
    name: row.name,
    status: row.status,
    provenance: row.provenance,
    ipAddress: row.ip_address ?? null,
    scan: toScanState({ lastSeenAt: row.last_seen_at ?? null, seenInLatestRun: row.seen_in_latest_run ?? null }),
    manufacturerId: row.manufacturer_id,
    modelId: row.model_id,
    modelText: row.model_text ?? null,
    modelName: row.model_name ?? null,
    locationId: row.location_id ?? null,
    locationName: row.location_name ?? null,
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
    // The lists lead with the address and the scan state now, so the name is the stable order
    // somebody reads down. The generated tag stays a search term, not an ordering.
    name: { expr: 'name', cast: 'text' },
    createdAt: { expr: 'created_at', cast: 'timestamptz' },
  },
  default: 'name',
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
      select: `${ASSET_COLUMNS}, ${ASSET_SCAN_COLUMNS}`,
      from: 'assets',
      where: [
        'tenant_id = $1',
        '($2::uuid is null or site_id = $2::uuid)',
        '($3::boolean or archived_at is null)',
        '($4::text is null or category = $4::text)',
      ],
      values: [tenantId, options.siteId ?? null, options.includeArchived ?? false, options.category ?? null],
      page: options.page,
      // The tag is still searchable even though the lists no longer show it, and the address the
      // list now shows is searchable too: typing part of an IP finds the device.
      search: {
        expr: `(asset_tag || ' ' || name || ' ' || coalesce(${ADDRESS_EXPRESSION}, ''))`,
        value: options.search ?? null,
      },
      map: toAsset,
    });
  }

  async findAsset(client: PoolClient, tenantId: string, assetId: string): Promise<AssetSummary | null> {
    const { rows } = await client.query<AssetRow>(
      `select ${ASSET_COLUMNS}, ${ASSET_SCAN_COLUMNS} from assets where tenant_id = $1 and id = $2`,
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
      modelText: string | null;
      locationId: string | null;
      serialNumber: string | null;
      notes: string | null;
      category: AssetCategory;
      specs: AssetSpecs;
      createdBy: string;
    },
  ): Promise<AssetSummary> {
    const { rows } = await client.query<{ id: string }>(
      `insert into assets
         (tenant_id, site_id, name, status, manufacturer_id, model_id, model_text, location_id, serial_number, notes, category, specs, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13)
       returning id`,
      [
        input.tenantId,
        input.siteId,
        input.name,
        input.status,
        input.manufacturerId,
        input.modelId,
        input.modelText,
        input.locationId,
        input.serialNumber,
        input.notes,
        input.category,
        JSON.stringify(input.specs),
        input.createdBy,
      ],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    // Read back through the list's own shape, so a newly created asset answers with the same
    // address and scan fields every other row has instead of a second, thinner contract.
    const created = await this.findAsset(client, input.tenantId, row.id);
    if (!created) throw new Error('Insert returned no row');
    return created;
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
      modelText: string | null;
      locationId: string | null;
      serialNumber: string | null;
      notes: string | null;
      specs: AssetSpecs;
    },
  ): Promise<AssetSummary | null> {
    const { rows } = await client.query<{ id: string }>(
      `update assets
          set name = $3, status = $4, manufacturer_id = $5, model_id = $6, model_text = $7,
              location_id = $8, serial_number = $9, notes = $10, specs = $11::jsonb
        where tenant_id = $1 and id = $2
        returning id`,
      [
        input.tenantId,
        input.assetId,
        input.name,
        input.status,
        input.manufacturerId,
        input.modelId,
        input.modelText,
        input.locationId,
        input.serialNumber,
        input.notes,
        JSON.stringify(input.specs),
      ],
    );
    const row = rows[0];
    if (!row) return null;
    return this.findAsset(client, input.tenantId, row.id);
  }
}
