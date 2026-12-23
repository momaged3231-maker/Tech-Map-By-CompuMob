import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { pagedQuery, type Paged, type PageQuery, type SortSpec } from '../../../common/pagination';
import type { LocationKind, LocationSummary } from '@techmap/contracts';

interface LocationRow {
  id: string;
  site_id: string;
  parent_id: string | null;
  kind: LocationKind;
  name: string;
  created_at: Date;
}

const LOCATION_COLUMNS = 'id, site_id, parent_id, kind, name, created_at';

function toLocation(row: LocationRow): LocationSummary {
  return {
    id: row.id,
    siteId: row.site_id,
    parentId: row.parent_id,
    kind: row.kind,
    name: row.name,
    createdAt: row.created_at.toISOString(),
  };
}

/** Sort allowlist for location lists. */
export const LOCATION_SORTS: SortSpec = {
  columns: {
    name: { expr: 'name', cast: 'text' },
    kind: { expr: 'kind::text', cast: 'text' },
    createdAt: { expr: 'created_at', cast: 'timestamptz' },
  },
  default: 'kind',
  defaultDirection: 'asc',
};

@Injectable()
export class LocationRepository {
  async listLocations(
    client: PoolClient,
    tenantId: string,
    options: { siteId: string; search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<LocationSummary>> {
    return pagedQuery<LocationRow, LocationSummary>({
      client,
      select: LOCATION_COLUMNS,
      from: 'locations',
      where: ['tenant_id = $1', 'site_id = $2'],
      values: [tenantId, options.siteId],
      page: options.page,
      search: { expr: 'name', value: options.search ?? null },
      cursorOf: (row) => ({ key: row.name, id: row.id }),
      map: toLocation,
    });
  }

  async findLocation(client: PoolClient, tenantId: string, locationId: string): Promise<LocationSummary | null> {
    const { rows } = await client.query<LocationRow>(
      `select ${LOCATION_COLUMNS} from locations where tenant_id = $1 and id = $2`,
      [tenantId, locationId],
    );
    const row = rows[0];
    return row ? toLocation(row) : null;
  }

  async insertLocation(
    client: PoolClient,
    input: {
      tenantId: string;
      siteId: string;
      parentId: string | null;
      kind: LocationKind;
      name: string;
      createdBy: string;
    },
  ): Promise<LocationSummary> {
    const { rows } = await client.query<LocationRow>(
      `insert into locations (tenant_id, site_id, parent_id, kind, name, created_by)
       values ($1, $2, $3, $4, $5, $6)
       returning ${LOCATION_COLUMNS}`,
      [input.tenantId, input.siteId, input.parentId, input.kind, input.name, input.createdBy],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return toLocation(row);
  }

  async updateLocation(
    client: PoolClient,
    input: { tenantId: string; locationId: string; name: string; parentId: string | null },
  ): Promise<LocationSummary | null> {
    const { rows } = await client.query<LocationRow>(
      `update locations set name = $3, parent_id = $4
        where tenant_id = $1 and id = $2
        returning ${LOCATION_COLUMNS}`,
      [input.tenantId, input.locationId, input.name, input.parentId],
    );
    const row = rows[0];
    return row ? toLocation(row) : null;
  }
}
