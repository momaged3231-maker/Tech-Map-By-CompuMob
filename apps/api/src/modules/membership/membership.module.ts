import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { MailModule } from '../../mail/mail.module';
import { RequestContextFactory } from '../../auth/request-context.factory';
import { TenantContextService } from '../../auth/tenant-context.service';
import { MembershipService } from './application/membership.service';
import { MembershipAdminRepository } from './infrastructure/membership-admin.repository';
import { InvitationsController } from './presentation/invitations.controller';
import { MembershipsController } from './presentation/memberships.controller';

/** Phase 2 slice E: membership administration (PRD-RBAC-003, 005). */
@Module({
  imports: [AuthModule, MailModule],
  controllers: [MembershipsController, InvitationsController],
  providers: [MembershipService, MembershipAdminRepository, TenantContextService, RequestContextFactory],
})
export class MembershipModule {}
