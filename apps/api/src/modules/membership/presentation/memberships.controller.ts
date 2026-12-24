import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { InvitationSummary, MemberSummary } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { parsePageQuery, searchTerm, type Paged, type RawPageQuery } from '../../../common/pagination';
import { ListMembershipsQueryDto } from '../../../common/list-queries.dto';
import { type RequestContext } from '../../../common/request-context';
import { MembershipService } from '../application/membership.service';
import { MEMBER_SORTS } from '../infrastructure/membership-admin.repository';
import { InviteMemberDto, UpdateMemberDto } from './dto';

@ApiTags('membership')
@ApiBearerAuth()
@Controller({ path: 'memberships', version: '1' })
@UseGuards(AuthGuard)
export class MembershipsController {
  constructor(
    private readonly memberships: MembershipService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get()
  @ApiOperation({ summary: 'Members of the active tenant and pending invitations' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListMembershipsQueryDto,
  ): Promise<Paged<MemberSummary>> {
    const context = await this.context(request);
    return this.memberships.list(context, {
      search: searchTerm(query.q),
      page: parsePageQuery(query, MEMBER_SORTS),
    });
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Add a known user or invite an email address' })
  async invite(
    @Req() request: AuthenticatedRequest,
    @Body() body: InviteMemberDto,
  ): Promise<{ data: { member: MemberSummary | null; invitation: InvitationSummary | null } }> {
    const context = await this.context(request);
    return { data: await this.memberships.invite(context, { email: body.email.trim(), role: body.role }) };
  }

  @Patch(':membershipId')
  @ApiOperation({ summary: 'Change a role, or suspend and reactivate a membership' })
  async update(
    @Req() request: AuthenticatedRequest,
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
    @Body() body: UpdateMemberDto,
  ): Promise<{ data: MemberSummary }> {
    const context = await this.context(request);
    if (body.role !== undefined) {
      return { data: await this.memberships.changeRole(context, membershipId, body.role) };
    }
    if (body.status !== undefined) {
      return { data: await this.memberships.setStatus(context, membershipId, body.status) };
    }
    throw new BadRequestException({ message: 'Send a role or a status', code: 'MEMBERSHIP_UPDATE_EMPTY' });
  }

  @Post('invitations/:invitationId/revoke')
  @HttpCode(204)
  @ApiOperation({ summary: 'Revoke a pending invitation' })
  async revoke(@Req() request: AuthenticatedRequest, @Param('invitationId', new ParseUUIDPipe()) invitationId: string): Promise<void> {
    const context = await this.context(request);
    await this.memberships.revokeInvitation(context, invitationId);
  }
}
