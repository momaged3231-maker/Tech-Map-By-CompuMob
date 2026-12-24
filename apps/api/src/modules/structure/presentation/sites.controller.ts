import { Body, Controller, Get, Param, ParseUUIDPipe, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { SiteSummary } from '@techmap/contracts';
import { parsePageQuery, searchTerm, type Paged, type RawPageQuery } from '../../../common/pagination';
import { ListSitesQueryDto } from '../../../common/list-queries.dto';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { type RequestContext } from '../../../common/request-context';
import { SiteService } from '../application/site.service';
import { SITE_SORTS } from '../infrastructure/site.repository';
import { RenameSiteDto } from './dto';

@ApiTags('sites')
@ApiBearerAuth()
@Controller({ path: 'sites', version: '1' })
@UseGuards(AuthGuard)
export class SitesController {
  constructor(
    private readonly sites: SiteService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get()
  @ApiOperation({ summary: 'List sites in the active tenant, optionally by customer' })
  @ApiOkResponse({ description: 'Sites visible to the caller' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListSitesQueryDto,
  ): Promise<Paged<SiteSummary>> {
    const context = await this.context(request);
    return this.sites.list(context, {
      customerId: query.customerId,
      includeArchived: query.includeArchived === 'true',
      search: searchTerm(query.q),
      page: parsePageQuery(query, SITE_SORTS),
    });
  }

  @Put(':siteId')
  @ApiOperation({ summary: 'Rename a site' })
  async rename(
    @Req() request: AuthenticatedRequest,
    @Param('siteId', new ParseUUIDPipe()) siteId: string,
    @Body() body: RenameSiteDto,
  ): Promise<{ data: SiteSummary }> {
    const context = await this.context(request);
    return { data: await this.sites.rename(context, siteId, body.name.trim()) };
  }
  @Get(':siteId')
  @ApiOperation({ summary: 'Read one site in the active tenant' })
  @ApiOkResponse({ description: 'The site, or 404 when it is not in this tenant' })
  async find(
    @Req() request: AuthenticatedRequest,
    @Param('siteId', new ParseUUIDPipe()) siteId: string,
  ): Promise<{ data: SiteSummary }> {
    const context = await this.context(request);
    return { data: await this.sites.find(context, siteId) };
  }

}
