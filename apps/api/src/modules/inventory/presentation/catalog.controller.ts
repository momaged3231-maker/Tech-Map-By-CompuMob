import { Body, Controller, Get, HttpCode, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { DeviceModelSummary, ManufacturerSummary } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { type RequestContext } from '../../../common/request-context';
import { CatalogService } from '../application/catalog.service';
import { CreateDeviceModelDto, CreateManufacturerDto } from './dto';

@ApiTags('catalog')
@ApiBearerAuth()
@Controller({ version: '1' })
@UseGuards(AuthGuard)
export class CatalogController {
  constructor(
    private readonly catalog: CatalogService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get('manufacturers')
  @ApiOperation({ summary: 'List manufacturers in the active tenant' })
  async listManufacturers(@Req() request: AuthenticatedRequest): Promise<{ data: ManufacturerSummary[] }> {
    const context = await this.context(request);
    return { data: await this.catalog.listManufacturers(context) };
  }

  @Post('manufacturers')
  @HttpCode(201)
  @ApiOperation({ summary: 'Create a manufacturer' })
  async createManufacturer(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateManufacturerDto,
  ): Promise<{ data: ManufacturerSummary }> {
    const context = await this.context(request);
    return { data: await this.catalog.createManufacturer(context, body.name.trim()) };
  }

  @Get('device-models')
  @ApiOperation({ summary: 'List device models, optionally by manufacturer' })
  async listDeviceModels(
    @Req() request: AuthenticatedRequest,
    @Query('manufacturerId') manufacturerId?: string,
  ): Promise<{ data: DeviceModelSummary[] }> {
    const context = await this.context(request);
    return { data: await this.catalog.listDeviceModels(context, manufacturerId) };
  }

  @Post('device-models')
  @HttpCode(201)
  @ApiOperation({ summary: 'Create a device model under a manufacturer' })
  async createDeviceModel(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateDeviceModelDto,
  ): Promise<{ data: DeviceModelSummary }> {
    const context = await this.context(request);
    return {
      data: await this.catalog.createDeviceModel(context, {
        manufacturerId: body.manufacturerId,
        name: body.name.trim(),
      }),
    };
  }
}
