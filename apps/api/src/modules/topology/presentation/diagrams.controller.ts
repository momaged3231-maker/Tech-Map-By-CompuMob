import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { DiagramSummary } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { parsePageQuery, searchTerm, type Paged, type RawPageQuery } from '../../../common/pagination';
import { ListDiagramsQueryDto } from '../../../common/list-queries.dto';
import { type RequestContext } from '../../../common/request-context';
import { DiagramService } from '../application/diagram.service';
import { DIAGRAM_SORTS } from '../infrastructure/diagram.repository';
import { CreateDiagramDto, UpdateDiagramDto } from './dto';

@ApiTags('diagrams')
@ApiBearerAuth()
@Controller({ path: 'diagrams', version: '1' })
@UseGuards(AuthGuard)
export class DiagramsController {
  constructor(
    private readonly diagrams: DiagramService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get()
  @ApiOperation({ summary: 'List diagrams, optionally for one site' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListDiagramsQueryDto,
  ): Promise<Paged<DiagramSummary>> {
    const context = await this.context(request);
    return this.diagrams.listDiagrams(context, {
      siteId: query.siteId,
      search: searchTerm(query.q),
      page: parsePageQuery(query, DIAGRAM_SORTS),
    });
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Create a diagram for a site' })
  async create(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateDiagramDto,
  ): Promise<{ data: DiagramSummary }> {
    const context = await this.context(request);
    return {
      data: await this.diagrams.createDiagram(context, {
        siteId: body.siteId,
        name: body.name.trim(),
        description: body.description?.trim() || null,
      }),
    };
  }

  @Put(':diagramId')
  @ApiOperation({ summary: 'Rename a diagram or change its description' })
  async update(
    @Req() request: AuthenticatedRequest,
    @Param('diagramId', new ParseUUIDPipe()) diagramId: string,
    @Body() body: UpdateDiagramDto,
  ): Promise<{ data: DiagramSummary }> {
    const context = await this.context(request);
    const changes: { name?: string; description?: string | null } = {};
    if (body.name !== undefined) changes.name = body.name.trim();
    if (body.description !== undefined) changes.description = body.description?.trim() || null;
    return { data: await this.diagrams.updateDiagram(context, diagramId, changes) };
  }
  @Get(':diagramId')
  @ApiOperation({ summary: 'Read one diagram in the active tenant' })
  @ApiOkResponse({ description: 'The diagram, or 404 when it is not in this tenant' })
  async find(
    @Req() request: AuthenticatedRequest,
    @Param('diagramId', new ParseUUIDPipe()) diagramId: string,
  ): Promise<{ data: DiagramSummary }> {
    const context = await this.context(request);
    return { data: await this.diagrams.findDiagram(context, diagramId) };
  }

}
