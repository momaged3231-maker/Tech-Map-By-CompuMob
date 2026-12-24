import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { pagedQuery, type Paged, type PageQuery, type SortSpec } from '../../../common/pagination';
import type { CustomerSummary, SiteSummary } from '@techmap/contracts';

/** Sort allowlist for customer lists. */
export const CUSTOMER_SORTS: SortSpec = {
  columns: {
    name: { expr: 'name', cast: 'text' },
    createdAt: { expr: 'created_at', cast: 'timestamptz' },
  },
  default: 'createdAt',
  defaultDirection: 'desc',
};

type CustomerRow = { id: string; name: string; created_at: Date; archived_at: Date | null };

function mapCustomer(row: CustomerRow): CustomerSummary {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at.toISOString(),
    archivedAt: row.archived_at ? row.archived_at.toISOString() : null,
  };
}

@Injectable()
export class CustomerRepository {
  async listCustomers(
    client: PoolClient,
    tenantId: string,
    options: { includeArchived?: boolean | undefined; search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<CustomerSummary>> {
    return pagedQuery<CustomerRow, CustomerSummary>({
      client,
      select: 'id, name, created_at, archived_at',
      from: 'customers',
      where: ['tenant_id = $1', '($2::boolean or archived_at is null)'],
      values: [tenantId, options.includeArchived ?? false],
      page: options.page,
      search: { expr: 'name', value: options.search ?? null },
      map: mapCustomer,
    });
  }

  async insertCustomer(
    client: PoolClient,
    input: { tenantId: string; name: string; createdBy: string },
  ): Promise<CustomerSummary> {
    const { rows } = await client.query<CustomerRow>(
      'insert into customers (tenant_id, name, created_by) values ($1, $2, $3) returning id, name, created_at, archived_at',
      [input.tenantId, input.name, input.createdBy],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return mapCustomer(row);
  }

  async renameCustomer(
    client: PoolClient,
    input: { tenantId: string; customerId: string; name: string },
  ): Promise<CustomerSummary | null> {
    const { rows } = await client.query<CustomerRow>(
      'update customers set name = $3 where tenant_id = $1 and id = $2 returning id, name, created_at, archived_at',
      [input.tenantId, input.customerId, input.name],
    );
    const row = rows[0];
    return row ? mapCustomer(row) : null;
  }

  /** One customer, or null when it does not exist in this tenant. */
  async findCustomer(
    client: PoolClient,
    tenantId: string,
    customerId: string,
  ): Promise<CustomerSummary | null> {
    const { rows } = await client.query<CustomerRow>(
      'select id, name, created_at, archived_at from customers where tenant_id = $1 and id = $2',
      [tenantId, customerId],
    );
    const row = rows[0];
    return row ? mapCustomer(row) : null;
  }

  async listSites(
    client: PoolClient,
    tenantId: string,
    customerId: string,
    includeArchived = false,
  ): Promise<SiteSummary[]> {
    const { rows } = await client.query<{
      id: string;
      customer_id: string;
      name: string;
      created_at: Date;
      archived_at: Date | null;
    }>(
      `select id, customer_id, name, created_at, archived_at from sites
        where tenant_id = $1 and customer_id = $2 and ($3::boolean or archived_at is null)
        order by created_at desc`,
      [tenantId, customerId, includeArchived],
    );
    return rows.map((row) => ({
      id: row.id,
      customerId: row.customer_id,
      name: row.name,
      createdAt: row.created_at.toISOString(),
      archivedAt: row.archived_at ? row.archived_at.toISOString() : null,
    }));
  }

  async insertSite(
    client: PoolClient,
    input: { tenantId: string; customerId: string; name: string; createdBy: string },
  ): Promise<SiteSummary> {
    const { rows } = await client.query<{
      id: string;
      customer_id: string;
      name: string;
      created_at: Date;
      archived_at: Date | null;
    }>(
      'insert into sites (tenant_id, customer_id, name, created_by) values ($1, $2, $3, $4) returning id, customer_id, name, created_at, archived_at',
      [input.tenantId, input.customerId, input.name, input.createdBy],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return {
      id: row.id,
      customerId: row.customer_id,
      name: row.name,
      createdAt: row.created_at.toISOString(),
      archivedAt: row.archived_at ? row.archived_at.toISOString() : null,
    };
  }
}
