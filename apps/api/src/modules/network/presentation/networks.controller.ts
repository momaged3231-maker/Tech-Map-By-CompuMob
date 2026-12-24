import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { NetworkKind, NetworkSummary } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { parsePageQuery, searchTerm, type Paged, type RawPageQuery } from '../../../common/pagination';
import { ListNetworksQueryDto } from '../../../common/list-queries.dto';
import { type RequestContext } from '../../../common/request-context';
import { NetworkService } from '../application/network.service';
import { NETWORK_SORTS } from '../infrastructure/network.repository';
import { CreateNetworkDto, UpdateNetworkDto } from './dto';

@ApiTags('networks')
@ApiBearerAuth()
@Controller({ path: 'networks', version: '1' })
@UseGuards(AuthGuard)
export class NetworksController {
  constructor(
    private readonly network: NetworkService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get()
  @ApiOperation({ summary: 'List networks, optionally for one site' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListNetworksQueryDto,
  ): Promise<Paged<NetworkSummary>> {
    const context = await this.context(request);
    return this.network.listNetworks(context, {
      siteId: query.siteId,
      includeArchived: query.includeArchived === 'true',
      search: searchTerm(query.q),
      page: parsePageQuery(query, NETWORK_SORTS),
    });
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Document a network, site-scoped or tenant-wide' })
  async create(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateNetworkDto,
  ): Promise<{ data: NetworkSummary }> {
    const context = await this.context(request);
    return {
      data: await this.network.createNetwork(context, {
        siteId: body.siteId ?? null,
        name: body.name.trim(),
        kind: body.kind,
        description: body.description?.trim() || null,
      }),
    };
  }

  @Put(':networkId')
  @ApiOperation({ summary: 'Change a network name, kind or description' })
  async update(
    @Req() request: AuthenticatedRequest,
    @Param('networkId', new ParseUUIDPipe()) networkId: string,
    @Body() body: UpdateNetworkDto,
  ): Promise<{ data: NetworkSummary }> {
    const context = await this.context(request);
    const changes: { name?: string; kind?: NetworkKind; description?: string | null } = {};
    if (body.name !== undefined) changes.name = body.name.trim();
    if (body.kind !== undefined) changes.kind = body.kind;
    if (body.description !== undefined) changes.description = body.description?.trim() || null;
    return { data: await this.network.updateNetwork(context, networkId, changes) };
  }
  @Get(':networkId')
  @ApiOperation({ summary: 'Read one network in the active tenant' })
  @ApiOkResponse({ description: 'The network, or 404 when it is not in this tenant' })
  async find(
    @Req() request: AuthenticatedRequest,
    @Param('networkId', new ParseUUIDPipe()) networkId: string,
  ): Promise<{ data: NetworkSummary }> {
    const context = await this.context(request);
    return { data: await this.network.findNetwork(context, networkId) };
  }

}
