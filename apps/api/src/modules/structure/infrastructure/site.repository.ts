import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { SiteSummary } from '@techmap/contracts';

interface SiteRow {
  id: string;
  customer_id: string;
  name: string;
  created_at: Date;
}

const SITE_COLUMNS = 'id, customer_id, name, created_at';

function toSite(row: SiteRow): SiteSummary {
  return {
    id: row.id,
    customerId: row.customer_id,
    name: row.name,
    createdAt: row.created_at.toISOString(),
  };
}

@Injectable()
export class SiteRepository {
  async listSites(
    client: PoolClient,
    tenantId: string,
    customerId?: string,
    includeArchived = false,
  ): Promise<SiteSummary[]> {
    const { rows } = await client.query<SiteRow>(
      `select ${SITE_COLUMNS} from sites
        where tenant_id = $1
          and ($2::uuid is null or customer_id = $2::uuid)
          and ($3::boolean or archived_at is null)
        order by name`,
      [tenantId, customerId ?? null, includeArchived],
    );
    return rows.map(toSite);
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
