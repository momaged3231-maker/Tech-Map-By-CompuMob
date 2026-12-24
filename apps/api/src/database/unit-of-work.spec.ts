import type { Pool, PoolClient } from 'pg';
import { UnitOfWork } from './unit-of-work';

function fakePool() {
  const statements: string[] = [];
  const params: unknown[][] = [];
  let released = false;
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      statements.push(sql.replace(/\s+/g, ' ').trim());
      params.push(values ?? []);
      return { rows: [] };
    },
    release: () => {
      released = true;
    },
  } as unknown as PoolClient;
  const pool = { connect: async () => client } as unknown as Pool;
  return { pool, statements, params, wasReleased: () => released };
}

describe('UnitOfWork (unit)', () => {
  it('opens a transaction, sets claims and the role in one round trip, commits and releases', async () => {
    const { pool, statements, wasReleased } = fakePool();
    const result = await new UnitOfWork(pool).withTenantContext(
      { sub: 'user-1', tenant_id: 'tenant-1' },
      async () => 'work-result',
    );
    expect(result).toBe('work-result');

    // Three round trips around the work, not four: an authenticated request pays for each of
    // these against a database that may be in another region.
    expect(statements[0]).toBe('begin');
    expect(statements[1]).toContain("set_config('request.jwt.claims'");
    expect(statements[1]).toContain("set_config('role', 'authenticated'");
    expect(statements[2]).toBe('commit');
    expect(statements).toHaveLength(3);
    expect(wasReleased()).toBe(true);
  });

  it('passes the claims as a JSON string bound to the transaction', async () => {
    const { pool, params } = fakePool();
    const claims = { sub: 'user-1', tenant_id: 'tenant-1', aal: 'aal2' };
    await new UnitOfWork(pool).withTenantContext(claims, async () => undefined);
    expect(params[1]?.[0]).toBe(JSON.stringify(claims));
  });

  it('rolls back and releases when the work throws', async () => {
    const { pool, statements, wasReleased } = fakePool();
    await expect(
      new UnitOfWork(pool).withTenantContext({ sub: 'u', tenant_id: 't' }, async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(statements).toContain('rollback');
    expect(statements).not.toContain('commit');
    expect(wasReleased()).toBe(true);
  });
});
