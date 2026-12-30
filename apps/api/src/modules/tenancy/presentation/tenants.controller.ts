import { Body, Controller, HttpCode, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { TenantSummary } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { getRequestId } from '../../../common/http/request-id';
import { TenancyService } from '../application/tenancy.service';
import { CreateCompanyDto } from './dto';

/**
 * "Create your company".
 *
 * No tenant context on purpose, exactly like accepting an invitation: the caller is
 * not a member of the company yet, which is the whole point. The identity comes
 * from the verified token, never from the body, so this endpoint cannot be asked to
 * create a company for somebody else.
 */
@ApiTags('tenancy')
@ApiBearerAuth()
@Controller({ path: 'tenants', version: '1' })
@UseGuards(AuthGuard)
export class TenantsController {
  constructor(private readonly tenancy: TenancyService) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Create your own company and become its owner' })
  async create(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateCompanyDto,
  ): Promise<{ data: TenantSummary }> {
    const auth = request.auth;
    if (!auth) throw new UnauthorizedException('Missing bearer token');
    if (!auth.email) {
      throw new UnauthorizedException({
        message: 'Your session carries no email address, which a company needs for its owner',
        code: 'EMAIL_CLAIM_REQUIRED',
      });
    }

    const company = await this.tenancy.createOwnCompany(
      { userId: auth.sub, email: auth.email, requestId: getRequestId(request) },
      { name: body.name, slug: body.slug },
    );
    return { data: company };
  }
}
