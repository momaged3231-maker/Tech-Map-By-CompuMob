import { Injectable } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';

/** Claims the API writes into the transaction before any tenant-scoped query. */
export interface TenantClaims {
  sub: string;
  tenant_id: string;
  role?: string;
  aal?: string;
}

/**
 * The only place a database transaction is opened.
 *
 * Every tenant-scoped operation runs inside withTenantContext: the claims are set
 * transaction-locally, the effective role is downgraded to `authenticated`, and
 * row level security does the rest. Nothing outside this class acquires a pool
 * connection, so a query cannot escape the tenant context.
 *
 * A business mutation and its audit event must use the same callback, which is
 * what makes the same-transaction audit rule (ADR-P0 / architecture §8.1)
 * enforceable rather than aspirational.
 */
@Injectable()
export class UnitOfWork {
  constructor(private readonly pool: Pool) {}

  async withTenantContext<T>(claims: TenantClaims, work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
      await client.query('set local role authenticated');
      const result = await work(client);
      await client.query('commit');
      return result;
    } catch (error) {
      try {
        await client.query('rollback');
      } catch {
        // A failed rollback must not mask the original error.
      }
      throw error;
    } finally {
      client.release();
    }
  }
}
