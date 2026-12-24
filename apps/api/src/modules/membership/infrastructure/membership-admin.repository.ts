import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { pagedQuery, type Paged, type PageQuery, type SortSpec } from '../../../common/pagination';
import type { InvitationSummary, MemberSummary, MembershipStatus } from '@techmap/contracts';

interface MemberRow {
  id: string;
  display_name: string | null;
  user_id: string;
  email: string;
  role: string;
  status: MembershipStatus;
  created_at: Date;
}

interface InvitationRow {
  id: string;
  email: string;
  role: string;
  status: 'pending' | 'accepted' | 'revoked';
  created_at: Date;
}

const MEMBER_SELECT = `select m.id, m.user_id, u.email, u.display_name, m.role, m.status, m.created_at
                         from tenant_memberships m
                         join users u on u.id = m.user_id`;

const toMember = (row: MemberRow): MemberSummary => ({
  id: row.id,
  userId: row.user_id,
  email: row.email,
  displayName: row.display_name,
  role: row.role,
  status: row.status,
  createdAt: row.created_at.toISOString(),
});

const toInvitation = (row: InvitationRow): InvitationSummary => ({
  id: row.id,
  email: row.email,
  role: row.role,
  status: row.status,
  createdAt: row.created_at.toISOString(),
});

/** Sort allowlists for the membership lists. */
export const MEMBER_SORTS: SortSpec = {
  columns: {
    email: { expr: 'u.email', cast: 'text' },
    role: { expr: 'm.role', cast: 'text' },
    createdAt: { expr: 'm.created_at', cast: 'timestamptz' },
  },
  default: 'email',
  defaultDirection: 'asc',
};

export const INVITATION_SORTS: SortSpec = {
  columns: {
    email: { expr: 'email', cast: 'text' },
    status: { expr: 'status', cast: 'text' },
    createdAt: { expr: 'created_at', cast: 'timestamptz' },
  },
  default: 'createdAt',
  defaultDirection: 'desc',
};

@Injectable()
export class MembershipAdminRepository {
  async listMembers(
    client: PoolClient,
    tenantId: string,
    options: { search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<MemberSummary>> {
    return pagedQuery<MemberRow, MemberSummary>({
      client,
      select: 'm.id, m.user_id, u.email, u.display_name, m.role, m.status, m.created_at',
      from: 'tenant_memberships m join users u on u.id = m.user_id',
      idExpr: 'm.id',
      where: ['m.tenant_id = $1'],
      values: [tenantId],
      page: options.page,
      // One box over the name people use and the address they signed in with.
      search: { expr: "concat_ws(' ', u.display_name, u.email)", value: options.search ?? null },
      cursorOf: (row) => ({ key: row.email, id: row.id }),
      map: toMember,
    });
  }

  async findMember(client: PoolClient, tenantId: string, membershipId: string): Promise<MemberSummary | null> {
    const { rows } = await client.query<MemberRow>(
      `${MEMBER_SELECT} where m.tenant_id = $1 and m.id = $2`,
      [tenantId, membershipId],
    );
    const row = rows[0];
    return row ? toMember(row) : null;
  }

  async findUserIdByEmail(client: PoolClient, email: string): Promise<string | null> {
    const { rows } = await client.query<{ id: string }>('select id from users where lower(email) = lower($1)', [email]);
    return rows[0]?.id ?? null;
  }

  async insertMember(
    client: PoolClient,
    input: { tenantId: string; userId: string; role: string; status: MembershipStatus },
  ): Promise<MemberSummary> {
    const { rows } = await client.query<{ id: string }>(
      `insert into tenant_memberships (tenant_id, user_id, role, status, activated_at)
       values ($1, $2, $3, $4, case when $4 = 'active' then now() else null end)
       returning id`,
      [input.tenantId, input.userId, input.role, input.status],
    );
    const id = rows[0]?.id;
    if (!id) throw new Error('Insert returned no row');
    const created = await this.findMember(client, input.tenantId, id);
    if (!created) throw new Error('Membership vanished after insert');
    return created;
  }

  async updateMember(
    client: PoolClient,
    input: { tenantId: string; membershipId: string; role: string; status: MembershipStatus },
  ): Promise<MemberSummary | null> {
    await client.query(
      `update tenant_memberships
          set role = $3,
              status = $4,
              activated_at = case when $4 = 'active' then coalesce(activated_at, now()) else activated_at end
        where tenant_id = $1 and id = $2`,
      [input.tenantId, input.membershipId, input.role, input.status],
    );
    return this.findMember(client, input.tenantId, input.membershipId);
  }

  /** Active owners other than this membership: the last-owner guard reads this. */
  async countOtherActiveOwners(client: PoolClient, tenantId: string, membershipId: string): Promise<number> {
    const { rows } = await client.query<{ n: number }>(
      `select count(*)::int as n from tenant_memberships
        where tenant_id = $1 and id <> $2 and role = 'tenant_owner' and status = 'active'`,
      [tenantId, membershipId],
    );
    return rows[0]?.n ?? 0;
  }

  async listInvitations(
    client: PoolClient,
    tenantId: string,
    options: { search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<InvitationSummary>> {
    return pagedQuery<InvitationRow, InvitationSummary>({
      client,
      select: 'id, email, role, status, created_at',
      from: 'tenant_invitations',
      where: ['tenant_id = $1'],
      values: [tenantId],
      page: options.page,
      search: { expr: 'email', value: options.search ?? null },
      cursorOf: (row) => ({ key: row.created_at.toISOString(), id: row.id }),
      map: toInvitation,
    });
  }

  async insertInvitation(
    client: PoolClient,
    input: { tenantId: string; email: string; role: string; invitedBy: string },
  ): Promise<InvitationSummary> {
    const { rows } = await client.query<InvitationRow>(
      `insert into tenant_invitations (tenant_id, email, role, invited_by)
       values ($1, lower($2), $3, $4)
       returning id, email, role, status, created_at`,
      [input.tenantId, input.email, input.role, input.invitedBy],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return toInvitation(row);
  }

  async revokeInvitation(client: PoolClient, tenantId: string, invitationId: string): Promise<boolean> {
    const { rows } = await client.query<{ id: string }>(
      `update tenant_invitations set status = 'revoked'
        where tenant_id = $1 and id = $2 and status = 'pending' returning id`,
      [tenantId, invitationId],
    );
    return rows.length > 0;
  }

  /** Runs the definer function; the caller's verified email claim does the matching. */
  async acceptInvitations(client: PoolClient): Promise<number> {
    const { rows } = await client.query<{ accept_tenant_invitations: number }>(
      'select accept_tenant_invitations() as accept_tenant_invitations',
    );
    return rows[0]?.accept_tenant_invitations ?? 0;
  }
}
