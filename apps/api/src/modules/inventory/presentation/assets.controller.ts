import { Body, Controller, Get, HttpCode, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AssetSummary } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import {
  parsePageQuery,
  searchTerm,
  type Paged,
  type RawPageQuery,
} from '../../../common/pagination';
import { type RequestContext } from '../../../common/request-context';
import { AssetService, type AssetInput } from '../application/asset.service';
import { ASSET_SORTS } from '../infrastructure/asset.repository';
import { CreateAssetDto, UpdateAssetDto } from './dto';

@ApiTags('assets')
@ApiBearerAuth()
@Controller({ path: 'assets', version: '1' })
@UseGuards(AuthGuard)
export class AssetsController {
  constructor(
    private readonly assets: AssetService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get()
  @ApiOperation({ summary: 'List assets in the active tenant, optionally by site' })
  @ApiOkResponse({ description: 'Assets visible to the caller, with their asset tags' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query() query: RawPageQuery & { siteId?: string; includeArchived?: string },
  ): Promise<Paged<AssetSummary>> {
    const context = await this.context(request);
    return this.assets.list(context, {
      siteId: query.siteId,
      includeArchived: query.includeArchived === 'true',
      search: searchTerm(query.q),
      page: parsePageQuery(query, ASSET_SORTS),
    });
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Create an asset; the tag is allocated by the database' })
  async create(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateAssetDto,
  ): Promise<{ data: AssetSummary }> {
    const context = await this.context(request);
    return {
      data: await this.assets.create(context, {
        siteId: body.siteId,
        name: body.name.trim(),
        status: body.status,
        manufacturerId: body.manufacturerId ?? null,
        modelId: body.modelId ?? null,
        serialNumber: body.serialNumber?.trim() || null,
        notes: body.notes?.trim() || null,
      }),
    };
  }

  @Put(':assetId')
  @ApiOperation({ summary: 'Update an asset. The tag and the site do not change.' })
  async update(
    @Req() request: AuthenticatedRequest,
    @Param('assetId') assetId: string,
    @Body() body: UpdateAssetDto,
  ): Promise<{ data: AssetSummary }> {
    const context = await this.context(request);
    const changes: Partial<Omit<AssetInput, 'siteId'>> = {};
    if (body.name !== undefined) changes.name = body.name.trim();
    if (body.status !== undefined) changes.status = body.status;
    if (body.manufacturerId !== undefined) changes.manufacturerId = body.manufacturerId;
    if (body.modelId !== undefined) changes.modelId = body.modelId;
    if (body.serialNumber !== undefined) changes.serialNumber = body.serialNumber?.trim() || null;
    if (body.notes !== undefined) changes.notes = body.notes?.trim() || null;
    return { data: await this.assets.update(context, assetId, changes) };
  }
}
