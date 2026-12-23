import { BadRequestException } from '@nestjs/common';
import {
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
  decodeCursor,
  encodeCursor,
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
    });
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
