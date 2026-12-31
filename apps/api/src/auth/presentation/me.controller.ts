import { BadRequestException, Body, Controller, Get, HttpCode, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { PASSWORD_POLICY_VERSION, type MeData, type MeResponse } from '@techmap/contracts';
import { getRequestId } from '../../common/http/request-id';
import { AuthGuard, type AuthenticatedRequest } from '../auth.guard';
import { secondFactorSatisfied } from '../mfa.policy';
import { MembershipRepository } from '../membership.repository';

/**
 * Bootstrap endpoint. A signed-in user learns who they are and which tenants they
 * belong to before any tenant context exists. An aal1 token may call this; nothing
 * tenant-scoped is returned, and the response tells the client whether a step-up
 * is required.
 */
class RecordPasswordPolicyDto {
  @IsInt()
  @Min(1)
  version!: number;
}

class SetSecondFactorDto {
  @IsBoolean()
  enabled!: boolean;
}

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
    const secondFactor = { enabled: await this.memberships.secondFactorEnabled(auth.sub) };

    return {
      data: {
        userId: auth.sub,
        ...(auth.email ? { email: auth.email } : {}),
        displayName: profile?.displayName ?? null,
        aal: auth.aal,
        // `mfaRequired` keeps its meaning for every screen that already reads it: this session
        // has to present a factor before it can act. It is now true only when the person turned
        // the setting on for themselves (ADR-0035).
        mfaRequired: !secondFactorSatisfied(secondFactor.enabled, auth.aal),
        secondFactor: { enabled: secondFactor.enabled },
        passwordPolicy: {
          current: (await this.memberships.passwordPolicyVersion(auth.sub)) >= PASSWORD_POLICY_VERSION,
          version: PASSWORD_POLICY_VERSION,
        },
        memberships: active,
      },
      meta: { requestId: getRequestId(request) },
    };
  }

  /**
   * Records that the person set a password the app checked.
   *
   * The password itself never reaches this API: the browser changes it with the
   * identity provider and tells the API that it happened. So this endpoint is the
   * one place the product's claim rests on its own client, and that is worth saying
   * plainly: it is a record of a step the app performed, not a proof of the
   * password's characters. The gate it lifts is the point.
   */
  @Post('password-policy')
  @HttpCode(200)
  @ApiOperation({ summary: 'Record that this account now satisfies the password policy' })
  async recordPasswordPolicy(
    @Req() request: AuthenticatedRequest,
    @Body() body: RecordPasswordPolicyDto,
  ): Promise<{ data: MeData['passwordPolicy'] }> {
    const auth = request.auth;
    if (!auth) throw new Error('AuthGuard did not attach a token');
    if (body.version !== PASSWORD_POLICY_VERSION) {
      throw new BadRequestException({
        message: 'Unknown password policy version',
        code: 'PASSWORD_POLICY_VERSION_UNKNOWN',
      });
    }
    await this.memberships.recordPasswordPolicy(auth.sub, auth.email ?? null, PASSWORD_POLICY_VERSION);
    return { data: { current: true, version: PASSWORD_POLICY_VERSION } };
  }

  /**
   * The person's own second factor switch. It stores the preference and nothing else: the
   * factor lives in the identity provider, and this only decides whether the API asks for it.
   * Turning it on without a factor is allowed on purpose - the next request that needs it lands
   * on the screen that enrols one, so nobody can lock themselves out.
   */
  @Patch('second-factor')
  @HttpCode(200)
  @ApiOperation({ summary: 'Turn your own second factor on or off' })
  async setSecondFactor(
    @Req() request: AuthenticatedRequest,
    @Body() body: SetSecondFactorDto,
  ): Promise<{ data: { enabled: boolean } }> {
    const auth = request.auth;
    if (!auth) throw new Error('AuthGuard did not attach a token');
    await this.memberships.setSecondFactorEnabled(auth.sub, body.enabled);
    return { data: { enabled: body.enabled } };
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
