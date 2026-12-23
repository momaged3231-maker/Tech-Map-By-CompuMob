import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { CustomerSummary, SiteSummary } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { assertAalSatisfiesRole } from '../../../auth/mfa.policy';
import { TenantContextService } from '../../../auth/tenant-context.service';
import { getRequestId } from '../../../common/http/request-id';
import { CustomerService } from '../application/customer.service';
import type { RequestContext } from '../application/request-context';
import { CreateCustomerDto, CreateSiteDto, RenameCustomerDto } from './dto';

@ApiTags('customers')
@ApiBearerAuth()
@Controller({ path: 'customers', version: '1' })
@UseGuards(AuthGuard)
export class CustomersController {
  constructor(
    private readonly customers: CustomerService,
    private readonly tenants: TenantContextService,
  ) {}

  /**
   * Tenant comes from the caller's memberships. The header only selects between
   * them, and a tenant the caller is not an active member of is refused.
   */
  private async context(request: AuthenticatedRequest): Promise<RequestContext> {
    const auth = request.auth;
    if (!auth) throw new UnauthorizedException('Missing bearer token');
    const header = request.headers['x-tenant-id'];
    const requested = typeof header === 'string' ? header : Array.isArray(header) ? header[0] : undefined;
    const tenant = await this.tenants.resolve(auth, requested);
    assertAalSatisfiesRole(tenant.role, auth.aal);
    return {
      userId: auth.sub,
      aal: auth.aal,
      tenantId: tenant.tenantId,
      role: tenant.role,
      requestId: getRequestId(request),
    };
  }

  @Get()
  @ApiOperation({ summary: 'List customers in the active tenant' })
  @ApiOkResponse({ description: 'Customers visible to the caller' })
  async list(@Req() request: AuthenticatedRequest): Promise<{ data: CustomerSummary[] }> {
    const context = await this.context(request);
    return { data: await this.customers.list(context) };
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Create a customer' })
  async create(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateCustomerDto,
  ): Promise<{ data: CustomerSummary }> {
    const context = await this.context(request);
    return { data: await this.customers.create(context, body.name.trim()) };
  }

  @Put(':customerId')
  @ApiOperation({ summary: 'Rename a customer' })
  async rename(
    @Req() request: AuthenticatedRequest,
    @Param('customerId') customerId: string,
    @Body() body: RenameCustomerDto,
  ): Promise<{ data: CustomerSummary }> {
    const context = await this.context(request);
    return { data: await this.customers.rename(context, customerId, body.name.trim()) };
  }

  @Get(':customerId/sites')
  @ApiOperation({ summary: 'List sites of a customer' })
  async listSites(
    @Req() request: AuthenticatedRequest,
    @Param('customerId') customerId: string,
  ): Promise<{ data: SiteSummary[] }> {
    const context = await this.context(request);
    return { data: await this.customers.listSites(context, customerId) };
  }

  @Post(':customerId/sites')
  @HttpCode(201)
  @ApiOperation({ summary: 'Create a site under a customer' })
  async createSite(
    @Req() request: AuthenticatedRequest,
    @Param('customerId') customerId: string,
    @Body() body: CreateSiteDto,
  ): Promise<{ data: SiteSummary }> {
    const context = await this.context(request);
    return { data: await this.customers.createSite(context, customerId, body.name.trim()) };
  }
}
