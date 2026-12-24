import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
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
class UpdateProfileDto {
  /** Null clears it, so a person can go back to being their address. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  displayName?: string | null;
}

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

    // A first visit creates the profile row; without it a fresh account has nothing to update.
    const profile = auth.email
      ? await this.memberships.ensureProfile(auth.sub, auth.email)
      : await this.memberships.getProfile(auth.sub);

    return {
      data: {
        userId: auth.sub,
        ...(auth.email ? { email: auth.email } : {}),
        displayName: profile?.displayName ?? null,
        aal: auth.aal,
        mfaRequired: auth.aal !== 'aal2' && active.some((m) => isPrivilegedRole(m.role)),
        memberships: active,
      },
      meta: { requestId: getRequestId(request) },
    };
  }

  @Patch()
  @ApiOperation({ summary: 'Set your own display name' })
  async updateProfile(
    @Req() request: AuthenticatedRequest,
    @Body() body: UpdateProfileDto,
  ): Promise<{ data: { displayName: string | null } }> {
    const auth = request.auth;
    if (!auth) throw new Error('AuthGuard did not attach a token');
    const trimmed = body.displayName?.trim();
    const displayName = trimmed ? trimmed : null;
    await this.memberships.setDisplayName(auth.sub, auth.email ?? null, displayName);
    return { data: { displayName } };
  }
}
