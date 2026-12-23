import { Body, Controller, Get, HttpCode, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { ConnectionKind, ConnectionSummary } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { type RequestContext } from '../../../common/request-context';
import { NetworkService } from '../application/network.service';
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
    @Query('siteId') siteId?: string,
    @Query('includeArchived') includeArchived?: string,
  ): Promise<{ data: ConnectionSummary[] }> {
    const context = await this.context(request);
    return { data: await this.network.listConnections(context, siteId, includeArchived === 'true') };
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
    @Param('connectionId') connectionId: string,
    @Body() body: UpdateConnectionDto,
  ): Promise<{ data: ConnectionSummary }> {
    const context = await this.context(request);
    const changes: { kind?: ConnectionKind; label?: string | null; notes?: string | null } = {};
    if (body.kind !== undefined) changes.kind = body.kind;
    if (body.label !== undefined) changes.label = body.label?.trim() || null;
    if (body.notes !== undefined) changes.notes = body.notes?.trim() || null;
    return { data: await this.network.updateConnection(context, connectionId, changes) };
  }
}
