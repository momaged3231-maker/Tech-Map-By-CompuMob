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
    return this.run(claims, work);
  }

  /**
   * No tenant claim, only the subject. Used for the one legitimate pre-tenant
   * read: a user listing their own memberships. The RLS policy allows it, and
   * nothing else, so this cannot read another tenant's rows.
   */
  async withUserContext<T>(
    user: string | { sub: string; email?: string },
    work: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const claims = typeof user === 'string' ? { sub: user } : user;
    return this.run({ ...claims }, work);
  }

  private async run<T>(
    claims: TenantClaims | Record<string, unknown>,
    work: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      // Three statements, not four. Claims and the role switch are set in one round trip:
      // set_config('role', ...) is the function form of `set local role`, so both are
      // transaction-local and both take effect before the first real query. Measured on the
      // deployed API, an authenticated request costs about 0.9s more than one that does no
      // database work, and the arithmetic fits the number of round trips - so every statement
      // removed here is a real saving, not a tidiness.
      await client.query('begin');
      await client.query(
        "select set_config('request.jwt.claims', $1, true), set_config('role', 'authenticated', true)",
        [JSON.stringify(claims)],
      );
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
