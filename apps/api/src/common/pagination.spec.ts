import { BadRequestException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import {
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
  decodeCursor,
  encodeCursor,
  pagedQuery,
  parsePageQuery,
  searchTerm,
  type SortSpec,
} from './pagination';

const SORTS: SortSpec = {
  columns: {
    name: { expr: 'name', cast: 'text' },
    createdAt: { expr: 'created_at', cast: 'timestamptz' },
  },
  default: 'createdAt',
  defaultDirection: 'desc',
};

describe('parsePageQuery', () => {
  it('defaults to the first page with the resource default sort', () => {
    expect(parsePageQuery({}, SORTS)).toEqual({
      limit: DEFAULT_PAGE_LIMIT,
      sortKey: 'createdAt',
      sort: { expr: 'created_at', cast: 'timestamptz' },
      direction: 'desc',
      cursor: null,
      count: true,
    });
  });

  it('skips the count only when the caller asks it to', () => {
    expect(parsePageQuery({}, SORTS).count).toBe(true);
    expect(parsePageQuery({ count: 'true' }, SORTS).count).toBe(true);
    expect(parsePageQuery({ count: 'false' }, SORTS).count).toBe(false);
  });

  it('accepts an allowlisted sort and direction', () => {
    const page = parsePageQuery({ sort: 'name', direction: 'asc', limit: '10' }, SORTS);
    expect(page.sort.expr).toBe('name');
    expect(page.direction).toBe('asc');
    expect(page.limit).toBe(10);
  });

  it('refuses a sort that is not on the allowlist, so no ORDER BY comes from the caller', () => {
    expect(() => parsePageQuery({ sort: 'name; drop table sites' }, SORTS)).toThrow(BadRequestException);
    expect(() => parsePageQuery({ sort: 'name; drop table sites' }, SORTS)).toThrow(/Allowed: name, createdAt/);
  });

  it('refuses a limit outside 1..max instead of silently clamping', () => {
    expect(() => parsePageQuery({ limit: '0' }, SORTS)).toThrow(BadRequestException);
    expect(() => parsePageQuery({ limit: String(MAX_PAGE_LIMIT + 1) }, SORTS)).toThrow(BadRequestException);
    expect(() => parsePageQuery({ limit: 'ten' }, SORTS)).toThrow(BadRequestException);
  });

  it('refuses a direction other than asc or desc', () => {
    expect(() => parsePageQuery({ direction: 'sideways' }, SORTS)).toThrow(BadRequestException);
  });
});

describe('cursor', () => {
  it('round-trips the sort value and the row id', () => {
    const cursor = encodeCursor('HQ Cairo', '5c0a2a34-1f5e-4a4e-9f2f-2c1e2a6a1d10');
    expect(decodeCursor(cursor)).toEqual({ key: 'HQ Cairo', id: '5c0a2a34-1f5e-4a4e-9f2f-2c1e2a6a1d10' });
  });

  it('rejects a cursor that is not ours rather than paging from a guess', () => {
    expect(() => decodeCursor('not-a-cursor')).toThrow(BadRequestException);
    expect(() => decodeCursor(Buffer.from('{"k":1}').toString('base64url'))).toThrow(BadRequestException);
  });

  it('is read through parsePageQuery', () => {
    const cursor = encodeCursor('HQ', '5c0a2a34-1f5e-4a4e-9f2f-2c1e2a6a1d10');
    expect(parsePageQuery({ cursor }, SORTS).cursor).toEqual({
      key: 'HQ',
      id: '5c0a2a34-1f5e-4a4e-9f2f-2c1e2a6a1d10',
    });
  });
});

describe('searchTerm', () => {
  it('trims, drops empty input and caps the term', () => {
    expect(searchTerm('  cairo ')).toBe('cairo');
    expect(searchTerm('   ')).toBeNull();
    expect(searchTerm(undefined)).toBeNull();
    expect(searchTerm('x'.repeat(500))).toHaveLength(200);
  });
});

interface ThingRow {
  id: string;
  name: string;
  created_at: string;
  __cursor_value: string;
}

/** A client that records the SQL it was handed and answers with fixed rows. */
function fakeClient(rows: ThingRow[]) {
  const calls: { sql: string; values: unknown[] }[] = [];
  const client = {
    query: async (sql: string, values: unknown[] = []) => {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      calls.push({ sql: normalized, values });
      if (normalized.startsWith('select count')) return { rows: [{ total: rows.length }] };
      return { rows };
    },
  } as unknown as PoolClient;
  return { client, calls };
}

describe('pagedQuery', () => {
  it('skips the count query when the caller says count=false, and says so with total: null', async () => {
    const { client, calls } = fakeClient([
      { id: 'row-a', name: 'HQ', created_at: '2026-12-23 19:00:00+00', __cursor_value: '2026-12-23 19:00:00+00' },
    ]);

    const result = await pagedQuery<ThingRow, { id: string }>({
      client,
      select: 'id, name, created_at',
      from: 'things',
      where: [],
      values: [],
      page: parsePageQuery({ count: 'false' }, SORTS),
      map: (row) => ({ id: row.id }),
    });

    // One statement instead of two: the page, and no count over the same rows.
    expect(calls).toHaveLength(1);
    expect(calls[0]?.sql).not.toContain('count(*)');
    expect(result.page.total).toBeNull();
  });

  it('takes the page cursor from the sort column that is in use', async () => {
    const { client, calls } = fakeClient([
      { id: 'row-a', name: 'HQ', created_at: '2026-12-23 19:00:00+00', __cursor_value: '2026-12-23 19:00:00+00' },
      { id: 'row-b', name: 'Depot', created_at: '2026-12-23 18:00:00+00', __cursor_value: '2026-12-23 18:00:00+00' },
    ]);

    const result = await pagedQuery<ThingRow, { id: string }>({
      client,
      select: 'id, name, created_at',
      from: 'things',
      where: [],
      values: [],
      page: parsePageQuery({ limit: '1' }, SORTS),
      map: (row) => ({ id: row.id }),
    });

    expect(result.data).toEqual([{ id: 'row-a' }]);
    expect(decodeCursor(result.page.nextCursor ?? '')).toEqual({
      key: '2026-12-23 19:00:00+00',
      id: 'row-a',
    });
    expect(calls[1]?.sql).toContain('(created_at)::text as __cursor_value');
  });

  it('casts the stored cursor back to the sort type on the next page', async () => {
    const { client, calls } = fakeClient([]);
    const cursor = encodeCursor('2026-12-23 19:00:00+00', '5c0a2a34-1f5e-4a4e-9f2f-2c1e2a6a1d10');

    await pagedQuery<ThingRow, { id: string }>({
      client,
      select: 'id, name, created_at',
      from: 'things',
      where: [],
      values: [],
      page: parsePageQuery({ cursor, limit: '2' }, SORTS),
      map: (row) => ({ id: row.id }),
    });

    expect(calls[1]?.sql).toContain('(created_at, id) < ($1::timestamptz, $2::uuid)');
    expect(calls[1]?.values.slice(0, 2)).toEqual([
      '2026-12-23 19:00:00+00',
      '5c0a2a34-1f5e-4a4e-9f2f-2c1e2a6a1d10',
    ]);
  });

  it('follows the caller to a text sort, so a title never meets a timestamptz', async () => {
    const { client, calls } = fakeClient([
      { id: 'row-a', name: 'HQ', created_at: '2026-12-23 19:00:00+00', __cursor_value: 'HQ' },
      { id: 'row-b', name: 'Depot', created_at: '2026-12-23 18:00:00+00', __cursor_value: 'Depot' },
    ]);

    const result = await pagedQuery<ThingRow, { id: string }>({
      client,
      select: 'id, name, created_at',
      from: 'things',
      where: [],
      values: [],
      page: parsePageQuery({ sort: 'name', direction: 'asc', limit: '1' }, SORTS),
      map: (row) => ({ id: row.id }),
    });

    expect(decodeCursor(result.page.nextCursor ?? '').key).toBe('HQ');
    expect(calls[1]?.sql).toContain('(name)::text as __cursor_value');
    expect(calls[1]?.sql).toContain('order by name asc, id asc');
  });

  it('counts with the caller expression when the joins can duplicate a row', async () => {
    const { client, calls } = fakeClient([]);

    await pagedQuery<ThingRow, { id: string }>({
      client,
      select: 'id, name, created_at',
      from: 'things t join other o on o.id = t.id',
      where: [],
      values: [],
      page: parsePageQuery({}, SORTS),
      countExpression: 'count(distinct t.id)::int',
      map: (row) => ({ id: row.id }),
    });

    expect(calls[0]?.sql).toContain('select count(distinct t.id)::int as total');
  });
});
