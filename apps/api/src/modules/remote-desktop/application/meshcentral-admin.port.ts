/**
 * The part of MeshCentral that decides who sees what: one device group and one account per
 * TechMap company.
 *
 * Why it exists: a single MeshCentral account that every company shares would make TechMap's
 * own tenant check the only thing between two clients' machines. That is one bug away from a
 * window into the wrong network. With a device group and an account per company, MeshCentral
 * itself refuses to show a machine to an account that was never given it - the second lock,
 * behind TechMap's own.
 *
 * The account never signs in with a password. TechMap mints a login token for it, per session,
 * exactly as it does for the shared account today; the password MeshCentral demands at creation
 * is random and thrown away.
 */
export interface TenantWorkspace {
  /** MeshCentral's own id for the company's device group, `mesh//...`. */
  meshId: string;
  /** The MeshCentral account name (without the `user//` prefix). */
  username: string;
}

export interface MeshCentralAdminPort {
  /**
   * Makes sure the company has its group and its account, and that the account holds the group.
   * Safe to call on every session: it looks first and only creates what is missing.
   */
  ensureWorkspace(input: {
    tenantId: string;
    tenantName: string;
    /** What was stored last time, if anything. Skips the lookups when the group still exists. */
    existing: TenantWorkspace | null;
  }): Promise<TenantWorkspace>;

  /** The link a machine installs the agent from, scoped to this company's group. */
  inviteLink(meshId: string, hours?: number): Promise<string>;
}

export const MESHCENTRAL_ADMIN_PORT = Symbol('MESHCENTRAL_ADMIN_PORT');
