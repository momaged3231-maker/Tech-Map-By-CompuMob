import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { ProjectLinkResult, ProjectSummary, SiteSummary } from '@techmap/contracts';
import { parsePageQuery, searchTerm, type Paged } from '../../../common/pagination';
import { ListProjectsQueryDto, ListProjectSitesQueryDto } from '../../../common/list-queries.dto';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { type RequestContext } from '../../../common/request-context';
import { ProjectService } from '../application/project.service';
import { PROJECT_SITE_SORTS, PROJECT_SORTS } from '../infrastructure/project.repository';
import { CreateProjectDto, LinkSiteDto, UpdateProjectDto } from './dto';

@ApiTags('projects')
@ApiBearerAuth()
@Controller({ path: 'projects', version: '1' })
@UseGuards(AuthGuard)
export class ProjectsController {
  constructor(
    private readonly projects: ProjectService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get()
  @ApiOperation({ summary: 'List projects in the active tenant, optionally by customer or by site' })
  @ApiOkResponse({ description: 'Projects visible to the caller' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListProjectsQueryDto,
  ): Promise<Paged<ProjectSummary>> {
    const context = await this.context(request);
    return this.projects.list(context, {
      customerId: query.customerId,
      siteId: query.siteId,
      includeArchived: query.includeArchived === 'true',
      search: searchTerm(query.q),
      page: parsePageQuery(query, PROJECT_SORTS),
    });
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Create a project for a customer' })
  async create(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateProjectDto,
  ): Promise<{ data: ProjectSummary }> {
    const context = await this.context(request);
    return {
      data: await this.projects.create(context, {
        customerId: body.customerId,
        name: body.name.trim(),
        description: body.description?.trim() || null,
      }),
    };
  }

  @Put(':projectId')
  @ApiOperation({ summary: 'Rename a project or change its description' })
  async update(
    @Req() request: AuthenticatedRequest,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Body() body: UpdateProjectDto,
  ): Promise<{ data: ProjectSummary }> {
    const context = await this.context(request);
    const changes: { name?: string; description?: string | null } = {};
    if (body.name !== undefined) changes.name = body.name.trim();
    if (body.description !== undefined) changes.description = body.description?.trim() || null;
    return { data: await this.projects.update(context, projectId, changes) };
  }

  @Get(':projectId/sites')
  @ApiOperation({ summary: 'List the sites linked to a project' })
  async listSites(
    @Req() request: AuthenticatedRequest,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Query() query: ListProjectSitesQueryDto,
  ): Promise<Paged<SiteSummary>> {
    const context = await this.context(request);
    return this.projects.listSites(context, projectId, parsePageQuery(query, PROJECT_SITE_SORTS));
  }

  @Post(':projectId/sites')
  @HttpCode(201)
  @ApiOperation({ summary: 'Link one of the customer\'s sites to a project' })
  async linkSite(
    @Req() request: AuthenticatedRequest,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Body() body: LinkSiteDto,
  ): Promise<{ data: ProjectLinkResult }> {
    const context = await this.context(request);
    return { data: await this.projects.linkSite(context, projectId, body.siteId) };
  }
  @Get(':projectId')
  @ApiOperation({ summary: 'Read one project in the active tenant' })
  @ApiOkResponse({ description: 'The project, or 404 when it is not in this tenant' })
  async find(
    @Req() request: AuthenticatedRequest,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
  ): Promise<{ data: ProjectSummary }> {
    const context = await this.context(request);
    return { data: await this.projects.find(context, projectId) };
  }

}
