import { BadRequestException } from '@nestjs/common';
import type { PoolClient, QueryResultRow } from 'pg';

/**
 * One pagination contract for every list endpoint.
 *
 * Query: `?limit=&cursor=&sort=&direction=&q=`
 * Reply: `{ data: [...], page: { limit, total, nextCursor } }`
 *
 * Keyset, not offset: the cursor is the last row's sort value plus its id, so a
 * tenant that inserts while someone pages does not see rows repeat or vanish.
 * `sort` is an allowlist per resource — an endpoint can never be handed an
 * arbitrary ORDER BY expression, and every ordering ends in the row id so the
 * order is total and the cursor is unambiguous.
 */

export const DEFAULT_PAGE_LIMIT = 25;
export const MAX_PAGE_LIMIT = 100;

/** Cast the cursor value is given on its way back into SQL. */
export type CursorCast = 'text' | 'timestamptz' | 'int' | 'inet' | 'cidr';

export interface SortColumn {
  /** SQL expression to order by. A constant in this repository, never user input. */
  readonly expr: string;
  /** PostgreSQL type the stored cursor value is cast to. */
  readonly cast: CursorCast;
}

export interface SortSpec {
  readonly columns: Readonly<Record<string, SortColumn>>;
  readonly default: string;
  readonly defaultDirection: 'asc' | 'desc';
}

export interface Cursor {
  key: string;
  id: string;
}

export interface PageQuery {
  limit: number;
  cursor: Cursor | null;
  sortKey: string;
  sort: SortColumn;
  direction: 'asc' | 'desc';
  /**
   * Whether to count the whole filtered set before reading the page.
   *
   * A count is a second statement over the same rows, and a screen showing its first page
   * rarely needs the total: the pager can say "25 per page" and learn the total when someone
   * asks. `?count=false` skips it and the reply carries total: null, which is honest -
   * "not counted" is not "zero".
   */
  count: boolean;
}

export interface RawPageQuery {
  limit?: string;
  cursor?: string;
  sort?: string;
  direction?: string;
  q?: string;
  count?: string;
}

export interface PageInfo {
  limit: number;
  /** Null when the caller asked not to count, which is not the same as zero. */
  total: number | null;
  nextCursor: string | null;
}

export interface Paged<T> {
  data: T[];
  page: PageInfo;
}

export function encodeCursor(key: string, id: string): string {
  return Buffer.from(JSON.stringify({ k: key, i: id }), 'utf8').toString('base64url');
}

export function decodeCursor(cursor: string): Cursor {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    throw new BadRequestException('The page cursor is not valid. Start again from the first page.');
  }
  const value = parsed as { k?: unknown; i?: unknown };
  if (typeof value?.k !== 'string' || typeof value?.i !== 'string') {
    throw new BadRequestException('The page cursor is not valid. Start again from the first page.');
  }
  return { key: value.k, id: value.i };
}

export function parsePageQuery(raw: RawPageQuery, spec: SortSpec): PageQuery {
  const limit = parseLimit(raw.limit);
  const sortKey = raw.sort ?? spec.default;
  const sort = spec.columns[sortKey];
  if (!sort) {
    throw new BadRequestException(
      `Unknown sort "${sortKey}". Allowed: ${Object.keys(spec.columns).join(', ')}.`,
    );
  }
  const direction = raw.direction ?? spec.defaultDirection;
  if (direction !== 'asc' && direction !== 'desc') {
    throw new BadRequestException('direction must be asc or desc.');
  }
  return {
    limit,
    sortKey,
    sort,
    direction,
    cursor: raw.cursor ? decodeCursor(raw.cursor) : null,
    count: raw.count !== 'false',
  };
}

function parseLimit(raw: string | undefined): number {
  if (raw === undefined || raw === '') return DEFAULT_PAGE_LIMIT;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > MAX_PAGE_LIMIT) {
    throw new BadRequestException(`limit must be a whole number between 1 and ${MAX_PAGE_LIMIT}.`);
  }
  return value;
}

/** Trimmed search term, or null when the caller sent nothing usable. */
export function searchTerm(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  return trimmed ? trimmed.slice(0, 200) : null;
}

export interface PagedQueryInput<Row extends QueryResultRow, Item> {
  client: PoolClient;
  /** Column list for the page query, already aliased. */
  select: string;
  /** FROM clause, including joins and their aliases. */
  from: string;
  /** Parameterised predicates, joined with AND. `$1`..`$n` refer to `values`. */
  where: string[];
  values: unknown[];
  page: PageQuery;
  /** Optional case-insensitive substring match over one expression. */
  search?: { expr: string; value: string | null };
  /** Row id expression; defaults to `id`. */
  idExpr?: string;
  map: (row: Row) => Item;
  /** COUNT expression, for a FROM clause whose joins can duplicate rows. */
  countExpression?: string;
}

/**
 * Runs the count and the page in one tenant-scoped client. The page query asks
 * for `limit + 1` rows so "is there a next page" needs no second round trip.
 */
export async function pagedQuery<Row extends QueryResultRow, Item>(
  input: PagedQueryInput<Row, Item>,
): Promise<Paged<Item>> {
  const { client, select, from, where, values, page, map } = input;
  const idExpr = input.idExpr ?? 'id';

  const predicates = [...where];
  const baseValues = [...values];
  const term = input.search?.value ?? null;
  if (input.search && term) {
    const param = baseValues.push(`%${term}%`);
    predicates.push(`${input.search.expr} ilike $${param}`);
  }

  let total: number | null = null;
  if (page.count) {
    const counted = await client.query<{ total: number }>(
      `select ${input.countExpression ?? 'count(*)::int'} as total from ${from}
        ${predicates.length ? `where ${predicates.join(' and ')}` : ''}`,
      baseValues,
    );
    total = counted.rows[0]?.total ?? 0;
  }

  const listValues = [...baseValues];
  const listPredicates = [...predicates];
  if (page.cursor) {
    const keyParam = listValues.push(page.cursor.key);
    const idParam = listValues.push(page.cursor.id);
    const operator = page.direction === 'asc' ? '>' : '<';
    listPredicates.push(
      `(${page.sort.expr}, ${idExpr}) ${operator} ($${keyParam}::${page.sort.cast}, $${idParam}::uuid)`,
    );
  }
  const limitParam = listValues.push(page.limit + 1);

  // The cursor value is read from the database, as the sort expression that is in
  // use, instead of from the mapped item. A list that allows more than one sort
  // needs the key of the sort the caller chose: reading a fixed field meant a page
  // two request compared a title against a timestamptz, which either failed or
  // skipped rows.
  const listed = await client.query<Row & { __cursor_value: string }>(
    `select ${select}, (${page.sort.expr})::text as __cursor_value from ${from}
      ${listPredicates.length ? `where ${listPredicates.join(' and ')}` : ''}
      order by ${page.sort.expr} ${page.direction}, ${idExpr} ${page.direction}
      limit $${limitParam}`,
    listValues,
  );

  const hasMore = listed.rows.length > page.limit;
  const rows = hasMore ? listed.rows.slice(0, page.limit) : listed.rows;
  const last = rows[rows.length - 1];
  const nextCursor =
    hasMore && last
      ? encodeCursor(last.__cursor_value, String((last as unknown as { id: unknown }).id))
      : null;

  return { data: rows.map(map), page: { limit: page.limit, total, nextCursor } };
}
