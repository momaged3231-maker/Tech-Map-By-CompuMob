import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Paged, PageQuery } from '../../../common/pagination';
import type { InvitationSummary, MemberSummary, MembershipStatus } from '@techmap/contracts';
import { AUDIT_PORT, type AuditPort } from '../../../audit/audit.port';
import { MAIL_PORT, type MailPort } from '../../../mail/mail.port';
import { assertCan } from '../../../auth/permissions';
import { isForeignKeyViolation, isUniqueViolation } from '../../../common/pg-errors';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { MembershipAdminRepository } from '../infrastructure/membership-admin.repository';

const OWNER = 'tenant_owner';

/**
 * Membership administration (PRD-RBAC-003, PRD-RBAC-005).
 *
 * Three rules beyond the matrix, each of which the product owner would otherwise
 * have to discover the hard way:
 *   * nobody changes their own role or status, so an admin cannot promote
 *     themselves;
 *   * only an owner grants or revokes the owner role, so an admin cannot mint one;
 *   * the last active owner cannot be demoted or suspended, so a tenant cannot be
 *     left with nobody who can administer it.
 */
@Injectable()
export class MembershipService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    @Inject(AUDIT_PORT) private readonly audit: AuditPort,
    @Inject(MAIL_PORT) private readonly mail: MailPort,
    private readonly repository: MembershipAdminRepository,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  async list(
    context: RequestContext,
    options: { search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<MemberSummary>> {
    assertCan(context.role, 'membership', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listMembers(client, context.tenantId, options),
    );
  }

  async listInvitations(
    context: RequestContext,
    options: { search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<InvitationSummary>> {
    assertCan(context.role, 'membership', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listInvitations(client, context.tenantId, options),
    );
  }

  /**
   * Adds a known user directly and invites an unknown one. The distinction is not
   * cosmetic: a membership needs a user id, and an invitation is how a person who
   * has never signed in is named.
   */
  async invite(
    context: RequestContext,
    input: { email: string; role: string },
  ): Promise<{
    member: MemberSummary | null;
    invitation: InvitationSummary | null;
    /** How the invitation reached the person: mailed, only logged, or failed. */
    mail: 'sent' | 'logged' | 'failed' | null;
  }> {
    assertCan(context.role, 'membership', 'create');
    if (input.role === OWNER && context.role !== OWNER) {
      throw new ForbiddenException({ message: 'Only an owner may grant the owner role', code: 'OWNER_ROLE_RESERVED' });
    }

    const result = await this.db.withTenantContext(claimsFor(context), async (client) => {
      const userId = await this.repository.findUserIdByEmail(client, input.email);

      if (userId) {
        let member: MemberSummary;
        try {
          member = await this.repository.insertMember(client, {
            tenantId: context.tenantId,
            userId,
            role: input.role,
            status: 'active',
          });
        } catch (error) {
          if (isUniqueViolation(error)) {
            throw new ConflictException({ message: 'That person is already a member', code: 'MEMBER_ALREADY_EXISTS' });
          }
          throw error;
        }
        await this.audit.record(client, {
          tenantId: context.tenantId,
          actorUserId: context.userId,
          action: 'membership.added',
          targetType: 'membership',
          targetId: member.id,
          requestId: context.requestId,
          metadata: { email: member.email, role: member.role },
        });
        return { member, invitation: null };
      }

      let invitation: InvitationSummary;
      try {
        invitation = await this.repository.insertInvitation(client, {
          tenantId: context.tenantId,
          email: input.email,
          role: input.role,
          invitedBy: context.userId,
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ConflictException({ message: 'That email already has a pending invitation', code: 'INVITATION_EXISTS' });
        }
        if (isForeignKeyViolation(error)) throw new NotFoundException('Tenant not found');
        throw error;
      }
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'membership.invited',
        targetType: 'invitation',
        targetId: invitation.id,
        requestId: context.requestId,
        metadata: { email: invitation.email, role: invitation.role },
      });
      return { member: null as MemberSummary | null, invitation: invitation as InvitationSummary | null };
    });

    if (!result.invitation) return { ...result, mail: null };
    return { ...result, mail: await this.sendInvitation(context, result.invitation) };
  }

  /**
   * Emails the invitation. Best effort on purpose: the invitation row is already
   * committed, and failing the request because a mail server was slow would leave the
   * caller thinking nothing happened while a pending invitation sits in the database.
   * The outcome is reported back so the screen can say "we could not send it, share
   * this link instead" rather than claiming an email went out.
   */
  private async sendInvitation(
    context: RequestContext,
    invitation: InvitationSummary,
  ): Promise<'sent' | 'logged' | 'failed'> {
    const base = (process.env.APP_BASE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
    const link = `${base}/members`;
    try {
      await this.mail.send({
        to: invitation.email,
        subject: 'You have been invited to a TechMap workspace',
        text: [
          `You have been invited to join a TechMap workspace as ${invitation.role}.`,
          '',
          `Sign in with this address, then choose "Accept my invitations": ${link}`,
          '',
          'If you were not expecting this, you can ignore this message.',
        ].join('\n'),
      });
      return this.mail.transport === 'smtp' ? 'sent' : 'logged';
    } catch {
      return 'failed';
    }
  }

  async changeRole(context: RequestContext, membershipId: string, role: string): Promise<MemberSummary> {
    assertCan(context.role, 'membership', 'update');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const current = await this.repository.findMember(client, context.tenantId, membershipId);
      if (!current) throw new NotFoundException('Member not found');

      if (current.userId === context.userId) {
        throw new ConflictException({ message: 'You cannot change your own role', code: 'SELF_ROLE_CHANGE' });
      }
      const touchesOwner = current.role === OWNER || role === OWNER;
      if (touchesOwner && context.role !== OWNER) {
        throw new ForbiddenException({ message: 'Only an owner may grant or revoke the owner role', code: 'OWNER_ROLE_RESERVED' });
      }
      if (current.role === OWNER && role !== OWNER) {
        await this.assertNotLastOwner(client, context.tenantId, membershipId);
      }

      const updated = await this.repository.updateMember(client, {
        tenantId: context.tenantId,
        membershipId,
        role,
        status: current.status,
      });
      if (!updated) throw new NotFoundException('Member not found');

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'membership.role_changed',
        targetType: 'membership',
        targetId: updated.id,
        requestId: context.requestId,
        metadata: { email: updated.email, from: current.role, to: updated.role },
      });
      return updated;
    });
  }

  async setStatus(context: RequestContext, membershipId: string, status: MembershipStatus): Promise<MemberSummary> {
    assertCan(context.role, 'membership', 'update');
    if (status !== 'active' && status !== 'suspended') {
      throw new BadRequestException({ message: 'A membership is either active or suspended', code: 'MEMBERSHIP_STATUS_INVALID' });
    }
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const current = await this.repository.findMember(client, context.tenantId, membershipId);
      if (!current) throw new NotFoundException('Member not found');

      if (current.userId === context.userId) {
        throw new ConflictException({ message: 'You cannot change your own membership', code: 'SELF_STATUS_CHANGE' });
      }
      if (current.role === OWNER && status !== 'active') {
        await this.assertNotLastOwner(client, context.tenantId, membershipId);
      }

      const updated = await this.repository.updateMember(client, {
        tenantId: context.tenantId,
        membershipId,
        role: current.role,
        status,
      });
      if (!updated) throw new NotFoundException('Member not found');

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: status === 'active' ? 'membership.reactivated' : 'membership.suspended',
        targetType: 'membership',
        targetId: updated.id,
        requestId: context.requestId,
        metadata: { email: updated.email, role: updated.role },
      });
      return updated;
    });
  }

  async revokeInvitation(context: RequestContext, invitationId: string): Promise<void> {
    assertCan(context.role, 'membership', 'update');
    await this.db.withTenantContext(claimsFor(context), async (client) => {
      const revoked = await this.repository.revokeInvitation(client, context.tenantId, invitationId);
      if (!revoked) throw new NotFoundException('Invitation not found');
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'membership.invitation_revoked',
        targetType: 'invitation',
        targetId: invitationId,
        requestId: context.requestId,
        metadata: {},
      });
    });
  }

  /** Self-service: the caller's verified email decides what can be accepted. */
  async acceptInvitations(user: { userId: string; email?: string }): Promise<number> {
    if (!user.email) {
      throw new BadRequestException({ message: 'Your token carries no email', code: 'EMAIL_CLAIM_REQUIRED' });
    }
    return this.db.withUserContext({ sub: user.userId, email: user.email }, (client) =>
      this.repository.acceptInvitations(client),
    );
  }

  private async assertNotLastOwner(client: Parameters<MembershipAdminRepository['findMember']>[0], tenantId: string, membershipId: string): Promise<void> {
    const others = await this.repository.countOtherActiveOwners(client, tenantId, membershipId);
    if (others === 0) {
      throw new ConflictException({ message: 'A tenant needs at least one active owner', code: 'LAST_OWNER' });
    }
  }
}
