import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AddressSummary } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { parsePageQuery, type Paged } from '../../../common/pagination';
import { ListAddressesQueryDto } from '../../../common/list-queries.dto';
import { type RequestContext } from '../../../common/request-context';
import { AddressService } from '../application/address.service';
import { ADDRESS_SORTS } from '../infrastructure/interface.repository';
import { CreateAddressDto, UpdateAddressDto } from './dto';

@ApiTags('addresses')
@ApiBearerAuth()
@Controller({ path: 'addresses', version: '1' })
@UseGuards(AuthGuard)
export class AddressesController {
  constructor(
    private readonly addresses: AddressService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get()
  @ApiOperation({ summary: 'List the addresses on an interface' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListAddressesQueryDto,
  ): Promise<Paged<AddressSummary>> {
    if (!query.interfaceId) throw new BadRequestException('interfaceId is required');
    const context = await this.context(request);
    return this.addresses.list(context, query.interfaceId, parsePageQuery(query, ADDRESS_SORTS));
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Add an address to an interface; an interface may hold many' })
  async create(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateAddressDto,
  ): Promise<{ data: AddressSummary }> {
    const context = await this.context(request);
    return {
      data: await this.addresses.create(context, {
        interfaceId: body.interfaceId,
        address: body.address.trim(),
        isPrimary: body.isPrimary ?? false,
        acknowledgeConflict: body.acknowledgeConflict ?? false,
      }),
    };
  }

  @Put(':addressId')
  @ApiOperation({ summary: 'Change an address or mark it primary' })
  async update(
    @Req() request: AuthenticatedRequest,
    @Param('addressId', new ParseUUIDPipe()) addressId: string,
    @Body() body: UpdateAddressDto,
  ): Promise<{ data: AddressSummary }> {
    const context = await this.context(request);
    const changes: { address?: string; isPrimary?: boolean } = {};
    if (body.address !== undefined) changes.address = body.address.trim();
    if (body.isPrimary !== undefined) changes.isPrimary = body.isPrimary;
    return { data: await this.addresses.update(context, addressId, changes) };
  }
  @Get(':addressId')
  @ApiOperation({ summary: 'Read one address in the active tenant' })
  @ApiOkResponse({ description: 'The address, or 404 when it is not in this tenant' })
  async find(
    @Req() request: AuthenticatedRequest,
    @Param('addressId', new ParseUUIDPipe()) addressId: string,
  ): Promise<{ data: AddressSummary }> {
    const context = await this.context(request);
    return { data: await this.addresses.find(context, addressId) };
  }

}
