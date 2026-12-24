import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { SearchResults } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { SearchService } from '../application/search.service';
import { SearchQueryDto } from './search-query.dto';

/**
 * One endpoint for "where is this thing". It answers an asset tag, a serial number, an
 * IP address, a MAC, a site name, a customer name, a network name, a CIDR or a
 * document title, and every hit says which of those matched.
 */
@ApiTags('search')
@ApiBearerAuth()
@Controller({ path: 'search', version: '1' })
@UseGuards(AuthGuard)
export class SearchController {
  constructor(
    private readonly search: SearchService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Search assets, sites, customers, networks and documents in one query' })
  @ApiOkResponse({ description: 'Ranked hits shaped for a list, best match first' })
  async run(
    @Req() request: AuthenticatedRequest,
    @Query() query: SearchQueryDto,
  ): Promise<{ data: SearchResults }> {
    const context = await this.contextFactory.fromRequest(request);
    return {
      data: await this.search.search(context, {
        term: query.q,
        types: query.types,
        limit: query.limit,
      }),
    };
  }
}
