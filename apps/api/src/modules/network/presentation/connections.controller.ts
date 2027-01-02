import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { ConnectionKind, ConnectionSummary } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { parsePageQuery, searchTerm, type Paged } from '../../../common/pagination';
import { ListConnectionsQueryDto } from '../../../common/list-queries.dto';
import { type RequestContext } from '../../../common/request-context';
import { NetworkService } from '../application/network.service';
import { CONNECTION_SORTS } from '../infrastructure/network.repository';
import { CreateConnectionDto, UpdateConnectionDto } from './dto';

@ApiTags('networks')
@ApiBearerAuth()
@Controller({ path: 'connections', version: '1' })
@UseGuards(AuthGuard)
export class ConnectionsController {
  constructor(
    private readonly network: NetworkService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get()
  @ApiOperation({ summary: 'List connections with their endpoints' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListConnectionsQueryDto,
  ): Promise<Paged<ConnectionSummary>> {
    const context = await this.context(request);
    return this.network.listConnections(context, {
      siteId: query.siteId,
      assetId: query.assetId,
      includeArchived: query.includeArchived === 'true',
      search: searchTerm(query.q),
      page: parsePageQuery(query, CONNECTION_SORTS),
    });
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Document a connection between two ends' })
  async create(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateConnectionDto,
  ): Promise<{ data: ConnectionSummary }> {
    const context = await this.context(request);
    return {
      data: await this.network.createConnection(context, {
        kind: body.kind ?? 'physical',
        label: body.label?.trim() || null,
        notes: body.notes?.trim() || null,
        endpoints: body.endpoints.map((endpoint) => ({
          interfaceId: endpoint.interfaceId ?? null,
          assetId: endpoint.assetId ?? null,
        })),
      }),
    };
  }

  @Put(':connectionId')
  @ApiOperation({ summary: 'Change a connection kind, label or notes' })
  async update(
    @Req() request: AuthenticatedRequest,
    @Param('connectionId', new ParseUUIDPipe()) connectionId: string,
    @Body() body: UpdateConnectionDto,
  ): Promise<{ data: ConnectionSummary }> {
    const context = await this.context(request);
    const changes: { kind?: ConnectionKind; label?: string | null; notes?: string | null } = {};
    if (body.kind !== undefined) changes.kind = body.kind;
    if (body.label !== undefined) changes.label = body.label?.trim() || null;
    if (body.notes !== undefined) changes.notes = body.notes?.trim() || null;
    return { data: await this.network.updateConnection(context, connectionId, changes) };
  }
  @Get(':connectionId')
  @ApiOperation({ summary: 'Read one connection in the active tenant' })
  @ApiOkResponse({ description: 'The connection, or 404 when it is not in this tenant' })
  async find(
    @Req() request: AuthenticatedRequest,
    @Param('connectionId', new ParseUUIDPipe()) connectionId: string,
  ): Promise<{ data: ConnectionSummary }> {
    const context = await this.context(request);
    return { data: await this.network.findConnection(context, connectionId) };
  }

}
