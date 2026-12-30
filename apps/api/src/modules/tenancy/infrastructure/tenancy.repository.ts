import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';

/**
 * The one database call the self-service tenant path makes.
 *
 * Everything it does - the tenant row, the owner membership, the audit event, and
 * the refusals that keep this to one company per person - lives in
 * `create_tenant_for_self()` (migration 20261230230000), because the caller is not
 * a member of the tenant yet and so cannot write those rows under RLS.
 */
@Injectable()
export class TenancyRepository {
  async createForSelf(
    client: PoolClient,
    input: { name: string; slug: string; requestId?: string | undefined },
  ): Promise<string> {
    const { rows } = await client.query<{ create_tenant_for_self: string }>(
      'select create_tenant_for_self($1, $2, $3) as create_tenant_for_self',
      [input.name, input.slug, input.requestId ?? null],
    );
    const id = rows[0]?.create_tenant_for_self;
    if (!id) throw new Error('create_tenant_for_self returned no tenant id');
    return id;
  }
}
