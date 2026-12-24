import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { SegmentMemberSummary, SegmentSummary } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { parsePageQuery, searchTerm, type Paged, type RawPageQuery } from '../../../common/pagination';
import { ListSegmentsQueryDto, ListSegmentMembersQueryDto } from '../../../common/list-queries.dto';
import { type RequestContext } from '../../../common/request-context';
import { NetworkService } from '../application/network.service';
import { MEMBER_SORTS, SEGMENT_SORTS } from '../infrastructure/network.repository';
import { AddSegmentMemberDto, CreateSegmentDto, UpdateSegmentDto } from './dto';

@ApiTags('networks')
@ApiBearerAuth()
@Controller({ path: 'network-segments', version: '1' })
@UseGuards(AuthGuard)
export class SegmentsController {
  constructor(
    private readonly network: NetworkService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get()
  @ApiOperation({ summary: 'List the segments of a network' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListSegmentsQueryDto,
  ): Promise<Paged<SegmentSummary>> {
    if (!query.networkId) throw new BadRequestException('networkId is required');
    const context = await this.context(request);
    return this.network.listSegments(context, {
      networkId: query.networkId,
      search: searchTerm(query.q),
      page: parsePageQuery(query, SEGMENT_SORTS),
    });
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Document a subnet inside a network' })
  async create(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateSegmentDto,
  ): Promise<{ data: SegmentSummary }> {
    const context = await this.context(request);
    return {
      data: await this.network.createSegment(context, {
        networkId: body.networkId,
        cidr: body.cidr.trim(),
        name: body.name.trim(),
        gateway: body.gateway?.trim() || null,
        vlanId: body.vlanId ?? null,
      }),
    };
  }

  @Put(':segmentId')
  @ApiOperation({ summary: 'Change a segment subnet, gateway or VLAN' })
  async update(
    @Req() request: AuthenticatedRequest,
    @Param('segmentId', new ParseUUIDPipe()) segmentId: string,
    @Body() body: UpdateSegmentDto,
  ): Promise<{ data: SegmentSummary }> {
    const context = await this.context(request);
    const changes: { cidr?: string; name?: string; gateway?: string | null; vlanId?: string | null } = {};
    if (body.cidr !== undefined) changes.cidr = body.cidr.trim();
    if (body.name !== undefined) changes.name = body.name.trim();
    if (body.gateway !== undefined) changes.gateway = body.gateway?.trim() || null;
    if (body.vlanId !== undefined) changes.vlanId = body.vlanId;
    return { data: await this.network.updateSegment(context, segmentId, changes) };
  }

  @Get(':segmentId/members')
  @ApiOperation({ summary: 'List the interfaces and assets in a segment' })
  async listMembers(
    @Req() request: AuthenticatedRequest,
    @Param('segmentId', new ParseUUIDPipe()) segmentId: string,
    @Query() query: ListSegmentMembersQueryDto,
  ): Promise<Paged<SegmentMemberSummary>> {
    const context = await this.context(request);
    return this.network.listMembers(context, segmentId, parsePageQuery(query, MEMBER_SORTS));
  }

  @Post(':segmentId/members')
  @HttpCode(201)
  @ApiOperation({ summary: 'Put an interface or an asset in a segment' })
  async addMember(
    @Req() request: AuthenticatedRequest,
    @Param('segmentId', new ParseUUIDPipe()) segmentId: string,
    @Body() body: AddSegmentMemberDto,
  ): Promise<{ data: SegmentMemberSummary }> {
    const context = await this.context(request);
    return {
      data: await this.network.addMember(context, {
        segmentId,
        interfaceId: body.interfaceId ?? null,
        assetId: body.assetId ?? null,
      }),
    };
  }
  @Get(':segmentId')
  @ApiOperation({ summary: 'Read one segment in the active tenant' })
  @ApiOkResponse({ description: 'The segment, or 404 when it is not in this tenant' })
  async find(
    @Req() request: AuthenticatedRequest,
    @Param('segmentId', new ParseUUIDPipe()) segmentId: string,
  ): Promise<{ data: SegmentSummary }> {
    const context = await this.context(request);
    return { data: await this.network.findSegment(context, segmentId) };
  }

}
