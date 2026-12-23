import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { MeResponse } from '@techmap/contracts';
import { getRequestId } from '../../common/http/request-id';
import { AuthGuard, type AuthenticatedRequest } from '../auth.guard';
import { isPrivilegedRole } from '../mfa.policy';
import { MembershipRepository } from '../membership.repository';

/**
 * Bootstrap endpoint. A signed-in user learns who they are and which tenants they
 * belong to before any tenant context exists. An aal1 token may call this; nothing
 * tenant-scoped is returned, and the response tells the client whether a step-up
 * is required.
 */
@ApiTags('me')
@ApiBearerAuth()
@Controller({ path: 'me', version: '1' })
@UseGuards(AuthGuard)
export class MeController {
  constructor(private readonly memberships: MembershipRepository) {}

  @Get()
  @ApiOperation({ summary: 'Current user and active memberships' })
  @ApiOkResponse({ description: 'Identity plus active memberships' })
  async me(@Req() request: AuthenticatedRequest): Promise<MeResponse> {
    const auth = request.auth;
    if (!auth) throw new Error('AuthGuard did not attach a token');

    const active = (await this.memberships.listForUser(auth.sub)).filter(
      (membership) => membership.status === 'active',
    );

    return {
      data: {
        userId: auth.sub,
        ...(auth.email ? { email: auth.email } : {}),
        aal: auth.aal,
        mfaRequired: auth.aal !== 'aal2' && active.some((m) => isPrivilegedRole(m.role)),
        memberships: active,
      },
      meta: { requestId: getRequestId(request) },
    };
  }
}
