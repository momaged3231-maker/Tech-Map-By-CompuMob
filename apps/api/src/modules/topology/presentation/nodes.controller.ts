import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { DiagramNodeSummary, DiagramShape } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { parsePageQuery, searchTerm, type Paged, type RawPageQuery } from '../../../common/pagination';
import { ListNodesQueryDto } from '../../../common/list-queries.dto';
import { type RequestContext } from '../../../common/request-context';
import { DiagramService } from '../application/diagram.service';
import { NODE_SORTS } from '../infrastructure/diagram.repository';
import { CreateNodeDto, UpdateNodeDto } from './dto';

@ApiTags('diagrams')
@ApiBearerAuth()
@Controller({ path: 'diagram-nodes', version: '1' })
@UseGuards(AuthGuard)
export class NodesController {
  constructor(
    private readonly diagrams: DiagramService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get()
  @ApiOperation({ summary: 'List the nodes of a diagram' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListNodesQueryDto,
  ): Promise<Paged<DiagramNodeSummary>> {
    if (!query.diagramId) throw new BadRequestException('diagramId is required');
    const context = await this.context(request);
    return this.diagrams.listNodes(context, {
      diagramId: query.diagramId,
      search: searchTerm(query.q),
      page: parsePageQuery(query, NODE_SORTS),
    });
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Add a node, optionally referencing a canonical asset' })
  async create(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateNodeDto,
  ): Promise<{ data: DiagramNodeSummary }> {
    const context = await this.context(request);
    return {
      data: await this.diagrams.createNode(context, {
        diagramId: body.diagramId,
        assetId: body.assetId ?? null,
        label: body.label.trim(),
        shape: body.shape ?? 'device',
        pageNumber: body.pageNumber ?? 1,
        x: body.x ?? 0,
        y: body.y ?? 0,
      }),
    };
  }

  @Put(':nodeId')
  @ApiOperation({ summary: 'Move, relabel or re-point a node' })
  async update(
    @Req() request: AuthenticatedRequest,
    @Param('nodeId', new ParseUUIDPipe()) nodeId: string,
    @Body() body: UpdateNodeDto,
  ): Promise<{ data: DiagramNodeSummary }> {
    const context = await this.context(request);
    const changes: {
      assetId?: string | null;
      label?: string;
      shape?: DiagramShape;
      pageNumber?: number;
      x?: number;
      y?: number;
    } = {};
    if (body.assetId !== undefined) changes.assetId = body.assetId;
    if (body.label !== undefined) changes.label = body.label.trim();
    if (body.shape !== undefined) changes.shape = body.shape;
    if (body.pageNumber !== undefined) changes.pageNumber = body.pageNumber;
    if (body.x !== undefined) changes.x = body.x;
    if (body.y !== undefined) changes.y = body.y;
    return { data: await this.diagrams.updateNode(context, nodeId, changes) };
  }
  @Get(':nodeId')
  @ApiOperation({ summary: 'Read one node in the active tenant' })
  @ApiOkResponse({ description: 'The node, or 404 when it is not in this tenant' })
  async find(
    @Req() request: AuthenticatedRequest,
    @Param('nodeId', new ParseUUIDPipe()) nodeId: string,
  ): Promise<{ data: DiagramNodeSummary }> {
    const context = await this.context(request);
    return { data: await this.diagrams.findNode(context, nodeId) };
  }

}
