import { IsEmail, IsIn, IsOptional, IsString } from 'class-validator';
import { ASSIGNABLE_ROLES, MEMBERSHIP_STATUSES, type MembershipStatus } from '@techmap/contracts';

export class InviteMemberDto {
  @IsEmail()
  email!: string;

  @IsString()
  @IsIn(ASSIGNABLE_ROLES)
  role!: string;
}

export class UpdateMemberDto {
  @IsOptional()
  @IsString()
  @IsIn(ASSIGNABLE_ROLES)
  role?: string;

  @IsOptional()
  @IsIn(MEMBERSHIP_STATUSES)
  status?: MembershipStatus;
}
