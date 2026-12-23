import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { ArchivableResource } from '@techmap/contracts';

/** The only tables archive may touch, and nothing else is reachable from a URL. */
const TABLES: Record<ArchivableResource, string> = {
  customer: 'customers',
  project: 'projects',
  site: 'sites',
  asset: 'assets',
  network: 'networks',
  connection: 'connections',
};

export function isArchivable(resource: string): resource is ArchivableResource {
  return Object.prototype.hasOwnProperty.call(TABLES, resource);
}

@Injectable()
export class ArchiveRepository {
  async setArchived(
    client: PoolClient,
    input: { resource: ArchivableResource; tenantId: string; id: string; archived: boolean },
  ): Promise<{ found: boolean; archivedAt: Date | null }> {
    const table = TABLES[input.resource];
    const { rows } = await client.query<{ archived_at: Date | null }>(
      `update ${table}
          set archived_at = case when $3 then now() else null end
        where tenant_id = $1 and id = $2
        returning archived_at`,
      [input.tenantId, input.id, input.archived],
    );
    if (rows.length === 0) return { found: false, archivedAt: null };
    return { found: true, archivedAt: rows[0]?.archived_at ?? null };
  }
}
