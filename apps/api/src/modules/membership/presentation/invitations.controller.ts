import { Controller, Get, HttpCode, Post, Query, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { InvitationSummary } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { parsePageQuery, searchTerm, type Paged, type RawPageQuery } from '../../../common/pagination';
import { ListInvitationsQueryDto } from '../../../common/list-queries.dto';
import { MembershipService } from '../application/membership.service';
import { INVITATION_SORTS } from '../infrastructure/membership-admin.repository';

/**
 * Acceptance runs without tenant context on purpose: the caller is not a member of
 * the tenant they were invited to yet, which is the whole point of an invitation.
 */
@ApiTags('membership')
@ApiBearerAuth()
@Controller({ path: 'invitations', version: '1' })
@UseGuards(AuthGuard)
export class InvitationsController {
  constructor(
    private readonly memberships: MembershipService,
    private readonly requestContextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest) {
    return this.requestContextFactory.fromRequest(request);
  }

  @Get()
  @ApiOperation({ summary: 'Pending and past invitations of the active tenant' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListInvitationsQueryDto,
  ): Promise<Paged<InvitationSummary>> {
    return this.memberships.listInvitations(await this.context(request), {
      search: searchTerm(query.q),
      page: parsePageQuery(query, INVITATION_SORTS),
    });
  }

  @Post('accept')
  @HttpCode(200)
  @ApiOperation({ summary: 'Accept every pending invitation addressed to your verified email' })
  async accept(@Req() request: AuthenticatedRequest): Promise<{ data: { accepted: number } }> {
    const auth = request.auth;
    if (!auth) throw new UnauthorizedException('Missing bearer token');
    return { data: { accepted: await this.memberships.acceptInvitations({ userId: auth.sub, ...(auth.email ? { email: auth.email } : {}) }) } };
  }
}
