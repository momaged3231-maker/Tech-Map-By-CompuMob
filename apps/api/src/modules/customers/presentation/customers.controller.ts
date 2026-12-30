import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { CustomerSummary, SiteSummary } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { parsePageQuery, searchTerm, type Paged } from '../../../common/pagination';
import { ListCustomersQueryDto } from '../../../common/list-queries.dto';
import { type RequestContext } from '../../../common/request-context';
import { CustomerService } from '../application/customer.service';
import { CUSTOMER_SORTS } from '../infrastructure/customer.repository';
import { CreateCustomerDto, CreateSiteDto, UpdateCustomerDto } from './dto';

@ApiTags('customers')
@ApiBearerAuth()
@Controller({ path: 'customers', version: '1' })
@UseGuards(AuthGuard)
export class CustomersController {
  constructor(
    private readonly customers: CustomerService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get()
  @ApiOperation({ summary: 'List customers in the active tenant' })
  @ApiOkResponse({ description: 'Customers visible to the caller' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListCustomersQueryDto,
  ): Promise<Paged<CustomerSummary>> {
    const context = await this.context(request);
    return this.customers.list(context, {
      includeArchived: query.includeArchived === 'true',
      search: searchTerm(query.q),
      page: parsePageQuery(query, CUSTOMER_SORTS),
    });
  }

  @Get(':customerId')
  @ApiOperation({ summary: 'Read one customer in the active tenant' })
  @ApiOkResponse({ description: 'The customer, or 404 when it is not in this tenant' })
  async find(
    @Req() request: AuthenticatedRequest,
    @Param('customerId', new ParseUUIDPipe()) customerId: string,
  ): Promise<{ data: CustomerSummary }> {
    const context = await this.context(request);
    return { data: await this.customers.find(context, customerId) };
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Create a customer' })
  async create(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateCustomerDto,
  ): Promise<{ data: CustomerSummary }> {
    const context = await this.context(request);
    return {
      data: await this.customers.create(context, body.name.trim(), {
        mobile: body.mobile ?? null,
        locationText: body.locationText ?? null,
      }),
    };
  }

  @Put(':customerId')
  @ApiOperation({ summary: 'Change a customer: its name, its mobile, or its location' })
  async update(
    @Req() request: AuthenticatedRequest,
    @Param('customerId', new ParseUUIDPipe()) customerId: string,
    @Body() body: UpdateCustomerDto,
  ): Promise<{ data: CustomerSummary }> {
    const context = await this.context(request);
    if (body.name === undefined && body.mobile === undefined && body.locationText === undefined) {
      throw new BadRequestException({ message: 'Send a name, a mobile or a location', code: 'CUSTOMER_UPDATE_EMPTY' });
    }
    return { data: await this.customers.update(context, customerId, body) };
  }

  @Get(':customerId/sites')
  @ApiOperation({ summary: 'List sites of a customer' })
  async listSites(
    @Req() request: AuthenticatedRequest,
    @Param('customerId', new ParseUUIDPipe()) customerId: string,
    @Query('includeArchived') includeArchived?: string,
  ): Promise<{ data: SiteSummary[] }> {
    const context = await this.context(request);
    return { data: await this.customers.listSites(context, customerId, includeArchived === 'true') };
  }

  @Post(':customerId/sites')
  @HttpCode(201)
  @ApiOperation({ summary: 'Create a site under a customer' })
  async createSite(
    @Req() request: AuthenticatedRequest,
    @Param('customerId', new ParseUUIDPipe()) customerId: string,
    @Body() body: CreateSiteDto,
  ): Promise<{ data: SiteSummary }> {
    const context = await this.context(request);
    return { data: await this.customers.createSite(context, customerId, body.name.trim()) };
  }
}
