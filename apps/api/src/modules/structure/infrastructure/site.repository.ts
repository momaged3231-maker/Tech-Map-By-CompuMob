import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { pagedQuery, type Paged, type PageQuery, type SortSpec } from '../../../common/pagination';
import type { SiteSummary } from '@techmap/contracts';

interface SiteRow {
  id: string;
  customer_id: string;
  name: string;
  created_at: Date;
  archived_at: Date | null;
}

const SITE_COLUMNS = 'id, customer_id, name, created_at, archived_at';

function toSite(row: SiteRow): SiteSummary {
  return {
    id: row.id,
    customerId: row.customer_id,
    name: row.name,
    createdAt: row.created_at.toISOString(),
    archivedAt: row.archived_at ? row.archived_at.toISOString() : null,
  };
}

/** Sort allowlist for site lists: a name or a creation time, each with an id tiebreak. */
export const SITE_SORTS: SortSpec = {
  columns: {
    name: { expr: 'name', cast: 'text' },
    createdAt: { expr: 'created_at', cast: 'timestamptz' },
  },
  default: 'name',
  defaultDirection: 'asc',
};

@Injectable()
export class SiteRepository {
  async listSites(
    client: PoolClient,
    tenantId: string,
    options: { customerId?: string | undefined; includeArchived?: boolean | undefined; search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<SiteSummary>> {
    return pagedQuery<SiteRow, SiteSummary>({
      client,
      select: SITE_COLUMNS,
      from: 'sites',
      where: [
        'tenant_id = $1',
        '($2::uuid is null or customer_id = $2::uuid)',
        '($3::boolean or archived_at is null)',
      ],
      values: [tenantId, options.customerId ?? null, options.includeArchived ?? false],
      page: options.page,
      search: { expr: 'name', value: options.search ?? null },
      cursorOf: (row) => ({ key: row.name, id: row.id }),
      map: toSite,
    });
  }

  async findSite(client: PoolClient, tenantId: string, siteId: string): Promise<SiteSummary | null> {
    const { rows } = await client.query<SiteRow>(
      `select ${SITE_COLUMNS} from sites where tenant_id = $1 and id = $2`,
      [tenantId, siteId],
    );
    const row = rows[0];
    return row ? toSite(row) : null;
  }

  async renameSite(
    client: PoolClient,
    input: { tenantId: string; siteId: string; name: string },
  ): Promise<SiteSummary | null> {
    const { rows } = await client.query<SiteRow>(
      `update sites set name = $3 where tenant_id = $1 and id = $2 returning ${SITE_COLUMNS}`,
      [input.tenantId, input.siteId, input.name],
    );
    const row = rows[0];
    return row ? toSite(row) : null;
  }
}
