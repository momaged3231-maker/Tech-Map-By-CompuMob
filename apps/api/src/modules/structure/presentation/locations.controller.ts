import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { LocationSummary } from '@techmap/contracts';
import { parsePageQuery, searchTerm, type Paged, type RawPageQuery } from '../../../common/pagination';
import { ListLocationsQueryDto } from '../../../common/list-queries.dto';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { type RequestContext } from '../../../common/request-context';
import { LocationService } from '../application/location.service';
import { LOCATION_SORTS } from '../infrastructure/location.repository';
import { CreateLocationDto, UpdateLocationDto } from './dto';

@ApiTags('locations')
@ApiBearerAuth()
@Controller({ path: 'locations', version: '1' })
@UseGuards(AuthGuard)
export class LocationsController {
  constructor(
    private readonly locations: LocationService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get()
  @ApiOperation({ summary: 'List the locations of a site' })
  @ApiOkResponse({ description: 'Flat list; the client builds the tree from parentId' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListLocationsQueryDto,
  ): Promise<Paged<LocationSummary>> {
    if (!query.siteId) throw new BadRequestException('siteId is required');
    const context = await this.context(request);
    return this.locations.list(context, {
      siteId: query.siteId,
      search: searchTerm(query.q),
      page: parsePageQuery(query, LOCATION_SORTS),
    });
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Create a location in a site' })
  async create(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateLocationDto,
  ): Promise<{ data: LocationSummary }> {
    const context = await this.context(request);
    return {
      data: await this.locations.create(context, body.siteId, {
        name: body.name.trim(),
        kind: body.kind ?? 'area',
        parentId: body.parentId ?? null,
      }),
    };
  }

  @Put(':locationId')
  @ApiOperation({ summary: 'Rename a location or move it under another parent' })
  async update(
    @Req() request: AuthenticatedRequest,
    @Param('locationId', new ParseUUIDPipe()) locationId: string,
    @Body() body: UpdateLocationDto,
  ): Promise<{ data: LocationSummary }> {
    const context = await this.context(request);
    const changes: { name?: string; parentId?: string | null } = {};
    if (body.name !== undefined) changes.name = body.name.trim();
    if (body.parentId !== undefined) changes.parentId = body.parentId;
    return { data: await this.locations.update(context, locationId, changes) };
  }
  @Get(':locationId')
  @ApiOperation({ summary: 'Read one location in the active tenant' })
  @ApiOkResponse({ description: 'The location, or 404 when it is not in this tenant' })
  async find(
    @Req() request: AuthenticatedRequest,
    @Param('locationId', new ParseUUIDPipe()) locationId: string,
  ): Promise<{ data: LocationSummary }> {
    const context = await this.context(request);
    return { data: await this.locations.find(context, locationId) };
  }

}
