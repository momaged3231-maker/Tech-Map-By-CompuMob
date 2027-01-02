import { BadRequestException, Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import {
  SEARCH_ENTITY_TYPES,
  type SearchEntityType,
  type SearchResults,
} from '@techmap/contracts';
import { can } from '../../../auth/permissions';
import { UnitOfWork } from '../../../database/unit-of-work';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { SearchRepository } from '../infrastructure/search.repository';

export const DEFAULT_SEARCH_LIMIT = 20;
export const MAX_SEARCH_LIMIT = 50;

/** The permission each kind of result is read under. */
const RESOURCE_FOR: Readonly<
  Record<SearchEntityType, 'asset' | 'site' | 'customer' | 'network' | 'document' | 'connection'>
> = {
  asset: 'asset',
  site: 'site',
  customer: 'customer',
  network: 'network',
  document: 'document',
  connection: 'connection',
};

/**
 * Turn the `types` parameter into a list of types to search.
 *
 * Omitted means every type. A type that is not one of the six is a 400 rather than a
 * silently ignored word: a caller who typed "assets" instead of "asset" would
 * otherwise get an empty list and conclude there was no match.
 */
export function parseTypes(raw: string | null | undefined): SearchEntityType[] {
  const trimmed = raw?.trim();
  if (!trimmed) return [...SEARCH_ENTITY_TYPES];

  const requested = trimmed
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part.length > 0);

  const unknown = requested.filter(
    (part) => !SEARCH_ENTITY_TYPES.includes(part as SearchEntityType),
  );
  if (unknown.length > 0) {
    throw new BadRequestException(
      `Unknown type ${unknown.join(', ')}. Allowed: ${SEARCH_ENTITY_TYPES.join(', ')}.`,
    );
  }
  return [...new Set(requested)] as SearchEntityType[];
}

@Injectable()
export class SearchService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    private readonly repository: SearchRepository,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  /**
   * Search is a read, so it opens no transaction and writes no audit event; it runs
   * under the tenant context like every other read, so the row-level policy applies.
   */
  async search(
    context: RequestContext,
    options: { term: string; types?: string | null | undefined; limit?: number | undefined },
  ): Promise<SearchResults> {
    const term = options.term.trim();
    if (term.length < 2) {
      throw new BadRequestException('Search for at least two characters.');
    }

    const limit = options.limit ?? DEFAULT_SEARCH_LIMIT;
    const requested = parseTypes(options.types);
    // A type the caller's role cannot read is left out rather than failing the whole
    // search: a technician looking for an asset should still find it even if the same
    // query would have matched a record they may not open.
    const searchedTypes = requested.filter((type) => can(context.role, RESOURCE_FOR[type], 'read'));

    if (searchedTypes.length === 0) {
      return { query: term, hits: [], truncated: false, searchedTypes: [] };
    }

    const rows = await this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.search(client, context.tenantId, { term, types: searchedTypes, limit }),
    );

    const truncated = rows.length > limit;
    return {
      query: term,
      hits: truncated ? rows.slice(0, limit) : rows,
      truncated,
      searchedTypes,
    };
  }
}
