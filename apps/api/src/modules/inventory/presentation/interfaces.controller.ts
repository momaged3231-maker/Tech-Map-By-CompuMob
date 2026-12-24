import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { InterfaceKind, InterfaceSummary } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { parsePageQuery, type Paged, type RawPageQuery } from '../../../common/pagination';
import { ListInterfacesQueryDto } from '../../../common/list-queries.dto';
import { type RequestContext } from '../../../common/request-context';
import { InterfaceService } from '../application/interface.service';
import { INTERFACE_SORTS } from '../infrastructure/interface.repository';
import { CreateInterfaceDto, UpdateInterfaceDto } from './dto';

@ApiTags('interfaces')
@ApiBearerAuth()
@Controller({ path: 'interfaces', version: '1' })
@UseGuards(AuthGuard)
export class InterfacesController {
  constructor(
    private readonly interfaces: InterfaceService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get()
  @ApiOperation({ summary: 'List the interfaces of an asset' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListInterfacesQueryDto,
  ): Promise<Paged<InterfaceSummary>> {
    if (!query.assetId) throw new BadRequestException('assetId is required');
    const context = await this.context(request);
    return this.interfaces.list(context, query.assetId, parsePageQuery(query, INTERFACE_SORTS));
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Add an interface to an asset' })
  async create(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateInterfaceDto,
  ): Promise<{ data: InterfaceSummary }> {
    const context = await this.context(request);
    return {
      data: await this.interfaces.create(context, {
        assetId: body.assetId,
        name: body.name.trim(),
        macAddress: body.macAddress ? body.macAddress.toLowerCase() : null,
        kind: body.kind ?? 'ethernet',
      }),
    };
  }

  @Put(':interfaceId')
  @ApiOperation({ summary: 'Update an interface' })
  async update(
    @Req() request: AuthenticatedRequest,
    @Param('interfaceId', new ParseUUIDPipe()) interfaceId: string,
    @Body() body: UpdateInterfaceDto,
  ): Promise<{ data: InterfaceSummary }> {
    const context = await this.context(request);
    const changes: { name?: string; macAddress?: string | null; kind?: InterfaceKind } = {};
    if (body.name !== undefined) changes.name = body.name.trim();
    if (body.macAddress !== undefined) changes.macAddress = body.macAddress ? body.macAddress.toLowerCase() : null;
    if (body.kind !== undefined) changes.kind = body.kind;
    return { data: await this.interfaces.update(context, interfaceId, changes) };
  }
  @Get(':interfaceId')
  @ApiOperation({ summary: 'Read one interface in the active tenant' })
  @ApiOkResponse({ description: 'The interface, or 404 when it is not in this tenant' })
  async find(
    @Req() request: AuthenticatedRequest,
    @Param('interfaceId', new ParseUUIDPipe()) interfaceId: string,
  ): Promise<{ data: InterfaceSummary }> {
    const context = await this.context(request);
    return { data: await this.interfaces.find(context, interfaceId) };
  }

}
