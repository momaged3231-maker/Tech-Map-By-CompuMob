import { Inject, Injectable, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { UnitOfWork } from '../database/unit-of-work';
import type { MembershipSummary } from '@techmap/contracts';

/**
 * Reads a user's memberships. This is the only query that runs without a tenant
 * claim, and the RLS policy on tenant_memberships permits exactly one shape of it:
 * rows where user_id is the caller.
 */
@Injectable()
export class MembershipRepository {
  constructor(@Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null) {}

  /**
   * The password policy version this person last satisfied. 0 means their password
   * was never set through the app, so nothing here has judged it.
   */
  async passwordPolicyVersion(userId: string): Promise<number> {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork.withUserContext(userId, async (client) => {
      const { rows } = await client.query<{ password_policy_version: number }>(
        'select password_policy_version from users where id = $1',
        [userId],
      );
      return rows[0]?.password_policy_version ?? 0;
    });
  }

  /**
   * Records that the person set a password the app checked. The version is written
   * with the row so a later policy can re-ask everyone by raising it.
   */
  async recordPasswordPolicy(userId: string, email: string | null, version: number): Promise<void> {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    // A brand-new account has no profile row until something reads it, and an update that
    // matched nothing used to answer success: a fresh sign-up then landed on the change-password
    // screen it had just satisfied. The row is written here for the same reason /me writes it.
    if (email) await this.ensureProfile(userId, email);
    await this.unitOfWork.withUserContext(userId, async (client) => {
      const written = await client.query(
        `update users
            set password_policy_version = $2, password_changed_at = now(), updated_at = now()
          where id = $1`,
        [userId, version],
      );
      if (written.rowCount !== 1) {
        throw new ServiceUnavailableException(
          'The password policy was not recorded: this account has no profile row and no address to create one with.',
        );
      }
    });
  }

  /**
   * Whether this person asks for their second factor. Off unless they turned it on.
   *
   * Read on every tenant-scoped request (it is the gate), so it is one indexed lookup by
   * primary key on the same row the request already touches.
   */
  async secondFactorEnabled(userId: string): Promise<boolean> {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork.withUserContext(userId, async (client) => {
      const { rows } = await client.query<{ second_factor_enabled: boolean }>(
        'select second_factor_enabled from users where id = $1',
        [userId],
      );
      return rows[0]?.second_factor_enabled ?? false;
    });
  }

  /** Turns the person's own second factor on or off. Their factors themselves are untouched. */
  async setSecondFactorEnabled(userId: string, enabled: boolean): Promise<void> {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    await this.unitOfWork.withUserContext(userId, async (client) => {
      await client.query(
        'update users set second_factor_enabled = $2, updated_at = now() where id = $1',
        [userId, enabled],
      );
    });
  }

  /** The caller's own profile. No tenant claim: it is the row the RLS policy allows. */
  async getProfile(userId: string): Promise<{ email: string | null; displayName: string | null } | null> {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork.withUserContext(userId, async (client) => {
      const { rows } = await client.query<{ email: string | null; display_name: string | null }>(
        'select email, display_name from users where id = $1',
        [userId],
      );
      const row = rows[0];
      return row ? { email: row.email, displayName: row.display_name } : null;
    });
  }

  /**
   * Creates the caller's profile row the first time the API sees them, and returns it.
   *
   * Signup happens in the identity provider, which knows nothing about this table, so a fresh
   * account has no row here until something creates one. It used to be nothing: GET /me returned
   * a null name, PATCH /me updated zero rows and still answered 200, and inviting the account
   * would have failed on tenant_memberships.user_id's foreign key. The row is created here, on
   * the first authenticated read, because this table is the application's and a trigger on the
   * provider's user would put a second copy of the identity rules in the database.
   */
  async ensureProfile(
    userId: string,
    email: string | null,
  ): Promise<{ email: string; displayName: string | null }> {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    if (!email) {
      // email is not null in the schema, and inventing one would be worse than saying so.
      throw new UnprocessableEntityException(
        'Your account carries no email address, so a profile cannot be created for it.',
      );
    }

    return this.unitOfWork.withUserContext(userId, async (client) => {
      const { rows } = await client.query<{ email: string; display_name: string | null }>(
        `insert into users (id, email) values ($1, $2)
         on conflict (id) do update set email = excluded.email, updated_at = now()
         where users.email is distinct from excluded.email
         returning email, display_name`,
        [userId, email],
      );

      const inserted = rows[0];
      if (inserted) return { email: inserted.email, displayName: inserted.display_name };

      // The row existed and the email was unchanged, so the upsert updated nothing: read it.
      const existing = await this.getProfile(userId);
      if (!existing) throw new ServiceUnavailableException('The profile row could not be created.');
      return { email: existing.email ?? email, displayName: existing.displayName };
    });
  }

  /**
   * Sets the caller's own display name, creating the profile row if this is the first write.
   *
   * It never answers success without a row to show for it: an update that matched nothing used
   * to look identical to a stored name, which is how a new account lost its name silently.
   */
  async setDisplayName(userId: string, email: string | null, displayName: string | null): Promise<void> {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');

    await this.unitOfWork.withUserContext(userId, async (client) => {
      const written = email
        ? await client.query(
            `insert into users (id, email, display_name) values ($1, $2, $3)
             on conflict (id) do update set display_name = excluded.display_name, email = excluded.email, updated_at = now()`,
            [userId, email, displayName],
          )
        : await client.query('update users set display_name = $2, updated_at = now() where id = $1', [
            userId,
            displayName,
          ]);

      if (written.rowCount !== 1) {
        throw new ServiceUnavailableException(
          'The display name was not written: this account has no profile row and no address to create one with.',
        );
      }
    });
  }

  async listForUser(userId: string): Promise<MembershipSummary[]> {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork.withUserContext(userId, async (client) => {
      const { rows } = await client.query<{ tenant_id: string; role: string; status: string }>(
        'select tenant_id, role, status from tenant_memberships where user_id = $1 order by created_at',
        [userId],
      );
      return rows.map((row: { tenant_id: string; role: string; status: string }) => ({
        tenantId: row.tenant_id,
        role: row.role,
        status: row.status,
      }));
    });
  }
}
