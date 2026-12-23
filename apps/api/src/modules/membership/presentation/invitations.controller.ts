import { Controller, HttpCode, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { MembershipService } from '../application/membership.service';

/**
 * Acceptance runs without tenant context on purpose: the caller is not a member of
 * the tenant they were invited to yet, which is the whole point of an invitation.
 */
@ApiTags('membership')
@ApiBearerAuth()
@Controller({ path: 'invitations', version: '1' })
@UseGuards(AuthGuard)
export class InvitationsController {
  constructor(private readonly memberships: MembershipService) {}

  @Post('accept')
  @HttpCode(200)
  @ApiOperation({ summary: 'Accept every pending invitation addressed to your verified email' })
  async accept(@Req() request: AuthenticatedRequest): Promise<{ data: { accepted: number } }> {
    const auth = request.auth;
    if (!auth) throw new UnauthorizedException('Missing bearer token');
    return { data: { accepted: await this.memberships.acceptInvitations({ userId: auth.sub, ...(auth.email ? { email: auth.email } : {}) }) } };
  }
}
