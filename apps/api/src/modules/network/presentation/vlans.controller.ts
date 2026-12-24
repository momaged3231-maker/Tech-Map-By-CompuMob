import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { VlanSummary } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { parsePageQuery, searchTerm, type Paged, type RawPageQuery } from '../../../common/pagination';
import { ListVlansQueryDto } from '../../../common/list-queries.dto';
import { type RequestContext } from '../../../common/request-context';
import { NetworkService } from '../application/network.service';
import { VLAN_SORTS } from '../infrastructure/network.repository';
import { CreateVlanDto, UpdateVlanDto } from './dto';

@ApiTags('networks')
@ApiBearerAuth()
@Controller({ path: 'vlans', version: '1' })
@UseGuards(AuthGuard)
export class VlansController {
  constructor(
    private readonly network: NetworkService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get()
  @ApiOperation({ summary: 'List VLANs, optionally for one site' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListVlansQueryDto,
  ): Promise<Paged<VlanSummary>> {
    const context = await this.context(request);
    return this.network.listVlans(context, {
      siteId: query.siteId,
      search: searchTerm(query.q),
      page: parsePageQuery(query, VLAN_SORTS),
    });
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Document a VLAN on a site' })
  async create(@Req() request: AuthenticatedRequest, @Body() body: CreateVlanDto): Promise<{ data: VlanSummary }> {
    const context = await this.context(request);
    return {
      data: await this.network.createVlan(context, {
        siteId: body.siteId,
        vlanNumber: body.vlanNumber,
        name: body.name.trim(),
        description: body.description?.trim() || null,
      }),
    };
  }

  @Put(':vlanId')
  @ApiOperation({ summary: 'Change a VLAN number, name or description' })
  async update(
    @Req() request: AuthenticatedRequest,
    @Param('vlanId', new ParseUUIDPipe()) vlanId: string,
    @Body() body: UpdateVlanDto,
  ): Promise<{ data: VlanSummary }> {
    const context = await this.context(request);
    const changes: { vlanNumber?: number; name?: string; description?: string | null } = {};
    if (body.vlanNumber !== undefined) changes.vlanNumber = body.vlanNumber;
    if (body.name !== undefined) changes.name = body.name.trim();
    if (body.description !== undefined) changes.description = body.description?.trim() || null;
    return { data: await this.network.updateVlan(context, vlanId, changes) };
  }
  @Get(':vlanId')
  @ApiOperation({ summary: 'Read one vlan in the active tenant' })
  @ApiOkResponse({ description: 'The vlan, or 404 when it is not in this tenant' })
  async find(
    @Req() request: AuthenticatedRequest,
    @Param('vlanId', new ParseUUIDPipe()) vlanId: string,
  ): Promise<{ data: VlanSummary }> {
    const context = await this.context(request);
    return { data: await this.network.findVlan(context, vlanId) };
  }

}
