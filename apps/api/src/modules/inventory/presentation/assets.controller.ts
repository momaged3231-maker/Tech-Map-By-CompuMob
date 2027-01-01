import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AssetSummary } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { parsePageQuery, searchTerm, type Paged } from '../../../common/pagination';
import { ListAssetsQueryDto } from '../../../common/list-queries.dto';
import { type RequestContext } from '../../../common/request-context';
import { AssetService, type AssetInput } from '../application/asset.service';
import {
  AssetImportService,
  type AssetImportPreview,
  type AssetImportResult,
} from '../application/asset-import.service';
import { assetImportTemplate } from '../csv/asset-csv';
import { ASSET_SORTS } from '../infrastructure/asset.repository';
import { CreateAssetDto, ImportAssetsDto, UpdateAssetDto } from './dto';

@ApiTags('assets')
@ApiBearerAuth()
@Controller({ path: 'assets', version: '1' })
@UseGuards(AuthGuard)
export class AssetsController {
  constructor(
    private readonly assets: AssetService,
    private readonly imports: AssetImportService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  /**
   * What an import file would do, without doing it. The screen shows this table and
   * the per-row problems before anyone commits to the import.
   */
  @Post('import/preview')
  @HttpCode(200)
  @ApiOperation({ summary: 'Check an asset import file without writing anything' })
  async previewImport(
    @Req() request: AuthenticatedRequest,
    @Body() body: ImportAssetsDto,
  ): Promise<{ data: AssetImportPreview }> {
    const context = await this.context(request);
    return { data: await this.imports.preview(context, body.csv) };
  }

  @Post('import')
  @HttpCode(201)
  @ApiOperation({ summary: 'Import assets from a checked file; all rows or none' })
  async importAssets(
    @Req() request: AuthenticatedRequest,
    @Body() body: ImportAssetsDto,
  ): Promise<{ data: AssetImportResult }> {
    const context = await this.context(request);
    return { data: await this.imports.import(context, body.csv) };
  }

  @Get('import/template')
  @ApiOperation({ summary: 'The CSV header and two example rows' })
  importTemplate(): { data: { csv: string } } {
    return { data: { csv: assetImportTemplate() } };
  }

  @Get()
  @ApiOperation({ summary: 'List assets in the active tenant, optionally by site' })
  @ApiOkResponse({ description: 'Assets visible to the caller, with their asset tags' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListAssetsQueryDto,
  ): Promise<Paged<AssetSummary>> {
    const context = await this.context(request);
    return this.assets.list(context, {
      siteId: query.siteId,
      category: query.category,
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
        modelText: body.modelId ? null : body.modelText?.trim() || null,
        locationId: body.locationId ?? null,
        serialNumber: body.serialNumber?.trim() || null,
        notes: body.notes?.trim() || null,
        category: body.category ?? 'other',
        specs: body.specs ?? {},
      }),
    };
  }

  @Put(':assetId')
  @ApiOperation({ summary: 'Update an asset. The tag and the site do not change.' })
  async update(
    @Req() request: AuthenticatedRequest,
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
    @Body() body: UpdateAssetDto,
  ): Promise<{ data: AssetSummary }> {
    const context = await this.context(request);
    const changes: Partial<Omit<AssetInput, 'siteId'>> = {};
    if (body.name !== undefined) changes.name = body.name.trim();
    if (body.status !== undefined) changes.status = body.status;
    if (body.manufacturerId !== undefined) changes.manufacturerId = body.manufacturerId;
    if (body.modelId !== undefined) changes.modelId = body.modelId;
    if (body.modelText !== undefined) changes.modelText = body.modelText?.trim() || null;
    if (body.locationId !== undefined) changes.locationId = body.locationId;
    if (body.serialNumber !== undefined) changes.serialNumber = body.serialNumber?.trim() || null;
    if (body.notes !== undefined) changes.notes = body.notes?.trim() || null;
    if (body.specs !== undefined) changes.specs = body.specs;
    return { data: await this.assets.update(context, assetId, changes) };
  }
  @Get(':assetId')
  @ApiOperation({ summary: 'Read one asset in the active tenant' })
  @ApiOkResponse({ description: 'The asset, or 404 when it is not in this tenant' })
  async find(
    @Req() request: AuthenticatedRequest,
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
  ): Promise<{ data: AssetSummary }> {
    const context = await this.context(request);
    return { data: await this.assets.find(context, assetId) };
  }

}
