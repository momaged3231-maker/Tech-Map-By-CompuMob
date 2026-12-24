import type { PoolClient } from 'pg';
import { ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { MembershipRepository } from './membership.repository';
import type { UnitOfWork } from '../database/unit-of-work';

/**
 * The profile row a brand-new account does not have.
 *
 * Signup happens in the identity provider, so a fresh account has no row in `users`. PATCH /me
 * used to update that missing row, write nothing, and answer 200 - which is how every new user
 * silently lost their name - and an invitation would have failed on the foreign key from
 * tenant_memberships. These tests model the `users` table closely enough to show that the row is
 * created on the first write and that a write that stores nothing is an error.
 */

interface ProfileRow {
  id: string;
  email: string;
  display_name: string | null;
}

class FakeUsersTable {
  readonly rows = new Map<string, ProfileRow>();
  readonly statements: string[] = [];

  async query(sql: string, values: unknown[] = []): Promise<{ rows: unknown[]; rowCount: number }> {
    this.statements.push(sql);
    const normalised = sql.replace(/\s+/g, ' ').trim();

    if (normalised.startsWith('insert into users (id, email, display_name)')) {
      const [id, email, displayName] = values as [string, string, string | null];
      this.rows.set(id, { id, email, display_name: displayName });
      return { rows: [{ id }], rowCount: 1 };
    }

    if (normalised.startsWith('insert into users (id, email)')) {
      const [id, email] = values as [string, string];
      const existing = this.rows.get(id);
      if (!existing) {
        const created = { id, email, display_name: null };
        this.rows.set(id, created);
        return { rows: [{ email, display_name: null }], rowCount: 1 };
      }

      // `where users.email is distinct from excluded.email`: no change means no row back.
      if (existing.email !== email) {
        existing.email = email;
        return { rows: [{ email, display_name: existing.display_name }], rowCount: 1 };
      }

      return { rows: [], rowCount: 0 };
    }

    if (normalised.startsWith('update users set display_name')) {
      const [id, displayName] = values as [string, string | null];
      const existing = this.rows.get(id);
      if (!existing) return { rows: [], rowCount: 0 };
      existing.display_name = displayName;
      return { rows: [{ id }], rowCount: 1 };
    }

    if (normalised.startsWith('select email, display_name from users')) {
      const row = this.rows.get(values[0] as string);
      return { rows: row ? [{ email: row.email, display_name: row.display_name }] : [], rowCount: row ? 1 : 0 };
    }

    throw new Error(`Unexpected statement: ${normalised}`);
  }
}

function repositoryWith(table: FakeUsersTable): MembershipRepository {
  const unitOfWork = {
    withUserContext: async <T>(_userId: string, work: (client: PoolClient) => Promise<T>) =>
      work(table as unknown as PoolClient),
  } as unknown as UnitOfWork;

  return new MembershipRepository(unitOfWork);
}

describe('MembershipRepository profile row', () => {
  it('creates the row on the first write and the name is really stored', async () => {
    const table = new FakeUsersTable();
    const repository = repositoryWith(table);

    expect(table.rows.size).toBe(0);

    await repository.setDisplayName('user-1', 'mo@x.test', 'Mo Maged');

    // What a subsequent read would see, which is the point: the write was not a no-op.
    const profile = await repository.getProfile('user-1');
    expect(profile).toEqual({ email: 'mo@x.test', displayName: 'Mo Maged' });
    expect(table.rows.get('user-1')?.display_name).toBe('Mo Maged');
  });

  it('refuses to answer success when there is no row and no address to create one with', async () => {
    const table = new FakeUsersTable();
    const repository = repositoryWith(table);

    await expect(repository.setDisplayName('user-1', null, 'Mo Maged')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(table.rows.size).toBe(0);
  });

  it('creates the row on the first authenticated read, so an invitation has something to point at', async () => {
    const table = new FakeUsersTable();
    const repository = repositoryWith(table);

    const profile = await repository.ensureProfile('user-1', 'mo@x.test');

    expect(profile).toEqual({ email: 'mo@x.test', displayName: null });
    expect(table.rows.get('user-1')).toEqual({ id: 'user-1', email: 'mo@x.test', display_name: null });
  });

  it('leaves an existing name alone when the row is created again on a later visit', async () => {
    const table = new FakeUsersTable();
    const repository = repositoryWith(table);

    await repository.setDisplayName('user-1', 'mo@x.test', 'Mo Maged');
    const profile = await repository.ensureProfile('user-1', 'mo@x.test');

    expect(profile.displayName).toBe('Mo Maged');
  });

  it('says so instead of inventing an address when the token carries none', async () => {
    const table = new FakeUsersTable();
    const repository = repositoryWith(table);

    await expect(repository.ensureProfile('user-1', null)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    expect(table.rows.size).toBe(0);
  });
});
