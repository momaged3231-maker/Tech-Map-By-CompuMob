import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { DiagramEdgeSummary, EdgeKind } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { parsePageQuery, searchTerm, type Paged, type RawPageQuery } from '../../../common/pagination';
import { ListEdgesQueryDto } from '../../../common/list-queries.dto';
import { type RequestContext } from '../../../common/request-context';
import { DiagramService } from '../application/diagram.service';
import { EDGE_SORTS } from '../infrastructure/diagram.repository';
import { CreateEdgeDto, UpdateEdgeDto } from './dto';

@ApiTags('diagrams')
@ApiBearerAuth()
@Controller({ path: 'diagram-edges', version: '1' })
@UseGuards(AuthGuard)
export class EdgesController {
  constructor(
    private readonly diagrams: DiagramService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get()
  @ApiOperation({ summary: 'List the connections in a diagram' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListEdgesQueryDto,
  ): Promise<Paged<DiagramEdgeSummary>> {
    if (!query.diagramId) throw new BadRequestException('diagramId is required');
    const context = await this.context(request);
    return this.diagrams.listEdges(context, {
      diagramId: query.diagramId,
      search: searchTerm(query.q),
      page: parsePageQuery(query, EDGE_SORTS),
    });
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Connect two nodes of the same diagram' })
  async create(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateEdgeDto,
  ): Promise<{ data: DiagramEdgeSummary }> {
    const context = await this.context(request);
    return {
      data: await this.diagrams.createEdge(context, {
        diagramId: body.diagramId,
        fromNodeId: body.fromNodeId,
        toNodeId: body.toNodeId,
        label: body.label?.trim() || null,
        kind: body.kind ?? 'physical',
        pageNumber: body.pageNumber ?? 1,
      }),
    };
  }

  @Put(':edgeId')
  @ApiOperation({ summary: 'Relabel or reclassify a connection' })
  async update(
    @Req() request: AuthenticatedRequest,
    @Param('edgeId', new ParseUUIDPipe()) edgeId: string,
    @Body() body: UpdateEdgeDto,
  ): Promise<{ data: DiagramEdgeSummary }> {
    const context = await this.context(request);
    const changes: { label?: string | null; kind?: EdgeKind; pageNumber?: number } = {};
    if (body.label !== undefined) changes.label = body.label?.trim() || null;
    if (body.kind !== undefined) changes.kind = body.kind;
    if (body.pageNumber !== undefined) changes.pageNumber = body.pageNumber;
    return { data: await this.diagrams.updateEdge(context, edgeId, changes) };
  }
  @Get(':edgeId')
  @ApiOperation({ summary: 'Read one edge in the active tenant' })
  @ApiOkResponse({ description: 'The edge, or 404 when it is not in this tenant' })
  async find(
    @Req() request: AuthenticatedRequest,
    @Param('edgeId', new ParseUUIDPipe()) edgeId: string,
  ): Promise<{ data: DiagramEdgeSummary }> {
    const context = await this.context(request);
    return { data: await this.diagrams.findEdge(context, edgeId) };
  }

}
