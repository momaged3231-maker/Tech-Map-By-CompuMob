import { Body, Controller, Get, Param, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { SiteSummary } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { type RequestContext } from '../../../common/request-context';
import { SiteService } from '../application/site.service';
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
    @Query('customerId') customerId?: string,
    @Query('includeArchived') includeArchived?: string,
  ): Promise<{ data: SiteSummary[] }> {
    const context = await this.context(request);
    return { data: await this.sites.list(context, customerId, includeArchived === 'true') };
  }

  @Put(':siteId')
  @ApiOperation({ summary: 'Rename a site' })
  async rename(
    @Req() request: AuthenticatedRequest,
    @Param('siteId') siteId: string,
    @Body() body: RenameSiteDto,
  ): Promise<{ data: SiteSummary }> {
    const context = await this.context(request);
    return { data: await this.sites.rename(context, siteId, body.name.trim()) };
  }
}
